// Every village building, painted in code in an isometric, polished style.
import { shade } from '../core/util.js';
import { BUILDINGS } from '../core/config.js';
import {
  makeSprite, P, poly, polyV, line, circle, ellipse, box, gable, faceL, faceR, quad, windowOn, doorOn,
  tower, footShadow, OUTLINE, flag,
} from './draw.js';

const cache = new Map();
const MAXH = { castle: 190, windmill: 120, chapel: 110, watchtower: 90, tavern: 90, barracks: 80, cottage: 90 };

export function buildingSprite(b, lit = false, ss) {
  const def = BUILDINGS[b.type];
  const [w, h] = def.size;
  const variant = (b.v !== undefined ? b.v : b.id) % 2;
  const key = `${b.type}|${b.level}|${variant}|${b.dir || ''}|${lit ? 1 : 0}|${ss || ''}`;
  let s = cache.get(key);
  if (s) return s;
  const m = b.type === 'fishery' || b.type === 'watermill' ? 80 : 26;
  const maxH = (MAXH[b.type] || 70) + b.level * 6;
  const W = (w + h) * 32 + m * 2, H = (w + h) * 16 + maxH + m * 2;
  s = makeSprite(W, H, h * 32 + m, maxH + m, (ctx) => {
    const fn = PAINT[b.type];
    if (fn) fn(ctx, b.level, variant, lit, b);
  }, ss);
  cache.set(key, s);
  return s;
}
export function clearBuildingCache() { cache.clear(); }

// Anchor points (local grid coords + z) for animated parts
export function anchors(b) {
  const L = b.level;
  switch (b.type) {
    case 'cottage': {
      const z = L >= 2 ? 5 : 0, wh = L >= 3 ? 34 : 24;
      return L >= 2 ? { smoke: [1.27, 0.57, z + wh + 26] } : { smoke: [1.0, 1.0, z + wh + 22] };
    }
    case 'castle': return { flag: [2, 2, 56 + L * 5 + 50], flags2: [[0.35, 0.35, 26 + L * 2 + 16 + 38], [3.65, 3.65, 26 + L * 2 + 16 + 38]] };
    case 'windmill': return { hub: [1, 1, 64] };
    case 'watermill': return { wheel: b.dir === 'x' ? [2.15, 0.9, 12] : [0.9, 2.15, 12] };
    case 'forge': return { sparks: [1.55, 1.65, 9], smoke: [0.45, 0.45, 50] };
    case 'bakery': return { smoke: [0.5, 0.5, 52] };
    case 'tavern': return { smoke: [1.4, 0.4, 62] };
    case 'market': return { center: [2, 2, 0] };
    default: return {};
  }
}

// ---------------------------------------------------------------- painters
const STONE = '#aaa69c';

function cottage(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  let z = 0;
  if (L >= 2) { box(ctx, 0.12, 0.12, 0, 1.76, 1.76, 5, '#8f8b84', { tex: 'stone' }); z = 5; }
  const wallH = L >= 3 ? 34 : 24;
  const wallCol = L === 1 ? '#b97f48' : '#efe1c0';
  box(ctx, 0.2, 0.2, z, 1.6, 1.6, wallH, wallCol, { tex: L === 1 ? 'logs' : 'timber' });
  const Lf = faceL(0.2, 0.2, z, 1.6, 1.6), Rf = faceR(0.2, 0.2, z, 1.6, 1.6);
  doorOn(ctx, Lf, 0.22, 0.58, 15, v ? '#6b4226' : '#7a4a2a');
  windowOn(ctx, Lf, 1.0, 1.3, 8, 15, lit);
  windowOn(ctx, Rf, 0.55, 0.95, 8, 15, lit);
  if (L >= 3) {
    windowOn(ctx, Lf, 0.35, 0.65, 22, 29, lit);
    windowOn(ctx, Rf, 0.5, 0.9, 22, 29, lit);
    // flower box
    quad(ctx, Lf, 0.95, 1.35, 6, 8, '#6b4226', OUTLINE, 0.6);
    for (let i = 0; i < 5; i++) { const p = Lf(1.0 + i * 0.08, 8.5); circle(ctx, p[0], p[1], 1.4, ['#e84a5f', '#f6d743', '#ff8fb1'][i % 3]); }
  }
  // lantern by the door
  const lp = Lf(0.7, 13);
  circle(ctx, lp[0], lp[1], 1.6, lit ? '#ffe08a' : '#c9a04a', OUTLINE, 0.6);
  const roofCol = L === 1 ? '#caa14c' : L === 2 ? '#b5523b' : '#94402f';
  gable(ctx, 0.2, 0.2, z + wallH, 1.6, 1.6, 22, roofCol, v ? 'x' : 'y', 0.17, { tex: L === 1 ? 'thatch' : 'tiles', endCol: wallCol });
  if (L >= 2) {
    box(ctx, 1.15, 0.45, z + wallH + 6, 0.26, 0.26, 20, '#8a5a44', { tex: 'stone' });
    box(ctx, 1.12, 0.42, z + wallH + 26, 0.32, 0.32, 3, '#6e4636');
  }
  if (lit) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const [f, u, vv] of [[Lf, 1.15, 11], [Rf, 0.75, 11]]) {
      const p = f(u, vv);
      const g = ctx.createRadialGradient(p[0], p[1], 1, p[0], p[1], 16);
      g.addColorStop(0, 'rgba(255,200,90,0.5)'); g.addColorStop(1, 'rgba(255,200,90,0)');
      ctx.fillStyle = g; ctx.fillRect(p[0] - 16, p[1] - 16, 32, 32);
    }
    ctx.restore();
  }
}

function crenelsX(ctx, x0, x1, y, z, col) {
  for (let u = x0; u < x1 - 0.05; u += 0.3) box(ctx, u, y, z, 0.16, 0.14, 5, col, { tex: null });
}
function crenelsY(ctx, y0, y1, x, z, col) {
  for (let u = y0; u < y1 - 0.05; u += 0.3) box(ctx, x, u, z, 0.14, 0.16, 5, col);
}

