// Villagers walking around and living their daily lives.
import { G } from '../core/state.js';
import { BUILDINGS } from '../core/config.js';
import { findPath, doorOf, tileAt, T, N, heightAt } from './map.js';
import { stageOf, familyOf } from './life.js';
import { rand, pick, chance } from '../core/util.js';

export const actors = new Map(); // personId -> actor

function homeDoor(p) {
  const fam = familyOf(p);
  const b = fam && G.rt.bById.get(fam.home);
  return b ? doorOf(b) : [20, 20];
}

export function workSpot(b, p) {
  const { x, y } = b;
  const r = (a, c) => rand(a, c);
  switch (b.type) {
    case 'farm': return [x + r(0.3, 1.9), y + r(0.3, 2.8), 'farm'];
    case 'market': return pick([[x + 0.8, y + 1.25], [x + 3.2, y + 1.3], [x + 0.8, y + 3.6], [x + 3.3, y + 3.7]]).concat(['sell']);
    case 'fishery': return b.dir === 'x' ? [x + r(2.4, 3.2), y + 1.2, 'fish'] : [x + 1.2, y + r(2.4, 3.2), 'fish'];
    case 'forge': return [x + 1.85, y + 1.95, 'hammer'];
    case 'lumber': {
      let best = null, bd = 1e9;
      for (const t of G.s.trees) {
        if (t.st || t.g !== undefined) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d < 7 && d < bd && chance(0.6)) { bd = d; best = t; }
      }
      return best ? [best.x + 0.9, best.y + 0.9, 'chop'] : [x + 0.7, y + 1.75, 'chop'];
    }
    case 'quarry': return [x + r(0.9, 1.6), y + r(1.6, 1.9), 'mine'];
    case 'mine': return [x + 1.1, y + 2.4, 'mine'];
    case 'windmill': return [x + 1.6, y + 2.0, null];
    case 'watermill': return [x + 1.5, y + 1.9, null];
    case 'bakery': return [x + 1.2, y + 2.05, 'sell'];
    case 'tavern': return [x + r(0.8, 1.6), y + 2.2, 'sell'];
    case 'chapel': return [x + 0.9, y + 2.1, 'pray'];
    case 'workshop': return [x + 1.5, y + 1.95, 'hammer'];
    case 'barracks': case 'archery': case 'stables': case 'siege':
      return [x + r(0.5, 2.6), y + r(2.0, 2.8), 'guard'];
    default: { const d = doorOf(b); return [d[0] + 0.5, d[1] + 0.5, null]; }
  }
}

function makeActor(p) {
  const [hx, hy] = homeDoor(p);
  return {
    pid: p.id, gx: hx + 0.5, gy: hy + 0.5, path: null, pi: 0, mode: 'home', timer: rand(0, 3), visible: false,
    phase: rand(0, 6), face: 1, act: null, lane: rand(-0.22, 0.22), lane2: rand(-0.22, 0.22), target: null, inBoat: false, alpha: 1,
  };
}

export function syncActors() {
  const ids = new Set(G.s.people.map((p) => p.id));
  for (const id of [...actors.keys()]) if (!ids.has(id)) actors.delete(id);
  for (const p of G.s.people) if (!actors.has(p.id)) actors.set(p.id, makeActor(p));
}

// put workers at their workplaces immediately (used at startup)
export function placeInstantly(dayT) {
  for (const p of G.s.people) {
    const a = actors.get(p.id);
    if (!a) continue;
    const goal = scheduleGoal(p, dayT);
    if (goal === 'work' && p.work) {
      const b = G.rt.bById.get(p.work);
      if (b) {
        const s = workSpot(b, p);
        a.gx = s[0]; a.gy = s[1]; a.act = s[2]; a.mode = 'work'; a.visible = true; a.timer = rand(4, 12);
        continue;
      }
    }
    if (goal === 'wander' || goal === 'play') {
      const [hx, hy] = homeDoor(p);
      a.gx = hx + 0.5 + rand(-1, 1); a.gy = hy + 0.5 + rand(-1, 1); a.visible = true; a.mode = 'idle'; a.timer = rand(0, 2);
    }
  }
}

