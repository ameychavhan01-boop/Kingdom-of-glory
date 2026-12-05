// All on-screen interface: HUD, panels, dialogs, toasts, placement bar, world-map controls.
import { G, canAfford, pay, costAfterDiscount, missing, toast as toastS, log } from '../core/state.js';
import {
  BUILDINGS, BUILD_ORDER, JOBS, JOB_ORDER, UNITS, UNIT_ORDER, RES, RES_ICON, RES_NAME, COMMANDERS, RIVALS,
  castleUpgradeCost, upgradeCost, troopCap, STAGES, DAY_MS, PLAYER_COLOR,
} from '../core/config.js';
import { el, esc, fmt, clamp } from '../core/util.js';
import { audio } from '../core/audio.js';
import { buildingSprite } from '../art/buildings.js';
import { portrait } from '../art/people.js';
import {
  stageOf, ageOf, fullName, jobTitle, familyOf, look, happinessParts, assignJob, workersAt, slotsOf, familyMembers,
  homeCap, festivalActive, waterCapacity, fixWorkplaces,
} from '../village/life.js';
import { requestView, answerRequest } from '../village/requests.js';
import {
  cmdDef, rivalDef, kingdom, troopsTotal, describeTroops, isHome, enemyLabel, myTroops, sendHome, killKing, spareKing,
  totalArmy, unlockCommanders, garrison, compassFrom, dragonParty, dragonLoot,
} from '../world/worldsim.js';
import { rebuildOcc } from '../village/map.js';
import { TOWNS, DIFF_COLOR, townState, availableLoot, recommendedCastle } from '../raid/towns.js';
import { DRAGONS_PER_TOWN } from '../raid/raid.js';
import { growthOf, isStump, canChop, chopWood } from '../village/trees.js';

let game;
const $ = (sel, root = document) => root.querySelector(sel);
const ui = () => $('#ui');

// ------------------------------------------------------------------ helpers
function costHTML(cost) {
  return Object.keys(cost).filter((k) => cost[k] > 0).map((k) => `<span class="${(G.s.res[k] || 0) < cost[k] ? 'no' : ''}">${RES_ICON[k]}${fmt(cost[k])}</span>`).join(' ') || '<span>Free</span>';
}
function jobIcon(p) { const st = stageOf(p); return st === 0 ? '👶' : st === 1 ? '🧒' : (JOBS[p.job] || JOBS.none).icon; }
function face(h) { return h >= 80 ? '😄' : h >= 60 ? '🙂' : h >= 40 ? '😐' : h >= 20 ? '🙁' : '😢'; }
const thumbs = new Map();
function thumb(type) {
  if (thumbs.has(type)) return thumbs.get(type);
  let url = '';
  try {
    const def = BUILDINGS[type];
    if (def.tree) url = '';
    else if (def.path) url = '';
    else url = trimmed(buildingSprite({ id: 3, type, x: 0, y: 0, level: type === 'castle' ? 2 : 1, dir: 'y' }, false, 1.5).c);
  } catch (e) { url = ''; }
  thumbs.set(type, url);
  return url;
}
// crop transparent borders so thumbnails fill their cards
function trimmed(c) {
  const ctx = c.getContext('2d');
  const w = c.width, h = c.height;
  const d = ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    if (d[(y * w + x) * 4 + 3] > 10) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 <= x0) return c.toDataURL();
  const o = document.createElement('canvas');
  o.width = x1 - x0 + 4; o.height = y1 - y0 + 4;
  o.getContext('2d').drawImage(c, x0 - 2, y0 - 2, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL();
}
function personLook(p) {
  const l = look(p);
  return { ...l, beard: !l.female && stageOf(p) >= 2 && p.id % 3 === 0 };
}
function personPortrait(p, size = 96) {
  const l = personLook(p);
  return portrait(`p${p.id}_${l.stage}_${p.job}`, l, size);
}
function commanderPortrait(c, size = 96) {
  const d = cmdDef(c.id || c);
  return portrait('c' + d.id, { skin: '#f0c8a0', hair: d.look.hair, beard: d.look.beard, helm: d.look.helm, female: !!d.female, noCoif: true, stage: 2, armor: true, cape: d.look.cape, bg1: '#dfe9ff', bg2: '#7f9fd8' }, size);
}
const kingPortrait = (size = 96) => portrait('king', { skin: '#f0c8a0', hair: '#7a4a20', beard: true, crown: true, stage: 2, tunic: '#2f6fd1', cape: '#a01d2e', bg1: '#fff2c0', bg2: '#d9a62a' }, size);

// ------------------------------------------------------------------ init
export function initUI(g) {
  game = g;
  const root = ui();
  root.innerHTML = `
    <div class="hud-top" id="hud">
      <div class="res-row" id="resRow"></div>
      <div class="hud-mid">
        <div class="pill" id="popPill" title="Population"><span class="ic">👪</span><span id="popN">0</span></div>
        <div class="pill" id="hapPill" title="Happiness"><span class="ic" id="hapFace">🙂</span><span id="hapN">0%</span></div>
        <div class="pill clock" id="clockPill"><div class="row"><span id="dayN">Day 1</span><span id="timeN">06:00</span></div><div class="bar"><i id="dayBar"></i></div></div>
      </div>
    </div>
    <div class="toasts" id="toasts"></div>
    <div class="side-r" id="sideR">
      <button class="rbtn" data-a="kingdom">👑<span>Kingdom</span></button>
      <button class="rbtn" data-a="people">👪<span>People</span></button>
      <button class="rbtn" data-a="army">🛡️<span>Army</span></button>
      <button class="rbtn attack" data-a="attack" id="attackBtn">⚔️<span>Attack</span></button>
      <button class="rbtn big" data-a="build" id="buildBtn">🔨<span>Build</span></button>
    </div>
    <div class="side-l" id="sideL">
      <button class="rbtn" data-a="help">❓<span>Help</span></button>
      <button class="rbtn" data-a="log">📜<span>Chronicle</span></button>
      <button class="rbtn" data-a="sound" id="soundBtn">🔊<span>Sound</span></button>
      <button class="rbtn blue" data-a="edit" id="editBtn">✏️<span>Edit</span></button>
      <button class="rbtn night" data-a="sleep" id="sleepBtn">🌙<span>Sleep</span></button>
    </div>
    <div class="req-banner hidden" id="reqBanner"></div>
    <div class="placebar hidden" id="placebar"></div>
    <div class="placebar editbar hidden" id="editbar"></div>
    <div id="worldUI" class="hidden"></div>
    <div id="layer"></div>`;
  const rr = $('#resRow');
  for (const k of RES) {
    const p = el('div', 'pill', `<span class="ic">${RES_ICON[k]}</span><span id="r_${k}">0</span><small id="rr_${k}"></small>`);
    p.title = RES_NAME[k];
    p.onclick = () => { audio.click(); toastS(`${RES_NAME[k]}: ${fmt(G.s.res[k])} (${rateText(k)} per minute)`, RES_ICON[k]); };
    rr.appendChild(p);
  }
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-a]');
    if (!b || !b.closest('#sideR, #sideL')) return;
    audio.click();
    const a = b.dataset.a;
    if (a === 'build') openBuildMenu();
    if (a === 'people') openPeople();
    if (a === 'army') openArmy();
    if (a === 'kingdom') openKingdom();
    if (a === 'attack') openAttack();
    if (a === 'edit') game.village.startEdit();
    if (a === 'sleep') confirmSleep();
    if (a === 'log') openLog();
    if (a === 'help') openHelp();
    if (a === 'sound') { G.s.settings.muted = !G.s.settings.muted; audio.setMuted(G.s.settings.muted); refreshHUD(); }
  });
  $('#hapPill').onclick = () => { audio.click(); openKingdom('happy'); };
  $('#popPill').onclick = () => { audio.click(); openPeople(); };
  $('#clockPill').onclick = () => { audio.click(); toastS('One day lasts 20 minutes. Tap 🌙 Sleep to end the day early.', '🕰️'); };
  $('#reqBanner').onclick = () => { audio.click(); openRequest(); };

  Object.assign(G.hooks, {
    toast: showToast,
    refresh: () => {},
    openBuilding, openPerson, openTree, openVolcano,
    closePanels,
    placing: updatePlacebar,
    marshal: marshalWarning,
    battle: battleDialog,
    requestArrived: () => { refreshHUD(); audio.bell(); showToast('A villager seeks an audience with the King!', '📜'); },
    worldSelect: (id) => { selectedCmd = id; renderWorldUI(); },
    worldInfo,
    editBar: updateEditBar,
    hud: (show) => { for (const id of ['#hud', '#sideR', '#sideL']) $(id).classList.toggle('hidden', !show); if (!show) $('#reqBanner').classList.add('hidden'); },
    plantTrees: (n) => game.plantTrees(n),
    autoBuild: (t) => game.autoBuild(t),
    peopleChanged: () => game.peopleChanged(),
  });
  refreshHUD();
}

function rateText(k) {
  const r = G.rt.rates[k] || 0;
  return (r >= 0 ? '+' : '') + (Math.abs(r) >= 10 ? Math.round(r) : r.toFixed(1));
}

