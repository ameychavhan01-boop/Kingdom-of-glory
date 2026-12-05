// Pre-renders the village ground (grass, hills, river, paths, bridge, island cliffs) into one canvas.
import { N, T, tileAt, heightAt, occ } from './map.js';
import { tileAny, OUTER, OUTER_ROAD, ROAD_LINK, forOuterTiles, T_ASH, VOLCANO, inAsh } from './outland.js';
import { fbm, mix, shade, clamp, mulberry32 } from '../core/util.js';
import { line, poly, circle, ellipse, OUTLINE } from '../art/draw.js';

export const TERRAIN = { canvas: null, x0: 0, y0: 0, scale: 1.4, w: 0, h: 0 };
const WATER_Z = -5;
const CLIFF = 0;

const hc = new Map();
function H(x, y) {
  const k = x * 1000 + y;
  let v = hc.get(k);
  if (v === undefined) {
    // water tiles and their corners sit lower
    let wet = false;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const t = tileAny(x + dx, y + dy); if (t === T.WATER || t === T.BRIDGE) wet = true; }
    let all = true;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const t = tileAny(x + dx, y + dy); if (t !== T.WATER && t !== T.BRIDGE) all = false; }
    v = all ? WATER_Z : wet ? -1 : heightAt(x, y);
    hc.set(k, v);
  }
  return v;
}
export function groundZ(gx, gy) { return heightAt(gx, gy); }
export const cornerH = (x, y) => H(x, y);
export function clearHeightCache() { hc.clear(); }

const P = (x, y, z) => [(x - y) * 32, (x + y) * 16 - z];

