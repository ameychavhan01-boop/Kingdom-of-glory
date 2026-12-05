// Attack an enemy town, Clash-of-Clans style: drop troops around the edge, they attack buildings;
// towers, catapult towers, guards and dragons defend. Stars for destruction, loot to bring home.
import { G } from '../core/state.js';
import { UNITS, UNIT_ORDER, PLAYER_COLOR } from '../core/config.js';
import { Camera } from '../core/input.js';
import { clamp, rand, el, esc, mulberry32, fbm, mix, iso } from '../core/util.js';
import { circle, ellipse, line, poly, drawSprite, flag, OUTLINE } from '../art/draw.js';
import { buildingSprite } from '../art/buildings.js';
import { treeSprite } from '../art/nature.js';
import { drawSoldier, drawKing, drawCommander } from '../art/people.js';
import { drawDragon, drawFlames, dragonMouth } from '../art/dragon.js';
import { wallSprite, catTowerSprite, rubbleSprite } from '../art/raidart.js';
import { TOWNS, THEMES, RAID_B, buildTown, availableLoot } from './towns.js';
import { cmdDef, troopsTotal } from '../world/worldsim.js';
import { audio } from '../core/audio.js';

// grid units: speed in tiles/second, range in tiles
const TROOP = {
  sword:    { hp: 130, dmg: 22, range: 0.7, cd: 0.9, speed: 1.3 },
  archer:   { hp: 80, dmg: 16, range: 3.6, cd: 1.1, speed: 1.3, ranged: true, air: true },
  knight:   { hp: 360, dmg: 36, range: 0.8, cd: 1.0, speed: 2.0, prefers: 'def' },
  catapult: { hp: 300, dmg: 70, range: 6.5, cd: 3.6, speed: 0.7, ranged: true, splash: 1.1, air: true },
  commander:{ hp: 1600, dmg: 55, range: 0.8, cd: 0.8, speed: 1.6, air: true },
};
const GUARD = {
  sword:  { hp: 140, dmg: 18, range: 0.7, cd: 0.9, speed: 1.4 },
  archer: { hp: 90, dmg: 14, range: 3.5, cd: 1.2, speed: 1.3, ranged: true },
  knight: { hp: 380, dmg: 30, range: 0.8, cd: 1.0, speed: 2.0 },
};
export const DRAGONS_PER_TOWN = { thorn: 2, marsh: 2, dusk: 3, sand: 3, crown: 5 };
const TIME_LIMIT = 180;

export class RaidScene {
  constructor(game, townId) {
    this.game = game;
    this.def = TOWNS.find((t) => t.id === townId);
    this.town = buildTown(this.def);
    this.S = this.town.S;
    this.theme = THEMES[this.def.theme];
    this.t = 0;
    this.timeLeft = TIME_LIMIT;
    this.started = false;
    this.over = false;
    this.units = [];
    this.proj = [];
    this.fx = [];
    this.texts = [];
    this.sel = null;
    this.hold = null;
    this.joy = { x: 0, y: 0 };
    this.attackHeld = false;
    this.lootGot = { gold: 0, food: 0, wood: 0, stone: 0, iron: 0 };
    this.loot = availableLoot(this.def);
    this.keepDown = false;
    const lvl = G.s.castleLevel;
    this.bonus = (1 + (G.rt.armyBonus || 0)) * (1 + Math.min(0.2, (G.rt.happiness || 50) / 500));
    // what we can deploy: all soldiers of every commander, the King and the commanders themselves
    this.avail = { sword: 0, archer: 0, knight: 0, catapult: 0 };
    for (const c of G.s.commanders) if (c.unlocked) for (const u of UNIT_ORDER) this.avail[u] += c.troops[u] || 0;
    this.startAvail = { ...this.avail };
    this.deployed = { sword: 0, archer: 0, knight: 0, catapult: 0 };
    this.dead = { sword: 0, archer: 0, knight: 0, catapult: 0 };
    this.heroes = G.s.commanders.filter((c) => c.unlocked).map((c) => ({ id: c.id, used: false }));
    this.kingUsed = false;
    this.kingMax = 3500 + 600 * (lvl - 1);
    // buildings
    const S = this.S;
    this.wallAt = new Array(S * S).fill(null);
    this.bs = this.town.buildings.map((b) => ({ ...b, alive: true }));
    for (const b of this.bs) if (b.type === 'wall') this.wallAt[b.y * S + b.x] = b;
    for (const b of this.bs) if (b.type === 'wall') {
      const at = (x, y) => x >= 0 && y >= 0 && x < S && y < S && this.wallAt[y * S + x];
      b.mask = (at(b.x + 1, b.y) ? 1 : 0) | (at(b.x - 1, b.y) ? 2 : 0) | (at(b.x, b.y + 1) ? 4 : 0) | (at(b.x, b.y - 1) ? 8 : 0);
    }
    this.countable = this.bs.filter((b) => b.kind !== 'wall').length;
    for (const b of this.bs) {
      const st = RAID_B[b.type].shoot;
      if (st) b.shoot = { ...st, dmg: st.dmg * this.town.dmgMult, cdT: rand(0, 1) };
    }
    // guards
    for (const g of this.town.guards) {
      const st = GUARD[g.type];
      this.addUnit({ side: 1, type: g.type, gx: g.x, gy: g.y, hp: st.hp * this.town.hpMult, dmg: st.dmg * this.town.dmgMult, range: st.range, cd: st.cd, speed: st.speed, ranged: !!st.ranged, idle: true, home: [g.x, g.y] });
    }
    // fire dragons on the hard towns
    const nd = DRAGONS_PER_TOWN[this.def.id] || 0;
    const keep = this.bs[0];
    for (let i = 0; i < nd; i++) {
      const a = (i / Math.max(1, nd)) * Math.PI * 2;
      this.addUnit({ side: 1, type: 'dragon', flying: true, gx: keep.x + 2 + Math.cos(a) * 4, gy: keep.y + 2 + Math.sin(a) * 4,
        hp: 7000 * (1 + 0.25 * (this.def.level - 4)), dmg: 40 * this.town.dmgMult, range: 3.4, cd: 0, speed: 2.6,
        z: 120, state: 'circle', st: rand(2, 5), ang: a, wing: rand(0, 6), idle: true });
    }
    // camera
    this.cam = new Camera(0, 0, 0.8);
    this.cam.min = 0.4; this.cam.max = 1.8;
    const c = iso(S / 2, S / 2);
    this.cam.x = c[0]; this.cam.y = c[1];
    this.cam.bounds = { x0: -S * 32 - 200, x1: S * 32 + 200, y0: -150, y1: S * 32 + 200 };
    this.cam.view = () => ({ W: this.game.W, H: this.game.H });
    this.fitZoom();
    this.renderGround();
  }
  fitZoom() {
    const { W, H } = this.game;
    this.cam.zoom = clamp(Math.min(W / (this.S * 64 + 60), (H - 200) / (this.S * 32 + 120)), 0.4, 1.2);
    this.cam.min = Math.max(this.cam.zoom * 0.8, Math.max(W / (this.S * 64 + 400), H / (this.S * 32 + 350)));
    this.cam.clamp();
  }

