// The village scene: draws everything, handles taps, building placement, day/night and the night sequence.
import { G, pay, canAfford, costAfterDiscount, toast, log, gain, newId } from '../core/state.js';
import { BUILDINGS, DAY_MS, MAP_N } from '../core/config.js';
import { Camera } from '../core/input.js';
import { N, T, tileAt, setTile, heightAt, rebuildOcc, canPlace, occ, treeAt, riverCenter, saveTiles, nearWater } from './map.js';
import { TERRAIN, renderTerrain, WATER_LEVEL } from './terrain.js';
import { buildingSprite, anchors, windmillBlades, waterWheel } from '../art/buildings.js';
import { treeSprite, drawAnimal, drawBoat, drawCloud, drawBird } from '../art/nature.js';
import { drawSprite, flag, circle, ellipse, line, poly } from '../art/draw.js';
import { drawPerson } from '../art/people.js';
import { actors, syncActors, updateActors, actorScreenPos, sendEveryoneHome, hideEveryone, placeInstantly } from './villagers.js';
import { look, stageOf, fixWorkplaces, festivalActive } from './life.js';
import { clamp, rand, pick, lerp, easeInOut, mulberry32, iso } from '../core/util.js';
import { audio } from '../core/audio.js';

const BODY = { castle: 120, windmill: 95, chapel: 80, watchtower: 85, tavern: 60, cottage: 50, barracks: 45, farm: 10, market: 22, garden: 6, well: 30, statue: 40 };
const GROUND_LAYER = new Set(['farm', 'market', 'garden', 'archery']);

export class VillageScene {
  constructor(game) {
    this.game = game;
    this.cam = new Camera(0, 0, 0.9);
    this.cam.min = 0.32; this.cam.max = 2.2;
    this.t = 0;
    this.particles = [];
    this.animals = [];
    this.birds = [];
    this.clouds = [];
    this.stars = [];
    this.selected = null;    // {kind:'b'|'p', id}
    this.placing = null;     // {type, x, y, moveId}
    this.night = null;
    this.terrainDirty = false;
    const r = mulberry32(9);
    for (let i = 0; i < 9; i++) this.clouds.push({ x: rand(-1800, 1800), y: rand(-300, 1600), s: rand(0.8, 1.8), v: rand(6, 14) });
    for (let i = 0; i < 160; i++) this.stars.push([r(), r() * 0.75, r() * 1.5 + 0.4, r() * 6]);
  }

  init() {
    G.rt.bById = new Map(G.s.buildings.map((b) => [b.id, b]));
    rebuildOcc();
    renderTerrain();
    fixWorkplaces();
    syncActors();
    placeInstantly(this.dayT());
    this.makeAnimals();
    const c = iso(17, 17);
    this.cam.x = c[0]; this.cam.y = c[1];
    this.cam.zoom = 0.85;
    this.cam.bounds = { x0: -N * 32, x1: N * 32, y0: -50, y1: N * 32 + 40 };
  }

  dayT() { return clamp((Date.now() - G.s.day.start) / DAY_MS, 0, 1); }

  makeAnimals() {
    this.animals = [];
    for (const b of G.s.buildings) {
      if (b.type === 'farm') {
        const kinds = ['cow', 'sheep', 'sheep', 'pig', 'chicken', 'chicken', 'chicken'];
        for (const k of kinds) this.animals.push({ k, b: b.id, x: b.x + rand(2.25, 2.85), y: b.y + rand(1.6, 2.85), tx: 0, ty: 0, timer: rand(0, 4), face: 1, box: [b.x + 2.2, b.y + 1.55, b.x + 2.9, b.y + 2.9] });
      }
    }
    for (const a of this.animals) { a.tx = a.x; a.ty = a.y; }
  }