export function refreshHUD() {
  if (!G.s) return;
  for (const k of RES) {
    const v = $(`#r_${k}`); if (v) v.textContent = fmt(G.s.res[k]);
    const r = $(`#rr_${k}`);
    if (r) { const rt = G.rt.rates[k] || 0; r.textContent = rateText(k); r.className = rt < 0 ? 'neg' : ''; }
  }
  $('#popN').textContent = G.s.people.length;
  const h = Math.round(G.rt.happiness);
  $('#hapN').textContent = h + '%';
  $('#hapFace').textContent = face(h);
  const dayT = clamp((Date.now() - G.s.day.start) / DAY_MS, 0, 1);
  $('#dayN').textContent = `Day ${G.s.day.num}`;
  const mins = 6 * 60 + Math.floor(dayT * 16 * 60);
  $('#timeN').textContent = `${dayT > 0.92 ? '🌙' : dayT > 0.78 ? '🌇' : '☀️'} ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  $('#dayBar').style.width = (dayT * 100) + '%';
  $('#soundBtn').innerHTML = G.s.settings.muted ? '🔇<span>Sound</span>' : '🔊<span>Sound</span>';
  const rv = G.s.request && game.sceneName === 'village' && !game.village.night ? requestView() : null;
  const rb = $('#reqBanner');
  if (rv) { rb.classList.remove('hidden'); rb.innerHTML = `<img class="portrait sm" src="${personPortrait(rv.person, 54)}"><span>📜 ${esc(rv.person.first)} seeks an audience</span>`; }
  else rb.classList.add('hidden');
}

// ------------------------------------------------------------------ toasts
export function showToast(text, icon = '📣') {
  const box = $('#toasts');
  if (!box) return;
  const t = el('div', 'toast', `<span class="ti">${icon}</span><span>${text}</span>`);
  box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 400); }, 3800);
}

// ------------------------------------------------------------------ panels
export function closePanels() {
  const layer = $('#layer');
  if (layer) for (const o of [...layer.querySelectorAll('.overlay.panel-ov')]) o.remove();
  if (game && game.village && !game.village.placing) game.village.selected = null;
}
function openPanel(title, cls = '') {
  closePanels();
  const ov = el('div', 'overlay panel-ov');
  const p = el('div', `panel ${cls}`);
  p.innerHTML = `<div class="panel-head"><h2>${title}</h2><button class="xbtn">✕</button></div><div class="tabs hidden"></div><div class="panel-body"></div>`;
  ov.appendChild(p);
  $('#layer').appendChild(ov);
  const close = () => { audio.click(); ov.remove(); if (game.village) game.village.selected = null; };
  p.querySelector('.xbtn').onclick = close;
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
  return { ov, p, body: p.querySelector('.panel-body'), tabs: p.querySelector('.tabs'), close };
}
function dialog(html, cls = 'dialog', closeable = false) {
  const ov = el('div', 'overlay');
  const p = el('div', `panel ${cls}`);
  p.innerHTML = `<div class="panel-body">${html}</div>`;
  ov.appendChild(p);
  $('#layer').appendChild(ov);
  if (closeable) ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
  return { ov, p, body: p.querySelector('.panel-body'), close: () => ov.remove() };
}
function setTabs(pan, tabs, current, onPick) {
  pan.tabs.classList.remove('hidden');
  pan.tabs.innerHTML = '';
  for (const [id, label] of tabs) {
    const b = el('button', 'btn small' + (id === current ? ' sel' : ''), label);
    b.onclick = () => { audio.click(); onPick(id); };
    pan.tabs.appendChild(b);
  }
}

// ---------- build menu
const BUILD_TABS = [
  ['home', '🏡 Homes & Food', ['cottage', 'farm', 'fishery', 'windmill', 'watermill', 'bakery', 'granary', 'well']],
  ['work', '⚒️ Workshops', ['lumber', 'quarry', 'mine', 'forge', 'workshop', 'market']],
  ['joy', '🌷 Happiness', ['tavern', 'chapel', 'garden', 'oak', 'statue', 'path']],
  ['war', '🛡️ Military', ['barracks', 'archery', 'stables', 'siege', 'watchtower']],
];
let buildTab = 'home';
export function openBuildMenu(tab = buildTab) {
  buildTab = tab;
  const pan = openPanel('🔨 Build', 'wide');
  setTabs(pan, BUILD_TABS.map(([a, b]) => [a, b]), tab, (t) => openBuildMenu(t));
  const grid = el('div', 'grid');
  const list = BUILD_TABS.find((x) => x[0] === tab)[2];
  for (const type of list) {
    const def = BUILDINGS[type];
    const locked = (def.unlock || 1) > G.s.castleLevel;
    const cost = costAfterDiscount(def.cost);
    const n = G.s.buildings.filter((b) => b.type === type).length;
    const img = thumb(type);
    const c = el('div', 'card' + (locked ? ' locked' : ''), `
      ${n ? `<span class="count">×${n}</span>` : ''}${locked ? `<span class="lock">🔒 Castle Lv ${def.unlock}</span>` : ''}
      ${img ? `<img class="thumb" src="${img}">` : `<div class="em" style="height:86px;display:grid;place-items:center;font-size:56px">${def.icon}</div>`}
      <h4>${def.name}</h4><div class="cost">${costHTML(cost)}</div><div class="muted" style="font-size:11px;margin-top:3px">${esc(def.desc)}</div>`);
    c.onclick = () => {
      audio.click();
      if (locked) { showToast(`Upgrade your castle to level ${def.unlock} to unlock the ${def.name}.`, '🔒'); return; }
      if (!canAfford(cost)) { showToast(`Not enough ${missing(cost).map((k) => RES_NAME[k].toLowerCase()).join(' and ')}, my King.`, '💰'); audio.error(); return; }
      pan.ov.remove();
      if (game.sceneName !== 'village') game.switchScene('village');
      game.village.startPlacing(type);
    };
    grid.appendChild(c);
  }
  pan.body.appendChild(grid);
  if (G.rt.discount > 0) pan.body.appendChild(el('p', 'muted', `🔨 Your builders make everything ${Math.round(G.rt.discount * 100)}% cheaper.`));
}

function updatePlacebar(pl, reason) {
  const bar = $('#placebar');
  if (!pl) { bar.classList.add('hidden'); $('#sideR').classList.remove('hidden'); $('#sideL').classList.remove('hidden'); return; }
  $('#sideR').classList.add('hidden'); $('#sideL').classList.add('hidden');
  const def = BUILDINGS[pl.type];
  const multi = def.path || def.tree;
  const cost = pl.moveId ? {} : costAfterDiscount(def.cost);
  bar.classList.remove('hidden');
  bar.innerHTML = `
    <div><div class="msg">${def.icon} ${pl.moveId ? 'Move' : 'Place'}: ${def.name} ${pl.moveId ? '' : '— ' + costHTML(cost)}</div>
    <div class="${reason ? 'why' : 'muted'}">${reason ? '⚠️ ' + esc(reason) : multi ? 'Tap the ground to place. Tap Done when finished.' : 'Tap the ground to choose a spot, drag to look around.'}</div></div>
    ${multi ? '' : '<button class="btn" id="plOk">✔ Build</button>'}
    <button class="btn ${multi ? 'gold' : 'red'}" id="plNo">${multi ? '✔ Done' : '✖ Cancel'}</button>`;
  if (!multi) {
    $('#plOk').textContent = pl.moveId ? '✔ Move here' : '✔ Build';
    $('#plOk').disabled = !!reason;
    $('#plOk').onclick = () => { if (game.village.placeNow()) refreshHUD(); };
  }
  $('#plNo').onclick = () => { audio.click(); game.village.cancelPlace(); };
}

// ---------- building panel
export function openBuilding(id) {
  const b = G.rt.bById.get(id);
  if (!b) return;
  const def = BUILDINGS[b.type];
  const pan = openPanel(`${def.icon} ${def.name}`, '');
  const body = pan.body;
  const maxL = def.max || 1;
  const img = trimmed(buildingSprite(b, false, 1.5).c);
  let html = `<div class="info-row"><img src="${img}" style="width:170px;height:140px;object-fit:contain;flex:none">
    <div style="flex:1"><div class="stat-list"><b>Level</b><span>${b.level} / ${maxL}</span>`;
  if (def.job) html += `<b>Workers</b><span>${workersAt(b.id)} / ${slotsOf(b)} ${JOBS[def.job].icon} ${JOBS[def.job].name}s</span>`;
  if (def.home) { const fam = G.s.families.find((f) => f.home === b.id); html += `<b>Family</b><span>${fam ? `The ${esc(fam.name)} family (${familyMembers(fam.id).length}/${homeCap(b)})` : 'Empty — a new family may move in!'}</span>`; }
  if (def.water) html += `<b>Water</b><span>for ${def.water * b.level} people</span>`;
  if (def.happy) html += `<b>Happiness</b><span>+${def.happy * (1 + (b.level - 1) * 0.5)} joy</span>`;
  if (def.trains) html += `<b>Trains</b><span>${UNITS[def.trains].icon} ${UNITS[def.trains].name}</span>`;
  if (def.foodBonus) html += `<b>Bonus</b><span>+${Math.round(def.foodBonus * b.level * 100)}% food</span>`;
  if (def.defense) html += `<b>Defence</b><span>+${40 * b.level} castle defence</span>`;
  if (b.type === 'castle') html += `<b>King's health</b><span>${3500 + 600 * (b.level - 1)}</span><b>Commanders</b><span>${G.s.commanders.filter((c) => c.unlocked).length} / 10</span><b>Troops per commander</b><span>up to ${troopCap(b.level)}</span>`;
  html += `</div><p class="muted">${esc(def.desc)}</p></div></div>`;
  body.innerHTML = html;
  // workers
  if (def.job) {
    const sec = el('div', 'section', `<h3>Workers</h3>`);
    const list = el('div', 'list');
    const ws = G.s.people.filter((p) => p.work === b.id);
    if (!ws.length) list.appendChild(el('div', 'muted', 'Nobody works here yet. Tap 👪 People and give someone this job.'));
    for (const p of ws) {
      const li = el('div', 'li', `<img class="portrait sm" src="${personPortrait(p, 54)}"><div><div class="nm">${esc(fullName(p))}</div><div class="sub">${jobTitle(p)} • ${face(p.hap)} ${Math.round(p.hap)}%</div></div>`);
      li.onclick = () => openPerson(p.id);
      list.appendChild(li);
    }
    sec.appendChild(list);
    body.appendChild(sec);
  }
  if (def.home) {
    const fam = G.s.families.find((f) => f.home === b.id);
    if (fam) {
      const sec = el('div', 'section', `<h3>Who lives here</h3>`);
      const list = el('div', 'list');
      for (const p of familyMembers(fam.id)) {
        const li = el('div', 'li', `<img class="portrait sm" src="${personPortrait(p, 54)}"><div><div class="nm">${esc(fullName(p))}</div><div class="sub">${STAGES[stageOf(p)]}, ${ageOf(p)} years • ${jobTitle(p)}</div></div>`);
        li.onclick = () => openPerson(p.id);
        list.appendChild(li);
      }
      sec.appendChild(list); body.appendChild(sec);
    }
  }
  // actions
  const act = el('div', 'section');
  const row = el('div', 'row');
  if (b.type === 'castle') {
    if (b.level < maxL) {
      const cost = costAfterDiscount(castleUpgradeCost(b.level));
      const nextUnlocks = BUILD_ORDER.filter((t) => BUILDINGS[t].unlock === b.level + 1).map((t) => BUILDINGS[t].icon + ' ' + BUILDINGS[t].name);
      const nextCmd = COMMANDERS.filter((c) => c.unlock === b.level + 1).map((c) => '🎖️ ' + c.name);
      act.appendChild(el('p', '', `<b>Upgrade to level ${b.level + 1}:</b> ${costHTML(cost)}<br><span class="muted">Unlocks: ${[...nextUnlocks, ...nextCmd, 'stronger King & bigger armies'].join(', ')}</span>`));
      const up = el('button', 'btn gold big', '⬆️ Upgrade Castle');
      up.onclick = () => upgradeCastle(b);
      row.appendChild(up);
    } else act.appendChild(el('p', '', '🏆 Your castle is the grandest in all the lands!'));
  } else if (!def.path && !def.tree) {
    if (b.level < maxL) {
      const cost = costAfterDiscount(upgradeCost(b.type, b.level));
      const up = el('button', 'btn gold', `⬆️ Upgrade to Lv ${b.level + 1} — ${costHTML(cost)}`);
      up.onclick = () => {
        if (!pay(cost)) { showToast('Not enough resources, my King.', '💰'); audio.error(); return; }
        b.level++;
        audio.build();
        game.village.puff(b.x + def.size[0] / 2, b.y + def.size[1] / 2, 14);
        log(`Upgraded the ${def.name} to level ${b.level}.`, '⬆️');
        showToast(`${def.name} upgraded to level ${b.level}!`, '⬆️');
        fixWorkplaces();
        openBuilding(b.id);
      };
      row.appendChild(up);
    }
    const mv = el('button', 'btn blue', '✥ Move');
    mv.onclick = () => { pan.ov.remove(); game.village.startPlacing(b.type, b.id); };
    row.appendChild(mv);
    if (b.type !== 'market' || G.s.buildings.filter((x) => x.type === 'market').length > 1) {
      const del = el('button', 'btn red', '🗑️ Demolish');
      del.onclick = () => {
        const d = dialog(`<h2 class="big-title" style="font-size:26px">Demolish the ${esc(def.name)}?</h2><p style="text-align:center">You get back half of the wood and stone.</p><div class="actions"><button class="btn red" id="dy">Yes, tear it down</button><button class="btn" id="dn">Keep it</button></div>`, 'dialog narrow');
        d.p.querySelector('#dn').onclick = () => d.close();
        d.p.querySelector('#dy').onclick = () => { d.close(); demolish(b); pan.ov.remove(); };
      };
      row.appendChild(del);
    }
  }
  if (b.type === 'castle') {
    const kvb = el('button', 'btn gold', '👑 King View');
    kvb.onclick = () => { audio.click(); pan.ov.remove(); game.enterKingView(); };
    row.prepend(kvb);
  }
  if (def.trains || b.type === 'castle') {
    const ab = el('button', 'btn blue', '⚔️ Army & Recruiting');
    ab.onclick = () => openArmy();
    row.appendChild(ab);
  }
  if (b.type === 'market' || b.type === 'tavern') {
    const fb = el('button', 'btn', '🎉 Festival');
    fb.onclick = () => openKingdom('main');
    row.appendChild(fb);
  }
  act.appendChild(row);
  body.appendChild(act);
}
function demolish(b) {
  const def = BUILDINGS[b.type];
  G.s.buildings = G.s.buildings.filter((x) => x.id !== b.id);
  G.rt.bById.delete(b.id);
  const refund = { wood: Math.round((def.cost.wood || 0) / 2), stone: Math.round((def.cost.stone || 0) / 2) };
  G.s.res.wood += refund.wood; G.s.res.stone += refund.stone;
  for (const p of G.s.people) if (p.work === b.id) p.work = 0;
  rebuildOcc();
  fixWorkplaces();
  game.village.makeAnimals();
  game.peopleChanged();
  audio.build();
  showToast(`${def.name} demolished.`, '🗑️');
}
function upgradeCastle(b) {
  const cost = costAfterDiscount(castleUpgradeCost(b.level));
  if (!pay(cost)) { showToast(`Not enough ${missing(cost).map((k) => RES_NAME[k].toLowerCase()).join(' and ')}, my King.`, '💰'); audio.error(); return; }
  b.level++;
  G.s.castleLevel = b.level;
  audio.fanfare();
  game.village.puff(b.x + 2, b.y + 2, 30);
  const got = unlockCommanders();
  log(`The Royal Castle was raised to level ${b.level}!`, '🏰');
  const unl = BUILD_ORDER.filter((t) => BUILDINGS[t].unlock === b.level).map((t) => BUILDINGS[t].icon + ' ' + BUILDINGS[t].name);
  let msg = `<h2 class="big-title">🏰 Castle Level ${b.level}!</h2><p style="text-align:center;font-size:17px">Your castle grows mightier. The King is stronger and each commander can lead up to ${troopCap(b.level)} soldiers.</p>`;
  if (unl.length) msg += `<p style="text-align:center"><b>New buildings:</b> ${unl.join(', ')}</p>`;
  for (const c of got) {
    msg += `<div class="marshal" style="margin-top:10px"><img class="portrait" src="${commanderPortrait(c)}"><div class="speech">"I am ${esc(c.name)}, ${esc(c.title)}. My sword is yours, my King!"</div></div>`;
    log(`${c.name}, ${c.title}, joined your army.`, '🎖️');
  }
  const d = dialog(msg + '<div class="actions"><button class="btn gold big" id="ok">Hooray!</button></div>');
  d.p.querySelector('#ok').onclick = () => { audio.click(); d.close(); openBuilding(b.id); };
}