function castle(ctx, L, v, lit) {
  footShadow(ctx, 0, 0, 4, 4, 0.3);
  const wallH = 26 + L * 2, tH = wallH + 16, keepH = 56 + L * 5;
  const roof = L >= 5 ? '#2d4f9e' : '#3f5fae';
  const stone = STONE;
  const tw = (x, y, extra = 0) => { const p = P(x, y); return tower(ctx, p[0], p[1], 15, tH + extra, stone, roof, { window: true, lit, roofH: 34 }); };
  // courtyard
  poly(ctx, [P(0.4, 0.4, 0), P(3.6, 0.4, 0), P(3.6, 3.6, 0), P(0.4, 3.6, 0)], '#c4bba6', null);
  tw(0.35, 0.35, 6);
  box(ctx, 0.35, 0.1, 0, 3.3, 0.5, wallH, stone, { tex: 'stone' });
  crenelsX(ctx, 0.4, 3.6, 0.46, wallH, stone);
  box(ctx, 0.1, 0.35, 0, 0.5, 3.3, wallH, stone, { tex: 'stone' });
  crenelsY(ctx, 0.4, 3.6, 0.46, wallH, stone);
  // keep
  box(ctx, 1.15, 1.15, 0, 1.7, 1.7, keepH, '#bcb6a8', { tex: 'stone' });
  const KL = faceL(1.15, 1.15, 0, 1.7, 1.7), KR = faceR(1.15, 1.15, 0, 1.7, 1.7);
  for (const vv of [wallH + 8, keepH - 18]) {
    windowOn(ctx, KL, 0.45, 0.65, vv, vv + 9, lit, false);
    windowOn(ctx, KL, 1.05, 1.25, vv, vv + 9, lit, false);
    windowOn(ctx, KR, 0.45, 0.65, vv, vv + 9, lit, false);
    windowOn(ctx, KR, 1.05, 1.25, vv, vv + 9, lit, false);
  }
  // royal banners on the keep
  for (const [f, u] of [[KL, 0.85], [KR, 0.85]]) {
    quad(ctx, f, u - 0.12, u + 0.12, keepH - 42, keepH - 8, '#2f6fd1', OUTLINE, 0.8);
    const c = f(u, keepH - 22);
    circle(ctx, c[0], c[1], 3, '#f2c94c', OUTLINE, 0.6);
  }
  crenelsX(ctx, 1.15, 2.85, 2.7, keepH, '#bcb6a8');
  crenelsY(ctx, 1.15, 2.85, 2.7, keepH, '#bcb6a8');
  const kp = P(2, 2, keepH);
  tower(ctx, kp[0], kp[1], 11, 18, '#c6c0b2', L >= 6 ? '#c9a227' : roof, { roofH: 30, window: true, lit });
  // side towers and front walls
  box(ctx, 0.35, 3.4, 0, 3.3, 0.5, wallH, stone, { tex: 'stone' });
  crenelsX(ctx, 0.4, 3.6, 3.76, wallH, stone);
  // gate
  const GL = faceL(0.35, 3.4, 0, 3.3, 0.5);
  const gate = [];
  gate.push(GL(1.25, 0)); gate.push(GL(1.25, 13));
  for (let i = 0; i <= 8; i++) { const t = i / 8; gate.push(GL(1.25 + 0.6 * t, 13 + Math.sin(t * Math.PI) * 7)); }
  gate.push(GL(1.85, 0));
  poly(ctx, gate, '#3a2a1e', OUTLINE, 1.2);
  for (let u = 1.32; u < 1.85; u += 0.1) line(ctx, GL(u, 0), GL(u, 17), '#6b5a48', 0.8);
  for (let vv = 3; vv < 18; vv += 4) line(ctx, GL(1.25, vv), GL(1.85, vv), '#6b5a48', 0.8);
  if (L >= 3) {
    for (const u of [0.6, 2.5]) {
      quad(ctx, GL, u - 0.1, u + 0.1, wallH - 22, wallH - 2, '#2f6fd1', OUTLINE, 0.8);
      const c = GL(u, wallH - 10); circle(ctx, c[0], c[1], 2.2, '#f2c94c');
    }
  }
  box(ctx, 3.4, 0.35, 0, 0.5, 3.3, wallH, stone, { tex: 'stone' });
  crenelsY(ctx, 0.4, 3.6, 3.76, wallH, stone);
  tw(3.65, 0.35);
  tw(0.35, 3.65);
  tw(3.65, 3.65, 4);
  if (L >= 7) {
    // golden trims
    const p = P(3.65, 3.65, tH + 4);
    circle(ctx, p[0], p[1] - 36, 2.5, '#f2c94c', OUTLINE, 0.6);
  }
  // torches by the gate
  for (const u of [1.1, 2.0]) {
    const p = GL(u, 14);
    circle(ctx, p[0], p[1], 2, lit ? '#ffcc55' : '#e8913a', OUTLINE, 0.6);
  }
}

function plaza(ctx, x0, y0, x1, y1) {
  poly(ctx, [P(x0, y0, 1), P(x1, y0, 1), P(x1, y1, 1), P(x0, y1, 1)], '#cfc4aa', 'rgba(90,70,50,0.6)');
  let k = 0;
  for (let y = y0 + 0.12; y < y1; y += 0.22) for (let x = x0 + 0.12 + ((k++ % 2) * 0.11); x < x1 - 0.05; x += 0.22) {
    const p = P(x, y, 1);
    const c = ['#bdb299', '#d6ccb4', '#c4b9a0', '#b3a88f'][(k + Math.floor(x * 7)) % 4];
    ellipse(ctx, p[0], p[1], 6, 3, c, 'rgba(110,95,75,0.35)', 0.5);
  }
}

function stall(ctx, x, y, cA, cB, goods) {
  const H = 18;
  box(ctx, x, y, 0, 0.9, 0.55, 8, '#8a5a32', { tex: 'planks' });
  for (let i = 0; i < 6; i++) {
    const p = P(x + 0.15 + (i % 3) * 0.3, y + 0.15 + Math.floor(i / 3) * 0.25, 9);
    circle(ctx, p[0], p[1], 2.6, goods[i % goods.length], OUTLINE, 0.5);
  }
  for (const [px, py] of [[x, y], [x + 0.9, y], [x, y + 0.75], [x + 0.9, y + 0.75]]) line(ctx, P(px, py, 0), P(px, py, H + (py === y ? 6 : 0)), '#5a3a22', 1.4);
  // striped awning
  const a = [P(x - 0.05, y - 0.05, H + 6), P(x + 0.95, y - 0.05, H + 6), P(x + 0.95, y + 0.85, H), P(x - 0.05, y + 0.85, H)];
  poly(ctx, a, cA, OUTLINE);
  for (let i = 0; i < 5; i += 2) {
    const t0 = i / 5, t1 = (i + 1) / 5;
    poly(ctx, [P(x - 0.05 + t0, y - 0.05, H + 6), P(x - 0.05 + t1, y - 0.05, H + 6), P(x - 0.05 + t1, y + 0.85, H), P(x - 0.05 + t0, y + 0.85, H)], cB, null);
  }
  poly(ctx, a, null, OUTLINE);
  // scalloped front
  for (let i = 0; i < 5; i++) {
    const p = P(x - 0.05 + (i + 0.5) / 5, y + 0.85, H);
    ctx.beginPath(); ctx.arc(p[0], p[1], 3.4, 0, Math.PI); ctx.fillStyle = i % 2 ? cB : cA; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.6; ctx.stroke();
  }
}

function wellAt(ctx, x, y) {
  const p = P(x, y);
  tower(ctx, p[0], p[1], 10, 9, '#9d978b', null, { crenel: false });
  ellipse(ctx, p[0], p[1] - 9, 7, 3.5, '#2d5f86', null);
  line(ctx, [p[0] - 9, p[1] - 8], [p[0] - 9, p[1] - 28], '#5a3a22', 2);
  line(ctx, [p[0] + 9, p[1] - 8], [p[0] + 9, p[1] - 28], '#5a3a22', 2);
  line(ctx, [p[0] - 9, p[1] - 22], [p[0] + 9, p[1] - 22], '#6b4a2a', 1.4);
  line(ctx, [p[0], p[1] - 22], [p[0], p[1] - 14], '#8a7a60', 0.8);
  ctx.fillStyle = '#7a5530'; ctx.fillRect(p[0] - 2.5, p[1] - 15, 5, 4);
  poly(ctx, [[p[0] - 13, p[1] - 26], [p[0] + 13, p[1] - 26], [p[0] + 3, p[1] - 38], [p[0] - 3, p[1] - 38]], '#a0522d', OUTLINE);
}

