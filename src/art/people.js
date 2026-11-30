// Villagers, soldiers, the King and portraits.
import { circle, ellipse, line, poly, OUTLINE } from './draw.js';
import { shade } from '../core/util.js';
import { catapultShape } from './buildings.js';

export const SKINS = ['#f3d2b3', '#e8bf9a', '#d9a77c', '#c18a5f', '#f0c8a0', '#9a6a48'];
export const HAIRS = ['#2a1d14', '#4a3020', '#7a4a20', '#c08a3a', '#d9b36a', '#8a3a1a', '#1a1a1a'];

// look: { skin, hair, female, stage(0-3), tunic }
export function drawPerson(ctx, x, y, look, o = {}) {
  const t = o.t || 0;
  const st = look.stage;
  const s = st === 0 ? 0.5 : st === 1 ? 0.72 : 1;
  ctx.save();
  ctx.translate(x, y);
  if (o.face < 0) ctx.scale(-1, 1);
  ctx.scale(s, s);
  if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
  ellipse(ctx, 0, 0, 6, 2.2, 'rgba(0,0,0,0.22)');
  const walk = o.moving ? Math.sin(o.phase || 0) : 0;
  const elder = st === 3;
  const tunic = look.tunic || '#8c8c8c';
  // legs
  if (!o.sit) {
    line(ctx, [-1.8, -8], [-1.8 + walk * 2.2, -0.5], '#4a3a2a', 2.2);
    line(ctx, [1.8, -8], [1.8 - walk * 2.2, -0.5], '#4a3a2a', 2.2);
  }
  // body
  const bodyTop = -19 + (elder ? 1 : 0);
  if (look.female) {
    poly(ctx, [[-4, bodyTop + 2], [4, bodyTop + 2], [6.5, -3], [-6.5, -3]], tunic, OUTLINE, 0.8);
    poly(ctx, [[-4.5, -9], [4.5, -9], [6.5, -3], [-6.5, -3]], shade(tunic, 0.85), null);
    line(ctx, [-4.5, -10], [4.5, -10], '#f3ead8', 1.2); // apron tie
  } else {
    poly(ctx, [[-4.2, bodyTop + 2], [4.2, bodyTop + 2], [4.8, -7], [-4.8, -7]], tunic, OUTLINE, 0.8);
    line(ctx, [-4.6, -9], [4.6, -9], '#5a3a22', 1.4); // belt
  }
  // arms + tool
  const act = o.action;
  const swing = act ? Math.sin(t * 7) : 0;
  const armA = act === 'chop' || act === 'hammer' || act === 'farm' || act === 'mine' ? -1.6 + swing * 1.1 : walk * 0.5;
  const ax = Math.sin(armA) * 7, ay = bodyTop + 4 + Math.cos(armA) * 7;
  line(ctx, [-4, bodyTop + 4], [-4 - walk * 1.5, bodyTop + 11], shade(tunic, 0.8), 2);
  line(ctx, [4, bodyTop + 4], [4 + ax * 0.6, ay], shade(tunic, 0.8), 2);
  circle(ctx, 4 + ax * 0.6, ay, 1.3, look.skin);
  if (act === 'chop' || act === 'mine') {
    const ex = 4 + ax * 1.5, ey = ay - Math.cos(armA) * 4;
    line(ctx, [4 + ax * 0.6, ay], [ex, ey], '#6b4a2a', 1.3);
    poly(ctx, [[ex - 1.5, ey - 1.5], [ex + 2.5, ey - 2.5], [ex + 1.5, ey + 1.5]], act === 'mine' ? '#8a9198' : '#c8d0d8', OUTLINE, 0.5);
  } else if (act === 'hammer') {
    const ex = 4 + ax * 1.3, ey = ay - Math.cos(armA) * 3;
    line(ctx, [4 + ax * 0.6, ay], [ex, ey], '#6b4a2a', 1.2);
    ctx.fillStyle = '#4a4a50'; ctx.fillRect(ex - 2, ey - 1.5, 4, 3);
  } else if (act === 'farm') {
    const ex = 4 + ax * 1.6, ey = ay + 4;
    line(ctx, [4 + ax * 0.6, ay - 3], [ex, ey], '#6b4a2a', 1.2);
    line(ctx, [ex, ey], [ex + 3, ey + 1], '#8a9198', 1.6);
  } else if (act === 'fish') {
    line(ctx, [5, bodyTop + 8], [16, bodyTop - 6], '#5a3a22', 1);
    const b = Math.sin(t * 1.4) * 1.5;
    ctx.beginPath(); ctx.moveTo(16, bodyTop - 6); ctx.quadraticCurveTo(20, bodyTop + 4, 21, 6 + b); ctx.strokeStyle = 'rgba(240,240,240,0.7)'; ctx.lineWidth = 0.5; ctx.stroke();
  } else if (act === 'sell') {
    circle(ctx, 6, bodyTop + 9, 2.4, '#e74c3c', OUTLINE, 0.5);
  } else if (act === 'pray') {
    circle(ctx, 0, bodyTop + 8, 1.6, look.skin);
  } else if (act === 'guard') {
    line(ctx, [5, bodyTop + 12], [5, bodyTop - 10], '#6b4a2a', 1.2);
    poly(ctx, [[3.8, bodyTop - 10], [6.2, bodyTop - 10], [5, bodyTop - 14]], '#c8d0d8', OUTLINE, 0.5);
  } else if (elder) {
    line(ctx, [6, bodyTop + 10], [7.5, -0.5], '#6b4a2a', 1.3); // walking stick
  }
  // head
  const hy = bodyTop - 3.5 + (elder ? 1 : 0);
  circle(ctx, 0, hy, 4.4, look.skin, OUTLINE, 0.8);
  const hair = elder ? '#d8d8d8' : look.hair;
  if (look.female) {
    ctx.beginPath(); ctx.arc(0, hy - 0.5, 4.8, Math.PI * 0.95, Math.PI * 2.05); ctx.fillStyle = hair; ctx.fill();
    ellipse(ctx, -3.8, hy + 2.5, 1.6, 3.4, hair);
    if (st >= 2) ellipse(ctx, 0, hy - 3.2, 5, 2, '#f3ead8', OUTLINE, 0.5); // coif
  } else {
    ctx.beginPath(); ctx.arc(0, hy - 0.8, 4.6, Math.PI * 1.0, Math.PI * 2.0); ctx.fillStyle = hair; ctx.fill();
    if (look.hat) ellipse(ctx, 0, hy - 4, 5.5, 2, look.hat, OUTLINE, 0.5);
  }
  circle(ctx, 1.8, hy - 0.3, 0.55, '#2a1a10');
  if (o.sleep) { ctx.restore(); return; }
  ctx.restore();
}

