// Families, life cycle (real-time), jobs, happiness and the economy.
import { G, log, toast, newId, gain } from '../core/state.js';
import { STAGE_MS, STAGE_YEARS, JOBS, BUILDINGS, MALE, FEMALE, SURNAMES, RES } from '../core/config.js';
import { pick, rand, chance, clamp, mulberry32 } from '../core/util.js';
import { SKINS, HAIRS } from '../art/people.js';

// ---------- people basics ----------
export function stageOf(p, t = Date.now()) {
  return clamp(Math.floor((t - p.born) / STAGE_MS), 0, 3);
}
export function ageOf(p, t = Date.now()) {
  const raw = (t - p.born) / STAGE_MS;
  const s = clamp(Math.floor(raw), 0, 3);
  const f = clamp(raw - s, 0, 1);
  const [a, b] = STAGE_YEARS[s];
  return Math.floor(a + (b - a) * f);
}
export function lifespanStages(p) {
  const r = mulberry32(p.id * 7919)();
  return 3.55 + r * 0.45; // pass away during the elder stage
}
export const fullName = (p) => `${p.first} ${p.sur}`;
export const jobTitle = (p) => {
  const st = stageOf(p);
  if (st === 0) return 'Baby';
  if (st === 1) return 'Child';
  return JOBS[p.job] ? JOBS[p.job].name : 'Idle';
};
export const familyOf = (p) => G.s.families.find((f) => f.id === p.fam);
export const personById = (id) => G.s.people.find((p) => p.id === id);
export function look(p) {
  return { skin: p.skin, hair: p.hair, female: p.g === 'f', stage: stageOf(p), tunic: (JOBS[p.job] || JOBS.none).tunic };
}

function usedFirstNames() { return new Set(G.s.people.map((p) => p.first)); }
function freshName(g) {
  const used = usedFirstNames();
  const list = g === 'm' ? MALE : FEMALE;
  const free = list.filter((n) => !used.has(n));
  return pick(free.length ? free : list);
}
function freshSurname() {
  const used = new Set(G.s.families.map((f) => f.name));
  const free = SURNAMES.filter((n) => !used.has(n));
  return pick(free.length ? free : SURNAMES);
}

function makePerson(fam, g, stage, progress, job = 'none', parentSkin) {
  const now = Date.now();
  return {
    id: newId(), first: freshName(g), sur: fam.name, fam: fam.id, g,
    born: now - (stage + progress) * STAGE_MS,
    job, work: 0, hap: 70, mood: 0, spouse: 0,
    skin: parentSkin || pick(SKINS.slice(0, 5)), hair: pick(HAIRS),
  };
}

// ---------- initial village ----------
export function createInitialFamilies(homes) {
  G.s.families = [];
  G.s.people = [];
  const jobsPlan = [
    ['farmer', 'farmer'], ['fisherman', 'merchant'], ['blacksmith', 'miller'], ['woodcutter', 'farmer'], ['stonemason', 'innkeeper'],
  ];
  const kids = [[1, 1], [2, 0], [1, 0], [0, 1], [1, 1]];
  const elders = [2, 1, 1, 1, 1];
  for (let i = 0; i < 5; i++) {
    const fam = { id: newId(), name: freshSurname(), home: homes[i].id };
    G.s.families.push(fam);
    const skin = pick(SKINS.slice(0, 5));
    const dad = makePerson(fam, 'm', 2, rand(0.15, 0.55), jobsPlan[i][0], skin);
    G.s.people.push(dad);
    const mum = makePerson(fam, 'f', 2, rand(0.1, 0.5), jobsPlan[i][1]);
    G.s.people.push(mum);
    dad.spouse = mum.id; mum.spouse = dad.id;
    for (let e = 0; e < elders[i]; e++) {
      const el = makePerson(fam, e === 0 ? 'm' : 'f', 3, rand(0.05, 0.45), i === 1 && e === 0 ? 'priest' : 'retired', skin);
      G.s.people.push(el);
    }
    if (elders[i] === 2) { const a = G.s.people[G.s.people.length - 2], b = G.s.people[G.s.people.length - 1]; a.spouse = b.id; b.spouse = a.id; }
    const [nChild, nBaby] = kids[i];
    for (let c = 0; c < nChild; c++) G.s.people.push(makePerson(fam, chance(0.5) ? 'm' : 'f', 1, rand(0.1, 0.9), 'none', skin));
    for (let c = 0; c < nBaby; c++) G.s.people.push(makePerson(fam, chance(0.5) ? 'm' : 'f', 0, rand(0.2, 0.9), 'none', skin));
  }
  // a couple of soldiers & a builder-to-be from the bigger families
  G.s.people.forEach((p) => { if (p.job !== 'none' && p.job !== 'retired') autoWorkplace(p); });
}