function market(ctx, L) {
  plaza(ctx, 0.05, 0.05, 3.95, 3.95);
  stall(ctx, 0.3, 0.3, '#d64541', '#f6efe0', ['#e74c3c', '#f1c40f', '#27ae60']);
  stall(ctx, 2.7, 0.35, '#2e6db4', '#f4d35e', ['#f39c12', '#8e44ad', '#e67e22']);
  stall(ctx, 0.3, 2.65, '#3c8d40', '#f6efe0', ['#c0392b', '#d35400', '#f1c40f']);
  wellAt(ctx, 2, 2);
  if (L >= 2) stall(ctx, 2.75, 2.7, '#8e44ad', '#f6efe0', ['#e8c37a', '#a0522d', '#ecf0f1']);
  // barrels & crates
  const bp = P(1.6, 0.35); tower(ctx, bp[0], bp[1], 4, 8, '#8a5a32', null, { crenel: false });
  box(ctx, 3.4, 1.4, 0, 0.35, 0.35, 7, '#b0844e', { tex: 'planks' });
  box(ctx, 3.45, 1.45, 7, 0.25, 0.25, 6, '#c0945e');
  if (L >= 3) {
    // handcart
    box(ctx, 1.4, 3.3, 3, 0.7, 0.4, 5, '#9a6a3a');
    const w = P(1.6, 3.7, 3); ellipse(ctx, w[0], w[1], 3.5, 4, '#5a3a22', OUTLINE);
  }
}

function fence(ctx, pts, h = 7) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.33));
    for (let k = 0; k <= n; k++) {
      const x = ax + (bx - ax) * (k / n), y = ay + (by - ay) * (k / n);
      line(ctx, P(x, y, 0), P(x, y, h), '#6b4a2a', 1.4);
    }
    line(ctx, P(ax, ay, h * 0.8), P(bx, by, h * 0.8), '#8a6238', 1.2);
    line(ctx, P(ax, ay, h * 0.4), P(bx, by, h * 0.4), '#8a6238', 1.2);
  }
}

function farm(ctx, L) {
  // soil
  poly(ctx, [P(0.08, 0.08, 0.5), P(2.0, 0.08, 0.5), P(2.0, 2.92, 0.5), P(0.08, 2.92, 0.5)], '#8a5f33', 'rgba(70,45,20,0.6)');
  // furrows
  for (let y = 0.2; y < 2.9; y += 0.22) line(ctx, P(0.12, y, 0.5), P(1.96, y, 0.5), '#6e4a26', 0.9);
  for (let y = 0.22, r = 0; y < 2.9; y += 0.22, r++) {
    const green = L >= 2 && r % 5 === 4;
    for (let x = 0.16; x < 1.95; x += 0.13) {
      const p = P(x, y, 0.5);
      const jitter = ((x * 97 + y * 31) % 1) * 2;
      if (green) {
        circle(ctx, p[0], p[1] - 2, 2.6, '#5aa34a', 'rgba(30,70,20,0.7)', 0.5);
      } else {
        const hh = 7 + jitter;
        line(ctx, [p[0] - 1.5, p[1]], [p[0] - 2.2, p[1] - hh], '#c99a2e', 1);
        line(ctx, [p[0], p[1]], [p[0], p[1] - hh - 1], '#d8aa36', 1);
        line(ctx, [p[0] + 1.5, p[1]], [p[0] + 2, p[1] - hh], '#c99a2e', 1);
        ellipse(ctx, p[0], p[1] - hh - 2, 1.6, 3, '#f0c64a', null);
        ellipse(ctx, p[0] - 2.2, p[1] - hh - 0.5, 1.3, 2.4, '#e8bb3c', null);
      }
    }
  }
  // pen grass
  poly(ctx, [P(2.1, 1.45, 0.3), P(2.95, 1.45, 0.3), P(2.95, 2.95, 0.3), P(2.1, 2.95, 0.3)], '#86b85a', null);
  // barn
  box(ctx, 2.15, 0.15, 0, 0.75, 1.1, 18 + L * 2, '#a8432f', { tex: 'planks' });
  const BL = faceL(2.15, 0.15, 0, 0.75, 1.1);
  quad(ctx, BL, 0.18, 0.58, 0, 12, '#6b2a1c', OUTLINE);
  line(ctx, BL(0.18, 0), BL(0.58, 12), '#f3e6c8', 1.2); line(ctx, BL(0.58, 0), BL(0.18, 12), '#f3e6c8', 1.2);
  gable(ctx, 2.15, 0.15, 18 + L * 2, 0.75, 1.1, 14, '#6b4c3a', 'y', 0.1, { endCol: '#a8432f' });
  // hay bale
  const hp = P(2.35, 1.3, 0); tower(ctx, hp[0], hp[1], 5, 7, '#e3c25a', null, { crenel: false });
  fence(ctx, [[2.1, 1.45], [2.95, 1.45], [2.95, 2.95], [2.1, 2.95], [2.1, 1.45]]);
  // trough
  box(ctx, 2.6, 2.6, 0, 0.3, 0.15, 3, '#7a5530');
}

function fishery(ctx, L, v, lit, b) {
  const dirX = b && b.dir === 'x';
  footShadow(ctx, 0.1, 0.1, 1.1, 1.0);
  // jetty
  const deck = (x0, y0, x1, y1) => {
    for (let xx = x0; xx <= x1 + 0.01; xx += (x1 - x0)) for (let yy = y0; yy <= y1 + 0.01; yy += 0.45) line(ctx, P(xx, yy, -8), P(xx, yy, 4), '#4a3220', 2);
    box(ctx, x0, y0, 2, x1 - x0, y1 - y0, 2, '#a57a4a');
    const steps = Math.round((y1 - y0) / 0.15);
    for (let i = 1; i < steps; i++) line(ctx, P(x0, y0 + i * 0.15, 4), P(x1, y0 + i * 0.15, 4), 'rgba(80,50,25,0.6)', 0.6);
  };
  if (!dirX) deck(0.95, 0.9, 1.45, 3.4);
  else {
    for (let xx = 0.9; xx <= 3.4; xx += 0.45) for (const yy of [0.95, 1.45]) line(ctx, P(xx, yy, -8), P(xx, yy, 4), '#4a3220', 2);
    box(ctx, 0.9, 0.95, 2, 2.5, 0.5, 2, '#a57a4a');
  }
  box(ctx, 0.1, 0.1, 0, 1.0, 0.9, 18, '#8b6a4a', { tex: 'planks' });
  const HL = faceL(0.1, 0.1, 0, 1.0, 0.9);
  doorOn(ctx, HL, 0.2, 0.5, 12);
  windowOn(ctx, faceR(0.1, 0.1, 0, 1.0, 0.9), 0.3, 0.6, 7, 13, lit, false);
  gable(ctx, 0.1, 0.1, 18, 1.0, 0.9, 13, L >= 2 ? '#6f7f86' : '#c2a05a', 'x', 0.12, { tex: L >= 2 ? 'tiles' : 'thatch', endCol: '#8b6a4a' });
  // net rack
  line(ctx, P(0.25, 1.3, 0), P(0.25, 1.3, 14), '#5a3a22', 1.4);
  line(ctx, P(0.25, 1.9, 0), P(0.25, 1.9, 14), '#5a3a22', 1.4);
  const net = [P(0.25, 1.3, 13), P(0.25, 1.9, 13), P(0.25, 1.9, 4), P(0.25, 1.3, 5)];
  poly(ctx, net, 'rgba(120,110,80,0.35)', '#5a4a30', 0.6);
  for (let i = 1; i < 5; i++) line(ctx, P(0.25, 1.3 + i * 0.12, 13), P(0.25, 1.3 + i * 0.12, 4.5), 'rgba(80,70,50,0.6)', 0.5);
  // barrel + fish basket
  const p = P(0.75, 1.35); tower(ctx, p[0], p[1], 3.5, 7, '#7a5530', null, { crenel: false });
  const q = P(0.6, 1.7); ellipse(ctx, q[0], q[1] - 2, 4, 2.5, '#b08850', OUTLINE, 0.6);
  ellipse(ctx, q[0] - 1, q[1] - 3, 2, 1, '#9fb4c0'); ellipse(ctx, q[0] + 1.5, q[1] - 3.5, 2, 1, '#9fb4c0');
}

