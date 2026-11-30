// Battlefield: armies fight automatically; the player controls the King (joystick + sword) and can command groups.
import { G } from '../core/state.js';
import { UNITS, UNIT_ORDER, PLAYER_COLOR } from '../core/config.js';
import { Camera } from '../core/input.js';
import { mulberry32, clamp, dist, rand, el, esc } from '../core/util.js';
import { circle, ellipse, line, poly, drawSprite, OUTLINE } from '../art/draw.js';
import { treeSprite, bushSprite } from '../art/nature.js';
import { drawSoldier, drawKing, drawCommander } from '../art/people.js';
import { buildingSprite } from '../art/buildings.js';
import { cmdDef, enemyColor, enemyLabel, garrison, troopsTotal, castleDefense } from '../world/worldsim.js';
import { audio } from '../core/audio.js';

const FW = 2000, FH = 1100;
const STATS = {
  sword:    { hp: 110, dmg: 19, range: 20, cd: 0.85, speed: 72 },
  bandit:   { hp: 90, dmg: 15, range: 20, cd: 0.85, speed: 74 },
  archer:   { hp: 75, dmg: 14, range: 290, cd: 1.4, speed: 62 },
  knight:   { hp: 240, dmg: 32, range: 26, cd: 0.95, speed: 118 },
  catapult: { hp: 260, dmg: 42, range: 560, cd: 4.2, speed: 26, splash: 55 },
  commander:{ hp: 1300, dmg: 34, range: 24, cd: 0.8, speed: 80 },
  tower:    { hp: 99999, dmg: 12, range: 360, cd: 1.4, speed: 0 },
};

export class BattleScene {
  constructor(game, ev) {
    this.game = game;
    this.ev = ev;
    this.cam = new Camera(400, FH / 2, 1);
    this.cam.min = 0.45; this.cam.max = 1.8;
    this.cam.bounds = { x0: 0, y0: 0, x1: FW, y1: FH };
    this.cam.view = () => ({ W: this.game.W, H: this.game.H });
    this.t = 0;
    this.units = [];
    this.proj = [];
    this.fx = [];
    this.texts = [];
    this.mode = 'auto';
    this.groupSel = null;
    this.orders = {};
    this.joy = { x: 0, y: 0, active: false };
    this.attackHeld = false;
    this.over = false;
    this.lookOffset = [0, 0];
    this.lastLook = 0;
    this.sfxBudget = 0;
    this.enemyCol = enemyColor(ev);
    this.build();
  }

  // ------------------------------------------------------------ setup
  build() {
    const ev = this.ev;
    const lvl = G.s.castleLevel;
    const bonus = (1 + (G.rt.armyBonus || 0)) * (1 + Math.min(0.25, (G.rt.happiness || 50) / 400));
    // my side
    const myGroups = [];
    for (const id of ev.mine) {
      const c = G.s.commanders.find((x) => x.id === id);
      myGroups.push({ id, name: cmdDef(id).name, title: cmdDef(id).title, cape: cmdDef(id).look.cape, troops: { ...c.troops } });
    }
    if (ev.kind === 'gate') myGroups.push({ id: 'garrison', name: 'Castle Guard', title: 'Garrison', troops: garrison() });
    const myTotal = myGroups.reduce((a, g) => a + troopsTotal(g.troops), 0);
    const enemyTotal = troopsTotal(ev.enemy);
    this.myRatio = Math.max(1, Math.ceil(myTotal / 60));
    this.enRatio = Math.max(1, Math.ceil(enemyTotal / 60));
    this.myInit = {};
    this.groups = myGroups;
    let row = 0;
    myGroups.forEach((g, gi) => {
      const baseY = 200 + (gi + 0.5) * (FH - 400) / myGroups.length;
      if (g.id !== 'garrison') this.add({ side: 0, type: 'commander', x: 470, y: baseY, group: g.id, isCmd: true, cape: g.cape, name: g.name, mult: bonus });
      for (const u of UNIT_ORDER) {
        const n = Math.ceil((g.troops[u] || 0) / this.myRatio);
        this.myInit[u] = (this.myInit[u] || 0) + (g.troops[u] || 0);
        for (let i = 0; i < n; i++) {
          const xBase = u === 'catapult' ? 170 : u === 'archer' ? 280 : u === 'knight' ? 430 : 380;
          this.add({ side: 0, type: u, x: xBase + rand(-40, 40), y: baseY + rand(-80, 80), group: g.id, ratio: this.myRatio, mult: bonus });
        }
      }
      row++;
    });
    // castle towers on our walls when defending
    if (ev.kind === 'gate') {
      const towers = 2 + Math.floor(castleDefense() / 80);
      for (let i = 0; i < towers; i++) this.add({ side: 0, type: 'tower', x: 70, y: 180 + i * (FH - 360) / Math.max(1, towers - 1), group: 'towers', mult: 1 });
    }
    // the King
    this.king = this.add({ side: 0, type: 'king', x: 520, y: FH / 2, group: 'king', isKing: true, mult: 1 });
    this.king.max = this.king.hp = 3500 + 600 * (lvl - 1);
    this.king.dmg = 60 + lvl * 8;
    // enemies
    const bandit = ev.kind === 'camp' || (G.s.world.enemies.find((e) => e.id === ev.enemyId) || {}).owner === 'bandits';
    this.enInit = { ...ev.enemy };
    for (const u of UNIT_ORDER) {
      const n = Math.ceil((ev.enemy[u] || 0) / this.enRatio);
      for (let i = 0; i < n; i++) {
        const xBase = u === 'catapult' ? 1830 : u === 'archer' ? 1720 : u === 'knight' ? 1560 : 1600;
        const type = bandit && u === 'sword' ? 'bandit' : u;
        this.add({ side: 1, type, baseType: u, x: xBase + rand(-50, 50), y: 180 + rand(0, FH - 360), ratio: this.enRatio, mult: ev.kind === 'siege' ? 0.95 : 0.85, hpMult: ev.kind === 'siege' ? 1.1 : 1 });
      }
    }
    this.enemyStart = this.units.filter((u) => u.side === 1).length;
    this.myStart = this.units.filter((u) => u.side === 0 && !u.isKing && !u.isCmd && u.type !== 'tower').length;
    this.renderGround();
    this.cam.x = this.king.x + 200; this.cam.y = this.king.y;
  }