// ---------- person panel
export function openPerson(id) {
  const p = G.s.people.find((x) => x.id === id);
  if (!p) return;
  const pan = openPanel(`${esc(fullName(p))}`, '');
  const st = stageOf(p);
  const fam = familyOf(p);
  const spouse = p.spouse ? G.s.people.find((x) => x.id === p.spouse) : null;
  const work = p.work ? G.rt.bById.get(p.work) : null;
  const kids = G.s.people.filter((x) => x.fam === p.fam && x.id !== p.id && stageOf(x) < st && stageOf(x) <= 1);
  const parts = happinessParts(p);
  pan.body.innerHTML = `
    <div class="info-row"><img class="portrait" src="${personPortrait(p)}">
      <div style="flex:1"><div class="stat-list">
        <b>Age</b><span>${ageOf(p)} years (${STAGES[st]})</span>
        <b>Job</b><span>${jobIcon(p)} ${jobTitle(p)}${work ? ` at the ${BUILDINGS[work.type].name}` : ''}</span>
        <b>Family</b><span>${fam ? `The ${esc(fam.name)} family` : '—'}</span>
        ${spouse ? `<b>${spouse.g === 'f' ? 'Wife' : 'Husband'}</b><span class="lnk" data-p="${spouse.id}">❤️ ${esc(spouse.first)}</span>` : ''}
        ${kids.length ? `<b>Children</b><span>${kids.map((k) => `<span class="lnk" data-p="${k.id}">${esc(k.first)}</span>`).join(', ')}</span>` : ''}
        <b>Happiness</b><span>${face(p.hap)} ${Math.round(p.hap)}%</span>
      </div>
      <div class="meter" style="margin-top:6px"><i style="width:${p.hap}%"></i></div>
      <div class="chips">${parts.map(([n, v]) => `<span class="chip ${v < 0 ? 'neg' : ''}">${esc(n)} ${v > 0 ? '+' : ''}${v}</span>`).join('')}</div>
      </div></div>
    <p class="muted">${st === 0 ? `${esc(p.first)} is a baby, cared for at home. Babies become children in about 3 months of real time.` :
      st === 1 ? `${esc(p.first)} is a child who loves to play. In time ${p.g === 'm' ? 'he' : 'she'} will grow up and work.` :
      st === 3 ? `${esc(p.first)} is an elder of the village. Elders work slower, and one day will pass away peacefully.` : ''}</p>`;
  for (const l of pan.body.querySelectorAll('.lnk')) { l.style.cssText = 'text-decoration:underline;cursor:pointer'; l.onclick = () => openPerson(+l.dataset.p); }
  if (st >= 2) {
    const sec = el('div', 'section', '<h3>Give a job</h3>');
    const grid = el('div', 'job-grid');
    for (const j of JOB_ORDER) {
      const jb = JOBS[j];
      const have = jb.place.length === 0 || G.s.buildings.some((b) => jb.place.includes(b.type));
      const btn = el('button', 'btn' + (p.job === j ? ' sel' : ''), `${jb.icon} ${jb.name}`);
      if (!have) btn.style.opacity = '0.5';
      btn.onclick = () => {
        const err = assignJob(p, j);
        if (err) { showToast(err, '⚠️'); audio.error(); return; }
        audio.coin();
        showToast(`${p.first} is now a ${jb.name}.`, jb.icon);
        game.peopleChanged();
        openPerson(p.id);
      };
      grid.appendChild(btn);
    }
    sec.appendChild(grid);
    pan.body.appendChild(sec);
  }
}