function lumber(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  box(ctx, 0.15, 0.15, 0, 1.1, 1.0, 18, '#9a6a3c', { tex: 'logs' });
  const Lf = faceL(0.15, 0.15, 0, 1.1, 1.0);
  doorOn(ctx, Lf, 0.25, 0.55, 12);
  windowOn(ctx, faceR(0.15, 0.15, 0, 1.1, 1.0), 0.35, 0.65, 7, 13, lit, false);
  gable(ctx, 0.15, 0.15, 18, 1.1, 1.0, 14, '#c2a05a', 'x', 0.14, { tex: 'thatch', endCol: '#9a6a3c' });
  // log pile
  const rows = [[0, 4], [1, 3], [2, 2]];
  for (const [r, n] of rows) for (let i = 0; i < n; i++) {
    const x = 1.45, y = 1.1 + i * 0.16 + r * 0.08;
    line(ctx, P(x - 0.05, y, 3 + r * 5), P(x + 0.45, y, 3 + r * 5), '#7a5530', 5);
    const e = P(x + 0.45, y, 3 + r * 5); ellipse(ctx, e[0], e[1], 2.6, 2.6, '#e0b880', OUTLINE, 0.6);
    circle(ctx, e[0], e[1], 1, '#b08850');
  }
  // chopping block & axe
  const c = P(0.6, 1.5); tower(ctx, c[0], c[1], 4, 5, '#8a6238', null, { crenel: false });
  line(ctx, [c[0], c[1] - 5], [c[0] + 5, c[1] - 13], '#6b4a2a', 1.3);
  poly(ctx, [[c[0] - 1, c[1] - 6], [c[0] + 2, c[1] - 4], [c[0] + 2.5, c[1] - 7]], '#bfc6cc', OUTLINE, 0.6);
  if (L >= 2) { const s = P(0.4, 1.75); line(ctx, [s[0] - 8, s[1]], [s[0] + 6, s[1] - 2], '#7a5530', 4); }
}

function rock(ctx, x, y, s, col) {
  const p = P(x, y);
  const pts = [[p[0] - 10 * s, p[1]], [p[0] - 8 * s, p[1] - 10 * s], [p[0] - 2 * s, p[1] - 16 * s], [p[0] + 6 * s, p[1] - 13 * s], [p[0] + 11 * s, p[1] - 4 * s], [p[0] + 8 * s, p[1] + 3 * s], [p[0] - 4 * s, p[1] + 4 * s]];
  poly(ctx, pts, col, OUTLINE);
  poly(ctx, [pts[1], pts[2], pts[3], [p[0], p[1] - 6 * s]], shade(col, 1.15), null);
  poly(ctx, [pts[3], pts[4], pts[5], [p[0], p[1] - 6 * s]], shade(col, 0.8), null);
  poly(ctx, pts, null, OUTLINE);
}

function quarry(ctx, L) {
  poly(ctx, [P(0.05, 0.05, 0.5), P(1.95, 0.05, 0.5), P(1.95, 1.95, 0.5), P(0.05, 1.95, 0.5)], '#b5ab98', null);
  rock(ctx, 0.4, 0.4, 2.0, '#8f8c88');
  rock(ctx, 1.2, 0.3, 1.6, '#9c9892');
  rock(ctx, 0.3, 1.1, 1.4, '#86837e');
  box(ctx, 1.1, 1.1, 0, 0.35, 0.3, 8, '#d0ccc2', { tex: 'stone' });
  box(ctx, 1.5, 1.15, 0, 0.3, 0.3, 8, '#c8c4ba');
  box(ctx, 1.3, 1.55, 0, 0.35, 0.3, 8, '#d6d2c8');
  box(ctx, 1.3, 1.2, 8, 0.3, 0.25, 7, '#cfcbc1');
  // wooden crane
  line(ctx, P(0.9, 1.0, 0), P(0.9, 1.0, 40), '#6b4a2a', 2.2);
  line(ctx, P(0.9, 1.0, 38), P(1.6, 1.4, 34), '#6b4a2a', 2);
  line(ctx, P(1.6, 1.4, 34), P(1.6, 1.4, 20), '#9a8a6a', 0.8);
  box(ctx, 1.52, 1.32, 14, 0.16, 0.16, 6, '#c8c4ba');
  if (L >= 2) { const p = P(1.75, 0.6); line(ctx, [p[0], p[1]], [p[0] + 3, p[1] - 14], '#6b4a2a', 1.3); poly(ctx, [[p[0] + 1, p[1] - 15], [p[0] + 7, p[1] - 12], [p[0] + 4, p[1] - 11]], '#9aa3aa', OUTLINE, 0.6); }
}

function mine(ctx, L) {
  // mound
  const base = [P(0, 0.2), P(1.9, 0.1), P(2, 1.9), P(0.1, 2)];
  const top = P(0.6, 0.6, 38);
  poly(ctx, [base[3], base[0], top, base[1], base[2]], '#7f9a52', OUTLINE);
  poly(ctx, [base[3], top, base[2]], '#6b5a3e', OUTLINE);
  poly(ctx, [base[1], top, base[2]], '#5a4a32', OUTLINE);
  rock(ctx, 0.5, 0.4, 1.2, '#8f8c88');
  // entrance on left face
  const a = P(0.75, 1.75, 0), b2 = P(1.35, 1.6, 0);
  poly(ctx, [a, [a[0], a[1] - 16], [(a[0] + b2[0]) / 2, a[1] - 22], [b2[0], b2[1] - 16], b2], '#1d1610', OUTLINE, 1.2);
  line(ctx, a, [a[0], a[1] - 17], '#7a5530', 3); line(ctx, b2, [b2[0], b2[1] - 17], '#7a5530', 3);
  line(ctx, [a[0] - 2, a[1] - 17], [b2[0] + 2, b2[1] - 17], '#7a5530', 3);
  // rails & cart
  line(ctx, P(1.0, 1.7, 0), P(1.0, 2.6, 0), '#5a4a3a', 1.2); line(ctx, P(1.2, 1.7, 0), P(1.2, 2.6, 0), '#5a4a3a', 1.2);
  box(ctx, 0.95, 2.05, 2, 0.32, 0.3, 6, '#6b4a2a');
  const o = P(1.1, 2.2, 8); circle(ctx, o[0], o[1], 2.5, '#5a5050'); circle(ctx, o[0] + 2, o[1] - 1, 1, '#c9733a');
  // ore pile
  const q = P(1.65, 1.6); ellipse(ctx, q[0], q[1] - 3, 9, 5, '#4a4444', OUTLINE);
  for (let i = 0; i < 5; i++) circle(ctx, q[0] - 6 + i * 3, q[1] - 4 + (i % 2) * 2, 1, '#d1803f');
}