// ---------- jobs ----------
export function workersAt(bId) { return G.s.people.filter((p) => p.work === bId).length; }
export function slotsOf(b) {
  const def = BUILDINGS[b.type];
  return (def.slots || 0) + (b.level - 1) * 2;
}
function autoWorkplace(p) {
  const places = JOBS[p.job].place;
  let best = null, bestFree = -1;
  for (const b of G.s.buildings) {
    if (!places.includes(b.type)) continue;
    const free = slotsOf(b) - workersAt(b.id);
    if (free > bestFree) { best = b; bestFree = free; }
  }
  p.work = best && bestFree > 0 ? best.id : 0;
  return p.work;
}
// Returns '' on success or a message.
export function assignJob(p, job) {
  const st = stageOf(p);
  if (st < 2) return 'Children are too young to work.';
  if (job === 'none' || job === 'retired') { p.job = job; p.work = 0; return ''; }
  const places = JOBS[job].place;
  const exists = G.s.buildings.some((b) => places.includes(b.type));
  if (!exists) return `You need to build a ${BUILDINGS[places[0]].name} first.`;
  const old = [p.job, p.work];
  p.job = job; p.work = 0;
  if (!autoWorkplace(p)) {
    p.job = old[0]; p.work = old[1];
    return `Every ${BUILDINGS[places[0]].name} is full. Build another or upgrade one.`;
  }
  return '';
}
export function freeJobs() {
  const out = [];
  for (const job in JOBS) {
    if (job === 'none' || job === 'retired') continue;
    for (const b of G.s.buildings) if (JOBS[job].place.includes(b.type) && slotsOf(b) > workersAt(b.id)) { out.push(job); break; }
  }
  return out;
}
export function fixWorkplaces() {
  const ids = new Set(G.s.buildings.map((b) => b.id));
  for (const p of G.s.people) {
    if (p.work && !ids.has(p.work)) p.work = 0;
    if (!p.work && p.job !== 'none' && p.job !== 'retired' && stageOf(p) >= 2) autoWorkplace(p);
  }
  for (const f of G.s.families) if (f.home && !ids.has(f.home)) f.home = 0;
  for (const f of G.s.families) if (!f.home) { const h = emptyHome(); if (h) f.home = h.id; }
}

// ---------- homes ----------
export function emptyHome() {
  const used = new Set(G.s.families.map((f) => f.home));
  return G.s.buildings.find((b) => b.type === 'cottage' && !used.has(b.id));
}
export function familyMembers(fid) { return G.s.people.filter((p) => p.fam === fid); }
export function homeCap(b) { return BUILDINGS.cottage.cap + (b.level - 1) * 2; }

// ---------- happiness ----------
export function waterCapacity() {
  let w = 0;
  for (const b of G.s.buildings) if (BUILDINGS[b.type].water) w += BUILDINGS[b.type].water * b.level;
  return w;
}
export function amenityBonus() {
  let a = 0;
  for (const b of G.s.buildings) if (BUILDINGS[b.type].happy) a += BUILDINGS[b.type].happy * (1 + (b.level - 1) * 0.5);
  const pop = Math.max(10, G.s.people.length);
  return Math.min(20, a * 25 / pop);
}
export function festivalActive() { return (G.s.festivalUntil || 0) > Date.now(); }

export function happinessParts(p) {
  const fam = familyOf(p);
  const st = stageOf(p);
  const pop = G.s.people.length;
  const parts = [];
  parts.push(['Base', 30]);
  parts.push(fam && fam.home ? ['Has a home 🏡', 18] : ['No home!', -15]);
  parts.push(G.s.res.food > 1 ? ['Enough food 🍞', 18] : ['Hungry!', -25]);
  const water = waterCapacity();
  parts.push(water >= pop ? ['Fresh water 🪣', 12] : ['Not enough wells', Math.round(12 * water / pop) - 8]);
  if (st >= 2) {
    if (p.job === 'retired') parts.push(['Enjoying retirement', 8]);
    else if (p.job !== 'none' && p.work) parts.push(['Has work', 10]);
    else parts.push(['No work', -8]);
  } else parts.push(['Playing', 10]);
  parts.push([['Low taxes', 'Fair taxes', 'High taxes'][G.s.taxes], [12, 0, -15][G.s.taxes]]);
  if (festivalActive()) parts.push(['Festival! 🎉', 20]);
  const am = Math.round(amenityBonus());
  if (am) parts.push(['Tavern, chapel & gardens', am]);
  if (p.mood) parts.push(['Recent events', Math.round(p.mood)]);
  return parts;
}
export function targetHappiness(p) {
  return clamp(happinessParts(p).reduce((a, x) => a + x[1], 0), 0, 100);
}