// ---------- people panel
let peopleTab = 'families';
export function openPeople(tab = peopleTab) {
  peopleTab = tab;
  const pan = openPanel(`👪 Your People (${G.s.people.length})`, 'wide');
  setTabs(pan, [['families', '🏡 Families'], ['jobs', '⚒️ Jobs'], ['idle', '💤 Need work']], tab, (t) => openPeople(t));
  const body = pan.body;
  const li = (p) => {
    const d = el('div', 'li', `<img class="portrait sm" src="${personPortrait(p, 54)}"><div style="flex:1"><div class="nm">${esc(fullName(p))}</div><div class="sub">${STAGES[stageOf(p)]}, ${ageOf(p)} • ${jobIcon(p)} ${jobTitle(p)}</div></div><span class="happy-face">${face(p.hap)}</span>`);
    d.onclick = () => openPerson(p.id);
    return d;
  };
  if (tab === 'families') {
    for (const f of G.s.families) {
      const mem = familyMembers(f.id).sort((a, b) => a.born - b.born);
      body.appendChild(el('div', 'fam-head', `🛡️ The ${esc(f.name)} family <span class="muted">(${mem.length})</span>`));
      const list = el('div', 'list');
      mem.forEach((p) => list.appendChild(li(p)));
      body.appendChild(list);
    }
  } else if (tab === 'jobs') {
    const sum = el('div', 'grid');
    for (const j of JOB_ORDER) {
      const n = G.s.people.filter((p) => p.job === j && stageOf(p) >= 2).length;
      const jb = JOBS[j];
      const prod = Object.keys(jb.prod).map((k) => `${RES_ICON[k]}${jb.prod[k]}`).join(' ');
      const c = el('div', 'card', `<div class="em">${jb.icon}</div><h4>${jb.name}s: ${n}</h4><div class="cost">${prod ? prod + ' /min each' : ''}</div>`);
      c.onclick = () => { openPeople('idle'); };
      sum.appendChild(c);
    }
    body.appendChild(sum);
    body.appendChild(el('p', 'muted', 'Tap any villager to change their job. Workers make more when they are happy and their workplace is upgraded.'));
  } else {
    const idle = G.s.people.filter((p) => stageOf(p) >= 2 && (p.job === 'none' || (!p.work && p.job !== 'retired')));
    if (!idle.length) body.appendChild(el('p', '', '✅ Every adult has work. Well ruled, my King!'));
    const list = el('div', 'list');
    idle.forEach((p) => list.appendChild(li(p)));
    body.appendChild(list);
    body.appendChild(el('div', 'section', '<h3>Everyone</h3>'));
    const all = el('div', 'list');
    G.s.people.filter((p) => stageOf(p) >= 2).forEach((p) => all.appendChild(li(p)));
    body.appendChild(all);
  }
}

// ---------- army panel
export function openArmy() {
  const pan = openPanel('⚔️ Your Army & Commanders', 'wide');
  const body = pan.body;
  const tot = totalArmy();
  body.appendChild(el('div', 'row', `<b>Total:</b> ${UNIT_ORDER.map((u) => `${UNITS[u].icon} ${tot[u]} ${UNITS[u].name}`).join(' &nbsp; ')} <span class="spacer"></span><span class="muted">Army strength bonus from blacksmiths & soldiers: +${Math.round(G.rt.armyBonus * 100)}%</span>`));
  const cap = troopCap(G.s.castleLevel);
  for (const c of G.s.commanders) {
    const d = cmdDef(c.id);
    const card = el('div', 'li', '');
    card.style.cssText = 'align-items:flex-start;cursor:default;margin-top:8px';
    if (!c.unlocked) {
      card.innerHTML = `<img class="portrait sm" src="${commanderPortrait(c, 54)}" style="filter:grayscale(1)"><div><div class="nm">${esc(d.name)}</div><div class="sub">${esc(d.title)} • 🔒 Joins you at castle level ${d.unlock}</div></div>`;
      body.appendChild(card);
      continue;
    }
    const n = troopsTotal(c.troops);
    const where = isHome(c) ? '🏰 At the castle' : c.path.length ? '🚩 Marching' : '⛺ Camped in the field';
    let html = `<img class="portrait" src="${commanderPortrait(c)}" style="width:80px;height:80px"><div style="flex:1"><div class="nm" style="font-size:17px">${esc(d.name)}</div><div class="sub">${esc(d.title)} • ${where} • ${n}/${cap} soldiers</div>
      <div class="row" style="margin-top:4px">${UNIT_ORDER.filter((u) => c.troops[u] || d.units.includes(u)).map((u) => `<span class="chip">${UNITS[u].icon} ${c.troops[u]} ${UNITS[u].name}</span>`).join('')}</div><div class="row rec" style="margin-top:6px"></div></div>`;
    card.innerHTML = html;
    const rec = card.querySelector('.rec');
    for (const u of d.units) {
      const bld = UNITS[u].building;
      const has = G.s.buildings.some((b) => b.type === bld);
      for (const k of [5, 10]) {
        const cost = {};
        for (const r in UNITS[u].cost) cost[r] = UNITS[u].cost[r] * k;
        const btn = el('button', 'btn small' + (has ? '' : ' grey'), `+${k} ${UNITS[u].icon} <span style="font-size:11px">${costHTML(cost)}</span>`);
        btn.onclick = () => {
          if (!has) { showToast(`Build a ${BUILDINGS[bld].name} to train ${UNITS[u].name}.`, '🔒'); audio.error(); return; }
          if (!isHome(c)) { showToast(`${d.name} must be at the castle to recruit.`, '🏰'); audio.error(); return; }
          if (troopsTotal(c.troops) + k > cap) { showToast(`A commander can lead ${cap} soldiers. Upgrade the castle for more!`, '⚠️'); audio.error(); return; }
          if (!pay(cost)) { showToast('Not enough resources, my King.', '💰'); audio.error(); return; }
          c.troops[u] += k;
          audio.coin();
          showToast(`${k} ${UNITS[u].name} join ${d.name}!`, UNITS[u].icon);
          openArmy();
        };
        rec.appendChild(btn);
      }
    }
    body.appendChild(card);
  }
  body.appendChild(el('p', 'muted', 'Commanders never die — only ordinary soldiers can fall in battle. Soldiers can only be recruited while their commander is at the castle.'));
}

