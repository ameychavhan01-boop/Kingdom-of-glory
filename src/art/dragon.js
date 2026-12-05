// Fire dragons, Mount Emberfang (the lava volcano with the treasure cave) and tree stumps.
import { makeSprite, circle, ellipse, line, poly, polyV, OUTLINE } from './draw.js';
import { mulberry32 } from '../core/util.js';

// ---------------------------------------------------------------- dragon
// Drawn facing right at scale 1 (~190 px wide). (x, y) is the dragon's body centre on screen.
// o: { t, face, scale, breathing, hurt, flap (0..1 wing speed), dead }
export function drawDragon(ctx, x, y, o = {}) {
  const t = o.t || 0;
  const s = o.scale || 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale((o.face < 0 ? -1 : 1) * s, s);
  if (o.dead) ctx.rotate(0.35);
  const red = o.hurt ? '#ff6b5a' : '#c0392b', dark = o.hurt ? '#c0392b' : '#7a1f14';
  const belly = '#f3a83b', memb = o.hurt ? '#ff8a5a' : '#e0622f';
  const flapSpd = o.dead ? 0 : 7 + (o.flap || 1) * 4;
  const fy = o.dead ? -0.3 : 0.3 + 0.7 * Math.sin(t * flapSpd);
  const wing = (ax, ay, sc, col, shadeCol) => {
    const S = [ax, ay];
    const E = [ax - 22 * sc, ay - 48 * fy * sc - 6];
    const Tp = [ax - 82 * sc, ay - 62 * fy * sc + 6];
    const F1 = [ax - 66 * sc, ay - 22 * fy * sc + 16];
    const F2 = [ax - 42 * sc, ay - 6 * fy * sc + 14];
    const B = [ax - 14 * sc, ay + 8];
    ctx.beginPath();
    ctx.moveTo(S[0], S[1]); ctx.lineTo(E[0], E[1]); ctx.lineTo(Tp[0], Tp[1]);
    ctx.quadraticCurveTo((Tp[0] + F1[0]) / 2 + 4, (Tp[1] + F1[1]) / 2 + 6, F1[0], F1[1]);
    ctx.quadraticCurveTo((F1[0] + F2[0]) / 2 + 2, (F1[1] + F2[1]) / 2 + 6, F2[0], F2[1]);
    ctx.quadraticCurveTo((F2[0] + B[0]) / 2, (F2[1] + B[1]) / 2 + 6, B[0], B[1]);
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.4; ctx.stroke();
    line(ctx, S, E, shadeCol, 3);
    line(ctx, E, Tp, shadeCol, 2.4);
    line(ctx, E, F1, shadeCol, 1.6);
    line(ctx, E, F2, shadeCol, 1.6);
  };
  // far wing
  wing(8, -16, 0.9, dark, '#4a120a');
  // tail
  for (let i = 10; i >= 0; i--) {
    const tx = -28 - i * 8.5, ty = 4 + Math.sin(i * 0.55 - t * 3) * 5 + i * 1.6;
    circle(ctx, tx, ty, Math.max(2.5, 13 - i * 1.05), i % 2 ? red : dark, OUTLINE, 1);
    if (i === 10) poly(ctx, [[tx - 4, ty - 3], [tx - 20, ty - 8], [tx - 12, ty + 2], [tx - 18, ty + 10], [tx - 2, ty + 4]], dark, OUTLINE, 1);
  }
  // legs
  const leg = o.dead ? 0 : Math.sin(t * 3) * 2;
  poly(ctx, [[-22, 8], [-12, 10], [-14, 26 + leg], [-24, 26 + leg]], dark, OUTLINE, 1);
  poly(ctx, [[16, 8], [26, 8], [26, 24 - leg], [16, 24 - leg]], dark, OUTLINE, 1);
  for (const cx of [-24, -19, -14]) line(ctx, [cx, 26 + leg], [cx - 2, 30 + leg], '#f1e3c0', 1.6);
  for (const cx of [16, 21, 26]) line(ctx, [cx, 24 - leg], [cx + 2, 28 - leg], '#f1e3c0', 1.6);
  // body
  const g = ctx.createLinearGradient(0, -20, 0, 18);
  g.addColorStop(0, red); g.addColorStop(1, dark);
  ctx.beginPath(); ctx.ellipse(0, 0, 38, 19, 0, 0, Math.PI * 2);
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(4, 8, 28, 9, 0, 0, Math.PI); ctx.fillStyle = belly; ctx.fill();
  for (let i = -3; i <= 3; i++) line(ctx, [4 + i * 7, 9], [4 + i * 7, 16], 'rgba(150,80,20,0.6)', 1);
  // back spikes
  for (let i = 0; i < 6; i++) { const sx = -26 + i * 10; poly(ctx, [[sx - 4, -15 + Math.abs(i - 3) * 0.8], [sx, -26 + Math.abs(i - 3)], [sx + 4, -16 + Math.abs(i - 3) * 0.8]], '#f1e3c0', OUTLINE, 0.8); }
  // neck
  for (let i = 0; i <= 5; i++) {
    const k = i / 5;
    circle(ctx, 26 + k * 28, -6 - k * 28 + Math.sin(k * 3) * 2, 12 - k * 3.5, i % 2 ? red : dark, OUTLINE, 1);
  }
  ctx.beginPath(); for (let i = 0; i <= 5; i++) { const k = i / 5; const nx = 30 + k * 28, ny = 2 - k * 28; i ? ctx.lineTo(nx, ny) : ctx.moveTo(nx, ny); }
  ctx.strokeStyle = belly; ctx.lineWidth = 5; ctx.stroke();
  // head
  const jaw = o.breathing ? 0.45 + Math.sin(t * 30) * 0.05 : 0.08;
  ctx.save(); ctx.translate(64, -36);
  // horns
  ctx.beginPath(); ctx.moveTo(-6, -8); ctx.quadraticCurveTo(-16, -18, -22, -14); ctx.lineWidth = 4; ctx.strokeStyle = '#f1e3c0'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1, -9); ctx.quadraticCurveTo(-8, -24, -16, -24); ctx.lineWidth = 3.4; ctx.stroke();
  // lower jaw
  ctx.save(); ctx.rotate(jaw);
  poly(ctx, [[-6, 2], [24, 2], [20, 8], [-4, 9]], dark, OUTLINE, 1);
  for (const tx of [6, 12, 18]) poly(ctx, [[tx, 2], [tx + 2, -1.5], [tx + 4, 2]], '#fff', null);
  ctx.restore();
  // skull + snout
  poly(ctx, [[-12, -2], [-8, -11], [6, -12], [26, -6], [28, 0], [24, 3], [-10, 4]], red, OUTLINE, 1.2);
  poly(ctx, [[0, -12], [18, -8], [16, -5], [0, -7]], dark, null);
  circle(ctx, 24, -4, 1.4, '#2a0a05');
  if (o.breathing || Math.sin(t * 1.3) > 0.7) { circle(ctx, 30, -5, 2.5, 'rgba(120,110,100,0.5)'); circle(ctx, 34, -8, 3.5, 'rgba(120,110,100,0.35)'); }
  // eye
  ellipse(ctx, 2, -6, 4, 3, o.dead ? '#7a5a40' : '#ffe14a', OUTLINE, 0.8);
  if (!o.dead) line(ctx, [2, -8.5], [2, -3.5], '#1a0a05', 1.4);
  ctx.restore();
  // near wing
  wing(2, -14, 1.05, memb, dark);
  ctx.restore();
}
// Mouth position relative to the body centre (for the fire breath), already flipped by facing.
export function dragonMouth(face, scale = 1) { return [face * 92 * scale, -34 * scale]; }

