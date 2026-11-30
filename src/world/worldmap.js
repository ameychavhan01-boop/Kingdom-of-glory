// The world map scene: a painted realm with forests, rivers, mountains, roads, kingdoms and marching armies.
import { G } from '../core/state.js';
import { WORLD_W, WORLD_H, RIVALS, HOME_POS, PLAYER_COLOR } from '../core/config.js';
import { Camera } from '../core/input.js';
import { mulberry32, fbm, dist, clamp, rand, lerp } from '../core/util.js';
import { circle, ellipse, line, poly, drawSprite, flag, OUTLINE } from '../art/draw.js';
import { treeSprite } from '../art/nature.js';
import { buildingSprite } from '../art/buildings.js';
import { drawSoldier, drawCommander } from '../art/people.js';
import { ROADS, EXTRA_ROADS, cmdDef, rivalDef, kingdom, troopsTotal, isHome, troopIcons } from './worldsim.js';
import { audio } from '../core/audio.js';

const RIVERS = [
  [[1680, -20], [1580, 240], [1460, 500], [1520, 760], [1430, 990], [1520, 1240], [1720, 1440], [1880, 1640]],
  [[-20, 1180], [240, 1120], [520, 1200], [800, 1270], [1060, 1320], [1310, 1400], [1560, 1520], [1700, 1640]],
];
const SEA = [[1560, 1650], [1700, 1520], [1900, 1420], [2100, 1300], [2280, 1180], [2420, 1100], [2420, 1650]];