// ---------- kingdom panel
export function openKingdom(tab = 'main') {
  const pan = openPanel('👑 Your Kingdom', 'wide');
  setTabs(pan, [['main', '🏰 Rule'], ['happy', '😊 Happiness'], ['empire', '🗺️ Empire'], ['settings', '⚙️ Game']], tab, (t) => openKingdom(t));
  const body = pan.body;
  if (tab === 'main') {
    const castle = G.s.buildings.find((b) => b.type === 'castle');
    body.innerHTML = `<div class="info-row"><img class="portrait" src="${kingPortrait()}"><div style="flex:1">
      <div class="stat-list"><b>Ruler</b><span>King of Glory</span><b>Castle</b><span>Level ${G.s.castleLevel} / 10</span><b>Day</b><span>${G.s.day.num}</span>
      <b>People</b><span>${G.s.people.length} in ${G.s.families.length} families</span><b>Battles</b><span>🏆 ${G.s.stats.battlesWon || 0} won • 🛡️ ${G.s.stats.battlesLost || 0} lost</span></div></div></div>
      <div class="section"><h3>💰 Taxes</h3><p class="muted">Low taxes make people happy. High taxes bring more gold but make people grumble.</p><div class="row tax-row" id="tax"></div></div>
      <div class="section fest"><h3>🎉 Royal Festival</h3><div id="fest"></div></div>
      <div class="section"><h3>📈 Every minute</h3><div class="row">${RES.map((k) => `<span class="chip">${RES_ICON[k]} ${rateText(k)}</span>`).join('')}</div></div>`;
    const tax = $('#tax', body);
    [['Low', '😊 +12 happy', 0], ['Fair', 'balanced', 1], ['High', '💰 ×2 gold, 😠 −15', 2]].forEach(([n, d, v]) => {
      const b = el('button', 'btn' + (G.s.taxes === v ? ' gold' : ' grey'), `${n}<br><small>${d}</small>`);
      b.onclick = () => { G.s.taxes = v; audio.coin(); showToast(`Taxes set to ${n}.`, '💰'); openKingdom('main'); };
      tax.appendChild(b);
    });
    const fest = $('#fest', body);
    const cost = 250 + G.s.castleLevel * 150;
    if (festivalActive()) {
      const mins = Math.ceil((G.s.festivalUntil - Date.now()) / 60000);
      fest.innerHTML = `<p>🎊 A festival is happening right now! (${mins} more minutes) Everyone is dancing in the market square.</p>`;
    } else {
      fest.innerHTML = `<p>Throw a festival in the market square: music, dancing, a bonfire and bunting! <b>+20 happiness</b> for everyone for 10 minutes, and more babies are born.</p>`;
      const b = el('button', 'btn gold big', `🎉 Hold a festival — 🪙${cost}`);
      b.onclick = () => {
        if (!pay({ gold: cost })) { showToast('Not enough gold, my King.', '💰'); audio.error(); return; }
        G.s.festivalUntil = Date.now() + 10 * 60 * 1000;
        audio.cheer(); audio.fanfare();
        log('The King held a grand festival!', '🎉');
        showToast('Let the festival begin!', '🎉');
        pan.ov.remove();
        if (game.sceneName !== 'village') game.switchScene('village');
        const m = G.s.buildings.find((x) => x.type === 'market');
        if (m) game.village.focusOn(m.x + 2, m.y + 2, 1.1);
      };
      fest.appendChild(b);
    }
  } else if (tab === 'happy') {
    const avg = Math.round(G.rt.happiness);
    body.innerHTML = `<h2 class="big-title">${face(avg)} ${avg}%</h2><div class="meter"><i style="width:${avg}%"></i></div>
      <div class="section"><h3>What makes people happy</h3><ul class="help">
      <li>🏡 <b>A home</b> — every family needs a cottage.</li><li>🍞 <b>Food</b> — keep your food above zero (farms, fishing docks, mills, bakeries).</li>
      <li>🪣 <b>Water</b> — each well serves 20 people (the market has a well too). You have water for <b>${waterCapacity()}</b>, and <b>${G.s.people.length}</b> people.</li>
      <li>⚒️ <b>A job</b> for every adult.</li><li>💰 <b>Low taxes</b>, 🎉 <b>festivals</b>, 🍺 taverns, ⛪ chapels, 🌷 gardens and 🗿 statues.</li>
      <li>📜 Answering villagers' <b>requests</b> kindly.</li></ul></div>
      <p class="muted">Happy people work harder (up to +30%), and new families move into empty cottages when happiness is above 55%.</p>`;
  } else if (tab === 'empire') {
    body.innerHTML = `<div class="list" id="emp"></div>`;
    const emp = $('#emp', body);
    emp.appendChild(el('div', 'li', `<span style="font-size:30px">🏰</span><div><div class="nm">Kingdom of Glory (you)</div><div class="sub">${G.s.people.length} villagers • Castle level ${G.s.castleLevel}</div></div>`));
    for (const t of TOWNS) {
      const st = townState(t.id);
      emp.appendChild(el('div', 'li', `<span style="font-size:30px">${st.conquered ? '👑' : '⚔️'}</span><div><div class="nm" style="color:${st.conquered ? PLAYER_COLOR : t.color}">${esc(t.name)} <span class="diff" style="background:${DIFF_COLOR[t.diff]}">${t.diff}</span></div><div class="sub">${st.conquered ? 'Conquered! Its people now serve you and send tribute every minute.' : `${esc(t.ruler)} • best: ${'⭐'.repeat(st.stars) + '☆'.repeat(3 - st.stars)}${st.spared ? ' • spared ' + st.spared + '×' : ''}`}</div></div>`));
    }
    const left = TOWNS.filter((t) => !townState(t.id).conquered).length;
    body.appendChild(el('p', '', left ? `Conquer ${left} more town${left > 1 ? 's' : ''} to become Emperor of all the lands!` : '👑 You are the EMPEROR of all the lands! Long may you reign!'));
  } else {
    body.innerHTML = `<div class="section"><h3>💾 Saving</h3><p>Your kingdom saves itself automatically on this iPad. Time keeps passing even when the game is closed — children grow up in real time!</p></div>
      <div class="section"><h3>🔊 Sound</h3><div class="row"><button class="btn" id="snd">${G.s.settings.muted ? '🔇 Sound is OFF' : '🔊 Sound is ON'}</button></div></div>
      <div class="section"><h3>⚠️ Start over</h3><p class="muted">This deletes your kingdom forever and starts a new reign.</p><button class="btn red" id="reset">Start a new game</button></div>`;
    $('#snd', body).onclick = () => { G.s.settings.muted = !G.s.settings.muted; audio.setMuted(G.s.settings.muted); refreshHUD(); openKingdom('settings'); };
    $('#reset', body).onclick = () => {
      const d = dialog(`<h2 class="big-title" style="font-size:26px">Really start over?</h2><p style="text-align:center">Your whole kingdom will be lost.</p><div class="actions"><button class="btn red" id="y">Yes, new game</button><button class="btn" id="n">No!</button></div>`, 'dialog narrow');
      d.p.querySelector('#n').onclick = () => d.close();
      d.p.querySelector('#y').onclick = () => { d.close(); pan.ov.remove(); game.resetGame(); };
    };
  }
}

// ---------- chronicle
function openLog() {
  const pan = openPanel('📜 Royal Chronicle', '');
  if (!G.s.log.length) pan.body.appendChild(el('p', 'muted', 'Nothing has happened yet.'));
  for (const l of G.s.log) pan.body.appendChild(el('div', 'log-item', `<span class="d">Day ${l.day}</span><span>${l.icon} ${esc(l.text)}</span>`));
}

// ---------- help
export function openHelp() {
  const pan = openPanel('❓ How to Play', 'wide');
  pan.body.classList.add('help');
  pan.body.innerHTML = `
    <p><b>Welcome, Your Majesty!</b> You are the King. Grow a happy village, look after its families, and defend your realm against three rival kings and forest bandits.</p>
    <h3>👆 Controls</h3><ul>
      <li><b>Drag</b> with one finger to look around. <b>Pinch</b> to zoom in and out.</li>
      <li><b>Tap</b> a building or a villager to see who they are and what they do.</li>
      <li><b>Tap a tree</b> to chop it for 🪵 wood. Stumps sprout again and new trees grow in by themselves.</li></ul>
    <h3>🏡 Your village</h3><ul>
      <li>Tap <b>🔨 Build</b>, choose a building, tap the ground where you want it, then <b>✔ Build</b>. Building is instant!</li>
      <li>Tap a building to <b>upgrade</b>, <b>move</b> or <b>demolish</b> it. Upgrade your <b>castle</b> to unlock new buildings and commanders.</li>
      <li>Resources: 🪙 Gold, 🍞 Food, 🪵 Wood, 🪨 Stone, ⚙️ Iron. Workers make them every minute.</li></ul>
    <h3>👪 People & families</h3><ul>
      <li>Every villager has a name, age, job and happiness. Tap anyone and choose <b>Give a job</b>.</li>
      <li>Life happens in <b>real time</b>: babies → children → adults → elders, each stage lasts about <b>3 months</b>. Babies are born, couples marry, elders pass away.</li>
      <li>Keep people happy with homes, food, wells, jobs, low taxes and festivals (👑 Kingdom).</li>
      <li>Villagers sometimes ask for help (📜 banner on the left). Your choice matters!</li></ul>
    <h3>🌙 Day & night</h3><ul><li>A day lasts 20 minutes. Tap <b>🌙 Sleep</b> to end the day — watch the village go to sleep and a new morning dawn.</li></ul>
    <h3>✏️ Edit your village</h3><ul>
      <li>Tap <b>✏️ Edit</b>. Use <b>✋ Move</b> to drag any building or tree to a new place, <b>🛤️ Road</b> to draw roads with your finger, and <b>🧽 Erase</b> to rub roads out. Use two fingers to move the map. Tap <b>✔ Done</b> when finished.</li>
      <li>Outside Edit mode you can also <b>press and hold</b> a building for a moment, then drag it.</li></ul>
    <h3>👑 King View</h3><ul>
      <li>Tap your <b>castle</b>, then <b>👑 King View</b>, to walk through your village in 3D as the King. Joystick to walk, drag the screen to look around, <b>⬆️</b> to jump, <b>⚔️</b> to swing your sword.</li>
      <li>Careful: villagers struck by your sword get hurt, and the 6th strike kills them. Their family and the whole village will be very upset.</li></ul>
    <h3>⚔️ Attacking enemy towns</h3><ul>
      <li>Tap <b>⚔️ Attack</b> and pick one of <b>8 enemy towns</b>: easy, normal, hard and very hard. The hard ones have walls, many towers, catapults — and <b>Fire Dragons</b>!</li>
      <li>Pick a soldier at the bottom, then <b>tap outside the white line</b> to send them in. <b>Hold</b> your finger to send many. You can also send the <b>King</b> and your <b>commanders</b>.</li>
      <li>Steer the King with the <b>joystick</b> and swing with <b>⚔️</b>. Let go and he fights by himself. If the King falls, you lose 10% of your wealth.</li>
      <li>Win ⭐ for destroying half the town, ⭐ for its keep, and ⭐ for destroying everything. Loot comes home with you.</li>
      <li>Get <b>3 stars</b> to choose: <b>Conquer</b> the town (it pays you tribute forever) or <b>Spare</b> its ruler for a big treasure.</li>
      <li>Only <b>archers, catapults, the King and commanders</b> can hurt dragons. Swordsmen and knights can't reach the sky.</li>
      <li>Recruit soldiers in <b>🛡️ Army</b>. Commanders never die — only ordinary soldiers can fall.</li></ul>
    <h3>🌋 Mount Emberfang & the dragons</h3><ul>
      <li>On the right side of your land stands a lava volcano. Tap it to march there with the King and every commander at the castle.</li>
      <li>Near the cave, <b>3 Fire Dragons</b> attack! Archers hit them in the sky; when a dragon lands, strike with the King. They are very dangerous — bring lots of archers! Kill them all to win a huge treasure.</li></ul>
    <p>Your kingdom saves automatically. Long live the King! 👑</p>`;
}

// ------------------------------------------------------------------ trees
const TREE_NAME = { oak: 'Oak Tree', pine: 'Pine Tree', birch: 'Birch Tree', apple: 'Apple Tree' };
function openTree(t) {
  const grow = growthOf(t);
  const name = isStump(t) ? 'Tree Stump' : grow < 1 ? `Young ${TREE_NAME[t.k] || 'Tree'}` : (TREE_NAME[t.k] || 'Tree');
  const pan = openPanel(`${isStump(t) ? '🪵' : grow < 1 ? '🌱' : '🌳'} ${name}`, 'narrow');
  let html;
  if (isStump(t)) html = `<p>A tree was chopped here. A new sapling will sprout in about <b>${Math.max(1, Math.round(t.st / 60))} minute${t.st > 90 ? 's' : ''}</b>.</p>`;
  else if (!canChop(t)) html = `<p>This young tree is growing (<b>${Math.round(grow * 100)}%</b>). Let it grow a little more before you chop it.</p><div class="bar"><i style="width:${grow * 100}%"></i></div>`;
  else html = `<p>A fine, tall tree. Chop it down for <b>${chopWood(t)} 🪵 wood</b>.</p><p class="muted">Don't worry: a new tree grows back here, and new trees appear in the forest by themselves.</p>
    <div class="actions"><button class="btn gold big" id="chop">🪓 Chop it down (+${chopWood(t)} 🪵)</button></div>`;
  pan.body.innerHTML = html;
  const b = pan.body.querySelector('#chop');
  if (b) b.onclick = () => { pan.ov.remove(); game.village.selected = null; game.chop(t); };
}

