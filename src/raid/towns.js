// The 8 enemy towns you can attack, and how each town's layout is built.
import { G } from '../core/state.js';
import { mulberry32 } from '../core/util.js';

// level 1 = easiest, 8 = hardest
export const TOWNS = [
  { id: 'west', name: 'Westmarch', ruler: 'Duke Bertram the Cunning', short: 'Duke Bertram', diff: 'Easy', level: 1, theme: 'meadow', color: '#7d4fa8', ruins: false,
    desc: 'A sleepy meadow village with a few wooden towers. A good first target!',
    cfg: { size: 26, walls: 0, towers: 2, cats: 0, guards: 4, houses: 7, farms: 3, extras: ['windmill', 'market'], guardMix: ['sword'] } },
  { id: 'north', name: 'Northmere', ruler: 'Lord Aldric the Grim', short: 'Lord Aldric', diff: 'Normal', level: 2, theme: 'snow', color: '#2a8f80',
    desc: 'A frosty pine-forest town behind a low stone wall.',
    cfg: { size: 28, walls: 1, partial: true, towers: 3, cats: 1, guards: 8, houses: 7, farms: 2, extras: ['lumber', 'chapel'], guardMix: ['sword', 'archer'] } },
  { id: 'east', name: 'Eastwold', ruler: 'King Godfrey the Proud', short: 'King Godfrey', diff: 'Normal', level: 3, theme: 'lake', color: '#c0392b',
    desc: 'A proud lakeside town with fishing docks and a full ring of walls.',
    cfg: { size: 30, walls: 1, towers: 4, cats: 1, guards: 10, houses: 8, farms: 2, extras: ['market', 'tavern', 'chapel'], guardMix: ['sword', 'archer', 'sword'] } },
  { id: 'thorn', name: 'Thornwood Hold', ruler: 'Baron Morcant of the Thorns', short: 'Baron Morcant', diff: 'Hard', level: 4, theme: 'forest', color: '#3f6b2a',
    desc: 'A dark forest stronghold. Archers hide in many towers among the trees.',
    cfg: { size: 30, walls: 1, towers: 6, cats: 2, guards: 14, houses: 8, farms: 1, extras: ['lumber', 'forge', 'tavern'], guardMix: ['archer', 'sword', 'archer'] } },
  { id: 'marsh', name: 'Saltmarsh Keep', ruler: 'Queen Ysolde of the Marsh', short: 'Queen Ysolde', diff: 'Hard', level: 5, theme: 'marsh', color: '#4f7f7a',
    desc: 'A misty keep in the marshes, protected by two rings of walls.',
    cfg: { size: 32, walls: 2, towers: 6, cats: 2, guards: 16, houses: 9, farms: 1, extras: ['fishery', 'market', 'chapel'], guardMix: ['sword', 'archer', 'knight'] } },
  { id: 'dusk', name: 'Duskrock Fortress', ruler: 'Lord Grimwald Ironhand', short: 'Lord Grimwald', diff: 'Hard', level: 6, theme: 'mountain', color: '#5a4a6a',
    desc: 'A grim mountain fortress full of catapults and iron-clad guards.',
    cfg: { size: 32, walls: 2, towers: 7, cats: 3, guards: 18, houses: 8, farms: 0, extras: ['mine', 'forge', 'quarry'], guardMix: ['knight', 'sword', 'archer'] } },
  { id: 'sand', name: 'Sandmere Outpost', ruler: 'Count Rodrigo of Sandmere', short: 'Count Rodrigo', diff: 'Hard', level: 7, theme: 'desert', color: '#c98a2a',
    desc: 'A sun-baked outpost on the edge of the dunes. Swift knights ride out to meet you.',
    cfg: { size: 34, walls: 2, towers: 8, cats: 3, guards: 22, houses: 10, farms: 1, extras: ['market', 'well', 'tavern', 'granary'], guardMix: ['knight', 'knight', 'archer', 'sword'] } },
  { id: 'crown', name: 'Highcrown Citadel', ruler: 'High King Aurelian', short: 'High King Aurelian', diff: 'Very Hard', level: 8, theme: 'city', color: '#b8860b',
    desc: 'The greatest walled city in all the lands. Only a mighty army can take it!',
    cfg: { size: 38, walls: 2, towers: 11, cats: 5, guards: 30, houses: 12, farms: 0, extras: ['market', 'chapel', 'tavern', 'forge', 'granary', 'statue'], guardMix: ['knight', 'sword', 'archer', 'knight'] } },
];
export const DIFF_COLOR = { Easy: '#3fa34a', Normal: '#d9a62a', Hard: '#d64541', 'Very Hard': '#8e44ad' };
export const townDef = (id) => TOWNS.find((t) => t.id === id);

