// Trees, bushes, animals, boats, clouds.
import { makeSprite, circle, ellipse, line, poly, radial, OUTLINE } from './draw.js';
import { shade } from '../core/util.js';

const cache = new Map();

function blob(ctx, x, y, r, c1, c2) {
  circle(ctx, x, y, r, radial(ctx, x, y, r, c1, c2), 'rgba(30,50,20,0.55)', 0.9);
}

export function treeSprite(kind, variant = 0, night = false) {
  const key = kind + variant;
  let s = cache.get(key);
  if (s) return s;
  s = makeSprite(70, 96, 35, 86, (ctx) => {
    ellipse(ctx, 4, 0, 20, 8, 'rgba(20,40,10,0.22)');
    if (kind === 'pine') {
      line(ctx, [0, 0], [0, -14], '#6b4a2a', 5);
      const greens = ['#2f6b3a', '#3a7d44', '#4a9250'];
      for (let i = 0; i < 4; i++) {
        const y = -10 - i * 14, w = 22 - i * 4.5;
        poly(ctx, [[-w, y], [w, y], [0, y - 24]], greens[i % 3], 'rgba(20,40,20,0.7)');
        poly(ctx, [[-w * 0.15, y - 2], [w, y], [0, y - 24]], 'rgba(0,0,0,0.12)', null);
      }
    } else if (kind === 'birch') {
      line(ctx, [0, 0], [0, -34], '#f1efe8', 5);
      for (let i = 0; i < 5; i++) line(ctx, [-2.5, -5 - i * 6], [0.5, -5 - i * 6], '#333', 1.2);
      blob(ctx, -8, -38, 11, '#c9e27a', '#7fae45');
      blob(ctx, 8, -40, 11, '#c9e27a', '#7fae45');
      blob(ctx, 0, -50, 12, '#d6ea8a', '#88b84a');
    } else {
      // oak / apple
      const v = variant % 3;
      line(ctx, [0, 0], [0, -22], '#6b4a2a', 6);
      line(ctx, [0, -16], [-7, -26], '#6b4a2a', 3);
      line(ctx, [0, -18], [7, -28], '#6b4a2a', 3);
      const c1 = ['#9fd36a', '#a8d870', '#8fca5f'][v], c2 = ['#3f8a3a', '#4a9440', '#367f34'][v];
      blob(ctx, -12, -30, 13, c1, c2);
      blob(ctx, 12, -31, 13, c1, c2);
      blob(ctx, 0, -27, 13, c1, c2);
      blob(ctx, -6, -44, 14, c1, c2);
      blob(ctx, 8, -45, 13, c1, c2);
      blob(ctx, 1, -55, 11, c1, c2);
      if (kind === 'apple') {
        for (const [x, y] of [[-12, -32], [10, -36], [2, -48], [-6, -42], [12, -26], [-2, -30]]) circle(ctx, x, y, 2.3, '#d9382c', 'rgba(80,10,10,0.6)', 0.5);
      }
    }
  });
  cache.set(key, s);
  return s;
}

export function bushSprite(v = 0) {
  const key = 'bush' + v;
  let s = cache.get(key);
  if (s) return s;
  s = makeSprite(36, 26, 18, 20, (ctx) => {
    ellipse(ctx, 2, 0, 12, 4, 'rgba(20,40,10,0.2)');
    blob(ctx, -6, -6, 7, '#9fd36a', '#3f8a3a');
    blob(ctx, 5, -6, 7, '#9fd36a', '#3f8a3a');
    blob(ctx, 0, -11, 7, '#a8d870', '#4a9440');
    if (v % 2) for (const [x, y] of [[-6, -8], [4, -11], [6, -4]]) circle(ctx, x, y, 1.6, v % 4 === 1 ? '#ff8fb1' : '#f6f6f6');
  });
  cache.set(key, s);
  return s;
}