// ------------------------------------------------------------------ Mount Emberfang
function openVolcano() {
  if (G.s.dragons && G.s.dragons.slain) {
    const l = G.s.dragons.loot;
    const d = dialog(`<h2 class="big-title">🌋 Mount Emberfang</h2><p style="text-align:center;font-size:17px">The Fire Dragons are dead. Their treasure is in your royal vault, and the cave behind the volcano is quiet now.</p>
      ${l ? `<p style="text-align:center" class="muted">You took ${fmt(l.gold)} 🪙, ${fmt(l.iron)} ⚙️, ${fmt(l.stone)} 🪨, ${fmt(l.wood)} 🪵 and ${fmt(l.food)} 🍞.</p>` : ''}
      <div class="actions"><button class="btn gold" id="ok">Long live the King!</button></div>`, 'dialog', true);
    d.p.querySelector('#ok').onclick = () => { audio.click(); d.close(); };
    return;
  }
  const party = dragonParty();
  const troops = { sword: 0, archer: 0, knight: 0, catapult: 0 };
  for (const c of party) for (const u of UNIT_ORDER) troops[u] += c.troops[u] || 0;
  const loot = dragonLoot();
  const away = G.s.commanders.filter((c) => c.unlocked && troopsTotal(c.troops) > 0 && !isHome(c)).length;
  const army = party.length
    ? `🛡️ <b>${party.length} commander${party.length > 1 ? 's' : ''}</b> with ${esc(describeTroops(troops))} march with you.`
    : '⚠️ <b>No commanders with soldiers are at the castle</b> — the King would march alone! Recruit soldiers in ⚔️ Army first.';
  const d = dialog(`<h2 class="big-title">🌋 Mount Emberfang</h2>
    <p style="text-align:center;font-size:17px">Behind the lava volcano lies a cave heaped with dragon gold. But <b>3 Fire Dragons</b> guard it, and they breathe fire!</p>
    <div class="row" style="justify-content:center;gap:12px;flex-wrap:wrap">
      <div class="chip" style="font-size:14px">${army}</div>
      <div class="chip" style="font-size:14px">💰 Treasure: ${fmt(loot.gold)} 🪙 · ${fmt(loot.iron)} ⚙️ · ${fmt(loot.stone)} 🪨 · ${fmt(loot.wood)} 🪵 · ${fmt(loot.food)} 🍞</div>
    </div>
    ${away ? `<p class="muted" style="text-align:center">${away} commander${away > 1 ? 's are' : ' is'} busy elsewhere and will not come.</p>` : ''}
    <p class="muted" style="text-align:center">How to win: 🏹 archers shoot dragons in the sky. When a dragon lands to rest, run in with the King and swing ⚔️. Kill all 3 and the treasure is yours! If you lose, nobody loses gold — just try again.</p>
    <div class="actions"><button class="btn red big" id="go">⚔️ March to the volcano!</button><button class="btn" id="no">Not now</button></div>`, 'dialog', true);
  d.p.querySelector('#no').onclick = () => { audio.click(); d.close(); };
  d.p.querySelector('#go').onclick = () => { audio.click(); d.close(); game.startDragonQuest(); };
}

// ------------------------------------------------------------------ requests
function openRequest() {
  const rv = requestView();
  if (!rv) return;
  const d = dialog(`<div class="marshal"><img class="portrait" src="${personPortrait(rv.person)}"><div class="speech">${rv.text}</div></div><div class="actions" id="ra"></div>`);
  const ra = d.p.querySelector('#ra');
  rv.options.forEach((o, i) => {
    const b = el('button', 'btn' + (i === 0 ? ' gold' : '') + (o.afford ? '' : ' grey'), esc(o.label));
    b.onclick = () => {
      const msg = answerRequest(i);
      if (msg === null) { audio.error(); return; }
      audio.coin();
      d.close();
      const r = dialog(`<div class="marshal"><img class="portrait" src="${personPortrait(rv.person)}"><div class="speech">${esc(msg)}</div></div><div class="actions"><button class="btn" id="ok">Very good</button></div>`, 'dialog', true);
      r.p.querySelector('#ok').onclick = () => { audio.click(); r.close(); };
      refreshHUD();
    };
    ra.appendChild(b);
  });
}

// ------------------------------------------------------------------ sleep
function confirmSleep() {
  if (game.village.night) return;
  const d = dialog(`<h2 class="big-title" style="font-size:28px">🌙 End the day?</h2><p style="text-align:center">The village will go to sleep and a new morning will begin.</p><div class="actions"><button class="btn blue big" id="y">🌙 Sleep</button><button class="btn" id="n">Not yet</button></div>`, 'dialog narrow', true);
  d.p.querySelector('#n').onclick = () => { audio.click(); d.close(); };
  d.p.querySelector('#y').onclick = () => { audio.click(); d.close(); game.sleep(); };
}

// ------------------------------------------------------------------ war dialogs
function marshalWarning(msg, enemyId) {
  audio.horn();
  const marshal = G.s.commanders[0];
  const d = dialog(`<div class="marshal"><img class="portrait" src="${commanderPortrait(marshal)}"><div><div class="muted" style="font-weight:800">${esc(cmdDef(marshal.id).name)}, Lord Marshal, runs in!</div><div class="speech">"${esc(msg)}"</div></div></div>
    <div class="actions"><button class="btn red big" id="go">🗺️ To the war map!</button><button class="btn" id="later">I'll deal with it soon</button></div>`);
  d.p.querySelector('#later').onclick = () => { audio.click(); d.close(); };
  d.p.querySelector('#go').onclick = () => {
    audio.click(); d.close();
    game.switchScene('world');
    const e = G.s.world.enemies.find((x) => x.id === enemyId);
    if (e) game.world.focus(e.x, e.y);
    showToast('Tap a commander, then tap where to march — or drag a path with your finger.', '🎖️');
  };
}

function battleDialog(ev) {
  const mine = myTroops(ev);
  const cmds = ev.mine.map((id) => cmdDef(id).name);
  const where = ev.kind === 'gate' ? 'at the gates of your castle' : ev.kind === 'siege' ? `at the walls of ${rivalDef(ev.kingdomId).name}` : ev.kind === 'camp' ? 'at the bandit camp' : 'on the open field';
  let ours = describeTroops(mine);
  if (ev.kind === 'gate') { const g = garrison(); ours = (troopsTotal(mine) ? ours + ', plus ' : '') + `the castle guard (${troopsTotal(g)})`; }
  audio.horn();
  const d = dialog(`<h2 class="big-title">⚔️ Battle!</h2>
    <p style="text-align:center;font-size:17px">Our forces meet <b>${esc(enemyLabel(ev))}</b> ${where}.</p>
    <div class="row" style="justify-content:center;gap:16px"><div class="chip" style="font-size:14px">🛡️ Ours: ${esc(ours)}${cmds.length ? `<br>led by ${esc(cmds.join(', '))}` : ''}</div>
    <div class="chip neg" style="font-size:14px">⚔️ Enemy: ${esc(describeTroops(ev.enemy))}</div></div>
    <div class="actions"><button class="btn red big" id="enter">⚔️ Enter the battlefield!</button><button class="btn blue" id="watch">👀 Watch on the map</button></div>
    <p class="muted" style="text-align:center">On the battlefield you fight as the King with your own sword!</p>`);
  d.p.querySelector('#enter').onclick = () => { audio.click(); d.close(); game.startBattle(ev); };
  d.p.querySelector('#watch').onclick = () => { audio.click(); d.close(); game.watchBattle(ev); };
}

export function battleResult(res, ev) {
  const d = dialog(`<h2 class="big-title">${res.win ? '🏆 Victory!' : '🛡️ Defeat'}</h2>${res.lines.map((l) => `<p style="text-align:center;font-size:16px">${esc(l)}</p>`).join('')}<div class="actions"><button class="btn gold big" id="ok">${res.choice ? 'Decide his fate...' : 'Continue'}</button></div>`);
  d.p.querySelector('#ok').onclick = () => {
    audio.click(); d.close();
    if (res.choice) fateDialog(res.choice.kingdomId);
  };
}
function fateDialog(kid) {
  const r = rivalDef(kid);
  const look2 = { skin: '#e8bf9a', hair: '#3a2a1a', beard: true, crown: true, stage: 2, tunic: r.color, cape: r.color, bg1: '#eee', bg2: '#999' };
  const d = dialog(`<div class="marshal"><img class="portrait" src="${portrait('rk' + kid, look2)}"><div class="speech">"Mercy, mighty King! ${esc(r.name)} is beaten. What is your will?"</div></div>
    <div class="actions" style="flex-direction:column"><button class="btn red big" id="kill">🗡️ Kill ${esc(r.short)} — take his kingdom, land and people</button>
    <button class="btn gold big" id="spare">🤝 Spare ${esc(r.short)} — carry his treasure home</button></div>`);
  d.p.querySelector('#kill').onclick = () => {
    d.close();
    const out = killKing(kid);
    audio.fanfare();
    sendHome(G.s.commanders.filter((c) => c.unlocked && !isHome(c)).map((c) => c.id));
    const extra = out.left ? '' : '<p style="text-align:center;font-size:20px">👑 <b>You are now EMPEROR of all the lands!</b> 👑</p>';
    const r2 = dialog(`<h2 class="big-title">👑 ${esc(r.name)} is yours!</h2><p style="text-align:center">${esc(r.king)} is no more. His land, castle and people now belong to your kingdom and send tribute every minute.</p>
      <p style="text-align:center">Treasure taken: 🪙${out.loot.gold} 🍞${out.loot.food} ⚙️${out.loot.iron} 🪨${out.loot.stone} 🪵${out.loot.wood}</p>${out.fams ? `<p style="text-align:center">🧳 ${out.fams} famil${out.fams > 1 ? 'ies' : 'y'} moved to your village!</p>` : ''}${extra}<div class="actions"><button class="btn gold big" id="ok">Glory!</button></div>`);
    r2.p.querySelector('#ok').onclick = () => { audio.click(); r2.close(); };
  };
  d.p.querySelector('#spare').onclick = () => {
    d.close();
    const out = spareKing(kid);
    audio.coin();
    sendHome(G.s.commanders.filter((c) => c.unlocked && !isHome(c)).map((c) => c.id));
    const r2 = dialog(`<h2 class="big-title">🤝 Mercy shown</h2><p style="text-align:center">${esc(r.short)} keeps his throne, but your army carries home his treasure. He promises peace for a while.</p>
      <p style="text-align:center">Loot: 🪙${out.loot.gold} 🍞${out.loot.food} ⚙️${out.loot.iron} 🪨${out.loot.stone} 🪵${out.loot.wood}</p><div class="actions"><button class="btn gold big" id="ok">Splendid</button></div>`);
    r2.p.querySelector('#ok').onclick = () => { audio.click(); r2.close(); };
  };
}