export const THEMES = {
  meadow:   { g1: '#86c25a', g2: '#a6d672', edge: '#5f9e3c', trees: ['oak', 'oak', 'birch', 'apple'], water: false },
  snow:     { g1: '#d8e6e8', g2: '#eef5f5', edge: '#a9c2c8', trees: ['pine', 'pine', 'pine', 'birch'], water: false },
  lake:     { g1: '#7fbf58', g2: '#9fd36a', edge: '#5f9e3c', trees: ['oak', 'birch', 'oak'], water: 'lake' },
  forest:   { g1: '#4f8a36', g2: '#6aa64a', edge: '#2f5f24', trees: ['pine', 'oak', 'pine', 'oak'], water: false },
  marsh:    { g1: '#7f9a5a', g2: '#97ad6a', edge: '#5a7040', trees: ['birch', 'pine'], water: 'ponds' },
  mountain: { g1: '#8f9a7a', g2: '#a8ad92', edge: '#6a6f5c', trees: ['pine', 'pine'], water: false, rocks: true },
  desert:   { g1: '#e2c98a', g2: '#ecd8a0', edge: '#c9a865', trees: ['oak'], water: false, rocks: true },
  city:     { g1: '#9fb07a', g2: '#b9c295', edge: '#7a8a5a', trees: ['oak', 'birch'], water: false, cobble: true },
};

// building stats inside a raid town
export const RAID_B = {
  castle:   { size: [4, 4], hp: 3000, kind: 'keep', shoot: { range: 6.5, dmg: 16, cd: 1.1, kind: 'arrow' } },
  tower:    { size: [1, 1], hp: 700, kind: 'def', shoot: { range: 7, dmg: 15, cd: 1.0, kind: 'arrow' } },
  cattower: { size: [2, 2], hp: 1000, kind: 'def', shoot: { range: 9, min: 2.5, dmg: 38, cd: 3.6, kind: 'stone', splash: 1.3 } },
  wall:     { size: [1, 1], hp: 650, kind: 'wall' },
  cottage:  { size: [2, 2], hp: 420, kind: 'house' },
  farm:     { size: [3, 3], hp: 380, kind: 'house' },
  market:   { size: [4, 4], hp: 700, kind: 'store' },
  granary:  { size: [2, 2], hp: 750, kind: 'store' },
  barracks: { size: [3, 3], hp: 800, kind: 'barracks' },
  windmill: { size: [2, 2], hp: 500, kind: 'house' },
  lumber:   { size: [2, 2], hp: 450, kind: 'house' },
  chapel:   { size: [2, 2], hp: 600, kind: 'house' },
  tavern:   { size: [2, 2], hp: 550, kind: 'house' },
  forge:    { size: [2, 2], hp: 600, kind: 'house' },
  mine:     { size: [2, 2], hp: 600, kind: 'store' },
  quarry:   { size: [2, 2], hp: 600, kind: 'house' },
  fishery:  { size: [2, 2], hp: 400, kind: 'house' },
  well:     { size: [1, 1], hp: 300, kind: 'house' },
  statue:   { size: [1, 1], hp: 500, kind: 'house' },
};