function forge(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  box(ctx, 0.15, 0.15, 0, 1.2, 1.1, 22, '#8f8a80', { tex: 'stone' });
  const Lf = faceL(0.15, 0.15, 0, 1.2, 1.1);
  doorOn(ctx, Lf, 0.25, 0.6, 14, '#4a3020');
  gable(ctx, 0.15, 0.15, 22, 1.2, 1.1, 14, '#5d6470', 'x', 0.12, { endCol: '#8f8a80' });
  // chimney
  box(ctx, 0.3, 0.3, 22, 0.3, 0.3, 26, '#7d756a', { tex: 'stone' });
  const cp = P(0.45, 0.45, 48); ellipse(ctx, cp[0], cp[1], 5, 2.5, '#2a1a10');
  // lean-to with furnace glow
  for (const [x, y] of [[1.4, 1.3], [1.95, 1.3], [1.4, 1.95], [1.95, 1.95]]) line(ctx, P(x, y, 0), P(x, y, 18), '#5a3a22', 1.6);
  poly(ctx, [P(1.35, 1.25, 20), P(2.0, 1.25, 20), P(2.0, 2.0, 15), P(1.35, 2.0, 15)], '#7a5a3a', OUTLINE);
  box(ctx, 1.4, 1.3, 0, 0.35, 0.3, 10, '#6e665c', { tex: 'stone' });
  const glow = P(1.58, 1.62, 5);
  const g = ctx.createRadialGradient(glow[0], glow[1], 1, glow[0], glow[1], 9);
  g.addColorStop(0, '#fff1a8'); g.addColorStop(0.5, '#ff9a2e'); g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g; ctx.fillRect(glow[0] - 9, glow[1] - 9, 18, 18);
  // anvil
  const an = P(1.7, 1.85, 0);
  ctx.fillStyle = '#2c2c30';
  ctx.fillRect(an[0] - 2, an[1] - 6, 4, 6);
  poly(ctx, [[an[0] - 6, an[1] - 9], [an[0] + 5, an[1] - 9], [an[0] + 7, an[1] - 7], [an[0] - 4, an[1] - 6]], '#3a3a40', OUTLINE, 0.6);
  // water barrel & weapon rack
  const wb = P(0.6, 1.6); tower(ctx, wb[0], wb[1], 4, 7, '#7a5530', null, { crenel: false });
  ellipse(ctx, wb[0], wb[1] - 7, 3, 1.5, '#3f6f8f');
  if (L >= 2) { for (let i = 0; i < 3; i++) { const s = P(0.95 + i * 0.12, 1.4, 0); line(ctx, s, [s[0] + 1, s[1] - 14], '#c8d0d8', 1.2); } }
}

function windmill(ctx, L) {
  footShadow(ctx, 0.3, 0.3, 1.4, 1.4);
  const p = P(1, 1);
  // tapered tower
  const r0 = 21, r1 = 14, h = 58;
  const g = ctx.createLinearGradient(p[0] - r0, 0, p[0] + r0, 0);
  g.addColorStop(0, '#f6efdf'); g.addColorStop(0.5, '#e2d8c2'); g.addColorStop(1, '#b3a78e');
  ctx.beginPath();
  ctx.moveTo(p[0] - r0, p[1]);
  ctx.ellipse(p[0], p[1], r0, r0 * 0.5, 0, Math.PI, 0, true);
  ctx.lineTo(p[0] + r1, p[1] - h);
  ctx.lineTo(p[0] - r1, p[1] - h);
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
  // stone base band
  ctx.save(); ctx.beginPath(); ctx.ellipse(p[0], p[1], r0, r0 * 0.5, 0, 0, Math.PI); ctx.lineTo(p[0] - r0 * 0.95, p[1] - 8); ctx.lineTo(p[0] + r0 * 0.95, p[1] - 8); ctx.closePath();
  ctx.fillStyle = '#9a958a'; ctx.fill(); ctx.restore();
  // door & windows
  poly(ctx, [[p[0] - 9, p[1] + 6], [p[0] - 9, p[1] - 8], [p[0] - 3, p[1] - 10], [p[0] - 3, p[1] + 7]], '#6b4226', OUTLINE);
  ellipse(ctx, p[0] + 2, p[1] - 30, 2.5, 4, '#34495e', OUTLINE, 0.7);
  ellipse(ctx, p[0] - 5, p[1] - 45, 2, 3.5, '#34495e', OUTLINE, 0.7);
  // cap
  const capY = p[1] - h;
  const cg = ctx.createLinearGradient(p[0] - r1, 0, p[0] + r1, 0);
  cg.addColorStop(0, '#9b5a36'); cg.addColorStop(1, '#5e3420');
  ctx.beginPath();
  ctx.moveTo(p[0] - r1 - 3, capY);
  ctx.quadraticCurveTo(p[0] - r1, capY - 18, p[0], capY - 20);
  ctx.quadraticCurveTo(p[0] + r1, capY - 18, p[0] + r1 + 3, capY);
  ctx.closePath();
  ctx.fillStyle = cg; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
  // grain sacks
  const s = P(1.75, 1.85); ellipse(ctx, s[0], s[1] - 4, 4, 5, '#e6d6b0', OUTLINE, 0.6); ellipse(ctx, s[0] + 7, s[1] - 3, 4, 4.5, '#ddd0a6', OUTLINE, 0.6);
}
export function windmillBlades(ctx, x, y, ang, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(ang + i * Math.PI / 2);
    ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -44); ctx.stroke();
    ctx.fillStyle = 'rgba(245,236,214,0.95)'; ctx.strokeStyle = 'rgba(70,45,25,0.9)'; ctx.lineWidth = 0.8;
    ctx.fillRect(1, -44, 9, 34); ctx.strokeRect(1, -44, 9, 34);
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(1, -44 + k * 8.5); ctx.lineTo(10, -44 + k * 8.5); ctx.stroke(); }
    ctx.restore();
  }
  circle(ctx, 0, 0, 3.5, '#4a3020', OUTLINE);
  ctx.restore();
}

function watermill(ctx, L, v, lit, b) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  box(ctx, 0.12, 0.12, 0, 1.76, 1.76, 6, '#8f8b84', { tex: 'stone' });
  box(ctx, 0.2, 0.2, 6, 1.5, 1.4, 22, '#efe1c0', { tex: 'timber' });
  const Lf = faceL(0.2, 0.2, 6, 1.5, 1.4);
  doorOn(ctx, Lf, 0.25, 0.6, 13);
  windowOn(ctx, Lf, 0.95, 1.25, 8, 15, lit);
  windowOn(ctx, faceR(0.2, 0.2, 6, 1.5, 1.4), 0.45, 0.85, 8, 15, lit);
  gable(ctx, 0.2, 0.2, 28, 1.5, 1.4, 18, '#8e3f2f', b && b.dir === 'x' ? 'x' : 'y', 0.16, { endCol: '#efe1c0' });
  // wooden chute
  if (b && b.dir === 'x') { box(ctx, 1.9, 0.5, 26, 0.6, 0.18, 3, '#7a5530'); }
  else { box(ctx, 0.5, 1.6, 26, 0.18, 0.6, 3, '#7a5530'); }
}
export function waterWheel(ctx, x, y, ang, dirX, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (dirX) ctx.transform(1, -0.5, 0, 1, 0, 0); else ctx.transform(1, 0.5, 0, 1, 0, 0);
  const R = 15;
  ctx.lineWidth = 3; ctx.strokeStyle = '#5a3a22';
  ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#7a5530';
  ctx.beginPath(); ctx.arc(0, 0, R - 4, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = ang + i * Math.PI / 4;
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); ctx.stroke();
    ctx.fillStyle = '#8a6238';
    ctx.save(); ctx.translate(Math.cos(a) * R, Math.sin(a) * R); ctx.rotate(a); ctx.fillRect(-1, -3.5, 5, 7); ctx.restore();
  }
  circle(ctx, 0, 0, 2.5, '#3a2a1a');
  ctx.restore();
}