// ---------- economy ----------
export function computeRates() {
  const r = { gold: 0, food: 0, wood: 0, stone: 0, iron: 0 };
  const bmap = G.rt.bById;
  let builders = 0, smiths = 0, soldiers = 0;
  let foodBonus = 0;
  for (const b of G.s.buildings) if (BUILDINGS[b.type].foodBonus) foodBonus += BUILDINGS[b.type].foodBonus * b.level;
  const hapMult = 0.6 + (G.rt.happiness / 100) * 0.7;
  const t = Date.now();
  for (const p of G.s.people) {
    const st = stageOf(p, t);
    if (st < 2 || !p.work) continue;
    const b = bmap.get(p.work);
    if (!b) continue;
    const job = JOBS[p.job];
    const m = (1 + 0.3 * (b.level - 1)) * hapMult * (st === 3 ? 0.6 : 1);
    for (const k in job.prod) r[k] += job.prod[k] * m * (k === 'food' ? 1 + foodBonus : 1);
    if (p.job === 'builder') builders++;
    if (p.job === 'blacksmith') smiths++;
    if (p.job === 'soldier') soldiers++;
  }
  // taxes
  const adults = G.s.people.filter((p) => stageOf(p, t) >= 2).length;
  r.gold += adults * [1, 2.2, 4.2][G.s.taxes];
  // food eaten
  const eaters = G.s.people.reduce((a, p) => a + (stageOf(p, t) === 0 ? 0.3 : 0.6), 0);
  r.food -= eaters;
  // conquered lands pay tribute
  if (G.s.towns) for (const id in G.s.towns) if (G.s.towns[id].conquered) {
    const L = ({ west: 1, north: 2, east: 3, thorn: 4, marsh: 5, dusk: 6, sand: 7, crown: 8 })[id] || 1;
    r.gold += 20 + L * 8; r.food += 10 + L * 4; r.wood += 6 + L * 2; r.stone += 5 + L * 2; r.iron += 2 + L;
  }
  G.rt.discount = Math.min(0.3, builders * 0.04);
  G.rt.armyBonus = smiths * 0.03 + soldiers * 0.03;
  G.rt.rates = r;
  return r;
}

export function economyTick(dtSec) {
  const r = G.rt.rates;
  const add = {};
  for (const k of RES) add[k] = r[k] * dtSec / 60;
  for (const k of RES) G.s.res[k] = Math.max(0, G.s.res[k] + add[k]);
}

export function happinessTick(dtSec) {
  let sum = 0;
  const k = Math.min(1, dtSec / 40);
  for (const p of G.s.people) {
    const tgt = targetHappiness(p);
    p.hap += (tgt - p.hap) * k;
    if (p.mood) { p.mood *= Math.max(0, 1 - dtSec / 900); if (Math.abs(p.mood) < 0.5) p.mood = 0; }
    sum += p.hap;
  }
  G.rt.happiness = G.s.people.length ? sum / G.s.people.length : 50;
}