// ---------------------------------------------------------------- layout
// Deterministic per town, so a town always looks the same.
export function buildTown(def) {
  const c = def.cfg;
  const S = c.size;
  const rng = mulberry32(def.level * 7717 + 13);
  const occ = new Uint8Array(S * S);
  const water = new Uint8Array(S * S);
  const B = [];
  let id = 1;
  const L = def.level;
  const hpMult = 1 + 0.35 * (L - 1);
  const free = (x, y, w, h, pad = 1) => {
    for (let yy = y - pad; yy < y + h + pad; yy++) for (let xx = x - pad; xx < x + w + pad; xx++) {
      if (xx < 2 || yy < 2 || xx >= S - 2 || yy >= S - 2) return false;
      if (occ[yy * S + xx] || water[yy * S + xx]) return false;
    }
    return true;
  };
  const put = (type, x, y, extra = {}) => {
    const st = RAID_B[type];
    const [w, h] = st.size;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) occ[yy * S + xx] = 1;
    const b = { id: id++, type, x, y, w, h, kind: st.kind, max: Math.round(st.hp * hpMult), level: Math.min(3, 1 + Math.floor((L - 1) / 3)), ...extra };
    b.hp = b.max;
    B.push(b);
    return b;
  };
  const placeRing = (type, r0, r1, tries = 300) => {
    const [w, h] = RAID_B[type].size;
    const cx = S / 2, cy = S / 2;
    for (let i = 0; i < tries; i++) {
      const a = rng() * Math.PI * 2, r = r0 + rng() * (r1 - r0);
      const x = Math.round(cx + Math.cos(a) * r - w / 2), y = Math.round(cy + Math.sin(a) * r - h / 2);
      if (free(x, y, w, h, type === 'tower' ? 0 : 1)) return put(type, x, y);
    }
    return null;
  };
  // water features
  const theme = THEMES[def.theme];
  if (theme.water === 'lake') {
    const lx = S * 0.18, ly = S * 0.78;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (((x - lx) / 6) ** 2 + ((y - ly) / 4.5) ** 2 < 1) water[y * S + x] = 1;
  } else if (theme.water === 'ponds') {
    for (const [px, py, r] of [[4, 6, 2.4], [S - 6, 5, 2.2], [5, S - 6, 2.6], [S - 5, S - 7, 2.2]])
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (Math.hypot(x - px, y - py) < r) water[y * S + x] = 1;
  }
  // keep in the middle
  const k0 = Math.floor(S / 2 - 2);
  put('castle', k0, k0, { level: Math.min(10, 1 + L) });
  // inner defences
  const towers = c.towers, cats = c.cats;
  const innerR = 4.2, wallR1 = 7 + (L >= 5 ? 1 : 0);
  for (let i = 0; i < cats; i++) placeRing('cattower', innerR, innerR + 2.5);
  for (let i = 0; i < Math.ceil(towers * 0.55); i++) placeRing('tower', innerR - 0.5, wallR1 - 1.2);
  placeRing('barracks', innerR + 0.5, wallR1 - 1);
  for (let i = 0; i < Math.ceil(c.houses * 0.5); i++) placeRing('cottage', innerR, wallR1 - 1);
  for (const e of c.extras.slice(0, 2)) placeRing(e, innerR, wallR1 - 1);
  placeRing('granary', innerR, wallR1 - 1);
  // wall rings (square), with outer towers just inside
  const wallRing = (r, partial) => {
    const a = Math.round(S / 2 - r), b = Math.round(S / 2 + r);
    for (let x = a; x <= b; x++) for (const y of [a, b]) if (!occ[y * S + x] && !water[y * S + x] && !(partial && rng() < 0.25)) put('wall', x, y);
    for (let y = a + 1; y < b; y++) for (const x of [a, b]) if (!occ[y * S + x] && !water[y * S + x] && !(partial && rng() < 0.25)) put('wall', x, y);
  };
  if (c.walls >= 1) {
    if (c.walls >= 2) wallRing(innerR + 0.2 + 1.3, false);
    wallRing(wallR1, c.partial);
  }
  // outer town
  const outR0 = wallR1 + 1.5, outR1 = S / 2 - 2.5;
  for (let i = 0; i < towers - Math.ceil(towers * 0.55); i++) placeRing('tower', wallR1 + 0.5, outR1);
  for (let i = 0; i < c.houses - Math.ceil(c.houses * 0.5); i++) placeRing('cottage', outR0, outR1);
  for (let i = 0; i < c.farms; i++) placeRing('farm', outR0, outR1);
  for (const e of c.extras.slice(2)) placeRing(e, outR0, outR1);
  // guards: posts near the keep and barracks
  const guards = [];
  const mix = c.guardMix;
  const barracks = B.find((x) => x.type === 'barracks');
  for (let i = 0; i < c.guards; i++) {
    const near = i % 2 && barracks ? barracks : B[0];
    guards.push({ type: mix[i % mix.length], x: near.x + near.w / 2 + (rng() - 0.5) * 3, y: near.y + near.h + 0.6 + rng() * 1.2 });
  }
  // decoration trees (not blocking)
  const trees = [];
  for (let i = 0; i < S * 3; i++) {
    const x = 1 + rng() * (S - 2), y = 1 + rng() * (S - 2);
    const tx = Math.floor(x), ty = Math.floor(y);
    if (occ[ty * S + tx] || water[ty * S + tx]) continue;
    const edge = Math.min(x, y, S - x, S - y);
    if (edge > 4 && rng() < (def.theme === 'forest' ? 0.55 : 0.8)) continue;
    trees.push({ x, y, k: theme.trees[Math.floor(rng() * theme.trees.length)], s: 0.8 + rng() * 0.4 });
  }
  // the zone you cannot drop troops into
  let zx0 = S, zy0 = S, zx1 = 0, zy1 = 0;
  for (const b of B) { zx0 = Math.min(zx0, b.x); zy0 = Math.min(zy0, b.y); zx1 = Math.max(zx1, b.x + b.w); zy1 = Math.max(zy1, b.y + b.h); }
  const zone = { x0: Math.max(0, zx0 - 1), y0: Math.max(0, zy0 - 1), x1: Math.min(S, zx1 + 1), y1: Math.min(S, zy1 + 1) };
  return { S, buildings: B, guards, trees, water, zone, hpMult, dmgMult: 1 + 0.22 * (L - 1) };
}

