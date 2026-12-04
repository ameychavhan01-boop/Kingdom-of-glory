// Living trees: chop them for wood, stumps sprout again, saplings grow, and new trees spread by themselves.
// Tree fields: x, y (tile), k (kind), ox, oy, s (size), g (growth 0..1, missing = fully grown), st (seconds left as a stump)
import { G, gain, log } from '../core/state.js';
import { N, T, tileAt, occ, treeAt, rebuildOcc } from './map.js';
import { rand, pick } from '../core/util.js';

export const GROW_SECS = 6 * 60;          // a sapling becomes a full tree in about 6 minutes
export const STUMP_SECS = [120, 200];     // a stump sprouts a new sapling after 2 to 3 minutes
const SPREAD_SECS = [50, 110];            // a brand-new sapling appears every minute or two
export const CHOP_WOOD = 30;
const KINDS = ['oak', 'oak', 'birch', 'pine', 'apple'];

export const growthOf = (t) => (t.st ? 0 : t.g === undefined ? 1 : t.g);
export const isStump = (t) => !!t.st;
export const canChop = (t) => !t.st && growthOf(t) >= 0.6;
export const chopWood = (t) => Math.round(CHOP_WOOD * growthOf(t) * (t.s || 1));
// Drawing scale for a tree (saplings are small).
export const treeScale = (t) => (t.s || 1) * (0.3 + 0.7 * growthOf(t));

export function treeCap() {
  if (!G.s.treeCap) G.s.treeCap = Math.max(200, Math.min(480, G.s.trees.length + 80));
  return G.s.treeCap;
}

// Chop the tree down: wood for the kingdom, a stump stays and will sprout again.
export function chopTree(t) {
  if (!canChop(t)) return 0;
  const wood = chopWood(t);
  gain({ wood });
  t.st = rand(...STUMP_SECS);
  delete t.g;
  G.s.stats.treesChopped = (G.s.stats.treesChopped || 0) + 1;
  if (G.s.stats.treesChopped % 25 === 1) log('The King chopped trees for the village woodpile.', '🪓');
  return wood;
}

function freeForTree(x, y) {
  if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return false;
  if (tileAt(x, y) !== T.GRASS || occ[y * N + x] || treeAt[y * N + x]) return false;
  for (let yy = y - 1; yy <= y + 1; yy++) for (let xx = x - 1; xx <= x + 1; xx++) {
    const t = tileAt(xx, yy);
    if (t === T.PATH || t === T.BRIDGE || t === T.WATER) return false;
    if (occ[yy * N + xx]) return false;
  }
  return true;
}

// A new sapling next to an existing tree (forests grow), or anywhere on free grass.
export function spreadOne() {
  const grown = G.s.trees.filter((t) => growthOf(t) >= 1);
  for (let tries = 0; tries < 30; tries++) {
    let x, y;
    if (grown.length && Math.random() < 0.8) {
      const p = pick(grown);
      x = p.x + Math.round(rand(-3, 3)); y = p.y + Math.round(rand(-3, 3));
    } else { x = Math.floor(rand(2, N - 2)); y = Math.floor(rand(2, N - 2)); }
    if (!freeForTree(x, y)) continue;
    G.s.trees.push({ x, y, k: pick(KINDS), ox: rand(-0.15, 0.15), oy: rand(-0.15, 0.15), s: rand(0.85, 1.15), g: 0.05 });
    rebuildOcc();
    return true;
  }
  return false;
}

// Called once a second (and with a big dt after the game was closed).
export function treeTick(dt) {
  const s = G.s;
  let changed = false;
  for (const t of s.trees) {
    if (t.st) {
      t.st -= dt;
      if (t.st <= 0) { delete t.st; t.g = 0.05; t.k = pick(KINDS); changed = true; }
    } else if (t.g !== undefined) {
      t.g += dt / GROW_SECS;
      if (t.g >= 1) delete t.g;
    }
  }
  if (s.nextSpread === undefined) s.nextSpread = rand(...SPREAD_SECS);
  s.nextSpread -= dt;
  let n = 0;
  while (s.nextSpread <= 0 && n < 12) {
    s.nextSpread += rand(...SPREAD_SECS);
    n++;
    if (s.trees.length < treeCap()) changed = spreadOne() || changed;
  }
  if (s.nextSpread < 0) s.nextSpread = rand(...SPREAD_SECS);
  return changed;
}
