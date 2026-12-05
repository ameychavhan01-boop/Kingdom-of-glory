// Art for enemy towns: joined-up stone walls, catapult towers, rubble.
import { makeSprite, P, poly, box, line, circle, ellipse, footShadow, tower, OUTLINE } from './draw.js';
import { catapultShape } from './buildings.js';
import { shade } from '../core/util.js';

const cache = new Map();

// mask bits: 1 = wall at +x, 2 = wall at -x, 4 = wall at +y, 8 = wall at -y
export function wallSprite(mask, level = 1) {
  const key = 'w' + mask + '|' + level;
  if (cache.has(key)) return cache.get(key);
  const col = level >= 3 ? '#9a9488' : level === 2 ? '#a9a59a' : '#b5ad98';
  const H = 18 + level * 4;
  const s = makeSprite(110, 110, 32 + 16, 60, (ctx) => {
    // back arms first, then post, then front arms
    if (mask & 8) box(ctx, 0.3, 0, 0, 0.4, 0.5, H, col, { tex: 'stone' });
    if (mask & 2) box(ctx, 0, 0.3, 0, 0.5, 0.4, H, col, { tex: 'stone' });
    box(ctx, 0.25, 0.25, 0, 0.5, 0.5, H + 4, shade(col, 1.05), { tex: 'stone' });
    for (const [x, y] of [[0.25, 0.25], [0.6, 0.25], [0.25, 0.6], [0.6, 0.6]]) box(ctx, x, y, H + 4, 0.15, 0.15, 4, col);
    if (mask & 1) { box(ctx, 0.5, 0.3, 0, 0.5, 0.4, H, col, { tex: 'stone' }); box(ctx, 0.8, 0.3, H, 0.14, 0.14, 4, col); }
    if (mask & 4) { box(ctx, 0.3, 0.5, 0, 0.4, 0.5, H, col, { tex: 'stone' }); box(ctx, 0.3, 0.8, H, 0.14, 0.14, 4, col); }
  });
  cache.set(key, s);
  return s;
}

export function catTowerSprite(level = 1, col = '#c0392b') {
  const key = 'ct' + level + col;
  if (cache.has(key)) return cache.get(key);
  const H = 30 + level * 6;
  const s = makeSprite(170, 200, 64 + 22, 130, (ctx) => {
    footShadow(ctx, 0.1, 0.1, 1.8, 1.8);
    box(ctx, 0.2, 0.2, 0, 1.6, 1.6, H, '#9c968b', { tex: 'stone' });
    for (let u = 0.2; u < 1.75; u += 0.32) { box(ctx, u, 1.62, H, 0.16, 0.16, 6, '#a9a59a'); box(ctx, 1.62, u, H, 0.16, 0.16, 6, '#a9a59a'); }
    // banner
    const b = P(0.9, 1.8, H - 6);
    poly(ctx, [[b[0] - 6, b[1]], [b[0] + 6, b[1] - 3], [b[0] + 6, b[1] + 17], [b[0] - 6, b[1] + 20]], col, OUTLINE, 0.8);
    const c = P(1, 1, H);
    catapultShape(ctx, c[0], c[1] - 2, 1.5, -0.9, '#7a5530');
  });
  cache.set(key, s);
  return s;
}

export function rubbleSprite(w, h) {
  const key = 'r' + w + 'x' + h;
  if (cache.has(key)) return cache.get(key);
  const s = makeSprite((w + h) * 32 + 40, (w + h) * 16 + 50, h * 32 + 20, 30, (ctx) => {
    poly(ctx, [P(0.1, 0.1), P(w - 0.1, 0.1), P(w - 0.1, h - 0.1), P(0.1, h - 0.1)], 'rgba(90,70,50,0.45)', null);
    let k = 7;
    const r = () => { k = (k * 9301 + 49297) % 233280; return k / 233280; };
    for (let i = 0; i < w * h * 6; i++) {
      const p = P(0.2 + r() * (w - 0.4), 0.2 + r() * (h - 0.4), r() * 6);
      ellipse(ctx, p[0], p[1], 3 + r() * 5, 2 + r() * 3, r() < 0.5 ? '#8f8a80' : '#6e5a44', 'rgba(40,30,20,0.6)', 0.5);
    }
    for (let i = 0; i < w * 2; i++) {
      const a = P(0.3 + r() * (w - 0.6), 0.3 + r() * (h - 0.6), 4);
      line(ctx, a, [a[0] + 10 - r() * 20, a[1] - 4 - r() * 6], '#5a3a22', 2);
    }
    // smoke wisps baked in lightly
    circle(ctx, P(w / 2, h / 2, 14)[0], P(w / 2, h / 2, 14)[1], 6, 'rgba(80,80,80,0.15)');
  });
  cache.set(key, s);
  return s;
}

export { tower };