  // ------------------------------------------------------------ input
  screenToGrid(sx, sy) {
    const { W, H } = this.game;
    const [wx, wy] = this.cam.toWorld(sx, sy, W, H);
    let gx = (wx / 32 + wy / 16) / 2, gy = (wy / 16 - wx / 32) / 2;
    for (let i = 0; i < 4; i++) {
      const h = heightAt(clamp(gx, 0, N), clamp(gy, 0, N));
      gx = (wx / 32 + (wy + h) / 16) / 2; gy = ((wy + h) / 16 - wx / 32) / 2;
    }
    return [gx, gy];
  }
  onPan(dx, dy) { if (!this.night) this.cam.pan(dx, dy); }
  onPinch(f, cx, cy) { if (!this.night) this.cam.zoomAt(f, cx, cy, this.game.W, this.game.H); }
  onTap(sx, sy) {
    if (this.night) return;
    if (this.placing) {
      const [gx, gy] = this.screenToGrid(sx, sy);
      const [w, h] = BUILDINGS[this.placing.type].size;
      this.placing.x = Math.floor(gx - w / 2 + 0.5);
      this.placing.y = Math.floor(gy - h / 2 + 0.5);
      if (BUILDINGS[this.placing.type].path || BUILDINGS[this.placing.type].tree) this.placeNow();
      this.updatePlacingUI();
      return;
    }
    const hit = this.hitTest(sx, sy);
    if (hit) {
      audio.click();
      this.selected = hit;
      if (hit.kind === 'p') G.hooks.openPerson(hit.id);
      else G.hooks.openBuilding(hit.id);
    } else {
      this.selected = null;
      G.hooks.closePanels && G.hooks.closePanels();
    }
  }
  hitTest(sx, sy) {
    const { W, H } = this.game;
    const [wx, wy] = this.cam.toWorld(sx, sy, W, H);
    // people first
    let best = null, bd = 18 / Math.min(1, this.cam.zoom);
    for (const a of actors.values()) {
      if (!a.visible) continue;
      const [px, py] = actorScreenPos(a);
      const d = Math.hypot(wx - px, wy - (py - 10));
      if (d < bd) { bd = d; best = a; }
    }
    if (best) return { kind: 'p', id: best.pid };
    // buildings by silhouette, front-most first
    const list = [...G.s.buildings].sort((a, b) => (b.x + b.y + BUILDINGS[b.type].size[0]) - (a.x + a.y + BUILDINGS[a.type].size[0]));
    for (const b of list) {
      const [w, h] = BUILDINGS[b.type].size;
      const hb = this.baseH(b);
      const bh = BODY[b.type] || 38;
      const T0 = iso(b.x, b.y), R = iso(b.x + w, b.y), B = iso(b.x + w, b.y + h), L = iso(b.x, b.y + h);
      const pts = [[L[0], L[1] - hb - bh], [T0[0], T0[1] - hb - bh], [R[0], R[1] - hb - bh], [R[0], R[1] - hb], [B[0], B[1] - hb], [L[0], L[1] - hb]];
      if (pointInPoly(wx, wy, pts)) return { kind: 'b', id: b.id };
    }
    return null;
  }