  add(o) {
    const st = STATS[o.type] || STATS.sword;
    const r = Math.sqrt(o.ratio || 1);
    const u = {
      id: this.units.length, alive: true, wounded: false, hp: 0, max: 0, cdT: rand(0, 1), target: null, retarget: 0,
      face: o.side ? -1 : 1, atk: 0, moving: false, seed: rand(0, 10), fall: 0, ...o,
    };
    u.max = u.hp = st.hp * r * (o.hpMult || 1) * (o.isCmd ? 1 : 1);
    u.dmg = st.dmg * r * (o.mult || 1);
    u.range = st.range; u.cd = st.cd; u.speed = st.speed * rand(0.92, 1.08); u.splash = st.splash || 0;
    if (o.type === 'king') { u.range = 70; u.cd = 0.42; u.speed = 155; }
    this.units.push(u);
    return u;
  }

  renderGround() {
    const c = document.createElement('canvas');
    c.width = FW / 2; c.height = FH / 2;
    const ctx = c.getContext('2d');
    ctx.scale(0.5, 0.5);
    const g = ctx.createLinearGradient(0, 0, 0, FH);
    g.addColorStop(0, '#8cc461'); g.addColorStop(1, '#79b552');
    ctx.fillStyle = g; ctx.fillRect(0, 0, FW, FH);
    const r = mulberry32(this.ev.x | 0);
    for (let i = 0; i < 260; i++) ellipse(ctx, r() * FW, r() * FH, 40 + r() * 90, 20 + r() * 40, r() < 0.5 ? 'rgba(255,255,200,0.07)' : 'rgba(30,80,20,0.07)');
    for (let i = 0; i < 1200; i++) {
      const x = r() * FW, y = r() * FH;
      if (r() < 0.6) for (let j = -2; j <= 2; j++) line(ctx, [x + j * 1.5, y], [x + j * 2.5, y - 6], '#5d9a3c', 1.2);
      else circle(ctx, x, y, 2, ['#ffffff', '#f6d743', '#ff8fb1'][i % 3]);
    }
    // dirt road across
    ctx.beginPath(); ctx.moveTo(0, FH * 0.55); ctx.bezierCurveTo(FW * 0.3, FH * 0.45, FW * 0.7, FH * 0.65, FW, FH * 0.5);
    ctx.strokeStyle = 'rgba(160,120,70,0.5)'; ctx.lineWidth = 60; ctx.stroke();
    ctx.strokeStyle = 'rgba(200,165,110,0.6)'; ctx.lineWidth = 40; ctx.stroke();
    this.ground = c;
    // border trees
    this.deco = [];
    for (let i = 0; i < 70; i++) {
      const top = i % 2 === 0;
      this.deco.push({ x: r() * FW, y: top ? r() * 90 : FH - r() * 50, k: ['oak', 'pine', 'birch'][Math.floor(r() * 3)], s: 0.9 + r() * 0.5 });
    }
    for (let i = 0; i < 14; i++) this.deco.push({ x: 700 + r() * 600, y: 150 + r() * (FH - 300), bush: true, v: Math.floor(r() * 4), s: 1.2 });
  }