function sampleLine(pts, step = 12) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 0; k < n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function distToLine(px, py, pts) {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    best = Math.min(best, Math.hypot(px - ax - dx * t, py - ay - dy * t));
  }
  return best;
}
function smoothStroke(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
    ctx.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
  }
  ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
}
function inSea(x, y) {
  let inside = false;
  for (let i = 0, j = SEA.length - 1; i < SEA.length; j = i++) {
    const [xi, yi] = SEA[i], [xj, yj] = SEA[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export class WorldScene {
  constructor(game) {
    this.game = game;
    this.cam = new Camera(HOME_POS.x, HOME_POS.y - 180, 0.85);
    this.cam.bounds = { x0: 0, y0: 0, x1: WORLD_W, y1: WORLD_H };
    this.cam.min = 0.3; this.cam.max = 1.8;
    this.cam.view = () => ({ W: this.game.W, H: this.game.H });
    this.t = 0;
    this.base = null;
    this.selected = null;     // commander id
    this.drawing = null;      // path being drawn
    this.marker = null;
    this.clash = null;        // battle animation on the map
    this.walkers = [];
    this.ships = [{ x: 2150, y: 1450, a: 0 }];
  }
  init() {
    if (!this.base) this.renderBase();
    this.fitMin();
  }
  fitMin() {
    const { W, H } = this.game;
    this.cam.min = Math.max(W / WORLD_W, H / WORLD_H) * 0.98;
    this.cam.zoom = Math.max(this.cam.zoom, this.cam.min);
    this.cam.clamp();
  }

  renderBase() {
    const S = 1;
    const c = document.createElement('canvas');
    c.width = WORLD_W * S; c.height = WORLD_H * S;
    const ctx = c.getContext('2d');
    ctx.scale(S, S);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // land
    const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    g.addColorStop(0, '#8fbf62'); g.addColorStop(1, '#9fcc6c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    const rng = mulberry32(31);
    for (let i = 0; i < 900; i++) {
      const x = rng() * WORLD_W, y = rng() * WORLD_H, n = fbm(x / 300, y / 300, 2);
      ellipse(ctx, x, y, 40 + rng() * 90, 25 + rng() * 50, n > 0.5 ? 'rgba(255,255,200,0.05)' : 'rgba(40,90,30,0.06)');
    }
    // meadows of flowers
    for (let i = 0; i < 2500; i++) {
      const x = rng() * WORLD_W, y = rng() * WORLD_H;
      circle(ctx, x, y, 1.2, ['#f6d743', '#ffffff', '#ff8fb1'][i % 3]);
    }
    // sea
    ctx.beginPath(); smoothStroke(ctx, SEA); ctx.closePath();
    const sg = ctx.createLinearGradient(1600, 1100, 2400, 1650);
    sg.addColorStop(0, '#5fb3e6'); sg.addColorStop(1, '#2a6fb0');
    ctx.fillStyle = sg; ctx.fill();
    ctx.strokeStyle = '#e8d9a6'; ctx.lineWidth = 16; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 3; ctx.stroke();
    for (let i = 0; i < 80; i++) {
      const x = 1700 + rng() * 700, y = 1150 + rng() * 500;
      if (!inSea(x, y)) continue;
      ctx.beginPath(); ctx.arc(x, y, 8, Math.PI * 1.1, Math.PI * 1.9); ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    // rivers
    for (const r of RIVERS) {
      smoothStroke(ctx, r); ctx.strokeStyle = '#d8c891'; ctx.lineWidth = 30; ctx.stroke();
      smoothStroke(ctx, r); ctx.strokeStyle = '#3f8fd0'; ctx.lineWidth = 22; ctx.stroke();
      smoothStroke(ctx, r); ctx.strokeStyle = '#6fbbea'; ctx.lineWidth = 10; ctx.stroke();
    }
    // lakes
    for (const [x, y, rx, ry] of [[640, 980, 70, 40], [1900, 600, 60, 35]]) {
      ellipse(ctx, x, y, rx + 6, ry + 6, '#d8c891'); ellipse(ctx, x, y, rx, ry, '#4f9fd8'); ellipse(ctx, x - 10, y - 6, rx * 0.6, ry * 0.5, 'rgba(255,255,255,0.15)');
    }
    // mountains in the north and east
    const mts = [];
    for (let x = 60; x < WORLD_W; x += 55) { const y = 40 + rng() * 120; if (Math.abs(x - 1180) < 140 && y > 120) continue; mts.push([x, y, 50 + rng() * 40]); }
    for (let i = 0; i < 14; i++) mts.push([2150 + rng() * 230, 200 + rng() * 650, 40 + rng() * 30]);
    for (let i = 0; i < 10; i++) mts.push([20 + rng() * 200, 250 + rng() * 350, 40 + rng() * 30]);
    mts.sort((a, b) => a[1] - b[1]);
    for (const [x, y, h] of mts) {
      const w = h * 0.9;
      poly(ctx, [[x - w, y + h * 0.4], [x, y - h * 0.6], [x + w, y + h * 0.4]], '#8f8a80', 'rgba(50,40,30,0.7)', 1.2);
      poly(ctx, [[x, y - h * 0.6], [x + w, y + h * 0.4], [x + w * 0.15, y + h * 0.4]], '#6f6a62', null);
      poly(ctx, [[x - w * 0.32, y - h * 0.18], [x, y - h * 0.6], [x + w * 0.3, y - h * 0.2], [x + w * 0.1, y - h * 0.12], [x - w * 0.05, y - h * 0.22]], '#f4f6f8', 'rgba(80,80,90,0.5)', 0.8);
    }
    // hills
    for (let i = 0; i < 60; i++) {
      const x = rng() * WORLD_W, y = 250 + rng() * (WORLD_H - 300);
      if (inSea(x, y) || this.nearRoadOrRiver(x, y, 40)) continue;
      ctx.beginPath(); ctx.ellipse(x, y, 40, 22, 0, Math.PI, 0); ctx.closePath();
      const hg = ctx.createLinearGradient(x - 40, y - 22, x + 40, y);
      hg.addColorStop(0, '#a8d070'); hg.addColorStop(1, '#6f9f48');
      ctx.fillStyle = hg; ctx.fill(); ctx.strokeStyle = 'rgba(50,80,30,0.4)'; ctx.stroke();
    }
    // farm fields around kingdoms
    const centres = [[HOME_POS.x, HOME_POS.y]].concat(RIVALS.map((r) => [r.x, r.y]));
    for (const [cx, cy] of centres) {
      for (let i = 0; i < 26; i++) {
        const a = rng() * Math.PI * 2, r = 90 + rng() * 120;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.75;
        if (inSea(x, y) || this.nearRoadOrRiver(x, y, 24)) continue;
        ctx.save(); ctx.translate(x, y); ctx.rotate((rng() - 0.5) * 0.6);
        const fc = ['#e6c35a', '#d4b04a', '#a8c860', '#c9a85a', '#8fb850'][Math.floor(rng() * 5)];
        ctx.fillStyle = fc; ctx.fillRect(-22, -12, 44, 24);
        ctx.strokeStyle = 'rgba(90,70,40,0.5)'; ctx.lineWidth = 1; ctx.strokeRect(-22, -12, 44, 24);
        for (let k = -18; k < 22; k += 6) line(ctx, [k, -12], [k, 12], 'rgba(90,70,40,0.25)', 1);
        ctx.restore();
      }
    }
    // roads
    const allRoads = Object.values(ROADS).concat(EXTRA_ROADS);
    for (const r of allRoads) { smoothStroke(ctx, r); ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 12; ctx.stroke(); }
    for (const r of allRoads) { smoothStroke(ctx, r); ctx.strokeStyle = '#d8b882'; ctx.lineWidth = 8; ctx.stroke(); }
    // bridges where roads cross rivers
    for (const r of allRoads) for (const [x, y] of sampleLine(r, 6)) {
      for (const rv of RIVERS) if (distToLine(x, y, rv) < 3) {
        ctx.save(); ctx.translate(x, y);
        ctx.fillStyle = '#9a6a3c'; ctx.fillRect(-14, -9, 28, 18);
        ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2; ctx.strokeRect(-14, -9, 28, 18);
        for (let k = -12; k < 14; k += 4) line(ctx, [k, -9], [k, 9], 'rgba(60,35,15,0.6)', 1);
        ctx.restore();
      }
    }
    // forests
    const kinds = ['oak', 'pine', 'oak', 'birch', 'pine'];
    const trees = [];
    for (let i = 0; i < 5200; i++) {
      const x = rng() * WORLD_W, y = 150 + rng() * (WORLD_H - 150);
      const n = fbm(x / 260, y / 260, 11);
      if (n < 0.55 && rng() > 0.04) continue;
      if (inSea(x, y) || this.nearRoadOrRiver(x, y, 22)) continue;
      if (centres.some(([cx, cy]) => dist(x, y, cx, cy) < 150)) continue;
      if (dist(x, y, 640, 980) < 90 || dist(x, y, 1900, 600) < 80) continue;
      trees.push([x, y, kinds[Math.floor(rng() * kinds.length)], Math.floor(rng() * 3), 0.32 + rng() * 0.12]);
    }
    trees.sort((a, b) => a[1] - b[1]);
    for (const [x, y, k, v, s] of trees) drawSprite(ctx, treeSprite(k, v), x, y, s);
    // villages (cottages)
    this.villages = [];
    for (const [cx, cy] of centres) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.6, r = 115;
        const vx = cx + Math.cos(a) * r, vy = cy + Math.sin(a) * r * 0.7 + 30;
        if (inSea(vx, vy)) continue;
        this.villages.push([vx, vy]);
        for (let h = 0; h < 4; h++) {
          const hx = vx + (h % 2) * 26 - 13, hy = vy + Math.floor(h / 2) * 16 - 8;
          drawSprite(ctx, buildingSprite({ id: h + i, type: 'cottage', x: 0, y: 0, level: 1 + ((h + i) % 3) }, false, 1), hx, hy - 20, 0.28);
        }
      }
    }
    // little peasants walking from villages to fields
    this.walkers = [];
    for (const [vx, vy] of this.villages) for (let i = 0; i < 4; i++) {
      const a = rng() * Math.PI * 2;
      this.walkers.push({ ax: vx, ay: vy + 6, bx: vx + Math.cos(a) * 70, by: vy + Math.sin(a) * 50, ph: rng() * 10, sp: 0.15 + rng() * 0.1, c: ['#9a7b3a', '#4f7a3a', '#a0402f', '#3d6f8f'][i] });
    }
    // parchment vignette
    const vg = ctx.createRadialGradient(WORLD_W / 2, WORLD_H / 2, WORLD_H * 0.5, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(70,45,20,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    this.base = c;
  }
  nearRoadOrRiver(x, y, d) {
    for (const r of Object.values(ROADS).concat(EXTRA_ROADS)) if (distToLine(x, y, r) < d) return true;
    for (const r of RIVERS) if (distToLine(x, y, r) < d + 8) return true;
    return false;
  }

  // ------------------------------------------------------------ input
  toWorld(sx, sy) { return this.cam.toWorld(sx, sy, this.game.W, this.game.H); }
  onPan(dx, dy) { this.cam.pan(dx, dy); }
  onPinch(f, cx, cy) { this.cam.zoomAt(f, cx, cy, this.game.W, this.game.H); }
  commanderAt(wx, wy) {
    let best = null, bd = 34 / Math.min(1, this.cam.zoom);
    for (const c of G.s.commanders) {
      if (!c.unlocked) continue;
      const [x, y] = this.tokenPos(c);
      const d = dist(wx, wy, x, y - 14);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  onDragStart(sx, sy) {
    const [wx, wy] = this.toWorld(sx, sy);
    const c = this.commanderAt(wx, wy);
    if (!c) return false;
    this.selected = c.id;
    this.drawing = { id: c.id, pts: [[c.x, c.y]] };
    G.hooks.worldSelect && G.hooks.worldSelect(c.id);
    return true;
  }
  onDrag(sx, sy) {
    if (!this.drawing) return;
    const [wx, wy] = this.toWorld(sx, sy);
    const last = this.drawing.pts[this.drawing.pts.length - 1];
    if (dist(last[0], last[1], wx, wy) > 14) this.drawing.pts.push([clamp(wx, 10, WORLD_W - 10), clamp(wy, 10, WORLD_H - 10)]);
    // auto-scroll near edges
    const { W, H } = this.game;
    const m = 50;
    if (sx < m) this.cam.pan(8, 0); if (sx > W - m) this.cam.pan(-8, 0);
    if (sy < m) this.cam.pan(0, 8); if (sy > H - m) this.cam.pan(0, -8);
  }
  onDragEnd() {
    if (!this.drawing) return;
    const c = G.s.commanders.find((x) => x.id === this.drawing.id);
    if (c && this.drawing.pts.length > 1) {
      c.path = this.drawing.pts.slice(1);
      const end = c.path[c.path.length - 1];
      this.marker = { x: end[0], y: end[1], t: 0 };
      audio.horn();
      G.hooks.toast && G.hooks.toast(`${cmdDef(c.id).name} marches along your path!`, '🚩');
    }
    this.drawing = null;
  }
  onDragCancel() { this.drawing = null; }
  onTap(sx, sy) {
    const [wx, wy] = this.toWorld(sx, sy);
    const c = this.commanderAt(wx, wy);
    if (c) {
      audio.click();
      this.selected = this.selected === c.id ? null : c.id;
      G.hooks.worldSelect && G.hooks.worldSelect(this.selected);
      return;
    }
    // enemy army?
    for (const e of G.s.world.enemies) if (dist(wx, wy, e.x, e.y - 10) < 34 / Math.min(1, this.cam.zoom)) { if (this.selected) { this.order(e.x, e.y); return; } G.hooks.worldInfo && G.hooks.worldInfo({ kind: 'enemy', id: e.id }); return; }
    for (const cp of G.s.world.camps) if (dist(wx, wy, cp.x, cp.y) < 36) {
      if (this.selected) { this.order(wx, wy); return; }
      G.hooks.worldInfo && G.hooks.worldInfo({ kind: 'camp', id: cp.id }); return;
    }
    if (this.selected) { this.order(wx, wy); return; }
    for (const r of RIVALS) if (dist(wx, wy, r.x, r.y - 20) < 70) { G.hooks.worldInfo && G.hooks.worldInfo({ kind: 'kingdom', id: r.id }); return; }
    if (dist(wx, wy, HOME_POS.x, HOME_POS.y - 20) < 70) { G.hooks.worldInfo && G.hooks.worldInfo({ kind: 'home' }); return; }
  }
  order(wx, wy) {
    if (this.selected === 'all') {
      const list = G.s.commanders.filter((x) => x.unlocked && troopsTotal(x.troops));
      list.forEach((c, i) => { c.path = [[clamp(wx + (i % 3 - 1) * 18, 10, WORLD_W - 10), clamp(wy + Math.floor(i / 3) * 16, 10, WORLD_H - 10)]]; });
      this.marker = { x: wx, y: wy, t: 0 };
      audio.horn();
      G.hooks.toast && G.hooks.toast(`The whole army marches out! (${list.length} commanders)`, '🚩');
      return;
    }
    const c = G.s.commanders.find((x) => x.id === this.selected);
    if (!c) return;
    if (!troopsTotal(c.troops)) { G.hooks.toast(`${cmdDef(c.id).name} has no soldiers. Recruit some first!`, '⚠️'); return; }
    c.path = [[clamp(wx, 10, WORLD_W - 10), clamp(wy, 10, WORLD_H - 10)]];
    this.marker = { x: wx, y: wy, t: 0 };
    audio.horn();
    G.hooks.toast && G.hooks.toast(`${cmdDef(c.id).name} marches out!`, '🚩');
  }
  focus(x, y) { this.cam.x = x; this.cam.y = y; this.cam.clamp(); }

  tokenPos(c) {
    if (isHome(c)) {
      const list = G.s.commanders.filter((x) => x.unlocked && isHome(x));
      const i = list.indexOf(c), n = list.length;
      return [HOME_POS.x + (i - (n - 1) / 2) * 52, HOME_POS.y + 150 + (i % 2) * 8];
    }
    return [c.x, c.y];
  }

  // ------------------------------------------------------------ update/render
  update(dt) {
    this.t += dt;
    if (this.marker) { this.marker.t += dt; if (this.marker.t > 3) this.marker = null; }
    if (this.clash) this.clash.t += dt;
    for (const s of this.ships) { s.a += dt * 0.05; s.x = 2120 + Math.cos(s.a) * 160; s.y = 1430 + Math.sin(s.a) * 80; }
  }

  render(ctx) {
    const { W, H, dpr } = this.game;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#3b2a1a'; ctx.fillRect(0, 0, W, H);
    this.cam.apply(ctx, W, H, dpr);
    ctx.drawImage(this.base, 0, 0, WORLD_W, WORLD_H);
    const t = this.t;
    // territories
    const owners = [{ x: HOME_POS.x, y: HOME_POS.y, col: PLAYER_COLOR }].concat(RIVALS.map((r) => ({ x: r.x, y: r.y, col: kingdom(r.id).annexed ? PLAYER_COLOR : r.color })));
    for (const o of owners) {
      const g = ctx.createRadialGradient(o.x, o.y, 120, o.x, o.y, 330);
      g.addColorStop(0, hexA(o.col, 0.12)); g.addColorStop(0.85, hexA(o.col, 0.1)); g.addColorStop(1, hexA(o.col, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(o.x, o.y, 330, 0, Math.PI * 2); ctx.fill();
      ctx.setLineDash([14, 10]); ctx.strokeStyle = hexA(o.col, 0.55); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(o.x, o.y, 300, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    // ships
    for (const s of this.ships) {
      ctx.save(); ctx.translate(s.x, s.y + Math.sin(t * 2) * 1.5);
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.quadraticCurveTo(0, 10, 18, 0); ctx.closePath(); ctx.fillStyle = '#7a5530'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
      line(ctx, [0, 0], [0, -26], '#5a3a22', 2);
      poly(ctx, [[1, -25], [14, -12], [1, -6]], '#f6efe0', OUTLINE, 0.8);
      ctx.restore();
    }
    // peasants working
    for (const w of this.walkers) {
      const k = (Math.sin(t * w.sp + w.ph) + 1) / 2;
      const x = lerp(w.ax, w.bx, k), y = lerp(w.ay, w.by, k);
      circle(ctx, x, y - 3, 2.2, '#f0c8a0'); ctx.fillStyle = w.c; ctx.fillRect(x - 2, y - 1, 4, 5);
    }
    // castles
    const z = this.cam.zoom;
    const castle = (x, y, col, lvl, name, king, annexed) => {
      const s = 0.62;
      drawSprite(ctx, buildingSprite({ id: 1, type: 'castle', x: 0, y: 0, level: lvl }, false, 1), x, y - 64 * s, s);
      flag(ctx, x + 1, y - (56 + 5 * lvl + 48) * s, col, t, 1.6);
      label(ctx, x, y + 58, name, col, 20, z);
      if (king) label(ctx, x, y + 58 + lsz(15, z) + 4, king, '#3a2a1a', 15, z);
      if (annexed) label(ctx, x, y + 58 + lsz(15, z) * 2 + 8, '👑 Now part of your realm', PLAYER_COLOR, 14, z);
    };
    castle(HOME_POS.x, HOME_POS.y, PLAYER_COLOR, Math.min(10, G.s.castleLevel + 1), 'Kingdom of Glory', 'Your castle', false);
    for (const r of RIVALS) {
      const k = kingdom(r.id);
      castle(r.x, r.y, k.annexed ? PLAYER_COLOR : r.color, 4, r.name, k.annexed ? null : r.king, k.annexed);
      if (!k.annexed && k.truceUntil > G.s.world.gameTime) label(ctx, r.x, r.y + 58 + lsz(15, z) * 2 + 8, '🕊️ Truce', '#3a6a3a', 14, z);
    }
    // bandit camps
    for (const cp of G.s.world.camps) this.drawCamp(ctx, cp);
    // enemy armies with routes
    for (const e of G.s.world.enemies) {
      const col = e.owner === 'bandits' ? '#6b5a3a' : rivalDef(e.owner).color;
      if (!e.retreating) {
        const pts = [[e.x, e.y]].concat(e.path.slice(e.pi));
        ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 30;
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.strokeStyle = hexA(col, 0.9); ctx.lineWidth = 4; ctx.stroke();
        ctx.setLineDash([]);
        const [ex, ey] = pts[pts.length - 1], [px, py] = pts[Math.max(0, pts.length - 2)];
        arrowHead(ctx, px, py, ex, ey, col);
      }
      this.drawArmy(ctx, e.x, e.y, col, e.troops, e.owner === 'bandits', false, e.retreating ? 'retreating' : `${e.name} • ${troopIcons(e.troops)}`);
    }
    // my commanders
    for (const c of G.s.commanders) {
      if (!c.unlocked) continue;
      const [x, y] = this.tokenPos(c);
      const d = cmdDef(c.id);
      if (c.path.length) {
        ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 30;
        ctx.beginPath(); ctx.moveTo(c.x, c.y); c.path.forEach(([px, py]) => ctx.lineTo(px, py));
        ctx.strokeStyle = 'rgba(47,111,209,0.9)'; ctx.lineWidth = 3.5; ctx.stroke(); ctx.setLineDash([]);
        const end = c.path[c.path.length - 1];
        flag(ctx, end[0], end[1], PLAYER_COLOR, t, 1);
      }
      if (this.selected === c.id || (this.selected === 'all' && troopsTotal(c.troops))) {
        const r = 30 + Math.sin(t * 5) * 3;
        ellipse(ctx, x, y, r, r * 0.5, 'rgba(255,216,74,0.25)', '#ffd84a', 3);
      }
      const home = isHome(c);
      this.drawArmy(ctx, x, y, PLAYER_COLOR, c.troops, false, true, home && this.selected !== c.id ? '' : `${d.name.split(' ').slice(-1)[0]} • ${troopsTotal(c.troops)}`, d.look.cape, c.path.length > 0, home);
    }
    const homeC = G.s.commanders.filter((c) => c.unlocked && isHome(c));
    if (homeC.length) label(ctx, HOME_POS.x, HOME_POS.y + 196, `🛡️ ${homeC.length} commander${homeC.length > 1 ? 's' : ''} at home • ${homeC.reduce((a, c) => a + troopsTotal(c.troops), 0)} soldiers`, '#1d3f7a', 14, z);
    // path being drawn
    if (this.drawing) {
      ctx.beginPath(); this.drawing.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = 'rgba(255,216,74,0.95)'; ctx.lineWidth = 6; ctx.stroke();
    }
    if (this.marker) {
      const k = 1 - this.marker.t / 3;
      ellipse(ctx, this.marker.x, this.marker.y, 20 + this.marker.t * 20, 10 + this.marker.t * 10, null, `rgba(255,216,74,${k})`, 3);
    }
    // battle clash
    if (this.clash) {
      const { x, y } = this.clash;
      for (let i = 0; i < 6; i++) {
        const a = t * 3 + i;
        circle(ctx, x + Math.cos(a) * 26, y + Math.sin(a * 1.3) * 12, 10 + Math.sin(t * 9 + i) * 4, 'rgba(210,180,130,0.55)');
      }
      ctx.save(); ctx.translate(x, y - 30); ctx.rotate(Math.sin(t * 12) * 0.3);
      ctx.font = 'bold 36px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('⚔️', 0, 12);
      ctx.restore();
    }
  }

  drawCamp(ctx, cp) {
    const t = this.t;
    for (const [dx, dy, col] of [[-22, -6, '#8a6a44'], [18, -10, '#7a5a3a'], [0, 12, '#9a7a54']]) {
      poly(ctx, [[cp.x + dx - 16, cp.y + dy + 8], [cp.x + dx, cp.y + dy - 18], [cp.x + dx + 16, cp.y + dy + 8]], col, OUTLINE, 1);
      poly(ctx, [[cp.x + dx - 3, cp.y + dy + 8], [cp.x + dx, cp.y + dy - 4], [cp.x + dx + 3, cp.y + dy + 8]], '#2a1a10', null);
    }
    for (let i = 0; i < 3; i++) ellipse(ctx, cp.x + (i - 1) * 3, cp.y - 6 - Math.abs(Math.sin(t * 9 + i)) * 4, 3, 6, `rgba(255,${130 + i * 40},40,0.9)`);
    label(ctx, cp.x, cp.y + 36, `🏴 Bandit camp • ${troopsTotal(cp.troops)}`, '#4a3a2a', 14, this.cam.zoom);
  }

  drawArmy(ctx, x, y, col, troops, bandit, mine, text, cape, moving, compact) {
    const t = this.t;
    const n = compact ? 1 : Math.min(5, Math.max(1, Math.ceil(troopsTotal(troops) / 15)));
    const types = [];
    if (troops.knight) types.push('knight');
    if (troops.sword) types.push(bandit ? 'bandit' : 'sword');
    if (troops.archer) types.push('archer');
    if (troops.catapult) types.push('catapult');
    if (!types.length) types.push('sword');
    const spots = [[-14, -4], [12, -6], [0, 6], [-24, 8], [22, 6]];
    for (let i = 0; i < n; i++) {
      const [dx, dy] = spots[i];
      drawSoldier(ctx, x + dx, y + dy, types[i % types.length], col, { t, moving: moving || !mine, seed: i * 2, face: mine ? 1 : -1, scale: 1.1 });
    }
    if (mine && cape) drawCommander(ctx, x, y - 4, cape, { t, moving, face: 1 });
    // banner
    line(ctx, [x + 16, y - 6], [x + 16, y - 52], '#4a3a2a', 2);
    poly(ctx, [[x + 16, y - 52], [x + 38, y - 47], [x + 16, y - 40]], col, OUTLINE, 1);
    if (text) label(ctx, x, y + 26, text, mine ? '#1d3f7a' : '#6a1d1d', 14, this.cam.zoom);
  }
}

const lsz = (size, zoom = 1) => size * Math.min(2.2, Math.max(1, 0.55 + 0.45 / Math.max(0.2, zoom)));
function label(ctx, x, y, text, col, size = 18, zoom = 1) {
  ctx.font = `bold ${Math.round(lsz(size, zoom))}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = 'center';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,248,225,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = col; ctx.fillText(text, x, y);
}
function arrowHead(ctx, ax, ay, bx, by, col) {
  const a = Math.atan2(by - ay, bx - ax);
  poly(ctx, [[bx + Math.cos(a) * 10, by + Math.sin(a) * 10], [bx + Math.cos(a + 2.5) * 14, by + Math.sin(a + 2.5) * 14], [bx + Math.cos(a - 2.5) * 14, by + Math.sin(a - 2.5) * 14]], col, OUTLINE, 1);
}
function hexA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
export { rand };
