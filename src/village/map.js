// Village map: terrain, heights, occupancy, placement rules and path finding.
import { MAP_N, BUILDINGS } from '../core/config.js';
import { G } from '../core/state.js';
import { mulberry32, fbm } from '../core/util.js';

export const N = MAP_N;
export const T = { GRASS: 0, PATH: 1, WATER: 2, SAND: 3, BRIDGE: 4 };

// ---- Heights ---------------------------------------------------------------
const HILLS = [
  { x: 8, y: 8, h: 64, flat: 3.2, r: 8.5 },     // castle hill
  { x: 34, y: 5, h: 34, flat: 2.2, r: 6.5 },    // quarry hills
  { x: 4, y: 38, h: 18, flat: 0.5, r: 5 },
  { x: 40, y: 22, h: 22, flat: 1, r: 5 },
];
export function heightAt(gx, gy) {
  let h = 0;
  for (const k of HILLS) {
    const d = Math.hypot(gx - k.x, gy - k.y);
    if (d < k.r) {
      const t = d <= k.flat ? 1 : 1 - (d - k.flat) / (k.r - k.flat);
      h += k.h * (t * t * (3 - 2 * t));
    }
  }
  // gentle ground undulation, none near the river
  const rc = Math.abs(gy - riverCenter(gx));
  if (rc > 3) h += (fbm(gx * 0.18, gy * 0.18, 5) - 0.5) * 6 * Math.min(1, (rc - 3) / 3);
  return Math.max(0, h);
}

export function riverCenter(gx) {
  return 27 + 2.2 * Math.sin(gx * 0.2) + 1.0 * Math.sin(gx * 0.47 + 1.3);
}

// ---- Tiles -----------------------------------------------------------------
export let tiles = new Uint8Array(N * N);
export const tileAt = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? -1 : tiles[y * N + x]);
export function setTile(x, y, t) { if (x >= 0 && y >= 0 && x < N && y < N) tiles[y * N + x] = t; }
export function loadTiles(str) {
  tiles = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) tiles[i] = str.charCodeAt(i) - 48;
}
export function saveTiles() {
  let s = '';
  for (let i = 0; i < N * N; i++) s += String.fromCharCode(48 + tiles[i]);
  G.s.tiles = s;
}

// ---- Occupancy -------------------------------------------------------------
export let occ = new Int32Array(N * N);      // 0 empty, >0 building id
export let treeAt = new Int32Array(N * N);   // index+1 into trees
export function rebuildOcc() {
  occ = new Int32Array(N * N);
  treeAt = new Int32Array(N * N);
  for (const b of G.s.buildings) {
    const [w, h] = BUILDINGS[b.type].size;
    for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) if (x >= 0 && y >= 0 && x < N && y < N) occ[y * N + x] = b.id;
  }
  G.s.trees.forEach((t, i) => { treeAt[t.y * N + t.x] = i + 1; });
}

export function nearWater(x, y, w, h) {
  for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) {
    const t = tileAt(xx, yy);
    if (t === T.WATER) return true;
  }
  return false;
}

// Returns '' if ok, otherwise a reason.
export function canPlace(type, x, y, ignoreId = 0) {
  const def = BUILDINGS[type];
  const [w, h] = def.size;
  if (x < 1 || y < 1 || x + w > N - 1 || y + h > N - 1) return 'Too close to the edge';
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    const t = tileAt(xx, yy);
    if (t === T.WATER || t === T.BRIDGE) return 'Cannot build on water';
    if (def.path) { if (t === T.PATH) return 'Already a path'; }
    else if (t === T.PATH) return 'Keep the paths clear';
    const o = occ[yy * N + xx];
    if (o && o !== ignoreId) return 'Something is already here';
  }
  if (def.nearWater && !nearWater(x, y, w, h)) return 'Must be beside the river';
  return '';
}

// ---- Walkability & A* ------------------------------------------------------
export function walkCost(x, y) {
  const t = tileAt(x, y);
  if (t < 0 || t === T.WATER) return 0;
  const o = occ[y * N + x];
  if (o) {
    const b = G.rt.bById && G.rt.bById.get(o);
    if (b && !BUILDINGS[b.type].walk) return 0;
  }
  if (t === T.PATH || t === T.BRIDGE) return 1;
  if (t === T.SAND) return 1.8;
  return 2.4;
}

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
export function findPath(sx, sy, tx, ty) {
  sx = Math.floor(sx); sy = Math.floor(sy); tx = Math.floor(tx); ty = Math.floor(ty);
  if (sx === tx && sy === ty) return [[tx, ty]];
  const size = N * N;
  const g = new Float32Array(size).fill(1e9);
  const came = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const open = [];   // binary heap of [f, idx]
  const push = (f, i) => {
    open.push([f, i]);
    let c = open.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (open[p][0] <= open[c][0]) break; [open[p], open[c]] = [open[c], open[p]]; c = p; }
  };
  const pop = () => {
    const top = open[0]; const last = open.pop();
    if (open.length) {
      open[0] = last; let c = 0;
      for (;;) {
        const l = c * 2 + 1, r = l + 1; let m = c;
        if (l < open.length && open[l][0] < open[m][0]) m = l;
        if (r < open.length && open[r][0] < open[m][0]) m = r;
        if (m === c) break; [open[m], open[c]] = [open[c], open[m]]; c = m;
      }
    }
    return top;
  };
  const si = sy * N + sx, ti = ty * N + tx;
  g[si] = 0; push(0, si);
  let iter = 0;
  while (open.length && iter++ < 4000) {
    const [, i] = pop();
    if (closed[i]) continue;
    closed[i] = 1;
    if (i === ti) break;
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy, dm] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const ni = ny * N + nx;
      if (closed[ni]) continue;
      let c = ni === ti ? 1.5 : walkCost(nx, ny);
      if (!c) continue;
      if (dx && dy && (!walkCost(x + dx, y) || !walkCost(x, y + dy))) continue; // no corner cutting
      const ng = g[i] + c * dm;
      if (ng < g[ni]) {
        g[ni] = ng; came[ni] = i;
        push(ng + Math.hypot(tx - nx, ty - ny) * 1.0, ni);
      }
    }
  }
  if (came[ti] < 0) return null;
  const path = [];
  let c = ti;
  while (c !== si && c >= 0) { path.push([c % N, (c / N) | 0]); c = came[c]; }
  return path.reverse();
}