export function renderTerrain() {
  hc.clear();
  const minX = -N * 32 - 60, maxX = N * 32 + 60;
  const minY = -110, maxY = N * 32 + CLIFF + 60;
  const S = TERRAIN.scale;
  const W = Math.ceil((maxX - minX) * S), Hh = Math.ceil((maxY - minY) * S);
  let c = TERRAIN.canvas;
  if (!c || c.width !== W || c.height !== Hh) { c = document.createElement('canvas'); c.width = W; c.height = Hh; }
  const ctx = c.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, Hh);
  ctx.setTransform(S, 0, 0, S, -minX * S, -minY * S);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  TERRAIN.canvas = c; TERRAIN.x0 = minX; TERRAIN.y0 = minY; TERRAIN.w = maxX - minX; TERRAIN.h = maxY - minY;

  // (the village no longer floats: the land carries on past its edges, see outland.js)

  // --- tiles ---
  for (let d = 0; d <= 2 * N - 2; d++) {
    for (let x = Math.max(0, d - N + 1); x <= Math.min(N - 1, d); x++) {
      const y = d - x;
      const t = tileAt(x, y);
      const hT = H(x, y), hR = H(x + 1, y), hB = H(x + 1, y + 1), hL = H(x, y + 1);
      const pts = [P(x, y, hT), P(x + 1, y, hR), P(x + 1, y + 1, hB), P(x, y + 1, hL)];
      const dhdx = (hR + hB - hT - hL) / 2, dhdy = (hL + hB - hT - hR) / 2;
      const f = 1 + clamp(0.012 * dhdx - 0.007 * dhdy, -0.22, 0.22);
      let col;
      if (t === T.WATER || t === T.BRIDGE) {
        const depth = Math.abs((y + 0.5) - riverMid(x + 0.5));
        col = mix('#3a8fd0', '#5fb3e6', clamp(depth / 1.6, 0, 1));
      } else if (t === T.SAND) {
        col = shade(mix('#e3cf96', '#d8c084', fbm(x * 0.4, y * 0.4, 3)), f);
      } else {
        const n = fbm(x * 0.13, y * 0.13, 1);
        col = shade(mix('#79b552', '#a2d46c', n), f);
      }
      poly(ctx, pts, col, col, 0.8);
    }
  }
  // soft grass variation blobs
  const rng = mulberry32(77);
  for (let i = 0; i < 260; i++) {
    const gx = rng() * N, gy = rng() * N;
    const t = tileAt(Math.floor(gx), Math.floor(gy));
    if (t !== T.GRASS) continue;
    const p = P(gx, gy, heightAt(gx, gy));
    ellipse(ctx, p[0], p[1], 30 + rng() * 40, 14 + rng() * 18, rng() < 0.5 ? 'rgba(255,255,200,0.06)' : 'rgba(30,80,20,0.06)');
  }

  // --- sand edges / water foam ---
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (tileAt(x, y) !== T.WATER && tileAt(x, y) !== T.BRIDGE) continue;
    for (const [dx, dy, a, b] of [[0, -1, [0, 0], [1, 0]], [-1, 0, [0, 0], [0, 1]], [0, 1, [0, 1], [1, 1]], [1, 0, [1, 0], [1, 1]]]) {
      const n = tileAt(x + dx, y + dy);
      if (n === T.WATER || n === T.BRIDGE || n < 0) continue;
      line(ctx, P(x + a[0], y + a[1], WATER_Z + 1), P(x + b[0], y + b[1], WATER_Z + 1), 'rgba(255,255,255,0.55)', 2);
    }
  }

  // --- paths ---
  const pathTiles = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (tileAt(x, y) === T.PATH) pathTiles.push([x, y]);
  const isPath = (x, y) => tileAt(x, y) === T.PATH || tileAt(x, y) === T.BRIDGE;
  const drawPaths = (w, col) => {
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = w;
    for (const [x, y] of pathTiles) {
      const c = P(x + 0.5, y + 0.5, heightAt(x + 0.5, y + 0.5));
      ctx.beginPath(); ctx.ellipse(c[0], c[1], w * 0.62, w * 0.36, 0, 0, Math.PI * 2); ctx.fill();
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        if (!isPath(x + dx, y + dy)) continue;
        if (dx && dy && (isPath(x + dx, y) || isPath(x, y + dy))) continue; // avoid fat corners
        const e = tileAt(x + dx, y + dy) === T.BRIDGE ? P(x + dx + 0.5, y + dy + 0.5, 0) : P(x + dx + 0.5, y + dy + 0.5, heightAt(x + dx + 0.5, y + dy + 0.5));
        ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(e[0], e[1]); ctx.stroke();
      }
    }
  };
  drawPaths(30, 'rgba(120,85,45,0.55)');
  drawPaths(24, '#c9a26b');
  drawPaths(14, 'rgba(225,195,140,0.55)');
  // pebbles
  for (const [x, y] of pathTiles) {
    const r = mulberry32(x * 97 + y);
    for (let i = 0; i < 3; i++) {
      const p = P(x + 0.2 + r() * 0.6, y + 0.2 + r() * 0.6, heightAt(x + 0.5, y + 0.5));
      ellipse(ctx, p[0], p[1], 1.6, 1, 'rgba(120,95,65,0.6)');
    }
  }

  // --- bridges ---
  const bridges = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (tileAt(x, y) === T.BRIDGE) bridges.push([x, y]);
  for (const [x, y] of bridges) {
    const z = 3;
    // posts
    for (const yy of [y, y + 0.5]) for (const xx of [x + 0.15, x + 0.85]) line(ctx, P(xx, yy, WATER_Z - 4), P(xx, yy, z), '#4a3220', 2.2);
    poly(ctx, [P(x + 0.1, y, z), P(x + 0.9, y, z), P(x + 0.9, y + 1, z), P(x + 0.1, y + 1, z)], '#b08050', OUTLINE, 1);
    for (let k = 1; k < 6; k++) line(ctx, P(x + 0.1, y + k / 6, z), P(x + 0.9, y + k / 6, z), 'rgba(80,50,25,0.6)', 0.8);
    poly(ctx, [P(x + 0.1, y + 1, z), P(x + 0.9, y + 1, z), P(x + 0.9, y + 1, z - 3), P(x + 0.1, y + 1, z - 3)], '#8a6238', OUTLINE, 0.6);
    // railings
    for (const xx of [x + 0.12, x + 0.88]) {
      line(ctx, P(xx, y, z), P(xx, y, z + 9), '#6b4a2a', 1.6);
      line(ctx, P(xx, y + 1, z), P(xx, y + 1, z + 9), '#6b4a2a', 1.6);
      line(ctx, P(xx, y, z + 8), P(xx, y + 1, z + 8), '#8a6238', 1.8);
    }
  }

  // --- small decorations ---
  const r2 = mulberry32(4242);
  for (let i = 0; i < 900; i++) {
    const gx = 0.5 + r2() * (N - 1), gy = 0.5 + r2() * (N - 1);
    const tx = Math.floor(gx), ty = Math.floor(gy);
    if (tileAt(tx, ty) !== T.GRASS || occ[ty * N + tx]) continue;
    const p = P(gx, gy, heightAt(gx, gy));
    const k = r2();
    if (k < 0.55) {
      // grass tuft
      for (let j = -2; j <= 2; j++) line(ctx, [p[0] + j * 1.2, p[1]], [p[0] + j * 2.2, p[1] - 4 - Math.abs(2 - Math.abs(j)) * 1.5], j % 2 ? '#5d9a3c' : '#6fae48', 1);
    } else if (k < 0.85) {
      const fc = ['#ffffff', '#f6d743', '#ff8fb1', '#b07cf0', '#e84a5f'][Math.floor(r2() * 5)];
      for (let j = 0; j < 3; j++) circle(ctx, p[0] + (r2() - 0.5) * 8, p[1] + (r2() - 0.5) * 4, 1.4, fc);
    } else {
      ellipse(ctx, p[0], p[1], 3, 2, '#a9a59c', 'rgba(60,60,60,0.5)', 0.5);
    }
  }
}