// ---------- life cycle ----------
// Runs births, coming of age, marriages, deaths and new arrivals. elapsedMs may be large (catch-up after closing the game).
export function lifeTick(elapsedMs, quiet = false) {
  const t = Date.now();
  const events = [];
  // 1) deaths of elders
  for (const p of [...G.s.people]) {
    if ((t - p.born) / STAGE_MS >= lifespanStages(p)) {
      removePerson(p);
      events.push(['🕯️', `${fullName(p)} passed away peacefully, aged ${ageOf(p, p.born + lifespanStages(p) * STAGE_MS)}. The village mourns.`]);
    }
  }
  // 2) coming of age (child -> adult) gets a job automatically
  for (const p of G.s.people) {
    const st = stageOf(p, t);
    if (st >= 2 && (p.job === 'none' || !p.job) && !p.grown) {
      p.grown = true;
      const jobs = freeJobs();
      if (jobs.length) {
        const j = pick(jobs);
        assignJob(p, j);
        events.push(['🎓', `${fullName(p)} has grown up and now works as a ${JOBS[j].name}.`]);
      } else events.push(['🎓', `${fullName(p)} has grown up and is looking for work.`]);
    }
    if (st >= 2) p.grown = true;
  }
  // 3) births (simulate hour by hour for long gaps)
  const hours = Math.min(elapsedMs / 3600000, 24 * 120);
  const steps = Math.max(1, Math.ceil(hours));
  const perStep = hours / steps;
  const birthChancePerHour = (festivalActive() ? 2 : 1) / 30;
  for (let s = 0; s < steps; s++) {
    for (const mum of G.s.people.filter((p) => p.g === 'f' && p.spouse && stageOf(p, t) === 2)) {
      const dad = personById(mum.spouse);
      if (!dad || stageOf(dad, t) < 2) continue;
      const fam = familyOf(mum);
      const home = fam && G.rt.bById.get(fam.home);
      const size = familyMembers(mum.fam).length;
      if (!home || size >= homeCap(home)) continue;
      const kids = G.s.people.filter((p) => p.fam === mum.fam && stageOf(p, t) === 0).length;
      if (kids >= 2) continue;
      if (Math.random() < birthChancePerHour * perStep) {
        const g = chance(0.5) ? 'm' : 'f';
        const baby = makePerson(fam, g, 0, 0, 'none', dad.skin);
        baby.born = t - Math.random() * Math.min(elapsedMs, 3600000);
        baby.hair = chance(0.5) ? dad.hair : mum.hair;
        G.s.people.push(baby);
        G.s.stats.babies = (G.s.stats.babies || 0) + 1;
        events.push(['👶', `A baby ${g === 'm' ? 'boy' : 'girl'} named ${baby.first} was born to ${mum.first} and ${dad.first} ${fam.name}!`]);
      }
    }
  }
  // 4) marriages between grown-up singles of different families
  const singles = G.s.people.filter((p) => !p.spouse && stageOf(p, t) === 2);
  const men = singles.filter((p) => p.g === 'm'), women = singles.filter((p) => p.g === 'f');
  if (men.length && women.length && Math.random() < Math.min(1, 0.02 * (elapsedMs / 60000))) {
    const m = pick(men), w = women.find((x) => x.fam !== m.fam);
    if (w) {
      m.spouse = w.id; w.spouse = m.id;
      const home = emptyHome();
      if (home) {
        const fam = { id: newId(), name: m.sur, home: home.id };
        G.s.families.push(fam);
        m.fam = fam.id; w.fam = fam.id; w.sur = m.sur;
        events.push(['💍', `${m.first} and ${w.first} were married and moved into their own cottage!`]);
      } else {
        w.fam = m.fam; w.sur = m.sur;
        events.push(['💍', `${m.first} and ${w.first} were married! (Build a cottage so young couples get their own home.)`]);
      }
      m.mood += 10; w.mood += 10;
    }
  }
  // 5) new families arrive when the village is happy and a cottage is free
  if (G.rt.happiness >= 55 && Math.random() < Math.min(1, 0.06 * (elapsedMs / 60000))) {
    const home = emptyHome();
    if (home) {
      const fam = { id: newId(), name: freshSurname(), home: home.id };
      G.s.families.push(fam);
      const skin = pick(SKINS);
      const dad = makePerson(fam, 'm', 2, rand(0.1, 0.5), 'none', skin);
      const mum = makePerson(fam, 'f', 2, rand(0.1, 0.5), 'none');
      dad.spouse = mum.id; mum.spouse = dad.id;
      G.s.people.push(dad, mum);
      const nk = Math.floor(rand(0, 3));
      for (let i = 0; i < nk; i++) G.s.people.push(makePerson(fam, chance(0.5) ? 'm' : 'f', chance(0.5) ? 1 : 0, rand(0.1, 0.9), 'none', skin));
      for (const p of [dad, mum]) {
        const jobs = freeJobs();
        if (jobs.length) assignJob(p, pick(jobs));
        p.grown = true;
      }
      events.push(['🧳', `The ${fam.name} family heard of your fair rule and moved into the village!`]);
    }
  }
  for (const [icon, text] of events) {
    log(text, icon);
    if (!quiet) toast(text, icon);
  }
  if (events.length) G.hooks.peopleChanged && G.hooks.peopleChanged();
  return events;
}

export function removePerson(p) {
  G.s.people = G.s.people.filter((x) => x.id !== p.id);
  for (const x of G.s.people) if (x.spouse === p.id) x.spouse = 0;
  // remove empty families
  G.s.families = G.s.families.filter((f) => G.s.people.some((x) => x.fam === f.id));
}

export function addImmigrantFamilies(n, reason) {
  let added = 0;
  for (let i = 0; i < n; i++) {
    const home = emptyHome();
    if (!home) break;
    const fam = { id: newId(), name: freshSurname(), home: home.id };
    G.s.families.push(fam);
    const dad = makePerson(fam, 'm', 2, rand(0.1, 0.6), 'none');
    const mum = makePerson(fam, 'f', 2, rand(0.1, 0.6), 'none');
    dad.spouse = mum.id; mum.spouse = dad.id; dad.grown = mum.grown = true;
    G.s.people.push(dad, mum, makePerson(fam, chance(0.5) ? 'm' : 'f', 1, rand(0, 1), 'none'));
    for (const p of [dad, mum]) { const jobs = freeJobs(); if (jobs.length) assignJob(p, pick(jobs)); }
    added++;
    log(`The ${fam.name} family ${reason}`, '🧳');
  }
  if (added) G.hooks.peopleChanged && G.hooks.peopleChanged();
  return added;
}

export { gain };
