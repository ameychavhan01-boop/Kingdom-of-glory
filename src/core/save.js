// Saving & loading. All progress lives in ONE plain JSON object (G.s) so cloud sync can be added later.
// Stored in localStorage, with a backup copy in IndexedDB.
import { G } from './state.js';
import { SAVE_KEY, DAY_MS } from './config.js';
import { generateInitialVillage, loadTiles } from '../village/map.js';
import { createInitialFamilies } from '../village/life.js';
import { newWorld, newCommanders } from '../world/worldsim.js';

export const SAVE_VERSION = 1;

export function newGame() {
  const now = Date.now();
  G.s = {
    version: SAVE_VERSION,
    created: now,
    lastSaved: now,
    kingName: 'King',
    res: { gold: 12000, food: 1500, wood: 1200, stone: 900, iron: 300 },
    castleLevel: 1,
    taxes: 1,
    festivalUntil: 0,
    day: { num: 1, start: now - DAY_MS * 0.12 },
    tiles: '',
    buildings: [],
    trees: [],
    families: [],
    people: [],
    nextId: 1000,
    commanders: newCommanders(),
    world: newWorld(),
    dragons: { slain: false, tries: 0 },
    request: null,
    requestNext: now + 75 * 1000,
    log: [],
    stats: { battlesWon: 0, battlesLost: 0, babies: 0, built: 0 },
    settings: { muted: false },
    seenHelp: false,
  };
  const homes = generateInitialVillage();
  createInitialFamilies(homes);
  G.s.log.unshift({ t: now, day: 1, icon: '👑', text: 'Long live the King! Your reign over the village begins.' });
  return G.s;
}

export function hasSave() {
  try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; }
}

export function loadGame() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch (_) { /* private mode */ }
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    migrate(s);
    G.s = s;
    loadTiles(s.tiles);
    return s;
  } catch (e) {
    console.error('Save could not be read', e);
    return null;
  }
}

function migrate(s) {
  if (!s.version) s.version = 1;
  s.stats = s.stats || {};
  s.settings = s.settings || { muted: false };
  s.world.camps = s.world.camps || [];
  s.world.enemies = s.world.enemies || [];
  s.dragons = s.dragons || { slain: false, tries: 0 };
}

export function saveGame() {
  if (!G.s) return;
  G.s.lastSaved = Date.now();
  const raw = JSON.stringify(G.s);
  try { localStorage.setItem(SAVE_KEY, raw); } catch (e) { console.warn('localStorage save failed', e); }
  idbPut(raw);
}

export function deleteSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch (_) { /* ignore */ }
  idbPut(null);
}

// ---- IndexedDB backup (used if localStorage was cleared by the browser)
function idb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no idb'));
    const r = indexedDB.open('kingdom_of_glory', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('save');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function idbPut(raw) {
  idb().then((db) => {
    const tx = db.transaction('save', 'readwrite');
    if (raw === null) tx.objectStore('save').delete('main'); else tx.objectStore('save').put(raw, 'main');
  }).catch(() => {});
}
export function restoreFromBackup() {
  return idb().then((db) => new Promise((res) => {
    const r = db.transaction('save', 'readonly').objectStore('save').get('main');
    r.onsuccess = () => {
      if (r.result) { try { localStorage.setItem(SAVE_KEY, r.result); } catch (_) { /* ignore */ } res(true); } else res(false);
    };
    r.onerror = () => res(false);
  })).catch(() => false);
}

// Days keep counting while the game is closed.
export function catchUpDays() {
  const now = Date.now();
  const d = G.s.day;
  if (now - d.start >= DAY_MS) {
    const n = Math.floor((now - d.start) / DAY_MS);
    d.num += n;
    d.start += n * DAY_MS;
    return n;
  }
  return 0;
}
