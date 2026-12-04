// World simulation: rival kingdoms (AI), bandit camps, marching armies, and battle events.
import { G, log, toast, gain, totalWealth } from '../core/state.js';
import { RIVALS, HOME_POS, COMMANDERS, UNITS, UNIT_ORDER, troopCap, RES, WORLD_W, WORLD_H } from '../core/config.js';
import { rand, pick, dist, clamp } from '../core/util.js';
import { addImmigrantFamilies } from '../village/life.js';

export const ROADS = {
  north: [[1180, 330], [1140, 520], [1230, 760], [1190, 960], [1180, 1060]],
  east: [[2030, 830], [1820, 900], [1600, 950], [1400, 1030], [1210, 1080]],
  west: [[390, 770], [600, 860], [840, 980], [1010, 1060], [1150, 1085]],
};
export const EXTRA_ROADS = [
  [[1180, 330], [1500, 480], [1800, 640], [2030, 830]],
  [[1180, 330], [900, 470], [600, 600], [390, 770]],
  [[1180, 1090], [1250, 1300], [1400, 1480]],
];
export const CAMP_SPOTS = [[760, 500], [1650, 520], [640, 1330], [1780, 1180], [930, 720], [1560, 760], [380, 1080], [2050, 450]];

export function newWorld() {
  return {
    gameTime: 0,
    nextAttack: 420,
    nextBandit: 300,
    attacks: 0,
    nextId: 1,
    kingdoms: RIVALS.map((r) => ({
      id: r.id, pop: 70 + Math.floor(rand(0, 30)), gold: 3000, food: 2000,
      army: { sword: 90, archer: 50, knight: 30, catapult: 4 }, annexed: false, truceUntil: 0, spared: 0, defeated: 0,
    })),
    enemies: [],
    camps: [],
  };
}

export function newCommanders() {
  return COMMANDERS.map((c) => ({
    id: c.id, troops: Object.assign({ sword: 0, archer: 0, knight: 0, catapult: 0 }, c.start),
    x: HOME_POS.x, y: HOME_POS.y, path: [], state: 'home', unlocked: c.unlock <= 1,
  }));
}

export const cmdDef = (id) => COMMANDERS.find((c) => c.id === id);
export const rivalDef = (id) => RIVALS.find((r) => r.id === id);
export const kingdom = (id) => G.s.world.kingdoms.find((k) => k.id === id);
export const troopsTotal = (t) => UNIT_ORDER.reduce((a, k) => a + (t[k] || 0), 0);
export function power(t) { return UNIT_ORDER.reduce((a, k) => a + (t[k] || 0) * UNITS[k].power, 0); }

export function commanderSpeed(c) {
  if (c.troops.catapult > 0) return 16;
  if (troopsTotal(c.troops) && c.troops.knight === troopsTotal(c.troops)) return 34;
  return 24;
}
export function isHome(c) { return dist(c.x, c.y, HOME_POS.x, HOME_POS.y) < 40 && !c.path.length; }

export function describeTroops(t) {
  const parts = [];
  for (const k of [...UNIT_ORDER].sort((a, b) => (t[b] || 0) - (t[a] || 0))) if (t[k]) parts.push(`${t[k]} ${t[k] === 1 ? UNITS[k].one.toLowerCase() : UNITS[k].name.toLowerCase()}`);
  if (parts.length <= 1) return parts[0] || 'no soldiers';
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}
export function compassFrom(x, y) {
  const a = Math.atan2(y - HOME_POS.y, x - HOME_POS.x) * 180 / Math.PI;
  const dirs = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
  return dirs[(Math.round(a / 45) + 8) % 8];
}