// ------------------------------------------------------------------ world UI
let selectedCmd = null;
export function renderWorldUI(light = false) {
  const w = $('#worldUI');
  if (game.sceneName !== 'world') { w.classList.add('hidden'); return; }
  w.classList.remove('hidden');
  if (light && w.dataset.sig === sig()) return;
  w.dataset.sig = sig();
  w.innerHTML = '<div class="cmd-list" id="cmdList"></div><div class="world-bar" id="worldBar"></div>';
  const list = $('#cmdList', w);
  const allItem = el('div', 'cmd' + (selectedCmd === 'all' ? ' sel' : ''), `<div style="font-size:30px;width:54px;text-align:center">🎖️</div><div><div class="nm">All commanders</div><div class="sub">March together</div></div>`);
  allItem.onclick = () => { audio.click(); selectedCmd = selectedCmd === 'all' ? null : 'all'; game.world.selected = selectedCmd; renderWorldUI(); };
  list.appendChild(allItem);
  for (const c of G.s.commanders) {
    const d = cmdDef(c.id);
    const n = troopsTotal(c.troops);
    const item = el('div', 'cmd' + (c.unlocked ? '' : ' locked') + (selectedCmd === c.id ? ' sel' : ''), `<img class="portrait sm" src="${commanderPortrait(c, 54)}"><div><div class="nm">${esc(d.name)}</div><div class="sub">${c.unlocked ? `${esc(d.title)} • ${n} ${isHome(c) ? '🏰' : c.path.length ? '🚩' : '⛺'}` : `🔒 Castle Lv ${d.unlock}`}</div></div>`);
    item.onclick = () => {
      if (!c.unlocked) { showToast(`${d.name} joins you at castle level ${d.unlock}.`, '🔒'); return; }
      audio.click();
      selectedCmd = selectedCmd === c.id ? null : c.id;
      game.world.selected = selectedCmd;
      if (selectedCmd) game.world.focus(c.x, c.y);
      renderWorldUI();
    };
    list.appendChild(item);
  }
  const bar = $('#worldBar', w);
  const c = G.s.commanders.find((x) => x.id === selectedCmd);
  if (selectedCmd === 'all') {
    bar.innerHTML = `<div class="row"><b>🎖️ All commanders selected</b><span class="spacer"></span></div><div class="muted">Tap the map, a bandit camp or a rival castle — your whole army marches there together and attacks as one!</div>
      <div class="row" style="margin-top:6px"><button class="btn small blue" id="home">🏰 Everyone home</button><button class="btn small grey" id="desel">Done</button></div>`;
    $('#home', bar).onclick = () => { audio.click(); sendHome(G.s.commanders.filter((x) => x.unlocked && !isHome(x)).map((x) => x.id)); showToast('The army returns to the castle.', '🏰'); };
    $('#desel', bar).onclick = () => { audio.click(); selectedCmd = null; game.world.selected = null; renderWorldUI(); };
  } else if (c) {
    const d = cmdDef(c.id);
    bar.innerHTML = `<div class="row"><b>🎖️ ${esc(d.name)}</b><span class="muted">${describeTroops(c.troops)}</span><span class="spacer"></span></div>
      <div class="muted">Tap the map to march there, or drag a path with your finger from the commander. Tap a bandit camp or rival castle to attack it!</div>
      <div class="row" style="margin-top:6px"><button class="btn small blue" id="home">🏰 Return home</button><button class="btn small" id="stop">✋ Halt</button><button class="btn small gold" id="rec">➕ Recruit</button><button class="btn small grey" id="desel">Done</button></div>`;
    $('#home', bar).onclick = () => { audio.click(); sendHome([c.id]); showToast(`${d.name} returns to the castle.`, '🏰'); };
    $('#stop', bar).onclick = () => { audio.click(); c.path = []; };
    $('#rec', bar).onclick = () => { audio.click(); openArmy(); };
    $('#desel', bar).onclick = () => { audio.click(); selectedCmd = null; game.world.selected = null; renderWorldUI(); };
  } else {
    const threats = G.s.world.enemies.filter((e) => !e.retreating);
    bar.innerHTML = threats.length
      ? `⚠️ <b>${threats.length} enemy arm${threats.length > 1 ? 'ies are' : 'y is'} marching!</b> Pick a commander on the left and send him to stop them.`
      : '🗺️ <b>Your realm.</b> Pick a commander on the left (or tap one on the map) to give orders. Tap castles and camps to learn more.';
  }
}
function sig() {
  return JSON.stringify([selectedCmd, G.s.commanders.map((c) => [c.unlocked, troopsTotal(c.troops), isHome(c), c.path.length > 0]), G.s.world.enemies.length]);
}

function worldInfo(info) {
  audio.click();
  let html = '';
  if (info.kind === 'enemy') {
    const e = G.s.world.enemies.find((x) => x.id === info.id);
    if (!e) return;
    const who = e.owner === 'bandits' ? 'Forest bandits' : rivalDef(e.owner).king;
    html = `<h2 class="big-title" style="font-size:26px">⚔️ ${esc(e.name)}</h2><p style="text-align:center">Sent by <b>${esc(who)}</b>, marching ${e.retreating ? 'home' : 'towards your castle'} from the ${compassFrom(e.x, e.y)}.</p><p style="text-align:center"><b>Forces:</b> ${esc(describeTroops(e.troops))}</p><p class="muted" style="text-align:center">Pick a commander and tap near this army to intercept it!</p>`;
  } else if (info.kind === 'camp') {
    const c = G.s.world.camps.find((x) => x.id === info.id);
    if (!c) return;
    html = `<h2 class="big-title" style="font-size:26px">🏴 Bandit Camp</h2><p style="text-align:center">About ${troopsTotal(c.troops)} bandits hide here with stolen loot (~${c.loot} gold). Send a commander to burn it down!</p>`;
  } else if (info.kind === 'kingdom') {
    const r = rivalDef(info.id), k = kingdom(info.id);
    const pop = Math.round(k.pop);
    html = k.annexed ? `<h2 class="big-title" style="font-size:26px">👑 ${esc(r.name)}</h2><p style="text-align:center">This land is now part of your realm. Its ${pop} people work for you and send tribute every minute.</p>`
      : `<h2 class="big-title" style="font-size:26px;color:${r.color}">🏯 ${esc(r.name)}</h2><p style="text-align:center">Ruled by <b>${esc(r.king)}</b>.</p>
      <p style="text-align:center">${pop} people: ${Math.round(pop * 0.35)} farmers, ${Math.round(pop * 0.15)} woodcutters, ${Math.round(pop * 0.1)} miners, ${Math.round(pop * 0.1)} smiths & merchants, the rest children and elders.</p>
      <p style="text-align:center"><b>Garrison:</b> ${esc(describeTroops(Object.fromEntries(UNIT_ORDER.map((u) => [u, Math.round(k.army[u] * 0.45)]))))}</p>
      ${k.truceUntil > G.s.world.gameTime ? '<p style="text-align:center">🕊️ There is a truce — he will not attack you for now.</p>' : ''}
      <p class="muted" style="text-align:center">To attack, pick a commander and tap this castle. Bring catapults and knights!</p>`;
  } else {
    html = `<h2 class="big-title" style="font-size:26px">🏰 Kingdom of Glory</h2><p style="text-align:center">Your home. ${G.s.people.length} villagers live here. Commanders at the castle defend it if enemies reach the gates.</p>`;
  }
  const d = dialog(html + '<div class="actions"><button class="btn" id="ok">OK</button></div>', 'dialog', true);
  d.p.querySelector('#ok').onclick = () => { audio.click(); d.close(); };
}