// Flames: a cone of fire from (x0,y0) towards angle `ang` (radians), length `len`. k = 0..1 life of the breath.
export function drawFlames(ctx, x0, y0, ang, len, t, k = 1, spread = 0.38) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const n = 26;
  for (let i = 0; i < n; i++) {
    const ph = (i / n + t * 2.4) % 1;
    const d = ph * len * k;
    const a = ang + Math.sin(i * 12.9898 + t * 9) * spread * ph;
    const x = x0 + Math.cos(a) * d, y = y0 + Math.sin(a) * d * 0.85;
    const r = 5 + ph * 22;
    const col = ph < 0.25 ? `rgba(255,240,150,${0.85 * (1 - ph)})` : ph < 0.6 ? `rgba(255,150,40,${0.7 * (1 - ph)})` : `rgba(220,60,20,${0.6 * (1 - ph)})`;
    circle(ctx, x, y, r, col);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- Mount Emberfang
let volcanoCache = null;
// Anchored at the middle of the mountain's base. About 660 x 430 world px.
export function volcanoSprite() {
  if (volcanoCache) return volcanoCache;
  volcanoCache = makeSprite(700, 470, 350, 420, (ctx) => {
    const r = mulberry32(31337);
    ellipse(ctx, 10, 6, 330, 60, 'rgba(20,10,5,0.25)');
    // back rocky peaks
    polyV(ctx, [[-300, 0], [-250, -90], [-185, -205], [-150, -228], [-110, -190], [-60, -110], [-20, 0]], '#7a6d66', '#4a403b', OUTLINE, 1.4);
    poly(ctx, [[-185, -205], [-150, -228], [-110, -190], [-135, -186], [-160, -200]], '#e8e4de', OUTLINE, 1);
    polyV(ctx, [[40, 0], [120, -120], [205, -205], [240, -190], [300, -70], [330, 0]], '#7a6d66', '#4a403b', OUTLINE, 1.4);
    poly(ctx, [[205, -205], [240, -190], [228, -172], [212, -184], [196, -190]], '#e8e4de', OUTLINE, 1);
    // main cone
    const cone = [[-300, 4], [-230, -58], [-160, -150], [-112, -235], [-78, -300], [-62, -336], [62, -336], [84, -292], [118, -228], [170, -140], [238, -56], [306, 4]];
    polyV(ctx, cone, '#6e4c3c', '#33261f', OUTLINE, 2);
    // shading on the right side
    poly(ctx, [[0, -336], [62, -336], [84, -292], [118, -228], [170, -140], [238, -56], [306, 4], [40, 4]], 'rgba(0,0,0,0.18)', null);
    // rock texture
    for (let i = 0; i < 140; i++) {
      const yy = -r() * 320, half = 62 + (yy + 336) * 0.72;
      const xx = (r() - 0.5) * 2 * half * 0.9;
      line(ctx, [xx, yy], [xx + 6 + r() * 8, yy + 2 + r() * 3], 'rgba(20,10,5,0.35)', 1.2);
    }
    // glowing lava streams
    const stream = (pts, w) => {
      for (const [lw, col] of [[w + 6, 'rgba(255,90,20,0.35)'], [w, '#ff6a1a'], [w * 0.45, '#ffd24a']]) {
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
        ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
        ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
      }
    };
    stream([[-30, -332], [-48, -280], [-40, -230], [-70, -170], [-62, -110], [-100, -50], [-96, -4]], 10);
    stream([[24, -332], [36, -270], [20, -210], [44, -150], [30, -90], [58, -30], [50, 0]], 8);
    stream([[-8, -334], [-4, -300], [-16, -262], [-6, -226]], 6);
    // lava pool at the foot
    ellipse(ctx, -95, 4, 46, 11, '#ff6a1a', OUTLINE, 1.2);
    ellipse(ctx, -95, 3, 30, 6, '#ffd24a');
    // crater
    ellipse(ctx, 0, -336, 64, 16, '#2a1a14', OUTLINE, 1.6);
    const cg = ctx.createRadialGradient(0, -336, 4, 0, -336, 52);
    cg.addColorStop(0, '#fff4a0'); cg.addColorStop(0.45, '#ffb030'); cg.addColorStop(1, '#e0401a');
    ctx.beginPath(); ctx.ellipse(0, -335, 50, 10, 0, 0, Math.PI * 2); ctx.fillStyle = cg; ctx.fill();
    // rocks at the base
    for (let i = 0; i < 26; i++) {
      const xx = (r() - 0.5) * 560, yy = -r() * 18;
      ellipse(ctx, xx, yy, 6 + r() * 9, 4 + r() * 4, r() < 0.5 ? '#4a3c36' : '#5e4c44', OUTLINE, 0.8);
    }
    // the treasure cave on the right flank
    const cx = 205, cy = -30;
    ctx.beginPath(); ctx.moveTo(cx - 46, cy + 22); ctx.quadraticCurveTo(cx - 48, cy - 44, cx, cy - 50); ctx.quadraticCurveTo(cx + 48, cy - 44, cx + 46, cy + 22); ctx.closePath();
    ctx.fillStyle = '#5b4a40'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx - 34, cy + 22); ctx.quadraticCurveTo(cx - 34, cy - 32, cx, cy - 37); ctx.quadraticCurveTo(cx + 34, cy - 32, cx + 34, cy + 22); ctx.closePath();
    const ig = ctx.createRadialGradient(cx, cy + 10, 4, cx, cy, 44);
    ig.addColorStop(0, '#5a3a12'); ig.addColorStop(1, '#120a06');
    ctx.fillStyle = ig; ctx.fill();
    for (let i = 0; i < 9; i++) { const a = Math.PI + (i / 8) * Math.PI; ellipse(ctx, cx + Math.cos(a) * 40, cy - 6 + Math.sin(a) * 44, 7, 5, '#6e5e54', OUTLINE, 0.8); }
  }, 1.6);
  return volcanoCache;
}
export const VOLCANO_CAVE_OFFSET = [205, -30];

