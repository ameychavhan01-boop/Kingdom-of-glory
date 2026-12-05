// The land around the village: the village no longer floats in the sky, the meadows and forests carry on
// in every direction. On the right side stands Mount Emberfang, a lava volcano with the dragons' treasure cave.
import { N, T, tileAt, heightAt, riverCenter } from './map.js';
import { mulberry32, fbm, iso, dist } from '../core/util.js';

// World-pixel rectangle that is covered by land. The camera never shows anything outside it.
export const OUTER = { x0: -2200, x1: 2200, y0: -470, y1: 1830 };

// ---- Mount Emberfang -------------------------------------------------------
// Base centre of the volcano (world px) and the cave on its right flank.
export const VOLCANO = { x: 1664, y: 930 };
export const CAVE = { x: VOLCANO.x + 205, y: VOLCANO.y - 30 };   // cave mouth (on the mountain)
export const CAVE_DOOR = { x: CAVE.x - 10, y: CAVE.y + 46 };       // where the army stops
const ASH = { rx: 400, ry: 200 };                                  // scorched ground around the volcano
export const T_ASH = 9;

export function inAsh(wx, wy, k = 1) {
  const dx = (wx - VOLCANO.x) / (ASH.rx * k), dy = (wy - (VOLCANO.y - 20)) / (ASH.ry * k);
  return dx * dx + dy * dy < 1;
}

// Tile type anywhere, inside or outside the village grid.
export function tileAny(x, y) {
  if (x >= 0 && y >= 0 && x < N && y < N) return tileAt(x, y);
  const d = Math.abs(y + 0.5 - riverCenter(x + 0.5));
  if (d < 1.55) return T.WATER;
  if (d < 2.3) return T.SAND;
  const [wx, wy] = iso(x + 0.5, y + 0.5);
  if (inAsh(wx, wy)) return T_ASH;
  return T.GRASS;
}

// ---- The road from the village to the volcano -----------------------------
// Village part in grid tiles (follows the existing dirt roads), then world px out to the cave.
const VILLAGE_ROUTE = [
  [10.5, 10.5], [12.5, 12.5], [14.5, 14.0], [17.5, 15.5], [19.5, 17.5], [21.5, 17.5], [24.5, 16.5], [28.5, 14.5],
  [31.5, 11.5], [33.5, 9.5], [36.5, 13.5], [38.5, 18.5], [43.6, 18.5],
];
// The new road tiles that join the village roads to the land outside.
export const ROAD_LINK = [[38.5, 18.5], [43.9, 18.5]];
export const OUTER_ROAD = [[800, 994], [1010, 1030], [1210, 1080], [1420, 1118], [1640, 1120], [1800, 1080], [1870, 1010], [CAVE_DOOR.x, CAVE_DOOR.y]];

// Route the army marches along, in world px.
export function marchRoute() {
  const pts = VILLAGE_ROUTE.map(([gx, gy]) => { const [x, y] = iso(gx, gy); return [x, y - heightAt(gx, gy)]; });
  for (const p of OUTER_ROAD.slice(1)) pts.push([p[0], p[1]]);
  return pts;
}

// Distance from a world point to the outside road (for keeping trees off it).
function roadDist(wx, wy) {
  let best = 1e9;
  for (let i = 0; i < OUTER_ROAD.length - 1; i++) {
    const [ax, ay] = OUTER_ROAD[i], [bx, by] = OUTER_ROAD[i + 1];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, dist(wx, wy, ax + dx * t, ay + dy * t));
  }
  return best;
}

// ---- Tile range that covers the land rectangle -----------------------------
export function forOuterTiles(fn) {
  // screen x = (gx-gy)*32, y = (gx+gy)*16  ->  need gx-gy and gx+gy ranges
  const dMin = Math.floor(OUTER.x0 / 32) - 2, dMax = Math.ceil(OUTER.x1 / 32) + 2;
  const sMin = Math.floor(OUTER.y0 / 16) - 3, sMax = Math.ceil(OUTER.y1 / 16) + 6;
  for (let s = sMin; s <= sMax; s++) {
    for (let d = dMin; d <= dMax; d++) {
      if ((s + d) & 1) continue;
      const gx = (s + d) / 2, gy = (s - d) / 2;
      fn(gx, gy);
    }
  }
}

// ---- Trees outside the village (decoration, not saved) ---------------------
// back = behind the village (drawn before it), front = in front of it (drawn after it).
export const OUTER_TREES = { back: [], front: [] };
export function makeOuterTrees() {
  const rng = mulberry32(4711);
  const kinds = ['oak', 'pine', 'oak', 'birch', 'pine', 'apple', 'pine'];
  const back = [], front = [];
  forOuterTiles((gx, gy) => {
    if (gx >= -1 && gy >= -1 && gx <= N && gy <= N) return;          // village (and a 1-tile clear ring)
    if (tileAny(gx, gy) !== T.GRASS) return;
    if (Math.abs(gy + 0.5 - riverCenter(gx + 0.5)) < 3.2) return;     // river banks
    const [wx, wy] = iso(gx + 0.5, gy + 0.5);
    if (wx < OUTER.x0 - 40 || wx > OUTER.x1 + 40 || wy < OUTER.y0 - 10 || wy > OUTER.y1 + 120) return;
    if (inAsh(wx, wy, 1.25)) return;
    if (roadDist(wx, wy) < 46) return;
    const forest = fbm(gx * 0.11, gy * 0.11, 9);
    const edge = Math.max(-gx, -gy, gx - N + 1, gy - N + 1);             // distance from the village
    let p = 0.05 + (forest > 0.56 ? 0.42 : 0) + (edge < 5 ? 0.12 : 0);
    if (rng() >= p) return;
    const t = { gx: gx + 0.5 + (rng() - 0.5) * 0.4, gy: gy + 0.5 + (rng() - 0.5) * 0.4, k: kinds[Math.floor(rng() * kinds.length)], s: 0.85 + rng() * 0.4, v: Math.floor(rng() * 3) };
    const [x, y] = iso(t.gx, t.gy);
    t.x = x; t.y = y - heightAt(t.gx, t.gy);
    (gx >= N || gy >= N ? front : back).push(t);
  });
  back.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
  front.sort((a, b) => a.gx + a.gy - (b.gx + b.gy));
  OUTER_TREES.back = back;
  OUTER_TREES.front = front;
}

// Depth of the volcano for sorting it among the front trees.
export const VOLCANO_DEPTH = (VOLCANO.y / 16) - 4;