// ------------------------------------------------------------------ title screen
export function showTitle(hasSave, onStart) {
  const t = el('div', 'title-screen', `<h1>Kingdom of Glory</h1><div class="sub">Rule your village. Lead your armies. Win glory!</div>
    <div class="btns">${hasSave ? '<button class="btn gold big" id="cont">▶ Continue your reign</button>' : ''}<button class="btn ${hasSave ? '' : 'gold'} big" id="new">${hasSave ? '✨ New game' : '👑 Begin your reign'}</button></div>
    <div class="foot">A free medieval kingdom game • Works offline • Best in landscape</div>`);
  $('#layer').appendChild(t);
  const go = (isNew) => {
    audio.unlock();
    audio.click();
    if (isNew && hasSave) {
      const d = dialog(`<h2 class="big-title" style="font-size:26px">Start a new kingdom?</h2><p style="text-align:center">Your current kingdom will be replaced.</p><div class="actions"><button class="btn red" id="y">Yes, start fresh</button><button class="btn" id="n">No, go back</button></div>`, 'dialog narrow');
      d.p.querySelector('#n').onclick = () => d.close();
      d.p.querySelector('#y').onclick = () => { d.close(); t.remove(); onStart(true); };
      return;
    }
    t.remove();
    onStart(isNew);
  };
  if (hasSave) t.querySelector('#cont').onclick = () => go(false);
  t.querySelector('#new').onclick = () => go(true);
}

export function welcomeDialog() {
  const marshal = G.s.commanders[0];
  const d = dialog(`<div class="marshal"><img class="portrait" src="${commanderPortrait(marshal)}"><div class="speech">"Welcome home, my King! Five families live in your village and your treasury is full of gold. Build, keep your people happy — and when our army is ready, tap ⚔️ Attack to raid the enemy towns!"</div></div>
    <div class="actions"><button class="btn gold big" id="ok">👑 Let us begin!</button><button class="btn" id="help">❓ How to play</button></div>`);
  d.p.querySelector('#ok').onclick = () => { audio.click(); d.close(); };
  d.p.querySelector('#help').onclick = () => { audio.click(); d.close(); openHelp(); };
}
export function awayDialog(lines) {
  if (!lines.length) return;
  const d = dialog(`<h2 class="big-title" style="font-size:28px">📜 While you were away...</h2><div class="list">${lines.map((l) => `<div class="li" style="cursor:default">${l}</div>`).join('')}</div><div class="actions"><button class="btn gold" id="ok">Welcome back!</button></div>`, 'dialog', true);
  d.p.querySelector('#ok').onclick = () => { audio.click(); d.close(); };
}

export function newDayDialog(info) {
  showToast(`Day ${G.s.day.num} begins! Taxes and harvests are counted.`, '☀️');
  if (info) log(info, '☀️');
}

export { kingPortrait, commanderPortrait, personPortrait };

// ------------------------------------------------------------------ attack enemy towns
export function openAttack() {
  const pan = openPanel('⚔️ Attack an Enemy Town', 'wide');
  const tot = totalArmy();
  const n = UNIT_ORDER.reduce((a, u) => a + tot[u], 0);
  pan.body.appendChild(el('div', 'row', `<b>Your army:</b> ${UNIT_ORDER.map((u) => `${UNITS[u].icon} ${tot[u]}`).join(' &nbsp; ')} &nbsp;+ 👑 King &nbsp;+ 🎖️ ${G.s.commanders.filter((c) => c.unlocked).length} commanders<span class="spacer"></span><button class="btn small blue" id="toArmy">🛡️ Recruit more</button>`));
  $('#toArmy', pan.body).onclick = () => { audio.click(); openArmy(); };
  const grid = el('div', 'grid towns');
  for (const t of TOWNS) {
    const st = townState(t.id);
    const loot = availableLoot(t);
    const dr = DRAGONS_PER_TOWN[t.id] || 0;
    const card = el('div', 'card town' + (st.conquered ? ' won' : ''), `
      <span class="diff" style="background:${DIFF_COLOR[t.diff]}">${t.diff}</span>
      <div class="tban" style="background:linear-gradient(${t.color}, ${shadeHex(t.color)})">🏰</div>
      <h4>${esc(t.name)}</h4>
      <div class="muted" style="font-size:12px">${esc(t.ruler)}</div>
      <div class="stars">${'⭐'.repeat(st.stars)}${'☆'.repeat(3 - st.stars)}</div>
      <div class="muted" style="font-size:11px">${esc(t.desc)}</div>
      ${dr ? `<div class="drag">🐉 ${dr} Fire Dragon${dr > 1 ? 's' : ''}!</div>` : ''}
      ${st.conquered ? '<div class="won-tag">👑 Yours — pays tribute</div>' : `<div class="cost">💰 ${fmt(loot.gold)}🪙 ${fmt(loot.food)}🍞 ${fmt(loot.wood)}🪵</div>
      <div class="muted" style="font-size:11px">Best with castle level ${recommendedCastle(t)}+</div>
      <button class="btn red small go">⚔️ Attack!</button>`}`);
    const go = card.querySelector('.go');
    if (go) go.onclick = (e) => {
      e.stopPropagation(); audio.click();
      if (!n) { showToast('You have no soldiers! Recruit some in 🛡️ Army first (the King can still fight alone).', '⚠️'); }
      pan.ov.remove();
      game.startRaid(t.id);
    };
    grid.appendChild(card);
  }
  pan.body.appendChild(grid);
  pan.body.appendChild(el('p', 'muted', 'Easy and normal towns are good for practice. Hard towns have strong walls, many towers and Fire Dragons — most armies will be burnt to ashes! Loot refills about 40 minutes after a raid.'));
}
function shadeHex(h) { const n = parseInt(h.slice(1), 16); return `rgb(${((n >> 16) & 255) * 0.6 | 0},${((n >> 8) & 255) * 0.6 | 0},${(n & 255) * 0.6 | 0})`; }

export function raidResult(def, out, lines, fate) {
  const title = out.kingFell ? '👑 The King has fallen' : out.stars ? '🏆 Victory!' : '🛡️ Defeat';
  const d = dialog(`<h2 class="big-title">${title}</h2><div class="stars big">${'⭐'.repeat(out.stars)}${'☆'.repeat(3 - out.stars)}</div>${lines.map((l) => `<p style="text-align:center;font-size:16px">${esc(l)}</p>`).join('')}<div class="actions"><button class="btn gold big" id="ok">${fate ? 'Decide the fate of ' + esc(def.short) + '...' : 'Continue'}</button></div>`);
  d.p.querySelector('#ok').onclick = () => {
    audio.click(); d.close();
    if (!fate) return;
    const look2 = { skin: '#e8bf9a', hair: '#3a2a1a', beard: !/Queen|Lady/.test(def.ruler), female: /Queen|Lady/.test(def.ruler), crown: true, stage: 2, tunic: def.color, cape: def.color, bg1: '#eee', bg2: '#999' };
    const f = dialog(`<div class="marshal"><img class="portrait" src="${portrait('rt' + def.id, look2)}"><div class="speech">"Mercy, mighty King! ${esc(def.name)} is beaten. What is your will?"</div></div>
      <div class="actions" style="flex-direction:column"><button class="btn red big" id="kill">🗡️ Conquer — take ${esc(def.name)}, its land and its people</button>
      <button class="btn gold big" id="spare">🤝 Spare ${esc(def.short)} — carry a great treasure home</button></div>`);
    const lootLine = (l) => `🪙${l.gold} 🍞${l.food} 🪵${l.wood} 🪨${l.stone} ⚙️${l.iron}`;
    f.p.querySelector('#kill').onclick = () => {
      f.close(); audio.fanfare();
      const r = game.conquerTown(def.id);
      const extra = r.left ? '' : '<p style="text-align:center;font-size:20px">👑 <b>You are now EMPEROR of all the lands!</b> 👑</p>';
      const g = dialog(`<h2 class="big-title">👑 ${esc(def.name)} is yours!</h2><p style="text-align:center">Its people now serve you and send tribute every minute.</p><p style="text-align:center">Treasure: ${lootLine(r.loot)}</p>${r.fams ? `<p style="text-align:center">🧳 ${r.fams} famil${r.fams > 1 ? 'ies' : 'y'} moved to your village!</p>` : ''}${extra}<div class="actions"><button class="btn gold big" id="ok2">Glory!</button></div>`);
      g.p.querySelector('#ok2').onclick = () => { audio.click(); g.close(); refreshHUD(); };
    };
    f.p.querySelector('#spare').onclick = () => {
      f.close(); audio.coin();
      const r = game.spareTown(def.id);
      const g = dialog(`<h2 class="big-title">🤝 Mercy shown</h2><p style="text-align:center">${esc(def.short)} keeps the throne, but you carry home a great treasure. You may raid ${esc(def.name)} again later.</p><p style="text-align:center">Treasure: ${lootLine(r.loot)}</p><div class="actions"><button class="btn gold big" id="ok2">Splendid</button></div>`);
      g.p.querySelector('#ok2').onclick = () => { audio.click(); g.close(); refreshHUD(); };
    };
  };
}

// ------------------------------------------------------------------ edit village bar
export function updateEditBar(edit) {
  const bar = $('#editbar');
  if (!edit) { bar.classList.add('hidden'); $('#sideR').classList.remove('hidden'); $('#sideL').classList.remove('hidden'); return; }
  $('#sideR').classList.add('hidden'); $('#sideL').classList.add('hidden');
  bar.classList.remove('hidden');
  const tip = { move: 'Drag any building or tree to move it.', road: 'Slide your finger to draw a road (1 🪨 stone per square).', erase: 'Slide your finger over roads to rub them out.' }[edit.tool];
  bar.innerHTML = `<div class="etools">
    <button class="btn ${edit.tool === 'move' ? 'gold' : ''}" data-t="move">✋ Move</button>
    <button class="btn ${edit.tool === 'road' ? 'gold' : ''}" data-t="road">🛤️ Road</button>
    <button class="btn ${edit.tool === 'erase' ? 'gold' : ''}" data-t="erase">🧽 Erase</button>
    <button class="btn blue" data-t="done">✔ Done</button></div>
    <div class="muted">${tip} Two fingers move the map.</div>`;
  for (const b of bar.querySelectorAll('[data-t]')) b.onclick = () => {
    audio.click();
    if (b.dataset.t === 'done') game.village.endEdit(); else game.village.setTool(b.dataset.t);
  };
}