function riverMid(gx) { return 27 + 2.2 * Math.sin(gx * 0.2) + 1.0 * Math.sin(gx * 0.47 + 1.3); }

export const WATER_LEVEL = WATER_Z;

// ---- Land outside the village -------------------------------------------------------------
// Drawn once into a lower-resolution canvas (meadows, river, the road to the volcano, scorched ground).
export const OUTER_GROUND = { canvas: null, scale: 0.7 };
export function renderOuterGround() {
  hc.clear();
  const S = OUTER_GROUND.scale;
  const W = Math.ceil((OUTER.x1 - OUTER.x0) * S), Hh = Math.ceil((OUTER.y1 - OUTER.y0) * S);
  const c = OUTER_GROUND.canvas || document.createElement('canvas');
  c.width = W; c.height = Hh;
  const ctx = c.getContext('2d');
  ctx.setTransform(S, 0, 0, S, -OUTER.x0 * S, -OUTER.y0 * S);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.fillStyle = '#86c05a';
  ctx.fillRect(OUTER.x0, OUTER.y0, OUTER.x1 - OUTER.x0, OUTER.y1 - OUTER.y0);
  OUTER_GROUND.canvas = c;

  // tiles, back to front (the village is drawn on top of its own part later)
  forOuterTiles((x, y) => {
    const t = tileAny(x, y);
    const hT = H(x, y), hR = H(x + 1, y), hB = H(x + 1, y + 1), hL = H(x, y + 1);
    const pts = [P(x, y, hT), P(x + 1, y, hR), P(x + 1, y + 1, hB), P(x, y + 1, hL)];
    const dhdx = (hR + hB - hT - hL) / 2, dhdy = (hL + hB - hT - hR) / 2;
    const f = 1 + clamp(0.012 * dhdx - 0.007 * dhdy, -0.22, 0.22);
    let col;
    if (t === T.WATER || t === T.BRIDGE) {
      const depth = Math.abs((y + 0.5) - riverMid(x + 0.5));
      col = mix('#3a8fd0', '#5fb3e6', clamp(depth / 1.6, 0, 1));
    } else if (t === T.SAND) {
      col = shade(mix('#e3cf96', '#d8c084', fbm(x * 0.4, y * 0.4, 3)), f);
    } else if (t === T_ASH) {
      const [wx, wy] = P(x + 0.5, y + 0.5, 0);
      const k = clamp(Math.hypot((wx - VOLCANO.x) / 400, (wy - VOLCANO.y + 20) / 200), 0, 1);
      col = shade(mix(mix('#4a3c36', '#5c4c42', fbm(x * 0.3, y * 0.3, 5)), '#7d8a4e', k * k * 0.8), f);
    } else {
      const n = fbm(x * 0.13, y * 0.13, 1);
      col = shade(mix('#79b552', '#a2d46c', n), f);
    }
    poly(ctx, pts, col, col, 1.2);
  });
  // soft grass variation
  const rng = mulberry32(99);
  for (let i = 0; i < 700; i++) {
    const wx = OUTER.x0 + rng() * (OUTER.x1 - OUTER.x0), wy = OUTER.y0 + rng() * (OUTER.y1 - OUTER.y0);
    if (inAsh(wx, wy, 1.1)) continue;
    ellipse(ctx, wx, wy, 30 + rng() * 50, 14 + rng() * 22, rng() < 0.5 ? 'rgba(255,255,200,0.06)' : 'rgba(30,80,20,0.06)');
  }
  // river foam along the banks outside the village
  forOuterTiles((x, y) => {
    if (x >= 0 && y >= 0 && x < N && y < N) return;
    if (tileAny(x, y) !== T.WATER) return;
    for (const [dx, dy, a, b] of [[0, -1, [0, 0], [1, 0]], [-1, 0, [0, 0], [0, 1]], [0, 1, [0, 1], [1, 1]], [1, 0, [1, 0], [1, 1]]]) {
      if (tileAny(x + dx, y + dy) === T.WATER) continue;
      line(ctx, P(x + a[0], y + a[1], WATER_Z + 1), P(x + b[0], y + b[1], WATER_Z + 1), 'rgba(255,255,255,0.55)', 2);
    }
  });
  // the road to the volcano
  const road = (w, col) => {
    ctx.beginPath();
    OUTER_ROAD.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  };
  road(30, 'rgba(120,85,45,0.55)');
  road(24, '#c9a26b');
  road(14, 'rgba(225,195,140,0.55)');
  // flowers, tufts and pebbles
  const r2 = mulberry32(5150);
  for (let i = 0; i < 2600; i++) {
    const wx = OUTER.x0 + r2() * (OUTER.x1 - OUTER.x0), wy = OUTER.y0 + r2() * (OUTER.y1 - OUTER.y0);
    const gx = (wx / 32 + wy / 16) / 2, gy = (wy / 16 - wx / 32) / 2;
    if (gx > -0.5 && gy > -0.5 && gx < N + 0.5 && gy < N + 0.5) continue;
    const t = tileAny(Math.floor(gx), Math.floor(gy));
    const k = r2();
    if (t === T_ASH) {
      if (k < 0.3) ellipse(ctx, wx, wy, 4 + r2() * 5, 2.5 + r2() * 2, '#3a302c', 'rgba(20,10,5,0.5)', 0.6);
      else if (k < 0.36) { ellipse(ctx, wx, wy, 6, 2.6, 'rgba(255,120,30,0.8)'); ellipse(ctx, wx, wy, 3, 1.2, 'rgba(255,220,90,0.9)'); }
      continue;
    }
    if (t !== T.GRASS) continue;
    if (k < 0.55) {
      for (let j = -2; j <= 2; j++) line(ctx, [wx + j * 1.2, wy], [wx + j * 2.2, wy - 4 - Math.abs(2 - Math.abs(j)) * 1.5], j % 2 ? '#5d9a3c' : '#6fae48', 1);
    } else if (k < 0.85) {
      const fc = ['#ffffff', '#f6d743', '#ff8fb1', '#b07cf0', '#e84a5f'][Math.floor(r2() * 5)];
      for (let j = 0; j < 3; j++) circle(ctx, wx + (r2() - 0.5) * 8, wy + (r2() - 0.5) * 4, 1.4, fc);
    } else {
      ellipse(ctx, wx, wy, 3, 2, '#a9a59c', 'rgba(60,60,60,0.5)', 0.5);
    }
  }
  hc.clear();
}
export { ROAD_LINK };