  addUnit(o) {
    const u = { alive: true, cdT: rand(0, 0.8), atk: 0, face: 1, moving: false, seed: rand(0, 10), target: null, retarget: 0, fall: 0, z: 0, ...o };
    u.max = u.hp;
    this.units.push(u);
    return u;
  }

  // ---------------------------------------------------------------- ground
  renderGround() {
    const S = this.S, M = 9;
    const minX = -(S + M) * 32, maxX = (S + M) * 32, minY = -M * 32, maxY = (S + M) * 32 + 20;
    const c = document.createElement('canvas');
    c.width = Math.ceil(maxX - minX); c.height = Math.ceil(maxY - minY);
    const ctx = c.getContext('2d');
    ctx.translate(-minX, -minY);
    const th = this.theme;
    ctx.fillStyle = th.edge; ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    const P = (x, y) => iso(x, y);
    for (let y = -M; y < S + M; y++) for (let x = -M; x < S + M; x++) {
      const inside = x >= 0 && y >= 0 && x < S && y < S;
      const n = fbm(x * 0.15, y * 0.15, this.def.level);
      let col = mix(th.g1, th.g2, n);
      if (!inside) col = mix(th.edge, th.g1, n * 0.7);
      if (inside && this.town.water[y * S + x]) col = mix('#3a8fd0', '#5fb3e6', n);
      if (inside && th.cobble && Math.max(Math.abs(x - S / 2), Math.abs(y - S / 2)) < 8) col = mix('#b8ad94', '#cfc4aa', n);
      poly(ctx, [P(x, y), P(x + 1, y), P(x + 1, y + 1), P(x, y + 1)], col, col, 0.8);
    }
    // dirt roads from the keep to the edges
    const k = this.town.buildings[0];
    ctx.lineCap = 'round';
    for (const [ex, ey] of [[S / 2, -M], [S / 2, S + M], [-M, S / 2], [S + M, S / 2]]) {
      const a = P(k.x + 2, k.y + 2), b = P(ex, ey);
      ctx.strokeStyle = 'rgba(120,85,45,0.55)'; ctx.lineWidth = 30; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = this.def.theme === 'snow' ? '#c9c2b0' : '#c9a26b'; ctx.lineWidth = 22; ctx.stroke();
    }
    // decorations
    const r = mulberry32(this.def.level * 31);
    for (let i = 0; i < 700; i++) {
      const gx = -M + r() * (S + 2 * M), gy = -M + r() * (S + 2 * M);
      const p = P(gx, gy);
      if (th.rocks && r() < 0.3) ellipse(ctx, p[0], p[1], 4 + r() * 6, 2 + r() * 3, '#9a958a', 'rgba(60,60,60,0.5)', 0.5);
      else for (let j = -2; j <= 2; j++) line(ctx, [p[0] + j * 1.2, p[1]], [p[0] + j * 2.2, p[1] - 4], 'rgba(40,80,30,0.35)', 1);
    }
    // forest ring outside the town
    const outside = [];
    for (let i = 0; i < 420; i++) {
      const gx = -M + r() * (S + 2 * M), gy = -M + r() * (S + 2 * M);
      if (gx > -1.5 && gy > -1.5 && gx < S + 1.5 && gy < S + 1.5) continue;
      outside.push([gx, gy, th.trees[Math.floor(r() * th.trees.length)]]);
    }
    outside.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
    for (const [gx, gy, kk] of outside) { const p = P(gx, gy); drawSprite(ctx, treeSprite(kk, ((Math.floor(gx * 7) % 3) + 3) % 3), p[0], p[1], 0.9); }
    this.ground = { c, minX, minY };
  }