  // ------------------------------------------------------------ placement
  startPlacing(type, moveId = 0) {
    const [gx, gy] = this.screenToGrid(this.game.W / 2, this.game.H / 2);
    const [w, h] = BUILDINGS[type].size;
    this.placing = { type, x: Math.floor(gx - w / 2), y: Math.floor(gy - h / 2), moveId };
    // find a nearby valid spot
    if (!BUILDINGS[type].path && !BUILDINGS[type].tree) {
      let found = false;
      for (let r = 0; r < 14 && !found; r++) {
        for (let dy = -r; dy <= r && !found; dy++) for (let dx = -r; dx <= r && !found; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!canPlace(type, this.placing.x + dx, this.placing.y + dy, moveId)) { this.placing.x += dx; this.placing.y += dy; found = true; }
        }
      }
    }
    this.selected = null;
    this.updatePlacingUI();
  }
  placingReason() {
    const p = this.placing;
    if (!p) return '';
    const def = BUILDINGS[p.type];
    if (def.tree) {
      const t = tileAt(p.x, p.y);
      if (t !== T.GRASS && t !== T.SAND) return 'Trees need grass';
      if (occ[p.y * N + p.x] || treeAt[p.y * N + p.x]) return 'Something is already here';
      return '';
    }
    return canPlace(p.type, p.x, p.y, p.moveId);
  }
  updatePlacingUI() { G.hooks.placing && G.hooks.placing(this.placing, this.placingReason()); }
  cancelPlace() { this.placing = null; this.updatePlacingUI(); }
  placeNow() {
    const p = this.placing;
    if (!p) return false;
    const reason = this.placingReason();
    if (reason) { toast(reason, '⚠️'); audio.error(); return false; }
    const def = BUILDINGS[p.type];
    if (p.moveId) {
      const b = G.rt.bById.get(p.moveId);
      b.x = p.x; b.y = p.y;
      if (b.type === 'fishery' || b.type === 'watermill') b.dir = waterDir(b);
      this.clearTreesUnder(b);
      rebuildOcc();
      fixWorkplaces();
      this.makeAnimals();
      this.placing = null;
      audio.build();
      toast(`${def.name} moved.`, '🔨');
      this.updatePlacingUI();
      return true;
    }
    const cost = costAfterDiscount(def.cost);
    if (!canAfford(cost)) { toast('Not enough resources, my King.', '💰'); audio.error(); return false; }
    pay(cost);
    audio.build();
    if (def.path) {
      setTile(p.x, p.y, T.PATH);
      saveTiles();
      const ti = treeAt[p.y * N + p.x];
      if (ti) { G.s.trees.splice(ti - 1, 1); }
      rebuildOcc();
      this.terrainDirty = true;
      this.puff(p.x + 0.5, p.y + 0.5, 4);
      this.updatePlacingUI();
      return true;
    }
    if (def.tree) {
      G.s.trees.push({ x: p.x, y: p.y, k: pick(['oak', 'oak', 'birch', 'pine', 'apple']), ox: 0, oy: 0, s: 0.95 });
      rebuildOcc();
      this.puff(p.x + 0.5, p.y + 0.5, 4);
      this.updatePlacingUI();
      return true;
    }
    const b = { id: newId(), type: p.type, x: p.x, y: p.y, level: 1 };
    if (b.type === 'fishery' || b.type === 'watermill') b.dir = waterDir(b);
    G.s.buildings.push(b);
    G.rt.bById.set(b.id, b);
    this.clearTreesUnder(b);
    rebuildOcc();
    fixWorkplaces();
    if (b.type === 'farm') this.makeAnimals();
    const [w, h] = def.size;
    this.puff(b.x + w / 2, b.y + h / 2, 14);
    log(`Built a new ${def.name}.`, def.icon);
    toast(`${def.name} built!`, def.icon);
    G.s.stats.built = (G.s.stats.built || 0) + 1;
    this.placing = null;
    this.selected = { kind: 'b', id: b.id };
    this.updatePlacingUI();
    G.hooks.peopleChanged && G.hooks.peopleChanged();
    return true;
  }
  clearTreesUnder(b) {
    const [w, h] = BUILDINGS[b.type].size;
    const before = G.s.trees.length;
    G.s.trees = G.s.trees.filter((t) => !(t.x >= b.x && t.x < b.x + w && t.y >= b.y && t.y < b.y + h));
    const cut = before - G.s.trees.length;
    if (cut) gain({ wood: cut * 10 });
  }

  baseH(b) {
    const [w, h] = BUILDINGS[b.type].size;
    return heightAt(b.x + w / 2, b.y + h / 2);
  }

  puff(gx, gy, n) {
    const h = heightAt(gx, gy);
    for (let i = 0; i < n; i++) {
      const [x, y] = iso(gx + rand(-0.6, 0.6), gy + rand(-0.6, 0.6));
      this.particles.push({ x, y: y - h, vx: rand(-15, 15), vy: rand(-30, -10), life: rand(0.6, 1.2), max: 1.2, r: rand(4, 9), c: 'dust' });
    }
  }

  // ------------------------------------------------------------ update
  update(dt) {
    this.t += dt;
    const dayT = this.dayT();
    G.rt.festival = festivalActive();
    if (this.terrainDirty) { this.terrainDirty = false; renderTerrain(); }
    if (!this.night) {
      updateActors(dt, dayT, this.t);
      if (dayT >= 1) this.startNight(true);
    } else this.updateNight(dt);
    // animals
    for (const a of this.animals) {
      a.timer -= dt;
      if (a.timer <= 0) {
        a.timer = rand(2, 6);
        const [x0, y0, x1, y1] = a.box;
        a.tx = rand(x0, x1); a.ty = rand(y0, y1);
      }
      const dx = a.tx - a.x, dy = a.ty - a.y, d = Math.hypot(dx, dy);
      if (d > 0.02) {
        const sp = (a.k === 'chicken' ? 0.5 : 0.18) * dt;
        a.x += dx / d * Math.min(sp, d); a.y += dy / d * Math.min(sp, d);
        a.face = dx - dy > 0 ? 1 : -1;
        a.moving = true;
      } else a.moving = false;
    }
    // particles
    for (const p of this.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.c === 'spark') p.vy += 160 * dt;
      if (p.c === 'smoke') { p.r += dt * 4; p.vx += dt * 3; }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 260) this.particles.splice(0, this.particles.length - 260);
    // chimney smoke & forge sparks
    if (!this.night || this.night.t < 2) {
      for (const b of G.s.buildings) {
        const an = anchors(b);
        if (an.smoke && Math.random() < dt * (b.type === 'cottage' ? 0.5 : 1.4)) {
          const p = this.anchorWorld(b, an.smoke);
          this.particles.push({ x: p[0], y: p[1], vx: rand(2, 8), vy: rand(-16, -10), life: rand(2.5, 4), max: 4, r: rand(2.5, 4), c: 'smoke' });
        }
        if (an.sparks && dayT < 0.85 && Math.random() < dt * 3) {
          const p = this.anchorWorld(b, an.sparks);
          for (let i = 0; i < 5; i++) this.particles.push({ x: p[0], y: p[1], vx: rand(-40, 40), vy: rand(-70, -30), life: rand(0.3, 0.7), max: 0.7, r: 1.2, c: 'spark' });
        }
      }
    }
    // festival fireworks-like lanterns
    if (G.rt.festival && Math.random() < dt * 2) {
      const m = G.s.buildings.find((b) => b.type === 'market');
      if (m) {
        const [x, y] = iso(m.x + 2, m.y + 2);
        this.particles.push({ x: x + rand(-40, 40), y: y - 10, vx: rand(-5, 5), vy: rand(-26, -14), life: 4, max: 4, r: 2.4, c: 'lantern' });
      }
    }
    // birds
    if (!this.night && dayT < 0.9 && Math.random() < dt * 0.05 && this.birds.length < 2) {
      const y = rand(-100, N * 32);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const flock = [];
      for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) flock.push([-i * 14, (i % 2 ? 1 : -1) * i * 7]);
      this.birds.push({ x: dir > 0 ? -N * 32 - 100 : N * 32 + 100, y, v: 60 * dir, flock, t: 0 });
      audio.birds();
    }
    for (const b of this.birds) { b.x += b.v * dt; b.t += dt; }
    this.birds = this.birds.filter((b) => Math.abs(b.x) < N * 32 + 200);
    for (const c of this.clouds) { c.x += c.v * dt; if (c.x > 2200) c.x = -2200; }
  }

  anchorWorld(b, a) {
    const [x, y] = iso(b.x + a[0], b.y + a[1]);
    return [x, y - this.baseH(b) - a[2]];
  }

  // ------------------------------------------------------------ night sequence
  startNight(auto = false) {
    if (this.night) return;
    this.placing = null; this.updatePlacingUI();
    G.hooks.closePanels && G.hooks.closePanels();
    G.hooks.hud && G.hooks.hud(false);
    const houses = G.s.buildings.filter((b) => ['cottage', 'tavern', 'castle', 'chapel', 'watermill', 'bakery', 'forge', 'barracks', 'lumber', 'fishery'].includes(b.type));
    const lights = houses.map((b) => ({ b, off: rand(1.4, 3.3) }));
    this.night = { t: 0, lights, cam0: { x: this.cam.x, y: this.cam.y, z: this.cam.zoom }, auto };
    sendEveryoneHome();
    audio.nightfall();
    audio.setMode('night');
  }
  updateNight(dt) {
    const n = this.night;
    n.t += dt;
    // pull the camera back to see the whole village
    const target = iso(N / 2, N / 2);
    const fit = Math.min(this.game.W / (N * 64 + 120), this.game.H / (N * 32 + 220));
    const k = easeInOut(clamp(n.t / 1.2, 0, 1)) * (1 - easeInOut(clamp((n.t - 4.4) / 0.6, 0, 1)));
    this.cam.x = lerp(n.cam0.x, target[0], k);
    this.cam.y = lerp(n.cam0.y, target[1] + 10, k);
    this.cam.zoom = lerp(n.cam0.z, fit, k);
    updateActors(dt, 0.97, this.t);
    if (n.t > 2.7 && !n.hidden) { n.hidden = true; hideEveryone(); }
    if (n.t > 3.6 && !n.dawn) { n.dawn = true; audio.rooster(); }
    if (n.t >= 5) {
      this.night = null;
      this.cam.x = n.cam0.x; this.cam.y = n.cam0.y; this.cam.zoom = n.cam0.z;
      this.game.newDay();
      G.hooks.hud && G.hooks.hud(true);
    }
  }
  // darkness 0..1 during the night sequence
  nightDark() {
    const n = this.night;
    if (!n) return 0;
    const t = n.t;
    if (t < 1.0) return t / 1.0 * 0.78;
    if (t < 3.6) return 0.78;
    if (t < 4.6) return 0.78 * (1 - (t - 3.6));
    return 0;
  }

  // ------------------------------------------------------------ render
  render(ctx) {
    const { W, H, dpr } = this.game;
    const dayT = this.dayT();
    const dark = this.nightDark();
    // sky
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    const n = this.night;
    if (n && n.t > 3.4) {
      const k = clamp((n.t - 3.4) / 1.2, 0, 1);
      sky.addColorStop(0, `rgb(${lerp(20, 255, k)},${lerp(30, 170, k)},${lerp(70, 150, k)})`);
      sky.addColorStop(1, `rgb(${lerp(40, 255, k)},${lerp(50, 225, k)},${lerp(100, 180, k)})`);
    } else if (dark > 0.3) {
      sky.addColorStop(0, '#0b1030'); sky.addColorStop(1, '#27305e');
    } else {
      const eve = clamp((dayT - 0.78) / 0.2, 0, 1);
      sky.addColorStop(0, eve > 0 ? `rgb(${lerp(110, 250, eve)},${lerp(185, 150, eve)},${lerp(235, 120, eve)})` : '#6ec0f0');
      sky.addColorStop(1, eve > 0 ? `rgb(${lerp(200, 255, eve)},${lerp(235, 205, eve)},${lerp(250, 160, eve)})` : '#cdeefe');
    }
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
    if (dark > 0.3) {
      for (const [x, y, r, ph] of this.stars) {
        ctx.globalAlpha = clamp((dark - 0.3) * 2, 0, 1) * (0.6 + 0.4 * Math.sin(this.t * 2 + ph));
        circle(ctx, x * W, y * H, r, '#fff');
      }
      ctx.globalAlpha = 1;
    }
    this.cam.apply(ctx, W, H, dpr);
    const z = this.cam.zoom;
    const [vx0, vy0] = this.cam.toWorld(0, 0, W, H);
    const [vx1, vy1] = this.cam.toWorld(W, H, W, H);
    // clouds behind the island
    for (const c of this.clouds) drawCloud(ctx, c.x, c.y + 400, c.s, dark > 0.3 ? 0.15 : 0.7);
    // terrain
    {
      // draw only the visible part of the big ground image
      const S = TERRAIN.scale;
      const sx0 = Math.max(TERRAIN.x0, vx0 - 4), sy0 = Math.max(TERRAIN.y0, vy0 - 4);
      const sx1 = Math.min(TERRAIN.x0 + TERRAIN.w, vx1 + 4), sy1 = Math.min(TERRAIN.y0 + TERRAIN.h, vy1 + 4);
      if (sx1 > sx0 && sy1 > sy0) ctx.drawImage(TERRAIN.canvas, (sx0 - TERRAIN.x0) * S, (sy0 - TERRAIN.y0) * S, (sx1 - sx0) * S, (sy1 - sy0) * S, sx0, sy0, sx1 - sx0, sy1 - sy0);
    }
    this.drawWater(ctx, vx0, vy0, vx1, vy1, dark);

    const lit = dayT > 0.88 || (n && true);
    // ground layer buildings
    const inView = (x, y, m = 200) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m * 1.5;
    for (const b of G.s.buildings) {
      if (!GROUND_LAYER.has(b.type)) continue;
      const [x, y] = iso(b.x, b.y);
      if (!inView(x, y, 300)) continue;
      drawSprite(ctx, buildingSprite(b, false), x, y - this.baseH(b));
      if (b.type === 'market') this.drawMarketExtras(ctx, b);
    }
    // depth-sorted objects
    const objs = [];
    for (const b of G.s.buildings) {
      if (GROUND_LAYER.has(b.type)) continue;
      const [w, h] = BUILDINGS[b.type].size;
      const [x, y] = iso(b.x, b.y);
      if (!inView(x, y, 260)) continue;
      objs.push({ d: b.x + w / 2 + b.y + h / 2, k: 0, b, x, y });
    }
    G.s.trees.forEach((t) => {
      const gx = t.x + 0.5 + (t.ox || 0), gy = t.y + 0.5 + (t.oy || 0);
      const [x, y] = iso(gx, gy);
      if (!inView(x, y, 80)) return;
      objs.push({ d: gx + gy, k: 1, t, x, y: y - heightAt(gx, gy) });
    });
    for (const p of G.s.people) {
      const a = actors.get(p.id);
      if (!a || !a.visible) continue;
      const [x, y] = actorScreenPos(a);
      if (!inView(x, y, 40)) continue;
      objs.push({ d: a.gx + a.gy, k: 2, a, p, x, y });
    }
    for (const an of this.animals) {
      const [x, y] = iso(an.x, an.y);
      if (!inView(x, y, 30)) continue;
      objs.push({ d: an.x + an.y, k: 3, an, x, y: y - heightAt(an.x, an.y) });
    }
    for (const b of G.s.buildings) {
      if (b.type !== 'fishery') continue;
      const boat = this.boatPos(b);
      objs.push({ d: boat.gx + boat.gy, k: 4, b, boat, x: boat.x, y: boat.y });
    }
    objs.sort((a, b) => a.d - b.d);
    const sel = this.selected;
    for (const o of objs) {
      if (o.k === 0) {
        const b = o.b;
        const hb = this.baseH(b);
        if (sel && sel.kind === 'b' && sel.id === b.id) this.drawFootprint(ctx, b.x, b.y, ...BUILDINGS[b.type].size, hb, 'rgba(255,230,120,0.45)', '#ffd84a');
        drawSprite(ctx, buildingSprite(b, lit && dark < 0.9 && !(n && this.lightOff(b))), o.x, o.y - hb);
        this.drawBuildingAnim(ctx, b, hb);
      } else if (o.k === 1) {
        const t = o.t;
        drawSprite(ctx, treeSprite(t.k, (t.x * 7 + t.y) % 3), o.x, o.y, t.s || 1);
      } else if (o.k === 2) {
        const a = o.a;
        if (sel && sel.kind === 'p' && sel.id === o.p.id) ellipse(ctx, o.x, o.y, 11, 5, 'rgba(255,216,74,0.5)', '#ffd84a', 1.5);
        const act = a.mode === 'work' ? a.act : null;
        const dancing = a.mode === 'festival';
        drawPerson(ctx, o.x, o.y - (dancing ? Math.abs(Math.sin(this.t * 6 + a.phase)) * 3 : 0), look(o.p), { moving: a.mode === 'walk' || dancing, phase: dancing ? this.t * 8 + a.phase : a.phase, face: a.face, action: act, t: this.t + a.phase });
        if (G.s.request && G.s.request.pid === o.p.id) this.drawBubble(ctx, o.x, o.y - 32);
      } else if (o.k === 3) {
        drawAnimal(ctx, o.an.k, o.x, o.y, o.an.moving ? this.t : 0, o.an.face);
      } else if (o.k === 4) {
        drawBoat(ctx, o.x, o.y, this.t, o.boat.fisher, o.boat.flip);
      }
    }
    // placement ghost
    if (this.placing) this.drawGhost(ctx);
    // particles
    for (const p of this.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.c === 'smoke') circle(ctx, p.x, p.y, p.r, `rgba(235,235,235,${0.45 * a})`);
      else if (p.c === 'dust') circle(ctx, p.x, p.y, p.r, `rgba(210,180,130,${0.6 * a})`);
      else if (p.c === 'spark') circle(ctx, p.x, p.y, p.r, `rgba(255,${180 + Math.random() * 60 | 0},80,${a})`);
      else if (p.c === 'lantern') { circle(ctx, p.x, p.y, p.r * 2.4, `rgba(255,200,90,${0.25 * a})`); circle(ctx, p.x, p.y, p.r, `rgba(255,170,60,${a})`); }
    }
    // birds
    for (const b of this.birds) for (const [dx, dy] of b.flock) drawBird(ctx, b.x + dx * Math.sign(b.v), b.y + dy + Math.sin(b.t * 2 + dx) * 4, b.t + dx, '#3a3a3a', 1.2);

    // time-of-day tint
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!n) {
      let tint = null;
      if (dayT < 0.06) tint = `rgba(255,170,110,${0.18 * (1 - dayT / 0.06)})`;
      else if (dayT > 0.75 && dayT < 0.9) tint = `rgba(255,140,50,${0.14 * (dayT - 0.75) / 0.15})`;
      else if (dayT >= 0.9) tint = `rgba(50,40,120,${0.12 + 0.3 * (dayT - 0.9) / 0.1})`;
      if (tint) { ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H); }
      if (dayT >= 0.88) this.drawLights(ctx, 0.25 + (dayT - 0.88) * 2, false);
    } else {
      this.drawNightOverlay(ctx, dark);
    }
  }

  lightOff(b) {
    const n = this.night;
    if (!n) return false;
    const l = n.lights.find((x) => x.b === b);
    return l ? n.t > l.off : true;
  }

  drawLights(ctx, strength, night) {
    const { W, H } = this.game;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const b of G.s.buildings) {
      if (!['cottage', 'tavern', 'castle', 'chapel', 'bakery', 'forge', 'watermill', 'barracks', 'fishery', 'lumber'].includes(b.type)) continue;
      if (night && this.lightOff(b)) continue;
      const [w, h] = BUILDINGS[b.type].size;
      const [x, y] = iso(b.x + w * 0.75, b.y + h * 0.75);
      const [sx, sy] = this.cam.toScreen(x, y - this.baseH(b) - 14, W, H);
      const r = 40 * this.cam.zoom * (b.type === 'castle' ? 2.2 : 1);
      const g = ctx.createRadialGradient(sx, sy, 1, sx, sy, r);
      g.addColorStop(0, `rgba(255,190,90,${0.55 * strength})`); g.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = g; ctx.fillRect(sx - r, sy - r, r * 2, r * 2);
    }
    ctx.restore();
  }

  drawNightOverlay(ctx, dark) {
    const { W, H } = this.game;
    const n = this.night;
    ctx.fillStyle = `rgba(10,16,52,${dark})`;
    ctx.fillRect(0, 0, W, H);
    if (dark > 0.05) {
      this.drawLights(ctx, dark * 1.3, true);
      // moon rising
      const mk = clamp((n.t - 0.6) / 1.6, 0, 1) * (1 - clamp((n.t - 3.7) / 0.6, 0, 1));
      const mx = W * 0.8, my = lerp(H * 0.42, H * 0.14, easeInOut(clamp((n.t - 0.6) / 2.2, 0, 1)));
      if (mk > 0) {
        ctx.save();
        ctx.globalAlpha = mk;
        const g = ctx.createRadialGradient(mx, my, 10, mx, my, 120);
        g.addColorStop(0, 'rgba(230,235,255,0.5)'); g.addColorStop(1, 'rgba(230,235,255,0)');
        ctx.fillStyle = g; ctx.fillRect(mx - 120, my - 120, 240, 240);
        circle(ctx, mx, my, 30, '#f5f3e6');
        circle(ctx, mx - 9, my - 6, 6, 'rgba(200,200,190,0.5)');
        circle(ctx, mx + 8, my + 9, 4, 'rgba(200,200,190,0.5)');
        circle(ctx, mx + 10, my - 10, 3, 'rgba(200,200,190,0.4)');
        ctx.restore();
        // moonlight on the river
        this.drawMoonRiver(ctx, mk);
      }
    }
    // sunrise glow
    if (n.t > 3.5) {
      const k = clamp((n.t - 3.5) / 0.7, 0, 1) * (1 - clamp((n.t - 4.4) / 0.6, 0, 1));
      const g = ctx.createRadialGradient(W * 0.2, H * 1.0, 20, W * 0.2, H * 1.0, W * 0.9);
      g.addColorStop(0, `rgba(255,200,120,${0.6 * k})`); g.addColorStop(1, 'rgba(255,140,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // caption
    let text = '', a = 0;
    if (n.t < 3.4) { text = '🌙 The village sleeps...'; a = clamp(n.t - 0.5, 0, 1) * clamp(3.4 - n.t, 0, 1); }
    else { text = `☀️ Day ${G.s.day.num + 1} — a new morning dawns`; a = clamp((n.t - 3.7) * 2, 0, 1) * clamp(5 - n.t, 0, 1) * 2; }
    if (a > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.font = `bold ${Math.round(Math.min(W, H) * 0.05)}px Georgia, 'Times New Roman', serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(30,20,10,0.8)';
      ctx.strokeText(text, W / 2, H * 0.2);
      ctx.fillStyle = '#fff4d6'; ctx.fillText(text, W / 2, H * 0.2);
      ctx.restore();
    }
  }

  drawMoonRiver(ctx, k) {
    const { W, H } = this.game;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let gx = 0; gx < N; gx += 0.5) {
      const gy = riverCenter(gx);
      const [x, y] = iso(gx, gy);
      const [sx, sy] = this.cam.toScreen(x, y - WATER_LEVEL * -1 + 5, W, H);
      const w = (6 + Math.sin(this.t * 3 + gx) * 4) * this.cam.zoom * 2;
      ctx.fillStyle = `rgba(220,230,255,${0.22 * k * (0.6 + 0.4 * Math.sin(this.t * 4 + gx * 2))})`;
      ctx.fillRect(sx - w, sy - 1, w * 2, 2.2);
    }
    ctx.restore();
  }

  drawWater(ctx, vx0, vy0, vx1, vy1, dark) {
    ctx.save();
    for (let gx = 0; gx < N; gx += 1) {
      const c = riverCenter(gx + 0.5);
      for (let k = -1; k <= 1; k++) {
        const ph = this.t * 0.8 + gx * 0.7 + k * 2.1;
        const off = ((ph % 3) / 3);
        const [x, y] = iso(gx + off, c + k * 0.6);
        if (x < vx0 - 50 || x > vx1 + 50 || y < vy0 - 50 || y > vy1 + 50) continue;
        const a = Math.sin(off * Math.PI) * 0.6;
        line(ctx, [x - 7, y + WATER_LEVEL * -1 + 3], [x + 7, y + WATER_LEVEL * -1 + 6.5], `rgba(255,255,255,${a * (dark > 0.3 ? 0.4 : 1)})`, 1.4);
      }
    }
    ctx.restore();
  }

  boatPos(b) {
    const fisher = [...actors.values()].some((a) => a.inBoat && G.s.people.find((p) => p.id === a.pid && p.work === b.id));
    let gx, gy;
    if (fisher) {
      const ph = this.t * 0.06 + b.id;
      gx = clamp(b.x + 1 + Math.sin(ph) * 4, 1, N - 2);
      gy = riverCenter(gx + 0.5) - 0.3;
      const dir = Math.cos(ph);
      const [x, y] = iso(gx, gy);
      return { gx, gy, x, y: y + 5, fisher: true, flip: dir < 0 };
    }
    if (b.dir === 'x') { gx = b.x + 2.6; gy = b.y + 0.4; } else { gx = b.x + 0.3; gy = b.y + 2.6; }
    const [x, y] = iso(gx, gy);
    return { gx, gy, x, y: y + 5, fisher: false, flip: false };
  }

  drawBuildingAnim(ctx, b, hb) {
    const an = anchors(b);
    if (an.hub) { const p = this.anchorWorld(b, an.hub); windmillBlades(ctx, p[0] + 4, p[1], this.t * 0.9 + b.id); }
    if (an.wheel) { const p = this.anchorWorld(b, an.wheel); waterWheel(ctx, p[0], p[1], this.t * 1.3, b.dir === 'x'); }
    if (an.flag) { const p = this.anchorWorld(b, an.flag); flag(ctx, p[0], p[1], '#2f6fd1', this.t, 1.3); }
    if (an.flags2) for (const f of an.flags2) { const p = this.anchorWorld(b, f); flag(ctx, p[0], p[1], '#f2c94c', this.t + f[0], 0.9); }
    if (b.type === 'forge') {
      const p = this.anchorWorld(b, [1.58, 1.62, 5]);
      const fl = 0.6 + Math.sin(this.t * 9) * 0.2 + Math.random() * 0.15;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(p[0], p[1], 1, p[0], p[1], 14);
      g.addColorStop(0, `rgba(255,160,60,${fl})`); g.addColorStop(1, 'rgba(255,100,30,0)');
      ctx.fillStyle = g; ctx.fillRect(p[0] - 14, p[1] - 14, 28, 28);
      ctx.restore();
    }
  }

  drawMarketExtras(ctx, b) {
    if (!G.rt.festival) return;
    const hb = this.baseH(b);
    const P0 = (x, y, z) => { const [a, c] = iso(b.x + x, b.y + y); return [a, c - hb - z]; };
    const cols = ['#e74c3c', '#f1c40f', '#2e86de', '#27ae60', '#ffffff', '#8e44ad'];
    const strings = [[[0.2, 0.2, 30], [3.8, 0.2, 30]], [[0.2, 0.2, 30], [0.2, 3.8, 30]], [[0.2, 3.8, 30], [3.8, 3.8, 30]], [[3.8, 0.2, 30], [3.8, 3.8, 30]], [[0.2, 0.2, 30], [3.8, 3.8, 30]]];
    for (const [a, c] of strings) {
      const pa = P0(...a), pc = P0(...c);
      ctx.beginPath(); ctx.moveTo(pa[0], pa[1]);
      ctx.quadraticCurveTo((pa[0] + pc[0]) / 2, (pa[1] + pc[1]) / 2 + 14, pc[0], pc[1]);
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 0.8; ctx.stroke();
      for (let i = 1; i < 12; i++) {
        const t = i / 12;
        const x = (1 - t) * (1 - t) * pa[0] + 2 * (1 - t) * t * (pa[0] + pc[0]) / 2 + t * t * pc[0];
        const y = (1 - t) * (1 - t) * pa[1] + 2 * (1 - t) * t * ((pa[1] + pc[1]) / 2 + 14) + t * t * pc[1];
        poly(ctx, [[x - 2.5, y], [x + 2.5, y], [x, y + 6]], cols[i % cols.length], 'rgba(40,20,10,0.6)', 0.4);
      }
      for (const p of [pa, pc]) line(ctx, p, [p[0], p[1] + 30], '#6b4a2a', 1.5);
    }
    // bonfire
    const f = P0(2, 1.2, 0);
    for (let i = 0; i < 3; i++) line(ctx, [f[0] - 8 + i * 8, f[1] + 2], [f[0] + 6 - i * 6, f[1] - 4], '#5a3a22', 2.5);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 4; i++) {
      const h = 10 + Math.sin(this.t * 10 + i) * 4;
      ellipse(ctx, f[0] + (i - 1.5) * 3, f[1] - h / 2, 3, h / 2 + 2, `rgba(255,${120 + i * 30},40,0.75)`);
    }
    ctx.restore();
  }

  drawBubble(ctx, x, y) {
    const b = Math.sin(this.t * 4) * 2;
    circle(ctx, x, y + b, 8, '#fff7d6', '#6b4a2a', 1.5);
    ctx.fillStyle = '#c0392b'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', x, y + b + 4.5);
  }

  drawFootprint(ctx, x, y, w, h, hb, fill, stroke) {
    const pts = [iso(x, y), iso(x + w, y), iso(x + w, y + h), iso(x, y + h)].map(([a, b]) => [a, b - hb]);
    poly(ctx, pts, fill, stroke, 2);
  }
  drawGhost(ctx) {
    const p = this.placing;
    const def = BUILDINGS[p.type];
    const [w, h] = def.size;
    const hb = heightAt(p.x + w / 2, p.y + h / 2);
    const ok = !this.placingReason();
    const pulse = 0.35 + Math.sin(this.t * 5) * 0.1;
    this.drawFootprint(ctx, p.x, p.y, w, h, hb, ok ? `rgba(80,220,90,${pulse})` : `rgba(230,60,50,${pulse})`, ok ? '#3fbf4f' : '#d23c32');
    ctx.save();
    ctx.globalAlpha = 0.75;
    const [x, y] = iso(p.x, p.y);
    if (def.tree) drawSprite(ctx, treeSprite('oak', 0), iso(p.x + 0.5, p.y + 0.5)[0], iso(p.x + 0.5, p.y + 0.5)[1] - hb);
    else if (!def.path) {
      const fake = { id: p.moveId || 0, type: p.type, x: p.x, y: p.y, level: p.moveId ? G.rt.bById.get(p.moveId).level : 1, dir: nearWater(p.x, p.y, w, h) ? waterDir({ type: p.type, x: p.x, y: p.y }) : undefined };
      drawSprite(ctx, buildingSprite(fake, false), x, y - hb);
    }
    ctx.restore();
    // arrows
    const c = iso(p.x + w / 2, p.y + h / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = 'bold 14px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(ok ? '✔' : '✖', c[0], c[1] - hb + 5);
  }

  // building helpers for UI
  focusOn(gx, gy, zoom) {
    const [x, y] = iso(gx, gy);
    this.cam.x = x; this.cam.y = y - heightAt(gx, gy);
    if (zoom) this.cam.zoom = zoom;
    this.cam.clamp();
  }
}

function waterDir(b) {
  const [w, h] = BUILDINGS[b.type].size;
  let sx = 0, sy = 0;
  for (let k = 0; k < h; k++) if (tileAt(b.x + w, b.y + k) === T.WATER || tileAt(b.x + w + 1, b.y + k) === T.WATER) sx++;
  for (let k = 0; k < w; k++) if (tileAt(b.x + k, b.y + h) === T.WATER || tileAt(b.x + k, b.y + h + 1) === T.WATER) sy++;
  return sx > sy ? 'x' : 'y';
}

function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export { MAP_N };