// ---------------------------------------------------------------- tick
export function worldTick(dt) {
  const w = G.s.world;
  if (G.rt.battlePending) return;
  w.gameTime += dt;
  // rival economies & armies grow (once per ~second)
  for (const k of w.kingdoms) {
    if (k.annexed) continue;
    k.gold += k.pop * 0.02 * dt;
    k.food += k.pop * 0.015 * dt;
    k.pop = Math.min(220, k.pop + dt * 0.004);
    const cap = 1 + w.gameTime / 2400;
    const base = { sword: 90, archer: 50, knight: 30, catapult: 4 };
    for (const u of UNIT_ORDER) {
      const target = base[u] * cap;
      if (k.army[u] < target) k.army[u] = Math.min(target, k.army[u] + target * 0.004 * dt);
    }
  }
  // schedule rival attacks
  if (w.gameTime >= w.nextAttack) {
    w.nextAttack = w.gameTime + rand(600, 960);
    launchRivalAttack();
  }
  // bandit camps
  if (w.gameTime >= w.nextBandit) {
    w.nextBandit = w.gameTime + rand(420, 720);
    if (w.camps.length < 2) spawnCamp();
  }
  for (const c of w.camps) {
    if (c.raidAt && w.gameTime >= c.raidAt) {
      c.raidAt = w.gameTime + rand(900, 1400);
      launchBanditRaid(c);
    }
  }
  // move enemies
  for (const e of [...w.enemies]) {
    if (e.wait > 0) { e.wait -= dt; continue; }
    const tgt = e.path[e.pi];
    if (!tgt) continue;
    const d = dist(e.x, e.y, tgt[0], tgt[1]);
    const step = e.speed * dt;
    if (d <= step) { e.x = tgt[0]; e.y = tgt[1]; e.pi++; }
    else { e.x += (tgt[0] - e.x) / d * step; e.y += (tgt[1] - e.y) / d * step; }
    if (e.retreating && e.pi >= e.path.length) { w.enemies = w.enemies.filter((x) => x !== e); continue; }
    // reached my castle?
    if (!e.retreating && dist(e.x, e.y, HOME_POS.x, HOME_POS.y) < 40) {
      triggerBattle({ kind: 'gate', enemyId: e.id, x: HOME_POS.x, y: HOME_POS.y });
      return;
    }
    // met one of my commanders?
    if (!e.retreating) {
      for (const c of G.s.commanders) {
        if (!c.unlocked || !troopsTotal(c.troops)) continue;
        if (c.retreatUntil && c.retreatUntil > w.gameTime) continue;
        if (dist(c.x, c.y, e.x, e.y) < 34 && !isHome(c)) {
          triggerBattle({ kind: 'field', enemyId: e.id, x: (c.x + e.x) / 2, y: (c.y + e.y) / 2 });
          return;
        }
      }
    }
  }
  // move my commanders
  for (const c of G.s.commanders) {
    if (!c.unlocked || !c.path.length) { if (c.unlocked && !c.path.length) c.state = isHome(c) ? 'home' : 'waiting'; continue; }
    c.state = 'march';
    const tgt = c.path[0];
    const d = dist(c.x, c.y, tgt[0], tgt[1]);
    const step = commanderSpeed(c) * dt * (G.rt.fastMarch ? 3 : 1);
    if (d <= step) { c.x = tgt[0]; c.y = tgt[1]; c.path.shift(); }
    else { c.x += (tgt[0] - c.x) / d * step; c.y += (tgt[1] - c.y) / d * step; }
    c.x = clamp(c.x, 20, WORLD_W - 20); c.y = clamp(c.y, 20, WORLD_H - 20);
    if (!troopsTotal(c.troops)) continue;
    // reached a rival castle?
    for (const r of RIVALS) {
      const k = kingdom(r.id);
      if (k.annexed) continue;
      if (dist(c.x, c.y, r.x, r.y) < 48) {
        c.path = [];
        c.x = r.x + (c.x - r.x) * 1.4; c.y = r.y + (c.y - r.y) * 1.4;
        c.waitAt = { kind: 'siege', kingdomId: r.id, x: r.x, y: r.y };
      }
    }
    for (const camp of w.camps) {
      if (dist(c.x, c.y, camp.x, camp.y) < 40) {
        c.path = [];
        c.waitAt = { kind: 'camp', campId: camp.id, x: camp.x, y: camp.y };
      }
    }
  }
  // commanders who arrived wait until every commander marching to the same place has arrived, then attack together
  for (const c of G.s.commanders) {
    if (!c.waitAt || c.path.length) { if (c.path.length) c.waitAt = null; continue; }
    const tgt = c.waitAt;
    const stillComing = G.s.commanders.some((o) => o !== c && o.unlocked && o.path.length && troopsTotal(o.troops) &&
      dist(o.path[o.path.length - 1][0], o.path[o.path.length - 1][1], tgt.x, tgt.y) < 160);
    if (stillComing) continue;
    if (tgt.kind === 'camp' && !w.camps.some((x) => x.id === tgt.campId)) { c.waitAt = null; continue; }
    if (tgt.kind === 'siege' && kingdom(tgt.kingdomId).annexed) { c.waitAt = null; continue; }
    for (const o of G.s.commanders) if (o.waitAt && o.waitAt.x === tgt.x && o.waitAt.y === tgt.y) o.waitAt = null;
    triggerBattle({ ...tgt });
    return;
  }
}