// Heap of gold in the cave mouth (drawn while the dragons still guard it).
export function drawHoard(ctx, x, y, t) {
  ellipse(ctx, x, y + 14, 30, 8, '#c9962a', OUTLINE, 1);
  ellipse(ctx, x - 4, y + 10, 22, 8, '#f2c94c');
  ellipse(ctx, x + 6, y + 6, 12, 6, '#ffe27a');
  poly(ctx, [[x - 22, y + 2], [x - 6, y + 2], [x - 6, y + 14], [x - 22, y + 14]], '#8a5a2a', OUTLINE, 1);
  poly(ctx, [[x - 23, y + 2], [x - 5, y + 2], [x - 8, y - 4], [x - 20, y - 4]], '#a06a30', OUTLINE, 1);
  line(ctx, [x - 14, y - 4], [x - 14, y + 14], '#f2c94c', 1.6);
  for (let i = 0; i < 4; i++) {
    const a = t * 2 + i * 1.7, k = (Math.sin(a) + 1) / 2;
    const sx = x - 20 + i * 13, sy = y + 4 + (i % 2) * 6;
    ctx.globalAlpha = k;
    line(ctx, [sx - 4 * k, sy], [sx + 4 * k, sy], '#fffbe0', 1.4);
    line(ctx, [sx, sy - 4 * k], [sx, sy + 4 * k], '#fffbe0', 1.4);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- tree stump
let stumpCache = null;
export function stumpSprite() {
  if (stumpCache) return stumpCache;
  stumpCache = makeSprite(30, 22, 15, 15, (ctx) => {
    ellipse(ctx, 2, 1, 10, 4, 'rgba(20,40,10,0.22)');
    poly(ctx, [[-6, 0], [-6, -7], [6, -7], [6, 0]], '#7a5232', OUTLINE, 0.8);
    ellipse(ctx, 0, 0, 6, 2.6, '#7a5232');
    ellipse(ctx, 0, -7, 6, 2.6, '#d9b27a', OUTLINE, 0.8);
    ellipse(ctx, 0, -7, 3.2, 1.3, null, 'rgba(120,80,40,0.7)', 0.6);
    line(ctx, [7, -1], [11, 1], '#6b4a2a', 1.6);
  });
  return stumpCache;
}