// Nearest walkable tile next to a building (its "door").
export function doorOf(b) {
  const def = BUILDINGS[b.type];
  const [w, h] = def.size;
  if (def.walk) return [b.x + Math.floor(w / 2), b.y + Math.floor(h / 2)];
  const cands = [];
  for (let x = b.x; x < b.x + w; x++) cands.push([x, b.y + h]);
  for (let y = b.y; y < b.y + h; y++) cands.push([b.x + w, y]);
  for (let x = b.x; x < b.x + w; x++) cands.push([x, b.y - 1]);
  for (let y = b.y; y < b.y + h; y++) cands.push([b.x - 1, y]);
  let best = null, bc = 99;
  for (const [x, y] of cands) {
    const c = walkCost(x, y);
    if (c && c < bc) { bc = c; best = [x, y]; if (c === 1) break; }
  }
  return best || [b.x + w, b.y + h];
}

// ---- Initial village layout -----------------------------------------------
const ROADS = [
  [[10.5, 10.5], [12.5, 12.5], [14.5, 14.0], [17.5, 15.5], [19.5, 17.5]],
  [[19.5, 17.5], [20.0, 19.8], [21.5, 21.5], [21.5, 23.5], [21.5, 30.5], [20.5, 33.5], [19.0, 36.5], [18.5, 41.5]],
  [[21.5, 17.5], [24.5, 16.5], [28.5, 14.5], [31.5, 11.5], [33.5, 9.5]],
  [[18.0, 18.5], [15.5, 19.5], [12.5, 20.5], [8.5, 21.0], [3.5, 21.5]],
  [[10.5, 7.5], [15.5, 7.5], [22.5, 6.5], [29.5, 6.0], [33.5, 7.5]],
  [[21.5, 31.5], [16.5, 32.5], [10.5, 33.5], [4.5, 34.5]],
  [[21.5, 31.5], [26.5, 32.5], [32.5, 33.5], [40.5, 33.5]],
  [[33.5, 9.5], [36.5, 13.5], [38.5, 18.5]],
];

function markRoad(pts) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = Math.floor(ax + (bx - ax) * t), y = Math.floor(ay + (by - ay) * t);
      const cur = tileAt(x, y);
      if (cur === T.WATER) setTile(x, y, T.BRIDGE);
      else if (cur >= 0 && cur !== T.BRIDGE) setTile(x, y, T.PATH);
    }
  }
}

export function generateInitialVillage() {
  tiles = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const d = Math.abs(y + 0.5 - riverCenter(x + 0.5));
    tiles[y * N + x] = d < 1.55 ? T.WATER : d < 2.3 ? T.SAND : T.GRASS;
  }
  ROADS.forEach(markRoad);

  let id = 1;
  const B = [];
  const add = (type, x, y, level = 1) => { const b = { id: id++, type, x, y, level }; B.push(b); return b; };
  add('castle', 6, 6, 1);
  add('market', 18, 16);
  const homes = [[14, 10], [11, 14], [14, 21], [23, 18], [24, 13], [9, 18], [17, 11]].map(([x, y]) => add('cottage', x, y));
  add('farm', 11, 35); add('farm', 15, 35); add('farm', 24, 34);
  add('windmill', 22, 36);
  add('forge', 23, 21);
  add('lumber', 34, 13);
  add('quarry', 31, 2);
  add('barracks', 13, 3);
  add('chapel', 14, 16);
  add('tavern', 21, 12);
  add('well', 13, 18);
  // Fishing dock & water mill: place on the bank above the river
  const bank1 = (gx) => { let y = 0; while (tileAt(gx, y + 2) !== T.WATER && y < N - 3) y++; return y; };
  const bank = (gx) => Math.min(bank1(gx), bank1(gx + 1));
  add('fishery', 9, bank(9));
  add('watermill', 29, bank(29));
  add('fishery', 15, bank(15));

  // occupancy for tree placement
  G.s.buildings = B;
  G.s.trees = [];
  G.rt.bById = new Map(B.map((b) => [b.id, b]));
  rebuildOcc();

  const rng = mulberry32(1234);
  const free = (x, y) => {
    for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
      if (occ[yy * N + xx]) return false;
      const t = tileAt(xx, yy);
      if (t === T.PATH || t === T.WATER || t === T.BRIDGE) return false;
    }
    return tileAt(x, y) === T.GRASS;
  };
  const kinds = ['oak', 'oak', 'pine', 'birch', 'oak', 'apple', 'pine'];
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    if (!free(x, y)) continue;
    const edge = Math.min(x, y, N - 1 - x, N - 1 - y);
    const forest = fbm(x * 0.15, y * 0.15, 9);
    let p = edge < 3 ? 0.55 : 0.045 + (forest > 0.62 ? 0.2 : 0);
    if (rng() < p) G.s.trees.push({ x, y, k: kinds[Math.floor(rng() * kinds.length)], ox: (rng() - 0.5) * 0.3, oy: (rng() - 0.5) * 0.3, s: 0.85 + rng() * 0.35 });
  }
  rebuildOcc();
  saveTiles();
  G.s.nextId = 1000;
  return homes;
}