function launchRivalAttack() {
  const w = G.s.world;
  const opts = w.kingdoms.filter((k) => !k.annexed && k.truceUntil <= w.gameTime);
  if (!opts.length) return;
  const k = pick(opts);
  const r = rivalDef(k.id);
  w.attacks++;
  const lvl = G.s.castleLevel;
  const scale = (0.8 + 0.28 * (lvl - 1) + 0.08 * Math.min(10, w.attacks)) * rand(0.85, 1.15);
  const troops = {
    sword: Math.round(18 * scale), archer: Math.round(10 * scale), knight: Math.round(rand(6, 14) * scale), catapult: lvl >= 3 && Math.random() < 0.5 ? Math.round(1 + scale * 0.5) : 0,
  };
  for (const u of UNIT_ORDER) k.army[u] = Math.max(0, k.army[u] - troops[u]);
  const e = {
    id: w.nextId++, owner: k.id, name: `${r.short}'s host`, troops, x: ROADS[k.id][0][0], y: ROADS[k.id][0][1],
    path: ROADS[k.id].slice(1), pi: 0, speed: 10, wait: 0,
  };
  w.enemies.push(e);
  const dir = compassFrom(e.x, e.y);
  const biggest = UNIT_ORDER.filter((u) => troops[u]).sort((a, b) => troops[b] * UNITS[b].power - troops[a] * UNITS[a].power);
  const main = biggest.slice(0, 2).map((u) => `${troops[u]} ${UNITS[u].name.toLowerCase()}`).join(' and ');
  const msg = `My King! ${r.short} is marching from the ${dir} with ${main}! (${troopsTotal(troops)} soldiers in all)`;
  log(`${r.king} sent an army against us from the ${dir}.`, '⚔️');
  G.hooks.marshal && G.hooks.marshal(msg, e.id);
}

function spawnCamp() {
  const w = G.s.world;
  const free = CAMP_SPOTS.filter(([x, y]) => !w.camps.some((c) => dist(c.x, c.y, x, y) < 50));
  if (!free.length) return;
  const [x, y] = pick(free);
  const n = Math.round(rand(10, 18) * (0.8 + 0.2 * G.s.castleLevel));
  const camp = { id: w.nextId++, x, y, troops: { sword: n, archer: Math.round(n * 0.4), knight: 0, catapult: 0 }, raidAt: w.gameTime + rand(240, 420), loot: Math.round(rand(300, 600) * G.s.castleLevel) };
  w.camps.push(camp);
  log('Forest bandits have made a camp in the woods.', '🏕️');
  toast('Bandits have made a camp in the forest! Send an army to clear it.', '🏕️');
}

function launchBanditRaid(c) {
  const w = G.s.world;
  const n = Math.max(6, Math.round(c.troops.sword * 0.6));
  const troops = { sword: n, archer: Math.round(c.troops.archer * 0.5), knight: 0, catapult: 0 };
  const e = { id: w.nextId++, owner: 'bandits', name: 'Forest bandits', troops, x: c.x, y: c.y, path: [[(c.x + HOME_POS.x) / 2 + rand(-60, 60), (c.y + HOME_POS.y) / 2 + rand(-60, 60)], [HOME_POS.x, HOME_POS.y]], pi: 0, speed: 13, wait: 0 };
  w.enemies.push(e);
  const dir = compassFrom(c.x, c.y);
  G.hooks.marshal && G.hooks.marshal(`My King! Forest bandits are sneaking in from the ${dir} — ${troopsTotal(troops)} cutthroats seeking our gold!`, e.id);
  log(`Bandits raided from the ${dir}.`, '🏴');
}

