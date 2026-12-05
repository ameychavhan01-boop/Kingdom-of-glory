// Global game state. G.s is the save data (plain JSON), G.rt is runtime-only.
import { RES } from './config.js';

export const G = {
  s: null,          // saved state
  rt: {             // runtime state (rebuilt every launch)
    discount: 0,
    armyBonus: 0,
    happiness: 70,
    rates: { gold: 0, food: 0, wood: 0, stone: 0, iron: 0 },
  },
  scene: 'title',
  hooks: { toast: () => {}, refresh: () => {}, float: () => {} },
};

export function costAfterDiscount(cost) {
  const d = G.rt.discount || 0;
  const out = {};
  for (const k in cost) out[k] = Math.max(0, Math.round(cost[k] * (k === 'gold' || k === 'wood' || k === 'stone' ? 1 - d : 1)));
  return out;
}
export function canAfford(cost) {
  for (const k in cost) if ((G.s.res[k] || 0) < cost[k]) return false;
  return true;
}
export function missing(cost) {
  const m = [];
  for (const k in cost) if ((G.s.res[k] || 0) < cost[k]) m.push(k);
  return m;
}
export function pay(cost) {
  if (!canAfford(cost)) return false;
  for (const k in cost) G.s.res[k] -= cost[k];
  G.hooks.refresh();
  return true;
}
export function gain(res, mult = 1) {
  for (const k in res) if (RES.includes(k)) G.s.res[k] = Math.max(0, (G.s.res[k] || 0) + res[k] * mult);
  G.hooks.refresh();
}
export function totalWealth() {
  return RES.reduce((a, k) => a + G.s.res[k], 0);
}
export function log(text, icon = '📜') {
  G.s.log.unshift({ t: Date.now(), day: G.s.day.num, text, icon });
  if (G.s.log.length > 60) G.s.log.length = 60;
}
export function toast(text, icon) { G.hooks.toast(text, icon); }
export function newId() { return G.s.nextId++; }
