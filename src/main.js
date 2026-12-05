// Kingdom of Glory — main game controller: loop, scenes, saving, timers.
import { G, log } from './core/state.js';
import { BUILDINGS, DAY_MS } from './core/config.js';
import { Input } from './core/input.js';
import { audio } from './core/audio.js';
import { newGame, loadGame, saveGame, hasSave, deleteSave, catchUpDays, restoreFromBackup } from './core/save.js';
import { VillageScene } from './village/village.js';
import { RaidScene } from './raid/raid.js';
import { TOWNS, ensureTowns, townState, lootFill, lootPool } from './raid/towns.js';
import { BattleScene } from './battle/battle.js';
import { computeRates, economyTick, happinessTick, lifeTick, festivalActive, fixWorkplaces } from './village/life.js';
import { syncActors } from './village/villagers.js';
import { maybeNewRequest } from './village/requests.js';
import { applyBattle, unlockCommanders } from './world/worldsim.js';
import { HOME_POS, UNIT_ORDER, RES } from './core/config.js';
import { addImmigrantFamilies } from './village/life.js';
import { rebuildOcc, N, T, tileAt, occ, treeAt, canPlace } from './village/map.js';
import { treeTick, chopTree, canChop } from './village/trees.js';
import { dragonParty } from './world/worldsim.js';
import { initUI, refreshHUD, showTitle, welcomeDialog, awayDialog, battleResult, newDayDialog, closePanels, raidResult } from './ui/ui.js';
import { fmt, rand, pick } from './core/util.js';

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d');
    this.input = new Input(this.canvas);
    this.playing = false;
    this.sceneName = 'village';
    this.acc = 0;
    this.lifeAcc = 0;
    this.saveAcc = 0;
    this.last = performance.now();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 300));
    const persist = () => { if (this.playing) saveGame(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); else this.onResume(); });
    window.addEventListener('pagehide', persist);
    window.addEventListener('beforeunload', persist);
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = window.innerWidth; this.H = window.innerHeight;
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    if (this.raid) this.raid.fitZoom();
  }

  async boot() {
    if (!hasSave()) await restoreFromBackup();
    const had = hasSave();
    if (!(had && loadGame())) newGame();
    this.setupScenes();
    initUI(this);
    G.hooks.hud(false);
    document.getElementById('loading')?.remove();
    requestAnimationFrame((t) => this.loop(t));
    showTitle(had, (isNew) => this.start(isNew));
  }

  setupScenes() {
    G.rt.battlePending = null;
    this.village = new VillageScene(this);
    this.village.init();
    // the world map is gone: every commander waits at the castle, ready to raid
    ensureTowns();
    for (const c of G.s.commanders) { c.x = HOME_POS.x; c.y = HOME_POS.y; c.path = []; c.waitAt = null; }
    if (G.s.world) { G.s.world.enemies = []; G.s.world.camps = []; }
    if (G.s.world && G.s.world.kingdoms) for (const k of G.s.world.kingdoms) if (k.annexed && G.s.towns[k.id]) { G.s.towns[k.id].conquered = true; G.s.towns[k.id].stars = 3; }
    unlockCommanders();
    this.battle = null;
    this.raid = null;
    this.scene = this.village;
    this.sceneName = 'village';
    this.input.scene = null; // no input until the game starts
    computeRates();
    happinessTick(60);
  }

  start(isNew) {
    if (isNew && G.s.created < Date.now() - 5000) {
      deleteSave();
      newGame();
      this.setupScenes();
    }
    audio.setMuted(!!G.s.settings.muted);
    audio.setMode('village');
    this.input.scene = this.village;
    this.playing = true;
    G.hooks.hud(true);
    if (isNew || !G.s.seenHelp) {
      G.s.seenHelp = true;
      welcomeDialog();
    } else {
      this.catchUp(true);
    }
    saveGame();
    refreshHUD();
  }

  // Offline progress: production (up to 4 hours), days, and real-time life events.
  catchUp(showDialog) {
    const elapsed = Date.now() - (G.s.lastSaved || Date.now());
    if (elapsed < 60 * 1000) return;
    const lines = [];
    const days = catchUpDays();
    computeRates();
    const before = { ...G.s.res };
    economyTick(Math.min(elapsed, 4 * 3600 * 1000) / 1000);
    treeTick(Math.min(elapsed, 6 * 3600 * 1000) / 1000);
    const events = lifeTick(elapsed, true);
    syncActors();
    const mins = Math.round(elapsed / 60000);
    lines.push(`⏳ You were away for ${mins >= 120 ? Math.round(mins / 60) + ' hours' : mins + ' minutes'}${days ? ` (${days} day${days > 1 ? 's' : ''} passed)` : ''}.`);
    const gained = ['gold', 'food', 'wood', 'stone', 'iron'].map((k) => [k, Math.round(G.s.res[k] - before[k])]).filter(([, v]) => v > 0);
    if (gained.length) lines.push(`💰 Your people worked hard: ${gained.map(([k, v]) => `+${fmt(v)} ${k}`).join(', ')}.`);
    for (const [icon, text] of events.slice(0, 8)) lines.push(`${icon} ${text}`);
    if (showDialog) awayDialog(lines);
  }
  onResume() {
    if (!this.playing) return;
    const gap = Date.now() - (G.s.lastSaved || Date.now());
    if (gap > 5 * 60 * 1000) this.catchUp(true);
  }

  loop(ts) {
    const dt = Math.min(0.1, (ts - this.last) / 1000);
    this.last = ts;
    try {
      if (this.playing) {
        this.acc += dt;
        if (this.acc >= 1) { this.tickSecond(this.acc); this.acc = 0; }
      } else if (this.scene === this.village) {
        // title screen: gentle camera drift
        this.village.cam.x += Math.sin(ts / 4000) * 0.3;
      }
      if (this.kv) {
        // King View: the village keeps living while the 3D view draws it
        this.village.update(dt);
        this.kv.update(dt);
        this.kv.render();
      } else {
        this.scene.update(dt);
        this.scene.render(this.ctx);
      }
    } catch (e) {
      console.error(e);
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  tickSecond(dt) {
    // the day ends while you are away from the village: roll it over quietly
    if (this.sceneName !== 'village' && Date.now() - G.s.day.start >= DAY_MS) {
      G.s.day.num++; G.s.day.start = Date.now();
      newDayDialog(`Day ${G.s.day.num} began.`);
    }
    computeRates();
    economyTick(dt);
    happinessTick(dt);
    treeTick(dt);
    this.lifeAcc += dt;
    if (this.lifeAcc >= 15) { lifeTick(this.lifeAcc * 1000); this.lifeAcc = 0; syncActors(); }
    if (this.sceneName === 'village' && !this.village.night) maybeNewRequest();
    this.saveAcc += dt;
    if (this.saveAcc >= 15) { this.saveAcc = 0; saveGame(); }
    if (this.sceneName === 'village' && !this.village.night) audio.setMode(festivalActive() ? 'festival' : 'village');
    if (this.sceneName === 'village' && Math.random() < 0.04) audio.birds();
    refreshHUD();
  }

  // ------------------------------------------------------------ scenes
  switchScene(name) {
    if (name === this.sceneName) return;
    closePanels();
    if (this.village.placing) this.village.cancelPlace();
    this.sceneName = 'village';
    this.scene = this.village;
    this.input.reset();
    this.input.scene = this.scene;
    audio.setMode('village');
    refreshHUD();
  }

  sleep() {
    if (this.sceneName !== 'village') this.switchScene('village');
    this.village.startNight(false);
  }
  newDay() {
    G.s.day.num++;
    G.s.day.start = Date.now();
    audio.setMode('village');
    computeRates();
    newDayDialog(`Day ${G.s.day.num} began.`);
    lifeTick(60 * 1000);
    syncActors();
    saveGame();
  }

  // ------------------------------------------------------------ battles
  startBattle(ev) {
    closePanels();
    this.prevScene = this.sceneName === 'battle' ? 'world' : this.sceneName;
    this.battle = new BattleScene(this, ev);
    this.battle.mountControls(document.getElementById('layer'));
    G.hooks.hud(false);
    document.getElementById('worldUI').classList.add('hidden');
    this.sceneName = 'battle';
    this.scene = this.battle;
    this.input.reset();
    this.input.scene = this.battle;
    audio.setMode('battle');
  }
  endBattle(ev, outcome) {
    setTimeout(() => {
      if (this.battle) this.battle.unmount();
      this.battle = null;
      this.sceneName = 'battle';
      G.hooks.hud(true);
      this.switchScene('village');
      if (ev.kind === 'dragon') this.village.focusVolcano();
      this.finishBattle(ev, outcome);
    }, 1400);
  }
  finishBattle(ev, out) {
    const res = applyBattle(ev, out);
    battleResult(res, ev);
    computeRates();
    refreshHUD();
    saveGame();
  }

  // ------------------------------------------------------------ dragons & trees
  // The King and every commander at the castle march to Mount Emberfang.
  startDragonQuest() {
    if (G.rt.battlePending || (G.s.dragons && G.s.dragons.slain)) return false;
    if (this.sceneName !== 'village') this.switchScene('village');
    const ev = { kind: 'dragon', mine: dragonParty().map((c) => c.id), enemy: { dragon: 3 }, x: 0, y: 0 };
    G.rt.battlePending = ev;   // pauses the world map while we are away
    this.village.startMarch(ev);
    return true;
  }
  chop(tree) {
    if (!canChop(tree)) return 0;
    this.village.fellTree(tree);
    const wood = chopTree(tree);
    audio.chop();
    const gx = tree.x + 0.5, gy = tree.y + 0.5;
    this.village.floatText((gx - gy) * 32, (gx + gy) * 16 - 50, `+${wood} 🪵`);
    refreshHUD();
    return wood;
  }

  // ------------------------------------------------------------ helpers for UI / requests
  peopleChanged() { syncActors(); refreshHUD(); }
  plantTrees(n) {
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < n; tries++) {
      const x = Math.floor(rand(2, N - 2)), y = Math.floor(rand(2, N - 2));
      if (tileAt(x, y) !== T.GRASS || occ[y * N + x] || treeAt[y * N + x]) continue;
      G.s.trees.push({ x, y, k: pick(['oak', 'birch', 'pine', 'apple']), ox: 0, oy: 0, s: 0.9, g: 0.2 });
      placed++;
    }
    rebuildOcc();
  }
  autoBuild(type) {
    const homes = G.s.buildings.filter((b) => b.type === 'cottage');
    const c = homes.length ? homes[Math.floor(Math.random() * homes.length)] : { x: 18, y: 18 };
    for (let r = 2; r < 12; r++) {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const x = c.x + dx, y = c.y + dy;
        if (!canPlace(type, x, y) && !treeAt[y * N + x]) {
          const b = { id: G.s.nextId++, type, x, y, level: 1 };
          G.s.buildings.push(b);
          G.rt.bById.set(b.id, b);
          rebuildOcc();
          log(`A new ${BUILDINGS[type].name} was built.`, BUILDINGS[type].icon);
          return true;
        }
      }
    }
    return false;
  }
  resetGame() {
    deleteSave();
    newGame();
    this.setupScenes();
    this.input.scene = this.village;
    G.s.seenHelp = true;
    audio.setMode('village');
    welcomeDialog();
    saveGame();
    refreshHUD();
  }

  // ------------------------------------------------------------ King View (3D)
  async enterKingView() {
    if (this.kv || this.village.night || this.village.march) return;
    closePanels();
    if (this.village.placing) this.village.cancelPlace();
    if (this.village.edit) this.village.endEdit();
    G.hooks.hud(false);
    const wait = document.createElement('div');
    wait.className = 'loading'; wait.innerHTML = '<div class="castle-ic">👑</div><div>Entering King View…</div>';
    document.body.appendChild(wait);
    try {
      const { KingView } = await import('./kingview/kingview.js');
      this.kv = new KingView(this);
      this.kv.update(0.016);
      this.input.scene = null;
      this.canvas.style.visibility = 'hidden';
    } catch (e) {
      console.error(e);
      G.hooks.hud(true);
      G.hooks.toast('King View could not start on this device.', '⚠️');
    }
    wait.remove();
  }
  exitKingView() {
    if (!this.kv) return;
    this.kv.dispose();
    this.kv = null;
    this.canvas.style.visibility = '';
    this.input.reset();
    this.input.scene = this.village;
    G.hooks.hud(true);
    refreshHUD();
  }

  // ------------------------------------------------------------ raids on enemy towns
  startRaid(townId) {
    closePanels();
    if (this.village.placing) this.village.cancelPlace();
    if (this.village.edit) this.village.endEdit();
    this.raid = new RaidScene(this, townId);
    this.raid.mountControls(document.getElementById('layer'));
    G.hooks.hud(false);
    this.sceneName = 'battle';
    this.scene = this.raid;
    this.input.reset();
    this.input.scene = this.raid;
    audio.setMode('battle');
  }
  endRaid(out) {
    if (this.raid) this.raid.unmount();
    this.raid = null;
    this.sceneName = 'raid';
    G.hooks.hud(true);
    this.switchScene('village');
    const def = TOWNS.find((t) => t.id === out.townId);
    const st = townState(def.id);
    const lines = [];
    // fallen soldiers leave their commanders' companies
    let lost = 0;
    for (const u of UNIT_ORDER) {
      let n = out.dead[u] || 0;
      lost += n;
      const holders = G.s.commanders.filter((c) => c.unlocked && c.troops[u] > 0);
      const total = holders.reduce((a, c) => a + c.troops[u], 0);
      for (const c of holders) { if (n <= 0) break; const take = Math.min(c.troops[u], Math.ceil((out.dead[u] || 0) * c.troops[u] / Math.max(1, total))); c.troops[u] -= Math.min(take, n); n -= Math.min(take, n); }
    }
    for (const k in out.loot) G.s.res[k] += out.loot[k];
    const lootTxt = RES.filter((k) => out.loot[k]).map((k) => `${out.loot[k]} ${k}`).join(', ');
    if (out.deployedAny) {
      lines.push(`You destroyed ${out.pct}% of ${def.name}.`);
      lines.push(lootTxt ? `Loot carried home: ${lootTxt}.` : 'No loot this time.');
      lines.push(lost ? `${lost} brave soldiers fell. (Commanders never die.)` : 'Not a single soldier was lost!');
    } else lines.push('You called off the attack before sending anyone in.');
    if (out.kingFell) {
      const loss = {};
      for (const k of RES) { loss[k] = Math.floor(G.s.res[k] * 0.1); G.s.res[k] -= loss[k]; }
      lines.push(`The King was carried from the field! We lost 10% of our wealth (${loss.gold} gold, ${loss.food} food...).`);
    }
    if (out.deployedAny) {
      const fill = lootFill(def.id);
      st.lootFill = Math.max(0, fill * (1 - out.pct / 100));
      st.lastRaid = Date.now();
      if (out.stars > st.stars) st.stars = out.stars;
      if (out.stars > 0) { st.wins++; G.s.stats.battlesWon = (G.s.stats.battlesWon || 0) + 1; } else G.s.stats.battlesLost = (G.s.stats.battlesLost || 0) + 1;
      log(`Raided ${def.name}: ${'⭐'.repeat(out.stars) || 'no stars'}, ${out.pct}% destroyed.`, '⚔️');
    }
    const fate = out.stars === 3 && !st.conquered;
    raidResult(def, out, lines, fate);
    computeRates();
    refreshHUD();
    saveGame();
  }
  conquerTown(id) {
    const def = TOWNS.find((t) => t.id === id);
    const st = townState(id);
    st.conquered = true;
    const pool = lootPool(def);
    const loot = {};
    for (const k in pool) { loot[k] = Math.round(pool[k] * 0.8); G.s.res[k] += loot[k]; }
    const fams = addImmigrantFamilies(2, `came from conquered ${def.name} to live under your rule.`);
    log(`${def.ruler} has fallen. ${def.name} and all its people now belong to your kingdom!`, '👑');
    for (const p of G.s.people) p.mood += 8;
    saveGame();
    return { loot, fams, left: TOWNS.filter((t) => !townState(t.id).conquered).length };
  }
  spareTown(id) {
    const def = TOWNS.find((t) => t.id === id);
    const st = townState(id);
    st.spared++;
    const pool = lootPool(def);
    const loot = {};
    for (const k in pool) { loot[k] = Math.round(pool[k] * 0.6); G.s.res[k] += loot[k]; }
    log(`You spared ${def.ruler} and carried home his treasure.`, '💰');
    for (const p of G.s.people) p.mood += 5;
    saveGame();
    return { loot };
  }
}

const game = new Game();
window.__game = game; // handy for debugging
game.boot();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {}));
  // A new version was installed: save and reload so the update shows at once (never in the middle of a battle).
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    const go = () => {
      if (game.sceneName === 'battle' || game.raid || game.kv || (game.village && game.village.march)) return setTimeout(go, 2000);
      reloading = true;
      if (game.playing) saveGame();
      location.reload();
    };
    go();
  });
}
export { DAY_MS, fixWorkplaces };