// ---------------------------------------------------------------- battles
export function triggerBattle(ev) {
  if (G.rt.battlePending) return;
  G.rt.battlePending = ev;
  ev.mine = involvedCommanders(ev).map((c) => c.id);
  ev.enemy = enemyTroops(ev);
  G.hooks.battle && G.hooks.battle(ev);
}

export function involvedCommanders(ev) {
  return G.s.commanders.filter((c) => c.unlocked && troopsTotal(c.troops) > 0 && dist(c.x, c.y, ev.x, ev.y) < (ev.kind === 'gate' ? 60 : 130));
}
export function enemyTroops(ev) {
  const w = G.s.world;
  if (ev.kind === 'field' || ev.kind === 'gate') { const e = w.enemies.find((x) => x.id === ev.enemyId); return e ? { ...e.troops } : { sword: 0, archer: 0, knight: 0, catapult: 0 }; }
  if (ev.kind === 'siege') {
    const k = kingdom(ev.kingdomId);
    const t = {};
    for (const u of UNIT_ORDER) t[u] = Math.round(k.army[u] * 0.45);
    return t;
  }
  if (ev.kind === 'camp') { const c = w.camps.find((x) => x.id === ev.campId); return c ? { ...c.troops } : {}; }
  return {};
}
export function enemyLabel(ev) {
  if (ev.kind === 'dragon') return 'Fire Dragons';
  if (ev.kind === 'camp') return 'Forest bandits';
  if (ev.kind === 'siege') return `${rivalDef(ev.kingdomId).king}'s garrison`;
  const e = G.s.world.enemies.find((x) => x.id === ev.enemyId);
  if (!e) return 'the enemy';
  return e.owner === 'bandits' ? 'Forest bandits' : `${rivalDef(e.owner).short}'s army`;
}
export function enemyColor(ev) {
  if (ev.kind === 'dragon') return '#e0461c';
  if (ev.kind === 'camp') return '#6b5a3a';
  const owner = ev.kind === 'siege' ? ev.kingdomId : (G.s.world.enemies.find((x) => x.id === ev.enemyId) || {}).owner;
  if (!owner || owner === 'bandits') return '#6b5a3a';
  return rivalDef(owner).color;
}
export function myTroops(ev) {
  const t = { sword: 0, archer: 0, knight: 0, catapult: 0 };
  for (const id of ev.mine) { const c = G.s.commanders.find((x) => x.id === id); for (const u of UNIT_ORDER) t[u] += c.troops[u]; }
  return t;
}
export function garrison() {
  const soldiers = G.s.people.filter((p) => p.job === 'soldier').length;
  return { sword: 10 + soldiers * 3, archer: 4 + soldiers, knight: 0, catapult: 0 };
}
export function castleDefense() {
  let d = 30 + G.s.castleLevel * 25;
  for (const b of G.s.buildings) if (b.type === 'watchtower') d += 40 * b.level;
  return d;
}

// Quick resolution used for "watch on the map" and leaving a battle early.
export function autoResolve(ev, mineOverride, enemyOverride) {
  const mine = mineOverride || myTroops(ev);
  if (ev.kind === 'gate' && !mineOverride) { const g = garrison(); for (const u of UNIT_ORDER) mine[u] += g[u]; }
  const enemy = enemyOverride || ev.enemy;
  let pm = power(mine) * (1 + G.rt.armyBonus) * (1 + Math.min(0.3, G.rt.happiness / 300));
  if (ev.kind === 'gate') pm += castleDefense();
  pm += ev.mine.length * 6; // commanders fight too
  const pe = power(enemy) * (ev.kind === 'siege' ? 1.1 : 0.9);
  const rm = pm * rand(0.85, 1.15), re = pe * rand(0.85, 1.15);
  const win = rm >= re;
  const myLoss = win ? clamp(0.55 * re / Math.max(1, rm), 0.04, 0.65) : 0.7;
  const enemyLoss = win ? 1 : clamp(0.55 * rm / Math.max(1, re), 0.05, 0.7);
  return { win, myLoss: { sword: myLoss, archer: myLoss, knight: myLoss, catapult: myLoss * 0.6 }, enemyLoss, kingFell: false };
}