// ---------------------------------------------------------------- save state of towns
export function newTownsState() {
  const o = {};
  for (const t of TOWNS) o[t.id] = { stars: 0, conquered: false, spared: 0, wins: 0, lastRaid: 0, lootFill: 1 };
  return o;
}
export function ensureTowns() {
  if (!G.s.towns) G.s.towns = newTownsState();
  for (const t of TOWNS) if (!G.s.towns[t.id]) G.s.towns[t.id] = { stars: 0, conquered: false, spared: 0, wins: 0, lastRaid: 0, lootFill: 1 };
}
export const townState = (id) => G.s.towns[id];

// loot refills over ~40 real minutes after a raid
export function lootFill(id) {
  const s = townState(id);
  const since = (Date.now() - (s.lastRaid || 0)) / 60000;
  return Math.min(1, (s.lootFill ?? 1) + since / 40);
}
export function lootPool(def) {
  const L = def.level;
  const f = 1 + (L - 1) * 0.9;
  return { gold: Math.round(900 * f), food: Math.round(600 * f), wood: Math.round(450 * f), stone: Math.round(350 * f), iron: Math.round(120 * f) };
}
export function availableLoot(def) {
  const p = lootPool(def), f = lootFill(def.id);
  const o = {};
  for (const k in p) o[k] = Math.round(p[k] * f);
  return o;
}
export const recommendedCastle = (def) => Math.max(1, Math.round(def.level * 1.1));