  // ------------------------------------------------------------ DOM controls
  mountControls(root) {
    const wrap = el('div', 'battle-ui');
    wrap.innerHTML = `
      <div class="b-top">
        <button class="btn small red" data-a="leave">🏳️ Leave</button>
        <div class="b-bars">
          <div class="b-side mine"><span>Your army</span><div class="bar"><i id="bMine"></i></div><b id="bMineN"></b></div>
          <div class="b-vs">⚔️</div>
          <div class="b-side foe"><span>${esc(enemyLabel(this.ev))}</span><div class="bar"><i id="bFoe" style="background:${this.enemyCol}"></i></div><b id="bFoeN"></b></div>
        </div>
        <button class="btn small" data-a="mode" id="bMode">🤖 Auto</button>
      </div>
      <div class="b-king"><span>👑 The King</span><div class="bar big"><i id="bKing"></i></div></div>
      <div class="b-groups" id="bGroups"></div>
      <div class="b-hint" id="bHint">Move the King with the joystick. Tap ⚔️ to swing your sword!</div>
      <div class="joy" id="joy"><div class="knob" id="knob"></div></div>
      <button class="atk" id="atk">⚔️</button>
      <button class="charge btn small" data-a="charge">📯 Charge!</button>`;
    root.appendChild(wrap);
    this.dom = wrap;
    const groups = wrap.querySelector('#bGroups');
    const list = [{ id: 'all', label: '🎖️ All' }].concat(this.groups.filter((g) => g.id !== 'garrison').map((g) => ({ id: g.id, label: `${unitIcon(g)} ${g.name.split(' ').slice(-1)[0]}` })));
    for (const g of list) {
      const b = el('button', 'btn small gbtn', esc(g.label));
      b.dataset.g = g.id;
      b.onclick = (e) => { e.stopPropagation(); this.groupSel = this.groupSel === g.id ? null : g.id; this.refreshGroups(); audio.click(); };
      groups.appendChild(b);
    }
    this.refreshGroups();
    wrap.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]');
      if (!a) return;
      audio.click();
      if (a.dataset.a === 'leave') this.leave();
      if (a.dataset.a === 'mode') { this.mode = this.mode === 'auto' ? 'command' : 'auto'; if (this.mode === 'auto') this.orders = {}; this.refreshGroups(); }
      if (a.dataset.a === 'charge') { this.orders = {}; this.mode = 'auto'; this.refreshGroups(); audio.horn(); this.floatText(this.king.x, this.king.y - 70, 'CHARGE!', '#ffd84a'); }
    });
    // joystick
    const joy = wrap.querySelector('#joy'), knob = wrap.querySelector('#knob');
    let jid = null;
    const setJoy = (cx, cy) => {
      const r = joy.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const max = r.width / 2;
      const d = Math.min(max, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      this.joy.x = Math.cos(a) * d / max; this.joy.y = Math.sin(a) * d / max;
      knob.style.transform = `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`;
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); jid = e.pointerId; joy.setPointerCapture(e.pointerId); this.joy.active = true; setJoy(e.clientX, e.clientY); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) { e.preventDefault(); setJoy(e.clientX, e.clientY); } });
    const endJoy = (e) => { if (e.pointerId === jid) { jid = null; this.joy.active = false; this.joy.x = this.joy.y = 0; knob.style.transform = ''; } };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    const atk = wrap.querySelector('#atk');
    atk.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.attackHeld = true; this.kingSwing(); });
    const endAtk = () => { this.attackHeld = false; };
    atk.addEventListener('pointerup', endAtk); atk.addEventListener('pointercancel', endAtk); atk.addEventListener('pointerleave', endAtk);
    // keyboard (desktop)
    this.keys = new Set();
    this.kd = (e) => { this.keys.add(e.key.toLowerCase()); if (e.key === ' ') { this.kingSwing(); e.preventDefault(); } };
    this.ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
  }
  unmount() {
    if (this.dom) this.dom.remove();
    window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku);
  }
  refreshGroups() {
    if (!this.dom) return;
    this.dom.querySelector('#bMode').textContent = this.mode === 'auto' ? '🤖 Auto' : '🎯 Command';
    this.dom.querySelector('#bGroups').style.display = this.mode === 'command' ? 'flex' : 'none';
    for (const b of this.dom.querySelectorAll('.gbtn')) b.classList.toggle('sel', b.dataset.g === this.groupSel);
    this.dom.querySelector('#bHint').textContent = this.mode === 'command'
      ? (this.groupSel ? 'Now tap the battlefield to send them there.' : 'Pick a company, then tap the battlefield to give orders.')
      : 'Move the King with the joystick. Tap ⚔️ to swing your sword!';
  }

  // ------------------------------------------------------------ input on canvas
  onTap(sx, sy) {
    if (this.over) return;
    const [wx, wy] = this.cam.toWorld(sx, sy, this.game.W, this.game.H);
    if (this.mode === 'command' && this.groupSel) {
      const ids = this.groupSel === 'all' ? this.groups.map((g) => g.id) : [this.groupSel];
      for (const id of ids) this.orders[id] = { x: wx, y: wy };
      this.fx.push({ k: 'ring', x: wx, y: wy, t: 0, life: 1.2 });
      audio.horn();
      return;
    }
    if (this.mode === 'command' && !this.groupSel) { this.floatText(wx, wy, 'Pick a company first', '#fff'); return; }
    // in auto mode, tapping moves the king there
    this.kingTarget = { x: wx, y: wy };
  }
  onPan(dx, dy) { this.lookOffset[0] -= dx / this.cam.zoom; this.lookOffset[1] -= dy / this.cam.zoom; this.lastLook = this.t; }
  onPinch(f, cx, cy) { this.cam.zoomAt(f, cx, cy, this.game.W, this.game.H); }

  // ------------------------------------------------------------ combat helpers
  floatText(x, y, text, col = '#fff') { this.texts.push({ x, y, text, col, t: 0 }); }
  damage(u, d, from) {
    if (!u.alive || u.wounded || u.type === 'tower') return;
    u.hp -= d;
    u.hurtT = this.t;
    if (u.isKing) this.floatText(u.x + rand(-10, 10), u.y - 60, `-${Math.round(d)}`, '#ff8080');
    if (u.hp <= 0) {
      if (u.isCmd) {
        u.wounded = true; u.hp = 0;
        this.floatText(u.x, u.y - 50, `${u.name.split(' ').slice(-1)[0]} is wounded!`, '#ffd84a');
      } else if (u.isKing) {
        u.hp = 0;
      } else {
        u.alive = false; u.fall = 0.001;
        for (let i = 0; i < 4; i++) this.fx.push({ k: 'dust', x: u.x + rand(-8, 8), y: u.y - rand(0, 8), t: 0, life: 0.7 });
      }
    }
  }
  nearestEnemy(u) {
    let best = null, bd = 1e9;
    for (const o of this.units) {
      if (!o.alive || o.side === u.side || o.wounded || o.type === 'tower') continue;
      const d = (o.x - u.x) ** 2 + (o.y - u.y) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  kingSwing() {
    const k = this.king;
    if (this.over || k.hp <= 0 || k.cdT > 0) return;
    k.cdT = k.cd;
    k.swing = 0.001;
    audio.swing();
    let hits = 0;
    for (const o of this.units) {
      if (!o.alive || o.side === 0 || o.wounded) continue;
      const dx = o.x - k.x, dy = (o.y - k.y) * 1.3;
      const d = Math.hypot(dx, dy);
      if (d > 85) continue;
      const facing = Math.sign(dx || 1) === k.face || d < 35;
      if (!facing) continue;
      this.damage(o, k.dmg * (o.type === 'knight' ? 0.8 : 1), k);
      hits++;
      if (hits >= 5) break;
    }
    if (hits) { audio.sword(); this.fx.push({ k: 'spark', x: k.x + k.face * 30, y: k.y - 20, t: 0, life: 0.3 }); }
  }

  // ------------------------------------------------------------ update
  update(dt) {
    if (this.over) { this.t += dt; return; }
    dt = Math.min(dt, 0.05);
    this.t += dt;
    this.sfxBudget = Math.min(6, this.sfxBudget + dt * 6);
    const k = this.king;
    // king movement
    let jx = this.joy.x, jy = this.joy.y;
    if (this.keys) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) jx = -1;
      if (this.keys.has('d') || this.keys.has('arrowright')) jx = 1;
      if (this.keys.has('w') || this.keys.has('arrowup')) jy = -1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) jy = 1;
    }
    if (k.hp > 0) {
      if (Math.abs(jx) + Math.abs(jy) > 0.1) {
        this.kingTarget = null;
        k.x += jx * k.speed * dt; k.y += jy * k.speed * dt * 0.8;
        if (Math.abs(jx) > 0.15) k.face = jx > 0 ? 1 : -1;
        k.moving = true;
      } else if (this.kingTarget) {
        const d = dist(k.x, k.y, this.kingTarget.x, this.kingTarget.y);
        if (d < 8) { this.kingTarget = null; k.moving = false; }
        else { k.x += (this.kingTarget.x - k.x) / d * k.speed * dt; k.y += (this.kingTarget.y - k.y) / d * k.speed * dt; k.face = this.kingTarget.x > k.x ? 1 : -1; k.moving = true; }
      } else k.moving = false;
      k.x = clamp(k.x, 30, FW - 30); k.y = clamp(k.y, 110, FH - 40);
      if (this.attackHeld) this.kingSwing();
      if (this.t - (k.hurtT || -10) > 3) k.hp = Math.min(k.max, k.hp + k.max * 0.015 * dt);
    }
    k.cdT -= dt;
    if (k.swing) { k.swing += dt * 3.2; if (k.swing >= 1) k.swing = 0; }

    // units
    for (const u of this.units) {
      if (u.isKing) continue;
      if (!u.alive) { u.fall = Math.min(1, u.fall + dt * 3); continue; }
      u.cdT -= dt;
      u.atk = Math.max(0, u.atk - dt * 3);
      if (u.wounded) {
        // limp back to our lines
        const tx = u.side ? FW + 40 : -40;
        u.x += Math.sign(tx - u.x) * 30 * dt; u.moving = true; u.face = Math.sign(tx - u.x);
        continue;
      }
      if (u.fleeing) { u.x += (u.side ? 1 : -1) * u.speed * 1.2 * dt; u.face = u.side ? 1 : -1; u.moving = true; continue; }
      // orders
      const ord = u.side === 0 && this.mode === 'command' ? this.orders[u.group] : null;
      u.retarget -= dt;
      if (u.retarget <= 0 || !u.target || !u.target.alive || u.target.wounded) { u.target = this.nearestEnemy(u); u.retarget = 0.4 + Math.random() * 0.3; }
      const tg = u.target;
      let mx = 0, my = 0;
      if (ord && (!tg || dist(u.x, u.y, tg.x, tg.y) > Math.max(160, u.range + 40))) {
        const d = dist(u.x, u.y, ord.x, ord.y);
        if (d > 30) { mx = (ord.x - u.x) / d; my = (ord.y - u.y) / d; }
      } else if (tg) {
        const d = dist(u.x, u.y, tg.x, tg.y);
        if (d <= u.range + 14) {
          u.face = tg.x >= u.x ? 1 : -1;
          if (u.cdT <= 0) {
            u.cdT = u.cd * rand(0.9, 1.1);
            u.atk = 1;
            this.attack(u, tg);
          }
        } else if (u.speed > 0) { mx = (tg.x - u.x) / d; my = (tg.y - u.y) / d; }
      }
      // separation
      for (const o of this.units) {
        if (o === u || !o.alive || o.wounded) continue;
        const dx = u.x - o.x, dy = u.y - o.y;
        if (Math.abs(dx) > 22 || Math.abs(dy) > 16) continue;
        const d = Math.hypot(dx, dy) || 0.01;
        const rr = (u.type === 'knight' || o.type === 'knight' ? 22 : 15);
        if (d < rr) { mx += dx / d * (rr - d) / rr * 1.2; my += dy / d * (rr - d) / rr * 1.2; }
      }
      const ml = Math.hypot(mx, my);
      if (ml > 0.05 && u.speed > 0) {
        u.x += mx / Math.max(1, ml) * u.speed * dt; u.y += my / Math.max(1, ml) * u.speed * dt * 0.85;
        u.moving = true;
        if (Math.abs(mx) > 0.2) u.face = mx > 0 ? 1 : -1;
      } else u.moving = false;
      u.x = clamp(u.x, -60, FW + 60); u.y = clamp(u.y, 100, FH - 30);
    }
    // projectiles
    for (const p of this.proj) {
      p.t += dt;
      if (p.t >= p.dur && !p.done) {
        p.done = true;
        if (p.kind === 'stone') {
          audio.boom();
          this.fx.push({ k: 'boom', x: p.tx, y: p.ty, t: 0, life: 0.6 });
          for (const o of this.units) if (o.alive && o.side !== p.side && dist(o.x, o.y, p.tx, p.ty) < p.splash) this.damage(o, p.dmg * (o.isKing ? 0.5 : 1));
        } else if (p.target && p.target.alive && dist(p.target.x, p.target.y, p.tx, p.ty) < 40) this.damage(p.target, p.dmg);
      }
    }
    this.proj = this.proj.filter((p) => !p.done);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.life);
    for (const tx of this.texts) { tx.t += dt; tx.y -= 30 * dt; }
    this.texts = this.texts.filter((x) => x.t < 1.4);
    this.units = this.units.filter((u) => u.alive || u.fall < 1 || u.removeT === undefined);
    // camera follows the King
    if (this.t - this.lastLook > 2.5) { this.lookOffset[0] *= 0.94; this.lookOffset[1] *= 0.94; }
    const tx = k.x + 120 + this.lookOffset[0], ty = k.y + this.lookOffset[1];
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 4);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 4);
    this.cam.clamp();
    this.updateBars();
    this.checkEnd();
  }

  attack(u, tg) {
    if (u.type === 'archer' || u.type === 'tower') {
      const d = dist(u.x, u.y, tg.x, tg.y);
      this.proj.push({ kind: 'arrow', x: u.x, y: u.y - 16, tx: tg.x + rand(-6, 6), ty: tg.y - 10, t: 0, dur: 0.25 + d / 700, dmg: u.dmg, side: u.side, target: tg });
      if (this.sfxBudget > 1 && Math.random() < 0.3) { this.sfxBudget--; audio.arrow(); }
    } else if (u.type === 'catapult') {
      const d = dist(u.x, u.y, tg.x, tg.y);
      this.proj.push({ kind: 'stone', x: u.x, y: u.y - 18, tx: tg.x + rand(-20, 20), ty: tg.y + rand(-10, 10), t: 0, dur: 0.9 + d / 900, dmg: u.dmg, side: u.side, splash: u.splash });
    } else {
      this.damage(tg, u.dmg * rand(0.85, 1.15), u);
      if (this.sfxBudget > 1 && Math.random() < 0.35) { this.sfxBudget--; Math.random() < 0.5 ? audio.sword() : audio.hit(); }
      if (Math.random() < 0.3) this.fx.push({ k: 'spark', x: (u.x + tg.x) / 2, y: (u.y + tg.y) / 2 - 14, t: 0, life: 0.25 });
    }
  }

  counts() {
    let mine = 0, foe = 0;
    for (const u of this.units) {
      if (!u.alive || u.fleeing) continue;
      if (u.side === 0 && !u.isKing && !u.isCmd && u.type !== 'tower') mine++;
      if (u.side === 1) foe++;
    }
    return { mine, foe };
  }
  updateBars() {
    if (!this.dom) return;
    const { mine, foe } = this.counts();
    const q = (id) => this.dom.querySelector(id);
    q('#bMine').style.width = `${(this.myStart ? mine / this.myStart : 0) * 100}%`;
    q('#bFoe').style.width = `${(this.enemyStart ? foe / this.enemyStart : 0) * 100}%`;
    q('#bMineN').textContent = Math.round(mine * this.myRatio);
    q('#bFoeN').textContent = Math.round(foe * this.enRatio);
    q('#bKing').style.width = `${clamp(this.king.hp / this.king.max, 0, 1) * 100}%`;
  }

  checkEnd() {
    const { foe } = this.counts();
    if (this.king.hp <= 0) return this.finish(false, true);
    if (foe === 0) return this.finish(true);
    if (foe <= Math.max(1, this.enemyStart * 0.12) && !this.routed) {
      this.routed = true;
      for (const u of this.units) if (u.side === 1 && u.alive) u.fleeing = true;
      this.floatText(this.king.x, this.king.y - 80, 'The enemy flees!', '#ffd84a');
      setTimeout(() => this.finish(true), 1500);
    }
    if (this.t > 300) this.leave();
  }

  outcome(win, kingFell) {
    // my losses by type
    const dead = {};
    for (const u of this.units) if (u.side === 0 && !u.alive && UNIT_ORDER.includes(u.type)) dead[u.type] = (dead[u.type] || 0) + 1;
    const myLoss = {};
    for (const t of UNIT_ORDER) myLoss[t] = this.myInit[t] ? clamp((dead[t] || 0) * this.myRatio / this.myInit[t], 0, 1) : 0;
    const enemyDead = this.units.filter((u) => u.side === 1 && !u.alive).length + (this.enemyStart - this.units.filter((u) => u.side === 1).length);
    return { win, kingFell: !!kingFell, myLoss, enemyLoss: this.enemyStart ? clamp(enemyDead / this.enemyStart, 0, 1) : 1 };
  }
  finish(win, kingFell) {
    if (this.over) return;
    this.over = true;
    if (win) audio.fanfare(); else audio.defeat();
    this.game.endBattle(this.ev, this.outcome(win, kingFell));
  }
  leave() {
    if (this.over) return;
    // the rest of the fight is decided quickly by numbers
    const { mine, foe } = this.counts();
    const pm = this.units.filter((u) => u.side === 0 && u.alive && !u.isKing).reduce((a, u) => a + (UNITS[u.type] ? UNITS[u.type].power : 2), 0) * this.myRatio + this.king.hp / 400;
    const pe = this.units.filter((u) => u.side === 1 && u.alive).reduce((a, u) => a + (UNITS[u.baseType || u.type] ? UNITS[u.baseType || u.type].power : 1), 0) * this.enRatio;
    const win = pm * rand(0.85, 1.15) >= pe * rand(0.85, 1.15) && (mine > 0 || foe === 0);
    if (win) {
      const lossP = clamp(0.5 * pe / Math.max(1, pm), 0, 0.5);
      for (const u of this.units) {
        if (u.side === 1) u.alive = false;
        else if (UNIT_ORDER.includes(u.type) && u.alive && Math.random() < lossP) u.alive = false;
      }
    } else {
      for (const u of this.units) if (u.side === 0 && UNIT_ORDER.includes(u.type) && Math.random() < 0.5) u.alive = false;
    }
    this.over = true;
    if (win) audio.fanfare(); else audio.defeat();
    this.game.endBattle(this.ev, this.outcome(win, false));
  }

  // ------------------------------------------------------------ render
  render(ctx) {
    const { W, H, dpr } = this.game;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#4f7a35'; ctx.fillRect(0, 0, W, H);
    this.cam.apply(ctx, W, H, dpr);
    ctx.drawImage(this.ground, 0, 0, FW, FH);
    // backdrop structures
    if (this.ev.kind === 'siege') this.drawWall(ctx, FW - 70, this.enemyCol);
    if (this.ev.kind === 'gate') this.drawWall(ctx, 60, PLAYER_COLOR);
    if (this.ev.kind === 'camp') for (let i = 0; i < 5; i++) { const x = FW - 120, y = 220 + i * 170; poly(ctx, [[x - 30, y + 16], [x, y - 30], [x + 30, y + 16]], '#8a6a44', OUTLINE, 1.2); }
    // objects sorted by y
    const objs = [];
    for (const d of this.deco) objs.push({ y: d.y, d });
    for (const u of this.units) objs.push({ y: u.y, u });
    objs.sort((a, b) => a.y - b.y);
    for (const o of objs) {
      if (o.d) { if (o.d.bush) drawSprite(ctx, bushSprite(o.d.v), o.d.x, o.d.y, o.d.s); else drawSprite(ctx, treeSprite(o.d.k, 1), o.d.x, o.d.y, o.d.s); continue; }
      const u = o.u;
      if (u.type === 'tower') continue;
      const col = u.side === 0 ? PLAYER_COLOR : this.enemyCol;
      if (!u.alive) {
        ctx.save(); ctx.globalAlpha = 1 - u.fall * 0.6; ctx.translate(u.x, u.y); ctx.rotate(u.fall * 1.4 * (u.side ? 1 : -1));
        drawSoldier(ctx, 0, 0, u.type === 'catapult' ? 'catapult' : u.type, col, { t: 0, face: u.face });
        ctx.restore();
        continue;
      }
      if (this.mode === 'command' && u.side === 0 && this.groupSel && (this.groupSel === 'all' || this.groupSel === u.group) && !u.isKing) ellipse(ctx, u.x, u.y, 10, 4, 'rgba(255,216,74,0.45)');
      if (u.isKing) {
        ellipse(ctx, u.x, u.y + 2, 18, 7, 'rgba(255,216,74,0.35)', '#ffd84a', 1.5);
        drawKing(ctx, u.x, u.y, { t: this.t, moving: u.moving, face: u.face, swing: u.swing });
      } else if (u.isCmd) {
        drawCommander(ctx, u.x, u.y, u.cape, { t: this.t + u.seed, moving: u.moving, face: u.face, attack: u.atk, wounded: u.wounded });
        this.hpBar(ctx, u.x, u.y - 42, u.hp / u.max, '#ffd84a');
        ctx.font = 'bold 11px Georgia, serif'; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3;
        const nm = u.wounded ? 'Wounded' : u.name.split(' ').slice(-1)[0];
        ctx.strokeText(nm, u.x, u.y - 48); ctx.fillText(nm, u.x, u.y - 48);
      } else {
        drawSoldier(ctx, u.x, u.y, u.type, col, { t: this.t, moving: u.moving, face: u.face, attack: u.atk, seed: u.seed, scale: 1.15 });
      }
    }
    // towers' archers on walls
    for (const u of this.units) if (u.type === 'tower') drawSoldier(ctx, u.x, u.y - 34, 'archer', PLAYER_COLOR, { t: this.t, attack: u.atk });
    // projectiles
    for (const p of this.proj) {
      const k = p.t / p.dur;
      const x = p.x + (p.tx - p.x) * k, yl = p.y + (p.ty - p.y) * k;
      if (p.kind === 'arrow') {
        const arc = -Math.sin(k * Math.PI) * 40;
        const k2 = Math.min(1, k + 0.05);
        const x2 = p.x + (p.tx - p.x) * k2, y2 = p.y + (p.ty - p.y) * k2 - Math.sin(k2 * Math.PI) * 40;
        const a = Math.atan2(y2 - (yl + arc), x2 - x);
        line(ctx, [x - Math.cos(a) * 9, yl + arc - Math.sin(a) * 9], [x, yl + arc], '#4a3a2a', 1.4);
      } else {
        const arc = -Math.sin(k * Math.PI) * 160;
        ellipse(ctx, x, yl, 7, 3, 'rgba(0,0,0,0.2)');
        circle(ctx, x, yl + arc, 6, '#8f8c88', OUTLINE, 1);
      }
    }
    // effects
    for (const f of this.fx) {
      const k = f.t / f.life;
      if (f.k === 'dust') circle(ctx, f.x, f.y - k * 10, 5 + k * 6, `rgba(210,190,150,${0.6 * (1 - k)})`);
      else if (f.k === 'spark') for (let i = 0; i < 5; i++) circle(ctx, f.x + Math.cos(i * 1.3) * k * 18, f.y + Math.sin(i * 1.3) * k * 18, 1.6, `rgba(255,240,150,${1 - k})`);
      else if (f.k === 'boom') { circle(ctx, f.x, f.y, 10 + k * 40, `rgba(200,170,120,${0.5 * (1 - k)})`); }
      else if (f.k === 'ring') ellipse(ctx, f.x, f.y, 20 + k * 30, 10 + k * 15, null, `rgba(255,216,74,${1 - k})`, 3);
    }
    for (const o of Object.entries(this.orders)) {
      const [, p] = o;
      if (this.mode !== 'command') break;
      line(ctx, [p.x, p.y], [p.x, p.y - 26], '#4a3a2a', 2);
      poly(ctx, [[p.x, p.y - 26], [p.x + 16, p.y - 21], [p.x, p.y - 16]], PLAYER_COLOR, OUTLINE, 1);
    }
    for (const tx of this.texts) {
      ctx.globalAlpha = clamp(1.4 - tx.t, 0, 1);
      ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(tx.text, tx.x, tx.y);
      ctx.fillStyle = tx.col; ctx.fillText(tx.text, tx.x, tx.y);
      ctx.globalAlpha = 1;
    }
  }
  hpBar(ctx, x, y, f, col) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 16, y, 32, 4);
    ctx.fillStyle = col; ctx.fillRect(x - 16, y, 32 * clamp(f, 0, 1), 4);
  }
  drawWall(ctx, x, col) {
    for (let y = 60; y < FH; y += 52) {
      ctx.fillStyle = '#a9a59a'; ctx.fillRect(x - 40, y, 80, 52);
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.strokeRect(x - 40, y, 80, 52);
      for (let k = 0; k < 4; k++) { ctx.fillStyle = '#bcb6a8'; ctx.fillRect(x - 40 + k * 22, y - 10, 14, 10); ctx.strokeRect(x - 40 + k * 22, y - 10, 14, 10); }
    }
    for (const y of [200, 550, 900]) {
      drawSprite(ctx, buildingSprite({ id: 1, type: 'watchtower', x: 0, y: 0, level: 2 }, false, 1), x - 30, y - 40, 1.2);
      ctx.fillStyle = col; ctx.fillRect(x - 8, y - 10, 16, 30);
    }
  }
}

function unitIcon(g) {
  const t = g.troops;
  const main = UNIT_ORDER.filter((u) => t[u]).sort((a, b) => t[b] - t[a])[0];
  return main ? UNITS[main].icon : '🛡️';
}