// Apply a battle outcome to the world. Returns a summary {title, lines[], choice?}
export function applyBattle(ev, out) {
  const w = G.s.world;
  const foeName = enemyLabel(ev);
  const lines = [];
  // my casualties
  let lost = 0;
  for (const id of ev.mine) {
    const c = G.s.commanders.find((x) => x.id === id);
    for (const u of UNIT_ORDER) {
      const l = Math.round(c.troops[u] * (out.myLoss[u] || 0));
      c.troops[u] -= l; lost += l;
    }
  }
  if (lost) lines.push(`We lost ${lost} brave soldiers. (Commanders never fall — they live to fight again.)`);
  else lines.push('Not a single soldier was lost!');
  const res = { title: out.win ? 'Victory!' : 'Defeat', lines, win: out.win };
  if (out.win) G.s.stats.battlesWon = (G.s.stats.battlesWon || 0) + 1; else G.s.stats.battlesLost = (G.s.stats.battlesLost || 0) + 1;

  if (ev.kind === 'dragon') {
    G.s.dragons = G.s.dragons || { slain: false, tries: 0 };
    G.s.dragons.tries++;
    if (out.win) {
      const loot = dragonLoot();
      gain(loot);
      G.s.dragons.slain = true;
      G.s.dragons.loot = loot;
      res.title = 'Victory!';
      lines.push('The Fire Dragons are dead! Mount Emberfang is yours.');
      lines.push(`From the cave behind the volcano you carry home ${loot.gold} gold, ${loot.iron} iron, ${loot.stone} stone, ${loot.wood} wood and ${loot.food} food!`);
      log('The King slew the Fire Dragons of Mount Emberfang and took their treasure!', '🐉');
      for (const p of G.s.people) p.mood += 10;
    } else {
      lines.push('The dragons were too strong this time. The King and the army return home safely to rest.');
      lines.push('Tip: bring more archers — they can shoot dragons in the sky. Strike with the King when a dragon lands.');
    }
  } else if (ev.kind === 'field' || ev.kind === 'gate') {
    const e = w.enemies.find((x) => x.id === ev.enemyId);
    if (out.win) {
      if (e) w.enemies = w.enemies.filter((x) => x !== e);
      const loot = { gold: Math.round(power(ev.enemy) * 6), iron: Math.round(power(ev.enemy) * 0.6) };
      gain(loot);
      lines.push(`The enemy is routed! We captured ${loot.gold} gold and ${loot.iron} iron from the field.`);
      log(`Victory against ${foeName}!`, '🏆');
    } else {
      if (ev.kind === 'gate' || out.kingFell) {
        const lossRes = {};
        for (const k of RES) { lossRes[k] = Math.floor(G.s.res[k] * 0.1); G.s.res[k] -= lossRes[k]; }
        lines.push(`The enemy plundered 10% of our treasury (${lossRes.gold} gold, ${lossRes.food} food...). But the kingdom stands, and we shall rise again!`);
        if (e) { e.retreating = true; e.path = [[e.x + (e.x - HOME_POS.x) * 3, e.y + (e.y - HOME_POS.y) * 3]].map(([x, y]) => [clamp(x, 0, WORLD_W), clamp(y, 0, WORLD_H)]); e.pi = 0; }
      } else if (e) {
        for (const u of UNIT_ORDER) e.troops[u] = Math.round(e.troops[u] * (1 - out.enemyLoss));
        if (!troopsTotal(e.troops)) w.enemies = w.enemies.filter((x) => x !== e);
        e.wait = 4;
        lines.push('Our commanders retreat to the castle to recover.');
      }
      sendHome(ev.mine);
      log(`Defeat against ${foeName}.`, '🛡️');
    }
  } else if (ev.kind === 'camp') {
    const camp = w.camps.find((x) => x.id === ev.campId);
    if (out.win && camp) {
      w.camps = w.camps.filter((x) => x !== camp);
      const loot = { gold: camp.loot, food: 150, wood: 100, iron: 40 };
      gain(loot);
      lines.push(`The bandit camp is burned! We recovered ${loot.gold} gold, ${loot.food} food, ${loot.wood} wood and ${loot.iron} iron.`);
      log('A bandit camp was destroyed.', '🔥');
      for (const p of G.s.people) p.mood += 4;
    } else {
      if (camp) for (const u of UNIT_ORDER) camp.troops[u] = Math.round(camp.troops[u] * (1 - out.enemyLoss));
      sendHome(ev.mine);
      lines.push('Our soldiers fall back to the castle.');
    }
    if (out.kingFell) loseTenPercent(lines);
  } else if (ev.kind === 'siege') {
    const k = kingdom(ev.kingdomId);
    for (const u of UNIT_ORDER) k.army[u] = Math.max(0, k.army[u] - Math.round(ev.enemy[u] * (out.win ? 1 : out.enemyLoss)));
    if (out.win) {
      res.choice = { kingdomId: k.id };
      lines.push(`The gates of ${rivalDef(k.id).name} are broken! ${rivalDef(k.id).king} kneels before you.`);
    } else {
      sendHome(ev.mine);
      lines.push('The castle walls held. Our army retreats home.');
      if (out.kingFell) loseTenPercent(lines);
    }
  }
  G.rt.battlePending = null;
  return res;
}
function loseTenPercent(lines) {
  const lossRes = {};
  for (const k of RES) { lossRes[k] = Math.floor(G.s.res[k] * 0.1); G.s.res[k] -= lossRes[k]; }
  lines.push(`The King was carried from the field. We lost 10% of our wealth (${lossRes.gold} gold). The kingdom carries on!`);
}
// The dragons' treasure (one time only: once they are dead, it is yours).
export function dragonLoot() {
  const lvl = G.s.castleLevel || 1;
  return { gold: 50000 + 15000 * lvl, iron: 4000 + 1500 * lvl, stone: 6000 + 1500 * lvl, wood: 6000 + 1500 * lvl, food: 8000 + 1500 * lvl };
}
// Commanders at the castle with soldiers march with the King to the volcano.
export function dragonParty() {
  return G.s.commanders.filter((c) => c.unlocked && troopsTotal(c.troops) > 0 && isHome(c));
}
export function sendHome(ids) {
  for (const id of ids) {
    const c = G.s.commanders.find((x) => x.id === id);
    if (c) { c.path = [[HOME_POS.x + rand(-20, 20), HOME_POS.y + rand(-10, 10)]]; c.waitAt = null; c.retreatUntil = G.s.world.gameTime + 25; }
  }
}