// ---------- soldiers (battle + map) ----------
export function drawSoldier(ctx, x, y, type, col, o = {}) {
  const t = o.t || 0;
  ctx.save();
  ctx.translate(x, y);
  if (o.face < 0) ctx.scale(-1, 1);
  const sc = o.scale || 1;
  ctx.scale(sc, sc);
  const walk = o.moving ? Math.sin(t * 12 + (o.seed || 0)) : 0;
  const atk = o.attack || 0; // 0..1
  if (type === 'catapult') {
    ellipse(ctx, 0, 0, 13, 4, 'rgba(0,0,0,0.25)');
    catapultShape(ctx, 0, -3, 1, -0.9 + atk * 2.2, '#8a6238');
    // team pennant
    line(ctx, [-8, -3], [-8, -22], '#4a3a2a', 1);
    poly(ctx, [[-8, -22], [0, -19], [-8, -16]], col, OUTLINE, 0.5);
    ctx.restore(); return;
  }
  if (type === 'knight') {
    ellipse(ctx, 0, 0, 11, 3.5, 'rgba(0,0,0,0.25)');
    const legs = [-6, -3, 4, 7];
    legs.forEach((dx, i) => line(ctx, [dx, -7], [dx + (i % 2 ? -walk : walk) * 2.5, 0], '#4a3020', 1.8));
    ellipse(ctx, 0, -10, 9.5, 5, o.horse || '#8a5a32', OUTLINE, 0.8);
    poly(ctx, [[-9, -12], [9, -12], [8, -6], [-8, -6]], col, null); // caparison
    poly(ctx, [[6, -12], [11, -21], [14.5, -19], [10, -9]], o.horse || '#8a5a32', OUTLINE, 0.7);
    line(ctx, [7, -13], [11, -22], '#2a1a10', 1.8);
    // rider
    ellipse(ctx, -1, -18, 4, 5, '#b8c0c8', OUTLINE, 0.7);
    circle(ctx, -1, -25, 3.6, '#c8d0d8', OUTLINE, 0.7);
    line(ctx, [-3, -25], [1.5, -25], '#333', 0.8);
    poly(ctx, [[-1, -29], [-3, -33], [1, -30]], col, null); // plume
    const la = -0.4 + atk * 0.9;
    line(ctx, [1, -19], [1 + Math.cos(la) * 18, -19 + Math.sin(la) * 18], '#8a6238', 1.4);
    ctx.restore(); return;
  }
  ellipse(ctx, 0, 0, 6, 2.2, 'rgba(0,0,0,0.25)');
  line(ctx, [-1.8, -7], [-1.8 + walk * 2.2, -0.5], '#3a3a40', 2.2);
  line(ctx, [1.8, -7], [1.8 - walk * 2.2, -0.5], '#3a3a40', 2.2);
  if (type === 'bandit') {
    poly(ctx, [[-4, -17], [4, -17], [5, -6], [-5, -6]], '#6b5a3a', OUTLINE, 0.8);
    circle(ctx, 0, -20.5, 3.8, '#e0b48a', OUTLINE, 0.7);
    ctx.beginPath(); ctx.arc(0, -21, 4.4, Math.PI, Math.PI * 2); ctx.fillStyle = col; ctx.fill(); // hood
    line(ctx, [-2, -19.5], [3, -19.5], '#333', 1.4); // mask
  } else {
    poly(ctx, [[-4.2, -17], [4.2, -17], [4.8, -6], [-4.8, -6]], col, OUTLINE, 0.8);
    line(ctx, [0, -17], [0, -6], shade(col, 1.3), 1);
    circle(ctx, 0, -20.5, 3.8, '#f0c8a0', OUTLINE, 0.7);
    ctx.beginPath(); ctx.arc(0, -21.2, 4.2, Math.PI, Math.PI * 2); ctx.fillStyle = '#b8c0c8'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.6; ctx.stroke();
    line(ctx, [0, -25], [0, -22], '#8a9198', 1);
  }
  if (type === 'archer') {
    const pull = atk;
    ctx.beginPath(); ctx.arc(6 - pull * 1, -13, 7, -1.3, 1.3); ctx.strokeStyle = '#7a4a1a'; ctx.lineWidth = 1.3; ctx.stroke();
    line(ctx, [6 - pull + Math.cos(-1.3) * 7, -13 + Math.sin(-1.3) * 7], [3 - pull * 3, -13], '#eee', 0.5);
    line(ctx, [3 - pull * 3, -13], [6 - pull + Math.cos(1.3) * 7, -13 + Math.sin(1.3) * 7], '#eee', 0.5);
    line(ctx, [-3, -15], [3 - pull * 3, -13], shade(col, 0.8), 1.8);
  } else {
    // sword & shield
    const a = -1.2 + atk * 2.4;
    const hx = 4, hy = -13;
    line(ctx, [hx, hy], [hx + Math.cos(a) * 11, hy + Math.sin(a) * 11], '#dfe6ec', 1.6);
    line(ctx, [hx - Math.sin(a) * 2, hy + Math.cos(a) * 2], [hx + Math.sin(a) * 2, hy - Math.cos(a) * 2], '#8a6238', 1.4);
    if (type !== 'bandit') {
      ellipse(ctx, -4.5, -12, 3.6, 5, col, OUTLINE, 0.7);
      circle(ctx, -4.5, -12, 1.2, '#f2c94c');
    }
  }
  ctx.restore();
}