function scheduleGoal(p, dayT) {
  const st = stageOf(p);
  if (st === 0) return 'home';
  if (dayT > 0.92) return 'home';
  if (G.rt.festival && dayT > 0.1) return 'festival';
  if (st === 1) return dayT < 0.05 ? 'home' : 'play';
  if (p.job === 'retired' || p.job === 'none' || !p.work) return dayT < 0.08 ? 'home' : 'wander';
  if (dayT < 0.04) return 'home';
  if (dayT < 0.8) return 'work';
  return 'wander';
}

function randomWanderTarget(p) {
  const opts = [];
  const market = G.s.buildings.find((b) => b.type === 'market');
  if (market) opts.push([market.x + rand(0.5, 3.5), market.y + rand(0.5, 3.5)]);
  for (const t of ['tavern', 'chapel', 'well', 'garden', 'statue']) {
    const b = G.s.buildings.find((x) => x.type === t);
    if (b) { const d = doorOf(b); opts.push([d[0] + rand(0, 1), d[1] + rand(0, 1)]); }
  }
  const [hx, hy] = homeDoor(p);
  opts.push([hx + rand(-2, 3), hy + rand(-2, 3)]);
  const tgt = pick(opts);
  return [Math.max(1, Math.min(N - 2, tgt[0])), Math.max(1, Math.min(N - 2, tgt[1]))];
}

function goTo(a, tx, ty) {
  const path = findPath(a.gx, a.gy, tx, ty);
  if (!path) { a.path = null; return false; }
  a.path = path.map(([x, y], i) => i === path.length - 1 ? [tx, ty] : [x + 0.5 + a.lane, y + 0.5 + a.lane2]);
  a.pi = 0;
  a.mode = 'walk';
  return true;
}

