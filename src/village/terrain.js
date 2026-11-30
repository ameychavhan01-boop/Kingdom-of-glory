// Pre-renders the village ground (grass, hills, river, paths, bridge, island cliffs) into one canvas.
import { N, T, tileAt, heightAt, occ } from './map.js';
import { fbm, mix, shade, clamp, mulberry32 } from '../core/util.js';
import { line, poly, circle, ellipse, OUTLINE } from '../art/draw.js';

export const TERRAIN = { canvas: null, x0: 0, y0: 0, scale: 1.4, w: 0, h: 0 };
const WATER_Z = -5;
const CLIFF = 70;

const hc = new Map();
function H(x, y) {
  const k = x * 1000 + y;
  let v = hc.get(k);
  if (v === undefined) {
    // water tiles and their corners sit lower
    let wet = false;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (tileAt(x + dx, y + dy) === T.WATER || tileAt(x + dx, y + dy) === T.BRIDGE) wet = true;
    let all = true;
    for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const t = tileAt(x + dx, y + dy); if (t >= 0 && t !== T.WATER && t !== T.BRIDGE) all = false; }
    v = all ? WATER_Z : wet ? -1 : heightAt(x, y);
    hc.set(k, v);
  }
  return v;
}
export function groundZ(gx, gy) { return heightAt(gx, gy); }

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

  // --- island cliffs (front edges) ---
  const cliff = (pts) => {
    const top = pts.map(([x, y]) => P(x, y, H(x, y)));
    const bot = pts.map(([x, y]) => P(x, y, -CLIFF - Math.sin(x * 1.7 + y) * 6)).reverse();
    const all = top.concat(bot);
    const g = ctx.createLinearGradient(0, top[0][1], 0, top[0][1] + CLIFF + 60);
    g.addColorStop(0, '#8a6a44'); g.addColorStop(0.5, '#6e5236'); g.addColorStop(1, '#4a3826');
    poly(ctx, all, g, OUTLINE, 1.2);
    // strata
    for (let k = 1; k < 4; k++) {
      ctx.beginPath();
      top.forEach((p, i) => { const y = p[1] + k * 16 + Math.sin(i * 0.9 + k) * 3; i ? ctx.lineTo(p[0], y) : ctx.moveTo(p[0], y); });
      ctx.strokeStyle = 'rgba(40,25,15,0.35)'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    // stones
    const rng = mulberry32(pts.length * 13 + pts[0][0]);
    for (let i = 0; i < pts.length * 2; i++) {
      const p = top[Math.floor(rng() * top.length)];
      ellipse(ctx, p[0] + (rng() - 0.5) * 20, p[1] + 14 + rng() * (CLIFF - 10), 4 + rng() * 4, 3 + rng() * 2, rng() < 0.5 ? '#7d6448' : '#9a7d58', 'rgba(40,25,15,0.4)', 0.6);
    }
    // grass lip
    ctx.beginPath();
    top.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1] + 3) : ctx.moveTo(p[0], p[1] + 3)));
    ctx.strokeStyle = '#6fa548'; ctx.lineWidth = 6; ctx.stroke();
  };
  const left = [], right = [];
  for (let x = 0; x <= N; x += 0.5) left.push([x, N]);
  for (let y = N; y >= 0; y -= 0.5) right.push([N, y]);
  cliff(left);
  cliff(right);
  // river waterfall off the island edges
  for (const [gx, gy] of waterEdges()) {
    const p = P(gx, gy, WATER_Z);
    const g = ctx.createLinearGradient(0, p[1], 0, p[1] + CLIFF + 40);
    g.addColorStop(0, 'rgba(110,180,230,0.95)'); g.addColorStop(1, 'rgba(200,235,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p[0] - 22, p[1], 44, CLIFF + 40);
  }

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

// water tiles touching the island's front edges (for waterfalls)
function waterEdges() {
  const out = [];
  for (let x = 0; x < N; x++) if (tileAt(x, N - 1) === T.WATER) out.push([x + 0.5, N]);
  for (let y = 0; y < N; y++) if (tileAt(N - 1, y) === T.WATER) out.push([N, y + 0.5]);
  return out;
}
function riverMid(gx) { return 27 + 2.2 * Math.sin(gx * 0.2) + 1.0 * Math.sin(gx * 0.47 + 1.3); }

export const WATER_LEVEL = WATER_Z;