  // ---------------------------------------------------------------- DOM
  mountControls(root) {
    const wrap = el('div', 'battle-ui raid-ui');
    wrap.innerHTML = `
      <div class="b-top">
        <button class="btn small red" data-a="end">🏳️ End battle</button>
        <div class="b-bars raid-info"><span class="rname">${esc(this.def.name)}</span><span id="rTime">3:00</span><span id="rPct">0%</span><span id="rStars" class="stars">☆☆☆</span><span id="rLoot"></span></div>
      </div>
      <div class="b-hint" id="rHint">Pick a soldier below, then tap OUTSIDE the white line to send them in!</div>
      <div class="tray" id="tray"></div>
      <div class="b-king hidden" id="rKingBar"><span>👑 The King</span><div class="bar big"><i id="rKing"></i></div></div>
      <div class="joy hidden" id="joy"><div class="knob" id="knob"></div></div>
      <button class="atk hidden" id="atk">⚔️</button>`;
    root.appendChild(wrap);
    this.dom = wrap;
    wrap.querySelector('[data-a=end]').onclick = () => { audio.click(); this.endRaid(); };
    this.buildTray();
    // joystick
    const joy = wrap.querySelector('#joy'), knob = wrap.querySelector('#knob');
    let jid = null;
    const setJoy = (cx, cy) => {
      const r = joy.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const max = r.width / 2, d = Math.min(max, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      this.joy.x = Math.cos(a) * d / max; this.joy.y = Math.sin(a) * d / max;
      knob.style.transform = `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`;
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); jid = e.pointerId; joy.setPointerCapture(e.pointerId); setJoy(e.clientX, e.clientY); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) { e.preventDefault(); setJoy(e.clientX, e.clientY); } });
    const endJoy = (e) => { if (e.pointerId === jid) { jid = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; } };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    const atk = wrap.querySelector('#atk');
    atk.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.attackHeld = true; this.kingSwing(); });
    const endAtk = () => { this.attackHeld = false; };
    atk.addEventListener('pointerup', endAtk); atk.addEventListener('pointercancel', endAtk); atk.addEventListener('pointerleave', endAtk);
    this.keys = new Set();
    this.kd = (e) => { this.keys.add(e.key.toLowerCase()); if (e.key === ' ') { this.kingSwing(); e.preventDefault(); } };
    this.ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
  }
  unmount() {
    if (this.dom) this.dom.remove();
    window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku);
  }
  buildTray() {
    const tray = this.dom.querySelector('#tray');
    tray.innerHTML = '';
    const card = (id, icon, label, count, disabled) => {
      const b = el('button', 'tcard' + (this.sel === id ? ' sel' : '') + (disabled ? ' off' : ''), `<span class="ti">${icon}</span><span class="tl">${esc(label)}</span>${count !== null ? `<span class="tc">×${count}</span>` : ''}`);
      b.onclick = (e) => { e.stopPropagation(); if (disabled) { audio.error(); return; } audio.click(); this.sel = this.sel === id ? null : id; this.buildTray(); };
      tray.appendChild(b);
    };
    for (const u of UNIT_ORDER) if (this.startAvail[u]) card(u, UNITS[u].icon, UNITS[u].name, this.avail[u], this.avail[u] <= 0);
    card('king', '👑', 'King', null, this.kingUsed);
    for (const h of this.heroes) { const d = cmdDef(h.id); card(h.id, '🎖️', d.name.split(' ').slice(-1)[0], null, h.used); }
  }

  // ---------------------------------------------------------------- input
  toGrid(sx, sy) {
    const [wx, wy] = this.cam.toWorld(sx, sy, this.game.W, this.game.H);
    return [(wx / 32 + wy / 16) / 2, (wy / 16 - wx / 32) / 2];
  }
  canDrop(gx, gy) {
    const z = this.town.zone;
    const S = this.S;
    if (gx < -1 || gy < -1 || gx > S + 1 || gy > S + 1) return false;
    return !(gx > z.x0 && gx < z.x1 && gy > z.y0 && gy < z.y1);
  }
  onDown(sx, sy) { if (this.sel) this.hold = { sx, sy, t: 0, n: 0 }; }
  onUp() { this.hold = null; }
  onPan(dx, dy) { this.hold = null; this.cam.pan(dx, dy); }
  onPinch(f, cx, cy) { this.hold = null; this.cam.zoomAt(f, cx, cy, this.game.W, this.game.H); }
  onTap(sx, sy) {
    if (this.over) return;
    if (this.hold && this.hold.n > 0) { this.hold = null; return; }
    this.hold = null;
    if (!this.sel) { this.flashHint('Pick a soldier at the bottom first!'); return; }
    this.drop(sx, sy);
  }
  flashHint(t) { const h = this.dom && this.dom.querySelector('#rHint'); if (h) { h.textContent = t; h.classList.add('flash'); setTimeout(() => h.classList.remove('flash'), 600); } }
  drop(sx, sy) {
    const [gx, gy] = this.toGrid(sx, sy);
    if (!this.canDrop(gx, gy)) { this.zoneFlash = 1; audio.error(); this.flashHint('Drop soldiers OUTSIDE the white line!'); return false; }
    const s = this.sel;
    if (UNIT_ORDER.includes(s)) {
      if (this.avail[s] <= 0) return false;
      this.avail[s]--; this.deployed[s]++;
      const st = TROOP[s];
      this.addUnit({ side: 0, type: s, gx, gy, hp: st.hp, dmg: st.dmg * this.bonus, range: st.range, cd: st.cd, speed: st.speed * rand(0.92, 1.08), ranged: !!st.ranged, splash: st.splash || 0, prefers: st.prefers, air: !!st.air });
      if (this.avail[s] <= 0) this.sel = null;
    } else if (s === 'king') {
      if (this.kingUsed) return false;
      this.kingUsed = true;
      this.king = this.addUnit({ side: 0, type: 'king', isKing: true, gx, gy, hp: this.kingMax, dmg: (70 + G.s.castleLevel * 8) * this.bonus, range: 1.2, cd: 0.45, speed: 2.4, air: true });
      for (const id of ['#joy', '#atk', '#rKingBar']) this.dom.querySelector(id).classList.remove('hidden');
      this.sel = null;
      audio.horn();
    } else {
      const h = this.heroes.find((x) => x.id === s);
      if (!h || h.used) return false;
      h.used = true;
      const d = cmdDef(s);
      const st = TROOP.commander;
      this.addUnit({ side: 0, type: 'commander', isCmd: true, name: d.name, cape: d.look.cape, gx, gy, hp: st.hp, dmg: st.dmg * this.bonus, range: st.range, cd: st.cd, speed: st.speed, air: true });
      this.sel = null;
    }
    this.fx.push({ k: 'drop', gx, gy, t: 0, life: 0.5 });
    if (!this.started) { this.started = true; audio.horn(); }
    this.buildTray();
    return true;
  }

  // ---------------------------------------------------------------- helpers
  rectDist(u, b) {
    const dx = Math.max(b.x - u.gx, 0, u.gx - (b.x + b.w));
    const dy = Math.max(b.y - u.gy, 0, u.gy - (b.y + b.h));
    return Math.hypot(dx, dy);
  }
  floatText(gx, gy, text, col = '#fff', z = 50) { const [x, y] = iso(gx, gy); this.texts.push({ x, y: y - z, text, col, t: 0 }); }
  hitUnit(u, d) {
    if (!u.alive || u.wounded) return;
    u.hp -= d; u.hurtT = this.t;
    if (u.isKing) this.floatText(u.gx, u.gy, `-${Math.round(d)}`, '#ff8080', 70);
    if (u.hp <= 0) {
      if (u.isCmd) { u.wounded = true; u.hp = 0; this.floatText(u.gx, u.gy, `${u.name.split(' ').slice(-1)[0]} is wounded!`, '#ffd84a', 60); return; }
      if (u.isKing) { u.hp = 0; return; }
      u.alive = false; u.fall = 0.001;
      if (u.side === 0 && this.dead[u.type] !== undefined) this.dead[u.type]++;
      if (u.type === 'dragon') { audio.roar(); this.floatText(u.gx, u.gy, 'A dragon falls!', '#ffd84a', 120); }
    }
  }
  hitBuilding(b, d) {
    if (!b.alive) return;
    b.hp -= d; b.hurtT = this.t;
    if (b.hp <= 0) {
      b.alive = false;
      if (b.type === 'wall') this.wallAt[b.y * this.S + b.x] = null;
      for (let i = 0; i < 8; i++) this.fx.push({ k: 'dust', gx: b.x + rand(0, b.w), gy: b.y + rand(0, b.h), t: 0, life: rand(0.6, 1.2) });
      audio.boom();
      if (b.kind !== 'wall') {
        // loot spills out of every building
        const share = b.kind === 'store' ? 2.2 : b.kind === 'keep' ? 3 : 1;
        const totalShare = this.bs.filter((x) => x.kind !== 'wall').reduce((a, x) => a + (x.kind === 'store' ? 2.2 : x.kind === 'keep' ? 3 : 1), 0);
        for (const k in this.loot) {
          const v = Math.round(this.loot[k] * share / totalShare);
          this.lootGot[k] += v;
        }
        if (b.type === 'castle') { this.keepDown = true; this.floatText(b.x + 2, b.y + 2, '⭐ The keep has fallen!', '#ffd84a', 110); audio.fanfare(); }
        // guards wake up when their town is hit
        for (const g of this.units) if (g.side === 1) g.idle = false;
      }
    }
  }
  pct() { return Math.round(100 * this.bs.filter((b) => b.kind !== 'wall' && !b.alive).length / this.countable); }
  stars() { const p = this.pct(); return (p >= 50 ? 1 : 0) + (this.keepDown ? 1 : 0) + (p >= 100 ? 1 : 0); }

  nearestEnemyUnit(u, maxD = 1e9, filter) {
    let best = null, bd = maxD;
    for (const o of this.units) {
      if (!o.alive || o.side === u.side || o.wounded || (o.isKing && o.hp <= 0)) continue;
      if (filter && !filter(o)) continue;
      const d = Math.hypot(o.gx - u.gx, o.gy - u.gy);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }
  pickBuilding(u) {
    let best = null, bd = 1e9;
    const wantDef = u.prefers === 'def' && this.bs.some((b) => b.alive && (b.kind === 'def' || b.kind === 'keep'));
    for (const b of this.bs) {
      if (!b.alive || b.kind === 'wall') continue;
      if (wantDef && b.kind !== 'def' && b.kind !== 'keep') continue;
      const d = this.rectDist(u, b);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  kingSwing() {
    const k = this.king;
    if (!k || this.over || k.hp <= 0 || k.cdT > 0) return;
    k.cdT = k.cd; k.swing = 0.001;
    audio.swing();
    let hit = 0;
    for (const o of this.units) {
      if (!o.alive || o.side !== 1) continue;
      if (o.type === 'dragon' && o.z > 45) continue;
      const d = Math.hypot(o.gx - k.gx, o.gy - k.gy);
      if (d < 1.6) { this.hitUnit(o, k.dmg); hit++; }
    }
    for (const b of this.bs) if (b.alive && this.rectDist(k, b) < 1.3) { this.hitBuilding(b, k.dmg); hit++; }
    if (hit) audio.sword();
  }

  // ---------------------------------------------------------------- update
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.life);
    for (const tx of this.texts) { tx.t += dt; tx.y -= 30 * dt; }
    this.texts = this.texts.filter((x) => x.t < 1.4);
    if (this.zoneFlash) this.zoneFlash = Math.max(0, this.zoneFlash - dt * 1.5);
    if (this.over) return;
    // hold to keep dropping
    if (this.hold && this.sel) {
      this.hold.t += dt;
      if (this.hold.t > 0.35) { this.hold.acc = (this.hold.acc || 0) + dt; while (this.hold.acc > 0.1) { this.hold.acc -= 0.1; if (this.drop(this.hold.sx, this.hold.sy)) this.hold.n++; else { this.hold = null; break; } if (!this.sel) { this.hold = null; break; } } }
    }
    if (this.started) this.timeLeft -= dt;
    this.updateKing(dt);
    for (const u of this.units) {
      if (u.isKing) continue;
      if (!u.alive) { u.fall = Math.min(1, u.fall + dt * 2); if (u.type === 'dragon') u.z = Math.max(0, u.z - 200 * dt); continue; }
      u.cdT -= dt; u.atk = Math.max(0, u.atk - dt * 3);
      if (u.type === 'dragon') { this.updateDragon(u, dt); continue; }
      if (u.wounded) { this.moveToward(u, u.gx < this.S / 2 ? -3 : this.S + 3, u.gy, dt, 0.8); continue; }
      if (u.side === 1) this.updateGuard(u, dt); else this.updateTroop(u, dt);
    }
    // defences
    for (const b of this.bs) {
      if (!b.alive || !b.shoot) continue;
      const s = b.shoot;
      s.cdT -= dt;
      if (s.cdT > 0) continue;
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      let best = null, bd = s.range;
      for (const o of this.units) {
        if (o.side !== 0 || !o.alive || o.wounded || (o.isKing && o.hp <= 0)) continue;
        const d = Math.hypot(o.gx - cx, o.gy - cy);
        if (d < bd && (!s.min || d > s.min)) { bd = d; best = o; }
      }
      if (!best) continue;
      s.cdT = s.cd;
      const z0 = b.type === 'castle' ? 90 : b.type === 'cattower' ? 60 : 50;
      this.proj.push({ kind: s.kind, x: cx, y: cy, z0, tx: best.gx, ty: best.gy, t: 0, dur: s.kind === 'stone' ? 1.2 : 0.25 + bd / 14, dmg: s.dmg, side: 1, target: best, splash: s.splash || 0 });
      if (s.kind === 'stone') audio.boom(); else if (Math.random() < 0.3) audio.arrow();
    }
    // projectiles
    for (const p of this.proj) {
      p.t += dt;
      if (p.t < p.dur || p.done) continue;
      p.done = true;
      if (p.kind === 'stone') {
        this.fx.push({ k: 'boom', gx: p.tx, gy: p.ty, t: 0, life: 0.6 });
        for (const o of this.units) if (o.alive && o.side !== p.side && (!o.flying || o.z < 45 || p.side === 0) && Math.hypot(o.gx - p.tx, o.gy - p.ty) < p.splash) this.hitUnit(o, p.dmg * (o.isKing ? 0.6 : 1));
        if (p.side === 0) for (const b of this.bs) if (b.alive && this.rectDist({ gx: p.tx, gy: p.ty }, b) < p.splash) this.hitBuilding(b, p.dmg);
      } else if (p.targetB) { this.hitBuilding(p.targetB, p.dmg); }
      else if (p.target && p.target.alive && Math.hypot(p.target.gx - p.tx, p.target.gy - p.ty) < 1.2) this.hitUnit(p.target, p.dmg);
    }
    this.proj = this.proj.filter((p) => !p.done);
    this.updateHUD();
    this.checkEnd();
  }

  moveToward(u, tx, ty, dt, mult = 1) {
    const dx = tx - u.gx, dy = ty - u.gy, d = Math.hypot(dx, dy);
    if (d < 0.05) { u.moving = false; return; }
    let step = Math.min(d, u.speed * mult * dt);
    let nx = u.gx + dx / d * step, ny = u.gy + dy / d * step;
    // walls block the way: attack them
    if (!u.flying && u.side === 0) {
      const tx2 = Math.floor(nx), ty2 = Math.floor(ny);
      const w = tx2 >= 0 && ty2 >= 0 && tx2 < this.S && ty2 < this.S && this.wallAt[ty2 * this.S + tx2];
      if (w && w !== u.target) { u.wall = w; u.moving = false; return; }
    }
    // keep apart from friends
    for (const o of this.units) {
      if (o === u || !o.alive || o.flying) continue;
      const ox = nx - o.gx, oy = ny - o.gy;
      if (Math.abs(ox) > 0.4 || Math.abs(oy) > 0.4) continue;
      const od = Math.hypot(ox, oy) || 0.01;
      if (od < 0.32) { nx += ox / od * (0.32 - od) * 0.5; ny += oy / od * (0.32 - od) * 0.5; }
    }
    u.gx = nx; u.gy = ny; u.moving = true;
    const sx = dx - dy;
    if (Math.abs(sx) > 0.05) u.face = sx > 0 ? 1 : -1;
  }

  attack(u, tgUnit, tgB) {
    u.cdT = u.cd * rand(0.9, 1.1); u.atk = 1;
    const tx = tgUnit ? tgUnit.gx : tgB.x + tgB.w / 2, ty = tgUnit ? tgUnit.gy : tgB.y + tgB.h / 2;
    if (u.type === 'catapult') {
      this.proj.push({ kind: 'stone', x: u.gx, y: u.gy, z0: 20, tx: tx + rand(-0.3, 0.3), ty: ty + rand(-0.3, 0.3), t: 0, dur: 1.4, dmg: u.dmg, side: u.side, splash: u.splash });
    } else if (u.ranged) {
      const d = Math.hypot(tx - u.gx, ty - u.gy);
      this.proj.push({ kind: 'arrow', x: u.gx, y: u.gy, z0: 18, tx, ty, t: 0, dur: 0.2 + d / 14, dmg: u.dmg, side: u.side, target: tgUnit, targetB: tgB });
      if (Math.random() < 0.15) audio.arrow();
    } else {
      if (tgUnit) this.hitUnit(tgUnit, u.dmg * rand(0.85, 1.15)); else this.hitBuilding(tgB, u.dmg);
      if (Math.random() < 0.2) audio.sword();
    }
  }

  updateTroop(u, dt) {
    // fight guards that come close (and dragons if we can reach them)
    const canAir = u.air;
    const foe = this.nearestEnemyUnit(u, u.ranged ? u.range : 2.2, (o) => !o.flying || (canAir && (u.ranged || u.isCmd ? true : o.z < 45)));
    if (foe) {
      const d = Math.hypot(foe.gx - u.gx, foe.gy - u.gy);
      if (d <= u.range + (foe.flying ? 1.2 : 0.3)) { if (u.cdT <= 0) this.attack(u, foe, null); u.moving = false; u.face = foe.gx - foe.gy > u.gx - u.gy ? 1 : -1; return; }
      this.moveToward(u, foe.gx, foe.gy, dt);
      return;
    }
    if (u.wall && !u.wall.alive) u.wall = null;
    if (u.wall) { if (u.cdT <= 0) this.attack(u, null, u.wall); u.moving = false; return; }
    u.retarget -= dt;
    if (!u.target || !u.target.alive || u.retarget <= 0) { u.target = this.pickBuilding(u); u.retarget = 2; }
    const b = u.target;
    if (!b) { u.moving = false; return; }
    const d = this.rectDist(u, b);
    if (d <= u.range + 0.15) { if (u.cdT <= 0) this.attack(u, null, b); u.moving = false; return; }
    const tx = clamp(u.gx, b.x, b.x + b.w), ty = clamp(u.gy, b.y, b.y + b.h);
    this.moveToward(u, tx, ty, dt);
  }

  updateGuard(u, dt) {
    if (u.idle) {
      const near = this.nearestEnemyUnit(u, 7);
      if (!near && this.t < 25) { u.moving = false; return; }
      u.idle = false;
    }
    const foe = this.nearestEnemyUnit(u, 99);
    if (!foe) { this.moveToward(u, u.home[0], u.home[1], dt); return; }
    const d = Math.hypot(foe.gx - u.gx, foe.gy - u.gy);
    if (d <= u.range + 0.3) { if (u.cdT <= 0) this.attack(u, foe, null); u.moving = false; u.face = foe.gx - foe.gy > u.gx - u.gy ? 1 : -1; return; }
    this.moveToward(u, foe.gx, foe.gy, dt);
  }

  updateKing(dt) {
    const k = this.king;
    if (!k) return;
    k.cdT -= dt;
    if (k.swing) { k.swing += dt * 3.2; if (k.swing >= 1) k.swing = 0; }
    if (k.hp <= 0) return;
    let jx = this.joy.x, jy = this.joy.y;
    if (this.keys) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) jx = -1;
      if (this.keys.has('d') || this.keys.has('arrowright')) jx = 1;
      if (this.keys.has('w') || this.keys.has('arrowup')) jy = -1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) jy = 1;
    }
    if (Math.abs(jx) + Math.abs(jy) > 0.1) {
      // joystick is in screen directions; turn it into grid directions
      const gx = (jx / 32 + jy / 16) / 2, gy = (jy / 16 - jx / 32) / 2;
      const l = Math.hypot(gx, gy) || 1;
      k.gx += gx / l * k.speed * dt * Math.min(1, Math.hypot(jx, jy)); k.gy += gy / l * k.speed * dt * Math.min(1, Math.hypot(jx, jy));
      k.gx = clamp(k.gx, -2, this.S + 2); k.gy = clamp(k.gy, -2, this.S + 2);
      if (Math.abs(jx) > 0.15) k.face = jx > 0 ? 1 : -1;
      k.moving = true; k.manual = this.t;
    } else if (this.t - (k.manual || -10) > 1.5) {
      // fight on his own when you let go of the joystick
      const foe = this.nearestEnemyUnit(k, 6, (o) => !o.flying || o.z < 45);
      const b = foe ? null : this.pickBuilding(k);
      if (foe) { if (Math.hypot(foe.gx - k.gx, foe.gy - k.gy) < 1.2) { this.kingSwing(); k.moving = false; } else this.moveToward(k, foe.gx, foe.gy, dt); }
      else if (b) { if (this.rectDist(k, b) < 1.1) { this.kingSwing(); k.moving = false; } else this.moveToward(k, clamp(k.gx, b.x, b.x + b.w), clamp(k.gy, b.y, b.y + b.h), dt); }
      else k.moving = false;
    } else k.moving = false;
    if (this.attackHeld) this.kingSwing();
    if (this.t - (k.hurtT || -10) > 4) k.hp = Math.min(k.max, k.hp + k.max * 0.01 * dt);
  }

  // Fire dragons: circle the town, swoop on your army, breathe a cone of fire, land briefly.
  updateDragon(u, dt) {
    u.wing += dt;
    const zTo = (z, sp) => { u.z += clamp(z - u.z, -sp * dt, sp * dt); };
    const keep = this.bs[0];
    const kx = keep.x + 2, ky = keep.y + 2;
    if (u.idle) {
      u.ang += dt * 0.5;
      zTo(120, 60);
      u.gx = kx + Math.cos(u.ang) * 4.5; u.gy = ky + Math.sin(u.ang) * 4.5;
      if (this.nearestEnemyUnit(u, 9)) u.idle = false;
      return;
    }
    u.st -= dt;
    if (!u.tg || !u.tg.alive || u.tg.wounded || (u.tg.isKing && u.tg.hp <= 0)) {
      u.tg = this.king && this.king.hp > 0 && Math.random() < 0.45 ? this.king : this.nearestEnemyUnit(u, 99);
    }
    const tg = u.tg;
    if (!tg) { u.state = 'circle'; u.ang += dt * 0.5; zTo(120, 60); this.moveToward(u, kx + Math.cos(u.ang) * 4.5, ky + Math.sin(u.ang) * 4.5, dt); return; }
    if (u.state === 'circle' || u.state === 'fly') {
      u.state = 'fly';
      zTo(110, 80);
      const off = 2.2;
      const gx = tg.gx + (u.gx > tg.gx ? off : -off), gy = tg.gy;
      this.moveToward(u, gx, gy, dt);
      u.face = tg.gx - tg.gy > u.gx - u.gy ? 1 : -1;
      if (Math.hypot(u.gx - gx, u.gy - gy) < 0.4 || u.st <= 0) {
        u.state = 'breathe'; u.st = 1.6; u.tick = 0;
        u.aim = Math.atan2(tg.gy - u.gy, tg.gx - u.gx);
        audio.roar(); audio.fire();
      }
    } else if (u.state === 'breathe') {
      zTo(60, 120);
      u.tick -= dt;
      if (u.tick <= 0 && u.st < 1.4) {
        u.tick = 0.2;
        for (const o of this.units) {
          if (o.side !== 0 || !o.alive || o.wounded || (o.isKing && o.hp <= 0)) continue;
          const dx = o.gx - u.gx, dy = o.gy - u.gy, dd = Math.hypot(dx, dy);
          if (dd > u.range || dd < 0.05) continue;
          let da = Math.abs(Math.atan2(dy, dx) - u.aim); if (da > Math.PI) da = 2 * Math.PI - da;
          if (da < 0.55) this.hitUnit(o, o.isKing ? u.dmg * 2.4 : u.dmg);
        }
        // scorch buildings? no — dragons protect their town
      }
      if (u.st <= 0) { u.state = 'rest'; u.st = 1.3; }
    } else if (u.state === 'rest') {
      zTo(12, 140);
      if (u.st <= 0) { u.state = 'fly'; u.st = rand(3, 4.5); u.tg = null; }
    }
  }

  updateHUD() {
    if (!this.dom) return;
    const q = (s) => this.dom.querySelector(s);
    const tl = Math.max(0, Math.ceil(this.timeLeft));
    q('#rTime').textContent = `⏳ ${Math.floor(tl / 60)}:${String(tl % 60).padStart(2, '0')}`;
    q('#rPct').textContent = `🔥 ${this.pct()}%`;
    const st = this.stars();
    q('#rStars').textContent = '⭐'.repeat(st) + '☆'.repeat(3 - st);
    q('#rLoot').textContent = `🪙${this.lootGot.gold} 🍞${this.lootGot.food}`;
    if (this.king) q('#rKing').style.width = `${clamp(this.king.hp / this.king.max, 0, 1) * 100}%`;
  }

  checkEnd() {
    if (this.king && this.king.hp <= 0 && !this.kingFell) {
      this.kingFell = true;
      this.floatText(this.king.gx, this.king.gy, 'The King has fallen!', '#ff8080', 80);
      return this.finish();
    }
    if (this.pct() >= 100) return this.finish();
    if (this.timeLeft <= 0) return this.finish();
    if (this.started) {
      const anyLeft = UNIT_ORDER.some((u) => this.avail[u] > 0) || !this.kingUsed || this.heroes.some((h) => !h.used);
      const anyAlive = this.units.some((u) => u.side === 0 && u.alive && !u.wounded && !(u.isKing && u.hp <= 0));
      if (!anyAlive && !anyLeft) return this.finish();
    }
  }
  endRaid() { if (!this.over) this.finish(); }
  finish() {
    if (this.over) return;
    this.over = true;
    const stars = this.stars();
    if (stars > 0 && !this.kingFell) audio.fanfare(); else audio.defeat();
    const out = { townId: this.def.id, stars, pct: this.pct(), loot: { ...this.lootGot }, dead: { ...this.dead }, kingFell: !!this.kingFell, deployedAny: this.started };
    setTimeout(() => this.game.endRaid(out), 1300);
  }

  // ---------------------------------------------------------------- render
  render(ctx) {
    const { W, H, dpr } = this.game;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.theme.edge; ctx.fillRect(0, 0, W, H);
    this.cam.apply(ctx, W, H, dpr);
    ctx.drawImage(this.ground.c, this.ground.minX, this.ground.minY);
    // no-drop zone line
    const z = this.town.zone;
    const zp = [iso(z.x0, z.y0), iso(z.x1, z.y0), iso(z.x1, z.y1), iso(z.x0, z.y1)];
    ctx.save();
    ctx.setLineDash([10, 8]); ctx.lineDashOffset = -this.t * 20;
    poly(ctx, zp, this.zoneFlash ? `rgba(230,60,50,${0.35 * this.zoneFlash})` : (this.sel ? 'rgba(255,255,255,0.06)' : null), this.zoneFlash ? '#ff5a4a' : 'rgba(255,255,255,0.85)', 2.5);
    ctx.restore();
    // objects sorted by depth
    const objs = [];
    for (const b of this.bs) objs.push({ d: b.x + b.y + (b.w + b.h) / 2, b });
    for (const t of this.town.trees) objs.push({ d: t.x + t.y, t });
    for (const u of this.units) if (!(u.type === 'dragon' && u.z > 30)) objs.push({ d: u.gx + u.gy, u });
    objs.sort((a, b) => a.d - b.d);
    for (const o of objs) {
      if (o.b) this.drawBuilding(ctx, o.b);
      else if (o.t) { const [x, y] = iso(o.t.x, o.t.y); drawSprite(ctx, treeSprite(o.t.k, ((Math.floor(o.t.x * 3) % 3) + 3) % 3), x, y, o.t.s); }
      else this.drawUnit(ctx, o.u);
    }
    // projectiles
    for (const p of this.proj) {
      const k = clamp(p.t / p.dur, 0, 1);
      const gx = p.x + (p.tx - p.x) * k, gy = p.y + (p.ty - p.y) * k;
      const [x, y] = iso(gx, gy);
      const arc = p.kind === 'stone' ? Math.sin(k * Math.PI) * 140 : Math.sin(k * Math.PI) * 30;
      const zz = p.z0 * (1 - k) + arc;
      if (p.kind === 'stone') { ellipse(ctx, x, y, 6, 3, 'rgba(0,0,0,0.2)'); circle(ctx, x, y - zz, 5, '#8f8c88', OUTLINE, 1); }
      else { const [x2, y2] = iso(p.tx, p.ty); const a = Math.atan2(y2 - y, x2 - x); line(ctx, [x - Math.cos(a) * 8, y - zz - Math.sin(a) * 8], [x, y - zz], '#4a3a2a', 1.4); }
    }
    // flying dragons on top
    for (const u of this.units) if (u.type === 'dragon' && u.z > 30) this.drawUnit(ctx, u);
    // effects
    for (const f of this.fx) {
      const k = f.t / f.life;
      const [x, y] = iso(f.gx, f.gy);
      if (f.k === 'dust') circle(ctx, x, y - k * 20, 6 + k * 10, `rgba(200,180,140,${0.6 * (1 - k)})`);
      else if (f.k === 'boom') circle(ctx, x, y, 8 + k * 30, `rgba(200,170,120,${0.5 * (1 - k)})`);
      else if (f.k === 'drop') ellipse(ctx, x, y, 8 + k * 16, 4 + k * 8, null, `rgba(255,255,255,${1 - k})`, 2);
    }
    for (const tx of this.texts) {
      ctx.globalAlpha = clamp(1.4 - tx.t, 0, 1);
      ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(tx.text, tx.x, tx.y);
      ctx.fillStyle = tx.col; ctx.fillText(tx.text, tx.x, tx.y);
      ctx.globalAlpha = 1;
    }
  }

  drawBuilding(ctx, b) {
    const [x, y] = iso(b.x, b.y);
    if (!b.alive) { drawSprite(ctx, rubbleSprite(b.w, b.h), x, y); return; }
    const hurt = this.t - (b.hurtT || -10) < 0.1;
    if (hurt) { ctx.save(); ctx.globalAlpha = 0.75; }
    if (b.type === 'wall') drawSprite(ctx, wallSprite(b.mask, b.level), x, y);
    else if (b.type === 'cattower') drawSprite(ctx, catTowerSprite(b.level, this.def.color), x, y);
    else {
      const type = b.type === 'tower' ? 'watchtower' : b.type;
      drawSprite(ctx, buildingSprite({ id: b.id, type, x: 0, y: 0, level: b.level, dir: 'y' }, false), x, y);
    }
    if (hurt) ctx.restore();
    if (b.type === 'castle') { const p = iso(b.x + 2, b.y + 2); flag(ctx, p[0] + 1, p[1] - (56 + 5 * b.level + 48), this.def.color, this.t, 1.4); }
    if (b.hp < b.max && b.kind !== 'wall') {
      const c = iso(b.x + b.w / 2, b.y + b.h / 2);
      const top = c[1] - (b.type === 'castle' ? 150 : b.type === 'tower' ? 95 : 70);
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(c[0] - 22, top, 44, 6);
      ctx.fillStyle = b.kind === 'def' || b.kind === 'keep' ? '#ff7a4a' : '#7ad04a'; ctx.fillRect(c[0] - 22, top, 44 * clamp(b.hp / b.max, 0, 1), 6);
    }
  }

  drawUnit(ctx, u) {
    const [x, y] = iso(u.gx, u.gy);
    const col = u.side === 0 ? PLAYER_COLOR : this.def.color;
    if (u.type === 'dragon') {
      ellipse(ctx, x, y + 2, 44 - u.z * 0.1, 10, `rgba(0,0,0,${Math.max(0.08, 0.3 - u.z * 0.0015)})`);
      if (!u.alive) {
        ctx.save(); ctx.globalAlpha = 1 - Math.max(0, u.fall - 0.5) * 2;
        drawDragon(ctx, x, y - 16 - u.z, { t: 0, face: u.face, dead: true, scale: 0.78 });
        ctx.restore(); return;
      }
      const hurt = this.t - (u.hurtT || -10) < 0.12;
      drawDragon(ctx, x, y - 16 - u.z, { t: this.t + u.seed, face: u.face, breathing: u.state === 'breathe', hurt, flap: u.state === 'rest' ? 0.2 : 1, scale: 0.78 });
      if (u.state === 'breathe') {
        const mo = dragonMouth(u.face, 0.78);
        const [ax, ay] = iso(u.gx + Math.cos(u.aim) * 3, u.gy + Math.sin(u.aim) * 3);
        const ang = Math.atan2(ay - (y - 16 - u.z + mo[1]), ax - (x + mo[0]));
        drawFlames(ctx, x + mo[0], y - 16 - u.z + mo[1], ang, 130, this.t, clamp((1.6 - u.st) * 2, 0, 1));
      }
      const bw = 60, top = y - u.z - 70;
      ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fillRect(x - bw / 2, top, bw, 6);
      ctx.fillStyle = '#ff6a1a'; ctx.fillRect(x - bw / 2, top, bw * clamp(u.hp / u.max, 0, 1), 6);
      return;
    }
    if (u.isKing) {
      if (u.hp <= 0) { ctx.save(); ctx.translate(x, y); ctx.rotate(-1.3); drawKing(ctx, 0, 0, { t: 0 }); ctx.restore(); return; }
      ellipse(ctx, x, y + 1, 14, 6, 'rgba(255,216,74,0.35)', '#ffd84a', 1.5);
      drawKing(ctx, x, y, { t: this.t, moving: u.moving, face: u.face, swing: u.swing });
      return;
    }
    if (u.isCmd) {
      drawCommander(ctx, x, y, u.cape, { t: this.t + u.seed, moving: u.moving, face: u.face, attack: u.atk, wounded: u.wounded });
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x - 14, y - 44, 28, 4);
      ctx.fillStyle = '#ffd84a'; ctx.fillRect(x - 14, y - 44, 28 * clamp(u.hp / u.max, 0, 1), 4);
      return;
    }
    if (!u.alive) {
      ctx.save(); ctx.globalAlpha = 1 - u.fall * 0.7; ctx.translate(x, y); ctx.rotate(u.fall * 1.3 * (u.side ? 1 : -1));
      drawSoldier(ctx, 0, 0, u.type, col, { t: 0, face: u.face, scale: 0.9 });
      ctx.restore(); return;
    }
    drawSoldier(ctx, x, y, u.type, col, { t: this.t, moving: u.moving, face: u.face, attack: u.atk, seed: u.seed, scale: 0.9 });
  }
}