export function updateActors(dt, dayT, t) {
  let pathBudget = 6; // limit path searches per frame
  for (const p of G.s.people) {
    const a = actors.get(p.id);
    if (!a) continue;
    const st = stageOf(p);
    a.st = st;
    if (a.mode === 'walk' && a.path) {
      const [tx, ty] = a.path[a.pi];
      const dx = tx - a.gx, dy = ty - a.gy;
      const d = Math.hypot(dx, dy);
      const tile = tileAt(Math.floor(a.gx), Math.floor(a.gy));
      let speed = (tile === T.PATH || tile === T.BRIDGE ? 1.7 : 1.15) * (st === 1 ? 1.25 : st === 3 ? 0.7 : 1);
      if (a.rush) speed *= 3;
      const step = speed * dt;
      if (d <= step) {
        a.gx = tx; a.gy = ty; a.pi++;
        if (a.pi >= a.path.length) { a.path = null; a.mode = 'arrived'; }
      } else {
        a.gx += dx / d * step; a.gy += dy / d * step;
        const sx = dx - dy;
        if (Math.abs(sx) > 0.01) a.face = sx > 0 ? 1 : -1;
      }
      a.phase += dt * 10;
      a.visible = true;
      continue;
    }
    a.timer -= dt;
    if (a.mode === 'arrived') {
      a.mode = a.goalMode || 'idle';
      if (a.mode === 'home') { a.visible = false; }
      a.timer = a.mode === 'work' ? rand(8, 20) : rand(2, 6);
      if (a.mode === 'work' && a.goalAct === 'fish' && a.boatCandidate) { a.inBoat = true; a.visible = false; }
      a.act = a.mode === 'work' ? a.goalAct : null;
      if (a.mode === 'festival') a.act = null;
    }
    if (a.timer > 0) continue;
    if (pathBudget <= 0) { a.timer = 0.1; continue; }
    // pick next goal
    const goal = scheduleGoal(p, dayT);
    a.rush = false;
    a.inBoat = false;
    if (goal === 'home') {
      if (a.mode === 'home' && !a.visible) { a.timer = rand(2, 5); continue; }
      const [hx, hy] = homeDoor(p);
      pathBudget--;
      if (!goTo(a, hx + 0.5, hy + 0.5)) { a.gx = hx + 0.5; a.gy = hy + 0.5; a.mode = 'home'; a.visible = false; a.timer = 3; }
      a.goalMode = 'home'; a.goalAct = null;
      continue;
    }
    if (!a.visible) {
      // leave the house
      const [hx, hy] = homeDoor(p);
      a.gx = hx + 0.5; a.gy = hy + 0.5; a.visible = true;
    }
    if (goal === 'work') {
      const b = G.rt.bById.get(p.work);
      if (!b) { a.timer = 3; continue; }
      if (a.mode === 'work' && b.type !== 'farm' && b.type !== 'lumber' && b.type !== 'quarry' && b.type !== 'workshop' && b.type !== 'market' && b.type !== 'barracks' && chance(0.7)) {
        a.timer = rand(8, 20); continue;
      }
      const s = workSpot(b, p);
      // fishermen: the first fisherman of each dock rows the boat
      a.boatCandidate = false;
      if (b.type === 'fishery') {
        const first = G.s.people.find((x) => x.work === b.id && x.job === 'fisherman');
        a.boatCandidate = first && first.id === p.id;
      }
      // builders roam around fixing buildings
      if (p.job === 'builder' && chance(0.6)) {
        const any = pick(G.s.buildings);
        const d = doorOf(any);
        s[0] = d[0] + 0.5; s[1] = d[1] + 0.5;
      }
      pathBudget--;
      const door = b.type === 'farm' || b.type === 'market' ? [s[0], s[1]] : null;
      if (door) goTo(a, s[0], s[1]);
      else {
        const ok = goTo(a, s[0], s[1]);
        if (!ok) { const d = doorOf(b); goTo(a, d[0] + 0.5, d[1] + 0.5); }
      }
      if (a.path) {
        // final straight leg onto docks / beside anvils
        const last = a.path[a.path.length - 1];
        if (Math.hypot(last[0] - s[0], last[1] - s[1]) > 0.2) a.path.push([s[0], s[1]]);
      }
      a.goalMode = 'work'; a.goalAct = s[2];
      if (!a.path) { a.gx = s[0]; a.gy = s[1]; a.mode = 'work'; a.act = s[2]; a.timer = 10; }
      continue;
    }
    if (goal === 'festival') {
      const market = G.s.buildings.find((b) => b.type === 'market');
      if (market) {
        const ang = rand(0, Math.PI * 2), rr = rand(0.8, 1.7);
        pathBudget--;
        goTo(a, market.x + 2 + Math.cos(ang) * rr, market.y + 2 + Math.sin(ang) * rr);
        a.goalMode = 'festival'; a.goalAct = null;
        a.timer = 0;
        continue;
      }
    }
    // wander / play
    const tgt = goal === 'play' && chance(0.5) ? (() => { const [hx, hy] = homeDoor(p); return [hx + rand(-2.5, 3), hy + rand(-2.5, 3)]; })() : randomWanderTarget(p);
    pathBudget--;
    if (!goTo(a, tgt[0], tgt[1])) a.timer = rand(1, 3);
    a.goalMode = 'idle'; a.goalAct = null;
  }
}

// Night: everyone hurries home
export function sendEveryoneHome() {
  for (const p of G.s.people) {
    const a = actors.get(p.id);
    if (!a || !a.visible) continue;
    const [hx, hy] = homeDoor(p);
    if (goTo(a, hx + 0.5, hy + 0.5)) { a.rush = true; a.goalMode = 'home'; }
    else { a.visible = false; a.mode = 'home'; }
  }
}
export function hideEveryone() {
  for (const a of actors.values()) { a.visible = false; a.mode = 'home'; a.path = null; a.timer = rand(0, 4); a.inBoat = false; }
}

export function actorScreenPos(a) {
  const h = heightAt(a.gx, a.gy);
  return [(a.gx - a.gy) * 32, (a.gx + a.gy) * 16 - h];
}

export { BUILDINGS };