function bakery(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  box(ctx, 0.2, 0.2, 0, 1.3, 1.4, 22, '#d9a77c', { tex: 'stone' });
  const Lf = faceL(0.2, 0.2, 0, 1.3, 1.4);
  doorOn(ctx, Lf, 0.2, 0.55, 14);
  windowOn(ctx, Lf, 0.8, 1.15, 8, 15, lit);
  gable(ctx, 0.2, 0.2, 22, 1.3, 1.4, 18, '#b5523b', 'y', 0.15, { endCol: '#d9a77c' });
  box(ctx, 0.38, 0.38, 22, 0.25, 0.25, 26, '#9a5a40', { tex: 'stone' });
  // dome oven
  const o = P(1.75, 1.3);
  ctx.beginPath(); ctx.ellipse(o[0], o[1], 13, 7, 0, 0, Math.PI); ctx.lineTo(o[0] - 13, o[1]);
  ctx.ellipse(o[0], o[1], 13, 15, 0, Math.PI, 0); ctx.closePath();
  ctx.fillStyle = '#b5653b'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
  ellipse(ctx, o[0] - 4, o[1] - 3, 4, 4.5, '#ff9a2e', OUTLINE, 0.6);
  // bread table
  box(ctx, 0.9, 1.75, 0, 0.6, 0.25, 6, '#8a5a32');
  for (let i = 0; i < 4; i++) { const p = P(1.0 + i * 0.13, 1.85, 7); ellipse(ctx, p[0], p[1], 3, 1.8, '#d9a35a', OUTLINE, 0.5); }
}

function tavern(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  box(ctx, 0.15, 0.15, 0, 1.7, 1.7, 16, '#a39d90', { tex: 'stone' });
  const Lf = faceL(0.15, 0.15, 0, 1.7, 1.7), Rf = faceR(0.15, 0.15, 0, 1.7, 1.7);
  doorOn(ctx, Lf, 0.65, 1.05, 13, '#5a3420');
  windowOn(ctx, Lf, 0.2, 0.45, 6, 12, lit, false);
  windowOn(ctx, Lf, 1.25, 1.5, 6, 12, lit, false);
  windowOn(ctx, Rf, 0.6, 1.0, 6, 12, lit, false);
  box(ctx, 0.08, 0.08, 16, 1.84, 1.84, 20, '#f0e2c2', { tex: 'timber' });
  const L2 = faceL(0.08, 0.08, 16, 1.84, 1.84), R2 = faceR(0.08, 0.08, 16, 1.84, 1.84);
  windowOn(ctx, L2, 0.45, 0.75, 6, 14, lit);
  windowOn(ctx, L2, 1.15, 1.45, 6, 14, lit);
  windowOn(ctx, R2, 0.7, 1.1, 6, 14, lit);
  gable(ctx, 0.08, 0.08, 36, 1.84, 1.84, 22, '#7a3f2a', v ? 'x' : 'y', 0.16, { endCol: '#f0e2c2' });
  box(ctx, 1.3, 0.3, 40, 0.24, 0.24, 18, '#8a5a44', { tex: 'stone' });
  // sign
  const s = Rf(1.6, 18);
  line(ctx, s, [s[0] + 12, s[1] + 6], '#3a2a1a', 1.4);
  poly(ctx, [[s[0] + 6, s[1] + 4], [s[0] + 16, s[1] + 9], [s[0] + 16, s[1] + 19], [s[0] + 6, s[1] + 14]], '#c9a04a', OUTLINE, 0.8);
  ellipse(ctx, s[0] + 11, s[1] + 11.5, 2, 2.6, '#7a4a1a');
  // barrels & bench
  const b1 = P(0.35, 2.05); tower(ctx, b1[0], b1[1], 4, 8, '#7a5530', null, { crenel: false });
  const b2 = P(0.6, 2.1); tower(ctx, b2[0], b2[1], 4, 8, '#7a5530', null, { crenel: false });
  box(ctx, 1.2, 2.0, 0, 0.6, 0.15, 4, '#8a6238');
}

function chapel(ctx, L, v, lit) {
  footShadow(ctx, 0.15, 0.3, 1.7, 1.6);
  box(ctx, 0.2, 0.55, 0, 1.25, 1.3, 26, '#d4cdbd', { tex: 'stone' });
  const Lf = faceL(0.2, 0.55, 0, 1.25, 1.3), Rf = faceR(0.2, 0.55, 0, 1.25, 1.3);
  for (const u of [0.25, 0.65, 1.05]) {
    quad(ctx, Lf, u - 0.06, u + 0.06, 9, 20, lit ? '#ffd66b' : '#6c8ebf', OUTLINE, 0.7);
  }
  gable(ctx, 0.2, 0.55, 26, 1.25, 1.3, 22, '#5d6a80', 'x', 0.14, { endCol: '#d4cdbd' });
  // round window on gable end
  const rw = P(1.45, 1.2, 33); circle(ctx, rw[0], rw[1], 4, lit ? '#ffd66b' : '#c0392b', OUTLINE, 0.8); line(ctx, [rw[0] - 4, rw[1]], [rw[0] + 4, rw[1]], '#5a3a22', 0.6);
  // bell tower
  box(ctx, 1.35, 0.15, 0, 0.55, 0.55, 46, '#d9d2c2', { tex: 'stone' });
  const TL = faceL(1.35, 0.15, 0, 0.55, 0.55), TR = faceR(1.35, 0.15, 0, 0.55, 0.55);
  doorOn(ctx, TL, 0.12, 0.43, 14, '#5a3420');
  quad(ctx, TL, 0.17, 0.38, 32, 42, '#2a2a2a', OUTLINE, 0.6);
  quad(ctx, TR, 0.17, 0.38, 32, 42, '#2a2a2a', OUTLINE, 0.6);
  const bell = TL(0.27, 35); ellipse(ctx, bell[0], bell[1], 2.5, 3, '#d4a837');
  // spire
  const a = P(1.3, 0.1, 46), b = P(1.95, 0.1, 46), c = P(1.95, 0.75, 46), d = P(1.3, 0.75, 46), top = P(1.625, 0.425, 82 + L * 4);
  poly(ctx, [d, c, top], '#4f5c72', OUTLINE);
  poly(ctx, [c, b, top], '#3d475a', OUTLINE);
  line(ctx, top, [top[0], top[1] - 9], '#d4a837', 1.4); line(ctx, [top[0] - 3, top[1] - 6], [top[0] + 3, top[1] - 6], '#d4a837', 1.4);
  void a;
}

function workshop(ctx, L) {
  footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
  for (const [x, y] of [[0.2, 0.2], [1.6, 0.2], [0.2, 1.2], [1.6, 1.2]]) line(ctx, P(x, y, 0), P(x, y, 24), '#5a3a22', 2);
  box(ctx, 0.25, 0.25, 0, 0.6, 0.5, 6, '#c19a6b', { tex: 'planks' });
  poly(ctx, [P(0.1, 0.1, 28), P(1.7, 0.1, 28), P(1.7, 1.35, 20), P(0.1, 1.35, 20)], '#8a6a4a', OUTLINE);
  for (let i = 1; i < 6; i++) line(ctx, P(0.1 + i * 0.27, 0.1, 28), P(0.1 + i * 0.27, 1.35, 20), 'rgba(60,40,20,0.5)', 0.7);
  // planks stack
  for (let i = 0; i < 4; i++) box(ctx, 0.3, 1.45 + 0, i * 2.5, 1.0, 0.3, 2.5, i % 2 ? '#d1a874' : '#c29660');
  // sawhorse + ladder + scaffold
  line(ctx, P(1.4, 1.6, 0), P(1.5, 1.8, 7), '#6b4a2a', 1.4); line(ctx, P(1.6, 1.6, 0), P(1.5, 1.8, 7), '#6b4a2a', 1.4);
  line(ctx, P(1.3, 1.8, 7), P(1.8, 1.8, 7), '#a57a4a', 2.5);
  const lp = P(1.85, 0.6, 0);
  line(ctx, lp, [lp[0] - 4, lp[1] - 34], '#7a5530', 1.4); line(ctx, [lp[0] + 5, lp[1] - 2], [lp[0] + 1, lp[1] - 36], '#7a5530', 1.4);
  for (let i = 1; i < 7; i++) line(ctx, [lp[0] - i * 0.6, lp[1] - i * 5], [lp[0] + 5 - i * 0.6, lp[1] - 2 - i * 5], '#7a5530', 1);
  if (L >= 2) { const p = P(0.6, 0.6, 6); line(ctx, p, [p[0] + 8, p[1] - 3], '#9aa3aa', 1.5); }
}