export function drawKing(ctx, x, y, o = {}) {
  const t = o.t || 0;
  ctx.save();
  ctx.translate(x, y);
  if (o.face < 0) ctx.scale(-1, 1);
  ctx.scale(1.45, 1.45);
  const walk = o.moving ? Math.sin(t * 11) : 0;
  ellipse(ctx, 0, 0, 8, 2.8, 'rgba(0,0,0,0.3)');
  // cape
  poly(ctx, [[-4, -18], [3, -18], [1 - walk, -2], [-9 - walk * 2, -1]], '#a01d2e', OUTLINE, 0.8);
  line(ctx, [-1.8, -7], [-1.8 + walk * 2.4, -0.5], '#2a2a40', 2.4);
  line(ctx, [1.8, -7], [1.8 - walk * 2.4, -0.5], '#2a2a40', 2.4);
  poly(ctx, [[-4.5, -18], [4.5, -18], [5, -6], [-5, -6]], '#2f6fd1', OUTLINE, 0.8);
  line(ctx, [-5, -10], [5, -10], '#f2c94c', 1.4);
  poly(ctx, [[-1.5, -17], [1.5, -17], [0, -13]], '#f2c94c', null);
  circle(ctx, 0, -21.5, 4.2, '#f0c8a0', OUTLINE, 0.8);
  ellipse(ctx, 0.5, -18.8, 3.6, 2.4, '#7a4a20'); // beard
  circle(ctx, 1.8, -22.3, 0.55, '#2a1a10');
  // crown
  poly(ctx, [[-4, -25], [-4.4, -30], [-2, -27.5], [0, -31.5], [2, -27.5], [4.4, -30], [4, -25]], '#f2c94c', OUTLINE, 0.6);
  circle(ctx, 0, -27, 0.9, '#d9382c');
  // sword swing
  const sw = o.swing || 0; // 0..1
  const a = sw > 0 ? -2.2 + sw * 3.6 : -1.0;
  line(ctx, [4, -13], [4 + Math.cos(a) * 15, -13 + Math.sin(a) * 15], '#f4f8fb', 2.2);
  line(ctx, [4 - Math.sin(a) * 2.6, -13 + Math.cos(a) * 2.6], [4 + Math.sin(a) * 2.6, -13 - Math.cos(a) * 2.6], '#d4a837', 1.6);
  if (sw > 0 && sw < 0.8) {
    ctx.beginPath(); ctx.arc(4, -13, 16, -2.2, a); ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - sw)})`; ctx.lineWidth = 4; ctx.stroke();
  }
  ellipse(ctx, -5, -12, 3.6, 5, '#2f6fd1', OUTLINE, 0.7);
  circle(ctx, -5, -12, 1.4, '#f2c94c');
  ctx.restore();
}

export function drawCommander(ctx, x, y, cape, o = {}) {
  const t = o.t || 0;
  ctx.save();
  ctx.translate(x, y);
  if (o.face < 0) ctx.scale(-1, 1);
  ctx.scale(1.2, 1.2);
  if (o.wounded) { ctx.rotate(-1.3); ctx.globalAlpha = 0.85; }
  const walk = o.moving ? Math.sin(t * 11) : 0;
  ellipse(ctx, 0, 0, 7, 2.5, 'rgba(0,0,0,0.3)');
  poly(ctx, [[-4, -18], [3, -18], [1 - walk, -3], [-8 - walk * 2, -2]], cape, OUTLINE, 0.8);
  line(ctx, [-1.8, -7], [-1.8 + walk * 2.2, -0.5], '#3a3a40', 2.3);
  line(ctx, [1.8, -7], [1.8 - walk * 2.2, -0.5], '#3a3a40', 2.3);
  poly(ctx, [[-4.4, -18], [4.4, -18], [5, -6], [-5, -6]], '#c8d0d8', OUTLINE, 0.8);
  circle(ctx, 0, -21.5, 4, '#f0c8a0', OUTLINE, 0.8);
  ctx.beginPath(); ctx.arc(0, -22.3, 4.4, Math.PI, Math.PI * 2); ctx.fillStyle = '#c8d0d8'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.6; ctx.stroke();
  poly(ctx, [[0, -26], [-3, -31], [3, -30]], cape, OUTLINE, 0.5);
  const a = -1.2 + (o.attack || 0) * 2.4;
  line(ctx, [4, -13], [4 + Math.cos(a) * 13, -13 + Math.sin(a) * 13], '#eef3f7', 1.8);
  ctx.restore();
}

// ---------- portraits (for panels) ----------
const pcache = new Map();
export function portrait(key, look, size = 96) {
  const k = key + '|' + size;
  if (pcache.has(k)) return pcache.get(k);
  const c = document.createElement('canvas');
  c.width = size * 2; c.height = size * 2;
  const ctx = c.getContext('2d');
  ctx.scale(size * 2 / 100, size * 2 / 100);
  const bg = ctx.createRadialGradient(50, 40, 10, 50, 50, 70);
  bg.addColorStop(0, look.bg1 || '#f6e7c1'); bg.addColorStop(1, look.bg2 || '#c9a66b');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 100, 100);
  const elder = look.stage === 3, child = look.stage <= 1;
  const hs = child ? 0.85 : 1;
  ctx.translate(50, 56);
  ctx.scale(hs, hs);
  // shoulders
  ctx.beginPath(); ctx.moveTo(-40, 50); ctx.quadraticCurveTo(-36, 18, 0, 16); ctx.quadraticCurveTo(36, 18, 40, 50); ctx.closePath();
  ctx.fillStyle = look.armor ? '#b8c0c8' : (look.tunic || '#8a6a4a'); ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.stroke();
  if (look.cape) { ctx.beginPath(); ctx.moveTo(-40, 50); ctx.quadraticCurveTo(-38, 24, -20, 18); ctx.lineTo(-24, 50); ctx.closePath(); ctx.fillStyle = look.cape; ctx.fill(); ctx.beginPath(); ctx.moveTo(40, 50); ctx.quadraticCurveTo(38, 24, 20, 18); ctx.lineTo(24, 50); ctx.closePath(); ctx.fill(); }
  // neck & head
  ctx.fillStyle = look.skin; ctx.fillRect(-7, 6, 14, 14);
  ellipse(ctx, 0, -8, 20, 23, look.skin, OUTLINE, 1.5);
  const hair = elder ? '#dcdcdc' : look.hair;
  if (look.helm) {
    ctx.beginPath(); ctx.arc(0, -12, 22, Math.PI, Math.PI * 2); ctx.lineTo(22, -2); ctx.lineTo(-22, -2); ctx.closePath();
    ctx.fillStyle = '#b8c0c8'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
    ctx.fillStyle = '#8a9198'; ctx.fillRect(-2, -34, 4, 32);
  } else if (look.female) {
    ctx.beginPath(); ctx.arc(0, -12, 22, Math.PI * 0.9, Math.PI * 2.1); ctx.fillStyle = hair; ctx.fill();
    ellipse(ctx, -19, 6, 6, 16, hair); ellipse(ctx, 19, 6, 6, 16, hair);
    if (!child && !look.noCoif) { ctx.beginPath(); ctx.arc(0, -14, 23, Math.PI * 1.05, Math.PI * 1.95); ctx.lineWidth = 6; ctx.strokeStyle = '#f3ead8'; ctx.stroke(); }
  } else {
    ctx.beginPath(); ctx.arc(0, -13, 21, Math.PI * 1.02, Math.PI * 1.98); ctx.lineTo(18, -10); ctx.quadraticCurveTo(0, -22, -18, -10); ctx.closePath(); ctx.fillStyle = hair; ctx.fill();
  }
  // face
  circle(ctx, -7, -8, 2.2, '#2a1a10'); circle(ctx, 7, -8, 2.2, '#2a1a10');
  circle(ctx, -6.3, -8.7, 0.7, '#fff'); circle(ctx, 7.7, -8.7, 0.7, '#fff');
  if (elder) { line(ctx, [-12, -14], [-3, -15], '#9a8a7a', 1.2); line(ctx, [3, -15], [12, -14], '#9a8a7a', 1.2); }
  ellipse(ctx, -11, 0, 3.5, 2, 'rgba(230,120,110,0.35)'); ellipse(ctx, 11, 0, 3.5, 2, 'rgba(230,120,110,0.35)');
  if (look.beard && !child) {
    ctx.beginPath(); ctx.moveTo(-17, -4); ctx.quadraticCurveTo(-16, 20, 0, 18); ctx.quadraticCurveTo(16, 20, 17, -4); ctx.quadraticCurveTo(0, 6, -17, -4);
    ctx.fillStyle = elder ? '#e0e0e0' : hair; ctx.fill();
  }
  ctx.beginPath(); ctx.arc(0, 2, 6, 0.2, Math.PI - 0.2); ctx.strokeStyle = '#7a3a2a'; ctx.lineWidth = 1.6; ctx.stroke();
  if (look.crown) {
    poly(ctx, [[-18, -28], [-20, -44], [-10, -34], [0, -48], [10, -34], [20, -44], [18, -28]], '#f2c94c', OUTLINE, 1.2);
    circle(ctx, 0, -36, 2.4, '#d9382c');
  }
  const url = c.toDataURL();
  pcache.set(k, url);
  return url;
}