// --- animals (drawn every frame; tiny) ---
export function drawAnimal(ctx, kind, x, y, t, face = 1) {
  const bob = Math.sin(t * 6) * 0.6;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);
  ellipse(ctx, 0, 0, 7, 2.5, 'rgba(0,0,0,0.18)');
  if (kind === 'sheep') {
    for (const dx of [-3, 3]) line(ctx, [dx, -3], [dx, 0], '#333', 1.4);
    ellipse(ctx, 0, -6 + bob, 6.5, 4.5, '#f4f1ea', OUTLINE, 0.6);
    circle(ctx, -3, -8 + bob, 2.5, '#fbf9f4'); circle(ctx, 2, -9 + bob, 2.5, '#fbf9f4');
    ellipse(ctx, 6, -7 + bob, 2.4, 2, '#333');
  } else if (kind === 'cow') {
    for (const dx of [-5, -2, 3, 6]) line(ctx, [dx, -4], [dx, 0], '#5a4030', 1.6);
    ellipse(ctx, 0, -7 + bob, 8, 4.5, '#f6f2ea', OUTLINE, 0.6);
    ellipse(ctx, -3, -8 + bob, 3, 2.2, '#3a2a20'); ellipse(ctx, 3, -6 + bob, 2.4, 1.8, '#3a2a20');
    ellipse(ctx, 8.5, -8 + bob, 3, 2.6, '#f6f2ea', OUTLINE, 0.6);
    ellipse(ctx, 10, -7 + bob, 1.6, 1.3, '#e8a0a0');
  } else if (kind === 'pig') {
    for (const dx of [-3, 3]) line(ctx, [dx, -3], [dx, 0], '#c9787a', 1.4);
    ellipse(ctx, 0, -5 + bob, 6, 4, '#f4a7b0', OUTLINE, 0.6);
    ellipse(ctx, 6, -5 + bob, 2, 1.8, '#e88f9a', OUTLINE, 0.5);
  } else if (kind === 'chicken') {
    line(ctx, [0, -2], [0, 0], '#e0a030', 1);
    ellipse(ctx, 0, -4 + bob, 3, 2.4, '#ffffff', OUTLINE, 0.5);
    circle(ctx, 2.5, -6.5 + bob, 1.6, '#ffffff', OUTLINE, 0.4);
    circle(ctx, 2.8, -8 + bob, 0.8, '#d9382c');
    poly(ctx, [[4, -6.5 + bob], [5.5, -6 + bob], [4, -5.5 + bob]], '#e0a030', null);
  } else if (kind === 'horse') {
    for (const dx of [-5, -2, 3, 6]) line(ctx, [dx, -5], [dx, 0], '#4a3020', 1.6);
    ellipse(ctx, 0, -8 + bob, 8, 4.5, '#8a5a32', OUTLINE, 0.6);
    poly(ctx, [[5, -10 + bob], [9, -16 + bob], [12, -14 + bob], [8, -7 + bob]], '#8a5a32', OUTLINE, 0.6);
  }
  ctx.restore();
}

export function drawBoat(ctx, x, y, t, withFisher = true, flip = false) {
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 2) * 0.8);
  if (flip) ctx.scale(-1, 1);
  ellipse(ctx, 0, 2, 16, 4, 'rgba(255,255,255,0.25)');
  ctx.beginPath();
  ctx.moveTo(-15, -4); ctx.quadraticCurveTo(-12, 4, 0, 4); ctx.quadraticCurveTo(12, 4, 16, -6); ctx.lineTo(-15, -4); ctx.closePath();
  ctx.fillStyle = '#8a5a32'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.8; ctx.stroke();
  line(ctx, [-13, -2], [14, -4], '#b07a45', 1);
  if (withFisher) {
    // seated fisherman with rod
    ellipse(ctx, -2, -8, 3.5, 4.5, '#3d6f8f', OUTLINE, 0.6);
    circle(ctx, -2, -14, 2.8, '#f0c8a0', OUTLINE, 0.6);
    ellipse(ctx, -2, -16, 3.4, 1.5, '#c9a24a');
    const bob = Math.sin(t * 1.3) * 2;
    line(ctx, [0, -9], [16, -22], '#5a3a22', 1);
    ctx.beginPath(); ctx.moveTo(16, -22); ctx.quadraticCurveTo(20, -12, 22, -2 + bob); ctx.strokeStyle = 'rgba(240,240,240,0.7)'; ctx.lineWidth = 0.5; ctx.stroke();
    circle(ctx, 22, -2 + bob, 1, '#d9382c');
  }
  ctx.restore();
}

export function drawCloud(ctx, x, y, s, alpha = 0.85) {
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const [dx, dy, r] of [[-30, 0, 18], [-10, -10, 24], [14, -6, 20], [32, 2, 15], [0, 6, 18]]) {
    circle(ctx, x + dx * s, y + dy * s, r * s, '#ffffff');
  }
  ctx.restore();
}

export function drawBird(ctx, x, y, t, col = '#2a2a2a', s = 1) {
  const f = Math.sin(t * 12) * 3 * s;
  ctx.beginPath();
  ctx.moveTo(x - 5 * s, y - f); ctx.quadraticCurveTo(x - 2 * s, y - 2 * s, x, y);
  ctx.quadraticCurveTo(x + 2 * s, y - 2 * s, x + 5 * s, y - f);
  ctx.strokeStyle = col; ctx.lineWidth = 1.2 * s; ctx.stroke();
}

export { shade };