function granary(ctx, L) {
  footShadow(ctx, 0.15, 0.15, 1.7, 1.7);
  for (const [x, y] of [[0.3, 0.3], [1.6, 0.3], [0.3, 1.6], [1.6, 1.6], [0.95, 1.6], [1.6, 0.95]]) { const p = P(x, y); tower(ctx, p[0], p[1], 3, 7, '#9a958a', null, { crenel: false }); }
  box(ctx, 0.2, 0.2, 7, 1.6, 1.6, 22, '#b58a55', { tex: 'planks' });
  const Lf = faceL(0.2, 0.2, 7, 1.6, 1.6);
  quad(ctx, Lf, 0.55, 1.0, 0, 14, '#6b4226');
  gable(ctx, 0.2, 0.2, 29, 1.6, 1.6, 24, '#caa14c', 'x', 0.16, { tex: 'thatch', endCol: '#b58a55' });
  for (let i = 0; i < 3; i++) { const p = P(0.4 + i * 0.25, 2.0); ellipse(ctx, p[0], p[1] - 4, 4, 5, '#e6d6b0', OUTLINE, 0.6); }
}

function barracks(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 2.8, 1.6);
  box(ctx, 0.15, 0.15, 0, 2.7, 1.3, 24 + L * 2, '#9c968b', { tex: 'stone' });
  const Lf = faceL(0.15, 0.15, 0, 2.7, 1.3), Rf = faceR(0.15, 0.15, 0, 2.7, 1.3);
  doorOn(ctx, Lf, 1.15, 1.55, 15, '#5a3420');
  for (const u of [0.35, 0.75, 1.95, 2.35]) windowOn(ctx, Lf, u - 0.1, u + 0.1, 9, 17, lit, false);
  windowOn(ctx, Rf, 0.5, 0.8, 9, 17, lit, false);
  for (const u of [0.95, 1.75]) { quad(ctx, Lf, u - 0.09, u + 0.09, 6, 21, '#2f6fd1', OUTLINE, 0.7); const c = Lf(u, 14); circle(ctx, c[0], c[1], 1.8, '#f2c94c'); }
  gable(ctx, 0.15, 0.15, 24 + L * 2, 2.7, 1.3, 18, '#a8432f', 'x', 0.14, { endCol: '#9c968b' });
  // yard: dummy & rack
  poly(ctx, [P(0.2, 1.6, 0.3), P(2.9, 1.6, 0.3), P(2.9, 2.9, 0.3), P(0.2, 2.9, 0.3)], '#c8b48a', null);
  const d = P(0.8, 2.3);
  line(ctx, d, [d[0], d[1] - 22], '#6b4a2a', 2); line(ctx, [d[0] - 7, d[1] - 16], [d[0] + 7, d[1] - 16], '#6b4a2a', 2);
  ellipse(ctx, d[0], d[1] - 14, 4.5, 6, '#d6c18a', OUTLINE, 0.7); circle(ctx, d[0], d[1] - 23, 3.5, '#d6c18a', OUTLINE, 0.7);
  const r = P(2.0, 2.0);
  line(ctx, r, [r[0] + 14, r[1] + 7], '#6b4a2a', 2);
  for (let i = 0; i < 4; i++) line(ctx, [r[0] + 2 + i * 3.5, r[1] + 1 + i * 1.75], [r[0] + 3 + i * 3.5, r[1] - 14 + i * 1.75], '#c8d0d8', 1.2);
  const s = P(2.6, 2.6); ellipse(ctx, s[0], s[1] - 6, 5, 7, '#2f6fd1', OUTLINE, 0.8); circle(ctx, s[0], s[1] - 6, 2, '#f2c94c');
}

function archery(ctx, L) {
  footShadow(ctx, 0.1, 0.1, 1.2, 1.0);
  poly(ctx, [P(0.05, 0.05, 0.3), P(2.95, 0.05, 0.3), P(2.95, 2.95, 0.3), P(0.05, 2.95, 0.3)], '#9cc46a', null);
  box(ctx, 0.15, 0.15, 0, 1.0, 0.9, 18, '#9a6a3c', { tex: 'planks' });
  gable(ctx, 0.15, 0.15, 18, 1.0, 0.9, 12, '#3c7a3a', 'x', 0.12, { endCol: '#9a6a3c' });
  for (let i = 0; i < 3; i++) {
    const p = P(2.5, 0.6 + i * 0.85);
    line(ctx, [p[0] - 4, p[1]], [p[0] - 2, p[1] - 14], '#6b4a2a', 1.4); line(ctx, [p[0] + 4, p[1]], [p[0] + 2, p[1] - 14], '#6b4a2a', 1.4);
    ellipse(ctx, p[0], p[1] - 16, 7, 8, '#f6efe0', OUTLINE, 0.8);
    ellipse(ctx, p[0], p[1] - 16, 5, 5.7, '#d64541'); ellipse(ctx, p[0], p[1] - 16, 3, 3.4, '#f6efe0'); ellipse(ctx, p[0], p[1] - 16, 1.3, 1.5, '#d64541');
  }
  // bow rack
  const r = P(1.0, 1.6); for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(r[0] + i * 5, r[1] - 8, 7, -1.2, 1.2); ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 1.4; ctx.stroke(); }
  fence(ctx, [[0.05, 2.95], [2.95, 2.95], [2.95, 0.05]], 6);
}

function horse(ctx, x, y, col, s = 1) {
  ellipse(ctx, x, y - 9 * s, 9 * s, 5 * s, col, OUTLINE, 0.8);
  for (const dx of [-6, -3, 4, 7]) line(ctx, [x + dx * s, y - 6 * s], [x + dx * s, y], shade(col, 0.7), 1.6 * s);
  poly(ctx, [[x + 6 * s, y - 12 * s], [x + 12 * s, y - 20 * s], [x + 15 * s, y - 18 * s], [x + 10 * s, y - 9 * s]], col, OUTLINE, 0.8);
  line(ctx, [x + 7 * s, y - 13 * s], [x + 12 * s, y - 21 * s], '#2a1a10', 2 * s);
  line(ctx, [x - 9 * s, y - 10 * s], [x - 12 * s, y - 4 * s], '#2a1a10', 1.6 * s);
}

function stables(ctx, L, v, lit) {
  footShadow(ctx, 0.1, 0.1, 2.8, 1.6);
  box(ctx, 0.15, 0.15, 0, 2.7, 1.3, 20, '#9a6a3c', { tex: 'planks' });
  const Lf = faceL(0.15, 0.15, 0, 2.7, 1.3);
  const cols = ['#7a4a2a', '#3a2a1e', '#d9c7a8', '#8a5a32'];
  for (let i = 0; i < 4; i++) {
    const u = 0.25 + i * 0.62;
    quad(ctx, Lf, u, u + 0.42, 0, 14, '#2a1a10');
    quad(ctx, Lf, u, u + 0.42, 0, 7, '#7a5530');
    line(ctx, Lf(u, 0), Lf(u + 0.42, 7), '#c9a870', 0.8);
    const hp = Lf(u + 0.21, 11);
    ellipse(ctx, hp[0], hp[1], 3.2, 4.2, cols[i], OUTLINE, 0.6);
  }
  gable(ctx, 0.15, 0.15, 20, 2.7, 1.3, 16, '#6b4c3a', 'x', 0.14, { endCol: '#9a6a3c' });
  poly(ctx, [P(0.2, 1.6, 0.3), P(2.9, 1.6, 0.3), P(2.9, 2.9, 0.3), P(0.2, 2.9, 0.3)], '#b9c47a', null);
  const h1 = P(1.1, 2.3); horse(ctx, h1[0], h1[1], '#8a5a32');
  const h2 = P(2.2, 2.4); horse(ctx, h2[0], h2[1], '#3a2a1e');
  const hay = P(2.6, 1.85); ellipse(ctx, hay[0], hay[1] - 4, 7, 5, '#e3c25a', OUTLINE, 0.6);
  fence(ctx, [[0.2, 2.95], [2.95, 2.95], [2.95, 1.6]]);
}