export function killKing(kid) {
  const k = kingdom(kid), r = rivalDef(kid);
  k.annexed = true; k.defeated++;
  // his armies in the field lay down their arms
  G.s.world.enemies = G.s.world.enemies.filter((e) => e.owner !== kid);
  const loot = { gold: Math.round(k.gold * 0.8 + 1500), food: Math.round(k.food * 0.5 + 500), iron: 200, stone: 300, wood: 300 };
  gain(loot);
  const fams = addImmigrantFamilies(2, `came from conquered ${r.name} to live under your rule.`);
  log(`${r.king} has fallen. ${r.name} and all its people now belong to your kingdom!`, '👑');
  for (const p of G.s.people) p.mood += 8;
  const left = G.s.world.kingdoms.filter((x) => !x.annexed).length;
  return { loot, fams, left };
}
export function spareKing(kid) {
  const k = kingdom(kid), r = rivalDef(kid);
  const loot = { gold: Math.round(k.gold * 0.5 + 1200), food: Math.round(k.food * 0.4 + 400), iron: 150, stone: 150, wood: 200 };
  k.gold *= 0.5; k.food *= 0.6;
  k.truceUntil = G.s.world.gameTime + 1500;
  k.spared++;
  gain(loot);
  log(`You spared ${r.king} and carried home his treasure.`, '💰');
  for (const p of G.s.people) p.mood += 5;
  return { loot };
}

export function totalArmy() {
  const t = { sword: 0, archer: 0, knight: 0, catapult: 0 };
  for (const c of G.s.commanders) if (c.unlocked) for (const u of UNIT_ORDER) t[u] += c.troops[u];
  return t;
}
export function unlockCommanders() {
  const got = [];
  for (const c of G.s.commanders) {
    const d = cmdDef(c.id);
    if (!c.unlocked && d.unlock <= G.s.castleLevel) { c.unlocked = true; c.x = HOME_POS.x; c.y = HOME_POS.y; got.push(d); }
  }
  return got;
}
export { troopCap, totalWealth };

export function troopIcons(t) {
  return UNIT_ORDER.filter((u) => t[u]).map((u) => `${UNITS[u].icon}${t[u]}`).join(' ');
}