export function catapultShape(ctx, x, y, s = 1, armAng = -0.9, col = '#8a6238') {
  // frame
  const w = 18 * s;
  line(ctx, [x - w / 2, y], [x + w / 2, y], shade(col, 0.8), 3 * s);
  line(ctx, [x - w / 2 + 3 * s, y - 2 * s], [x - 2 * s, y - 14 * s], col, 2.4 * s);
  line(ctx, [x + w / 2 - 3 * s, y - 2 * s], [x - 2 * s, y - 14 * s], col, 2.4 * s);
  for (const dx of [-w / 2 + 2 * s, w / 2 - 2 * s]) circle(ctx, x + dx, y, 3.6 * s, '#5a3a22', OUTLINE, 0.8);
  // arm
  const pivot = [x - 2 * s, y - 9 * s];
  const L = 18 * s;
  const tip = [pivot[0] + Math.cos(armAng + Math.PI) * L, pivot[1] + Math.sin(armAng + Math.PI) * L];
  line(ctx, [pivot[0] + Math.cos(armAng) * 5 * s, pivot[1] + Math.sin(armAng) * 5 * s], tip, '#6b4a2a', 2.2 * s);
  circle(ctx, tip[0], tip[1], 3 * s, '#4a3a2a', OUTLINE, 0.6);
}

function siege(ctx, L) {
  footShadow(ctx, 0.1, 0.1, 2.8, 1.5);
  for (const [x, y] of [[0.2, 0.2], [2.8, 0.2], [0.2, 1.4], [2.8, 1.4], [1.5, 1.4]]) line(ctx, P(x, y, 0), P(x, y, 26), '#5a3a22', 2.2);
  box(ctx, 0.2, 0.2, 0, 2.6, 0.3, 18, '#9a6a3c', { tex: 'planks' });
  poly(ctx, [P(0.05, 0.05, 32), P(2.95, 0.05, 32), P(2.95, 1.55, 22), P(0.05, 1.55, 22)], '#6f5a44', OUTLINE);
  for (let i = 1; i < 9; i++) line(ctx, P(0.05 + i * 0.32, 0.05, 32), P(0.05 + i * 0.32, 1.55, 22), 'rgba(40,25,10,0.5)', 0.7);
  poly(ctx, [P(0.2, 1.7, 0.3), P(2.9, 1.7, 0.3), P(2.9, 2.9, 0.3), P(0.2, 2.9, 0.3)], '#c8b48a', null);
  const c = P(1.6, 2.4); catapultShape(ctx, c[0], c[1], 1.4);
  for (let i = 0; i < 3; i++) box(ctx, 0.4, 2.0 + i * 0.01, i * 3, 0.8, 0.25, 3, '#c29660');
  const sp = P(2.6, 2.0); for (let i = 0; i < 4; i++) circle(ctx, sp[0] + (i % 2) * 5, sp[1] - 3 - Math.floor(i / 2) * 4, 2.6, '#8f8c88', OUTLINE, 0.6);
}

function watchtower(ctx, L) {
  footShadow(ctx, 0.1, 0.1, 0.8, 0.8);
  const H = 44 + L * 6;
  for (const [x, y] of [[0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]]) line(ctx, P(x, y, 0), P(x, y, H), '#5a3a22', 2.2);
  line(ctx, P(0.15, 0.85, 4), P(0.85, 0.85, H - 6), '#6b4a2a', 1.2); line(ctx, P(0.85, 0.15, 4), P(0.85, 0.85, H - 6), '#6b4a2a', 1.2);
  box(ctx, 0.05, 0.05, H, 0.9, 0.9, 4, '#8a6238', { tex: 'planks' });
  box(ctx, 0.05, 0.05, H + 4, 0.9, 0.9, 7, '#a57a4a', { noTop: true });
  for (const [x, y] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]]) line(ctx, P(x, y, H + 11), P(x, y, H + 22), '#5a3a22', 1.6);
  const a = P(0, 0, H + 22), b = P(1, 0, H + 22), c = P(1, 1, H + 22), d = P(0, 1, H + 22), t = P(0.5, 0.5, H + 38);
  poly(ctx, [a, b, t], '#a8432f', OUTLINE); poly(ctx, [d, c, t], '#c0533b', OUTLINE); poly(ctx, [c, b, t], '#8a3424', OUTLINE);
  flag(ctx, t[0], t[1], '#2f6fd1', 0, 0.8);
}

function well(ctx) { footShadow(ctx, 0.15, 0.15, 0.7, 0.7); wellAt(ctx, 0.5, 0.5); }

function garden(ctx) {
  poly(ctx, [P(0.08, 0.08, 1), P(0.92, 0.08, 1), P(0.92, 0.92, 1), P(0.08, 0.92, 1)], '#6b4a2a', OUTLINE);
  const cols = ['#e84a5f', '#f6d743', '#ff8fb1', '#ffffff', '#b07cf0', '#ff9f43'];
  let k = 0;
  for (let y = 0.2; y < 0.9; y += 0.16) for (let x = 0.2; x < 0.9; x += 0.16) {
    const p = P(x, y, 1);
    line(ctx, p, [p[0], p[1] - 4], '#3f7a35', 1);
    circle(ctx, p[0], p[1] - 5, 2, cols[k++ % cols.length], 'rgba(60,30,30,0.6)', 0.4);
  }
  fence(ctx, [[0.05, 0.95], [0.95, 0.95], [0.95, 0.05]], 4);
}

function statue(ctx, L) {
  footShadow(ctx, 0.1, 0.1, 0.8, 0.8);
  box(ctx, 0.15, 0.15, 0, 0.7, 0.7, 6, '#bdb6a6', { tex: 'stone' });
  box(ctx, 0.25, 0.25, 6, 0.5, 0.5, 12, '#d0c9b9', { tex: 'stone' });
  const p = P(0.5, 0.5, 18);
  poly(ctx, [[p[0] - 7, p[1]], [p[0] + 7, p[1]], [p[0] + 4, p[1] - 18], [p[0] - 4, p[1] - 18]], '#9fa6ad', OUTLINE);
  poly(ctx, [[p[0] - 8, p[1]], [p[0] - 2, p[1]], [p[0] - 4, p[1] - 17]], '#8a9198', OUTLINE, 0.6);
  circle(ctx, p[0], p[1] - 22, 4.5, '#b3bac1', OUTLINE);
  poly(ctx, [[p[0] - 4, p[1] - 25], [p[0] - 4, p[1] - 30], [p[0] - 2, p[1] - 27], [p[0], p[1] - 31], [p[0] + 2, p[1] - 27], [p[0] + 4, p[1] - 30], [p[0] + 4, p[1] - 25]], '#f2c94c', OUTLINE, 0.6);
  line(ctx, [p[0] + 6, p[1] - 4], [p[0] + 9, p[1] - 26], '#c8d0d8', 1.6);
}

const PAINT = { cottage, castle, market, farm, fishery, lumber, quarry, mine, forge, windmill, watermill, bakery, tavern, chapel,
  workshop, granary, barracks, archery, stables, siege, watchtower, well, garden, statue };

export { horse };
