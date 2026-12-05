// The village scene: draws everything, handles taps, building placement, day/night and the night sequence.
import { G, pay, canAfford, costAfterDiscount, toast, log, gain, newId } from '../core/state.js';
import { BUILDINGS, DAY_MS, MAP_N } from '../core/config.js';
import { Camera } from '../core/input.js';
import { N, T, tileAt, setTile, heightAt, rebuildOcc, canPlace, occ, treeAt, riverCenter, saveTiles, nearWater } from './map.js';
import { TERRAIN, renderTerrain, WATER_LEVEL, OUTER_GROUND, renderOuterGround } from './terrain.js';
import { OUTER, OUTER_TREES, makeOuterTrees, VOLCANO, CAVE, CAVE_DOOR, VOLCANO_DEPTH, marchRoute, ROAD_LINK } from './outland.js';
import { treeScale, isStump, growthOf } from './trees.js';
import { volcanoSprite, drawDragon, drawFlames, drawHoard, stumpSprite, dragonMouth } from '../art/dragon.js';
import { drawSoldier, drawKing, drawCommander } from '../art/people.js';
import { UNIT_ORDER, COMMANDERS } from '../core/config.js';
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
    this.linkVolcanoRoad();
    rebuildOcc();
    renderTerrain();
    makeOuterTrees();
    renderOuterGround();
    fixWorkplaces();
    syncActors();
    placeInstantly(this.dayT());
    this.makeAnimals();
    const c = iso(17, 17);
    this.cam.x = c[0]; this.cam.y = c[1];
    this.cam.zoom = 0.85;
    this.cam.bounds = { x0: OUTER.x0, x1: OUTER.x1, y0: OUTER.y0, y1: OUTER.y1 };
    this.cam.view = () => ({ W: this.game.W, H: this.game.H });
    this.fitZoom();
    this.cam.clamp();
  }

  // You can zoom out only until the edge of the land would show.
  fitZoom() {
    const { W, H } = this.game;
    this.cam.min = Math.max(0.36, W / (OUTER.x1 - OUTER.x0), H / (OUTER.y1 - OUTER.y0)) * 1.01;
    if (this.cam.zoom < this.cam.min) this.cam.zoom = this.cam.min;
  }

  // One-time: a dirt road from the village roads to the edge, towards the volcano.
  linkVolcanoRoad() {
    if (G.s.volcanoRoad) return;
    G.s.volcanoRoad = true;
    const [[ax, ay], [bx, by]] = ROAD_LINK;
    for (let x = Math.floor(ax); x <= Math.floor(bx); x++) {
      const y = Math.floor(ay + (by - ay) * (x - ax) / (bx - ax));
      if (tileAt(x, y) !== T.GRASS && tileAt(x, y) !== T.SAND) continue;
      if (occ[y * N + x]) continue;
      setTile(x, y, T.PATH);
      G.s.trees = G.s.trees.filter((t) => !(t.x === x && t.y === y));
    }
    saveTiles();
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
  onPan(dx, dy) { if (!this.night && !this.march) this.cam.pan(dx, dy); }
  onPinch(f, cx, cy) { if (!this.night) this.cam.zoomAt(f, cx, cy, this.game.W, this.game.H); }
  onTap(sx, sy) {
    if (this.night) return;
    if (this.edit) { this.editTap(sx, sy); return; }
    if (this.march) { if (this.march.phase === 'walk') this.march.fast = true; return; }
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
      else if (hit.kind === 't') G.hooks.openTree(hit.tree);
      else if (hit.kind === 'v') { this.selected = null; G.hooks.openVolcano(); }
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
    // the volcano and its cave
    {
      const dx = wx - VOLCANO.x, dy = wy - VOLCANO.y;
      const inCone = dy < 10 && dy > -350 && Math.abs(dx) < 300 * (1 - (-dy) / 420);
      if (inCone || Math.hypot(wx - CAVE.x, wy - CAVE.y) < 70) return { kind: 'v' };
    }
    // trees (crowns), front-most first
    let tree = null, tDepth = -1;
    for (const t of G.s.trees) {
      const gx = t.x + 0.5 + (t.ox || 0), gy = t.y + 0.5 + (t.oy || 0);
      const [x, y0] = iso(gx, gy);
      const y = y0 - heightAt(gx, gy);
      const sc = isStump(t) ? 0.5 : treeScale(t);
      const r = 20 * Math.max(0.6, sc);
      if (Math.abs(wx - x) < r && wy < y + 6 && wy > y - 62 * Math.max(0.35, sc) && gx + gy > tDepth) { tree = t; tDepth = gx + gy; }
    }
    // buildings by silhouette, front-most first
    const list = [...G.s.buildings].sort((a, b) => (b.x + b.y + BUILDINGS[b.type].size[0]) - (a.x + a.y + BUILDINGS[a.type].size[0]));
    for (const b of list) {
      const [w, h] = BUILDINGS[b.type].size;
      const hb = this.baseH(b);
      const bh = BODY[b.type] || 38;
      const T0 = iso(b.x, b.y), R = iso(b.x + w, b.y), B = iso(b.x + w, b.y + h), L = iso(b.x, b.y + h);
      const pts = [[L[0], L[1] - hb - bh], [T0[0], T0[1] - hb - bh], [R[0], R[1] - hb - bh], [R[0], R[1] - hb], [B[0], B[1] - hb], [L[0], L[1] - hb]];
      if (pointInPoly(wx, wy, pts)) {
        if (tree && tDepth > b.x + b.y + (w + h) / 2) break;
        return { kind: 'b', id: b.id };
      }
    }
    if (tree) return { kind: 't', tree };
    return null;
  }

  // ------------------------------------------------------------ edit village: move anything, draw & erase roads
  startEdit() {
    if (this.night || this.march) return;
    this.cancelPlace();
    G.hooks.closePanels && G.hooks.closePanels();
    this.edit = { tool: 'move' };
    this.selected = null;
    G.hooks.editBar && G.hooks.editBar(this.edit);
  }
  setTool(t) { if (this.edit) { this.edit.tool = t; G.hooks.editBar && G.hooks.editBar(this.edit); } }
  endEdit() {
    if (this.paint) this.commitPaint();
    this.edit = null; this.drag = null;
    G.hooks.editBar && G.hooks.editBar(null);
  }
  pickMovable(sx, sy) {
    const hit = this.hitTest(sx, sy);
    if (hit && hit.kind === 'b') return { b: G.rt.bById.get(hit.id) };
    if (hit && hit.kind === 't') return { t: hit.tree };
    return null;
  }
  onDown(sx, sy) {
    this.down = { sx, sy, at: performance.now(), hit: this.night || this.march || this.placing ? null : this.pickMovable(sx, sy) };
  }
  onUp() { this.down = null; this.pressB = null; }
  onDragStart(sx, sy) {
    if (this.night || this.march || this.placing) return false;
    const d = this.down;
    if (this.edit && (this.edit.tool === 'road' || this.edit.tool === 'erase')) {
      this.paint = { mode: this.edit.tool, tiles: new Map(), last: this.screenToGrid(sx, sy) };
      this.paintAt(...this.paint.last);
      return true;
    }
    const held = d && performance.now() - d.at > 420;
    if (d && d.hit && ((this.edit && this.edit.tool === 'move') || (held && d.hit.b))) {
      this.beginDrag(d.hit, sx, sy);
      return true;
    }
    return false;
  }
  onDrag(sx, sy) {
    if (this.paint) {
      const [gx, gy] = this.screenToGrid(sx, sy);
      const [lx, ly] = this.paint.last;
      const n = Math.ceil(Math.hypot(gx - lx, gy - ly) * 3) || 1;
      for (let i = 1; i <= n; i++) this.paintAt(lx + (gx - lx) * i / n, ly + (gy - ly) * i / n);
      this.paint.last = [gx, gy];
      return;
    }
    if (this.drag) this.moveDrag(sx, sy);
  }
  onDragEnd() {
    if (this.paint) { this.commitPaint(); return; }
    if (this.drag) this.dropDrag();
  }
  onDragCancel() { this.paint = null; this.drag = null; }
  editTap(sx, sy) {
    if (this.edit.tool === 'move') { const h = this.pickMovable(sx, sy); if (h) toast('Drag it with your finger to move it.', '✋'); return; }
    const [gx, gy] = this.screenToGrid(sx, sy);
    this.paint = { mode: this.edit.tool, tiles: new Map(), last: [gx, gy] };
    this.paintAt(gx, gy);
    this.commitPaint();
  }
  paintAt(gx, gy) {
    const x = Math.floor(gx), y = Math.floor(gy);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const t = tileAt(x, y);
    if (this.paint.mode === 'road') {
      if (t !== T.GRASS && t !== T.SAND) return;
      const o = occ[y * N + x];
      if (o) { const b = G.rt.bById.get(o); if (b && !BUILDINGS[b.type].walk) return; if (b) return; }
    } else if (t !== T.PATH) return;
    this.paint.tiles.set(y * N + x, [x, y]);
  }
  commitPaint() {
    const p = this.paint;
    this.paint = null;
    if (!p || !p.tiles.size) return;
    let n = 0, cut = 0;
    if (p.mode === 'road') {
      for (const [x, y] of p.tiles.values()) {
        if (G.s.res.stone < 1) { toast('Out of stone for roads!', '🪨'); break; }
        G.s.res.stone -= 1;
        setTile(x, y, T.PATH); n++;
        const before = G.s.trees.length;
        G.s.trees = G.s.trees.filter((t) => !(t.x === x && t.y === y));
        cut += before - G.s.trees.length;
      }
      if (cut) gain({ wood: cut * 10 });
    } else {
      for (const [x, y] of p.tiles.values()) {
        const ny = riverCenter(x + 0.5);
        setTile(x, y, Math.abs(y + 0.5 - ny) < 2.3 ? T.SAND : T.GRASS); n++;
      }
    }
    if (!n) return;
    saveTiles();
    rebuildOcc();
    this.terrainDirty = true;
    audio.build();
  }
  beginDrag(hit, sx, sy) {
    const [gx, gy] = this.screenToGrid(sx, sy);
    if (hit.b) {
      const [w, h] = BUILDINGS[hit.b.type].size;
      this.drag = { b: hit.b, ox: gx - hit.b.x, oy: gy - hit.b.y, x: hit.b.x, y: hit.b.y, w, h };
    } else this.drag = { t: hit.t, ox: 0.5, oy: 0.5, x: hit.t.x, y: hit.t.y, w: 1, h: 1 };
    this.pressB = null;
    this.selected = null;
    G.hooks.closePanels && G.hooks.closePanels();
    audio.click();
  }
  moveDrag(sx, sy) {
    const [gx, gy] = this.screenToGrid(sx, sy);
    const d = this.drag;
    d.x = Math.round(gx - d.ox); d.y = Math.round(gy - d.oy);
    d.reason = this.dragReason();
    // nudge the map when the finger reaches the screen edge
    const { W, H } = this.game, m = 60;
    if (sx < m) this.cam.pan(6, 0); if (sx > W - m) this.cam.pan(-6, 0);
    if (sy < m) this.cam.pan(0, 6); if (sy > H - m) this.cam.pan(0, -6);
  }
  dragReason() {
    const d = this.drag;
    if (d.b) return canPlace(d.b.type, d.x, d.y, d.b.id);
    const t = tileAt(d.x, d.y);
    if (t !== T.GRASS && t !== T.SAND) return 'Trees need grass';
    if (occ[d.y * N + d.x]) return 'Something is already here';
    const ti = treeAt[d.y * N + d.x];
    if (ti && G.s.trees[ti - 1] !== d.t) return 'Another tree is here';
    return '';
  }
  dropDrag() {
    const d = this.drag;
    this.drag = null;
    const reason = this.dragReason.call({ drag: d });
    if (reason) { toast(reason + ' — put it back.', '⚠️'); audio.error(); return; }
    if (d.b) {
      if (d.b.x === d.x && d.b.y === d.y) return;
      d.b.x = d.x; d.b.y = d.y;
      if (d.b.type === 'fishery' || d.b.type === 'watermill') d.b.dir = waterDir(d.b);
      this.clearTreesUnder(d.b);
      rebuildOcc(); fixWorkplaces(); this.makeAnimals();
      this.puff(d.x + d.w / 2, d.y + d.h / 2, 8);
    } else {
      d.t.x = d.x; d.t.y = d.y; d.t.ox = 0; d.t.oy = 0;
      rebuildOcc();
    }
    audio.build();
  }
  drawEditOverlay(ctx) {
    if (this.paint) {
      for (const [x, y] of this.paint.tiles.values()) {
        const [px, py] = iso(x + 0.5, y + 0.5);
        const h = heightAt(x + 0.5, y + 0.5);
        if (this.paint.mode === 'road') ellipse(ctx, px, py - h, 22, 11, 'rgba(201,162,107,0.9)', 'rgba(120,85,45,0.8)', 1.5);
        else { ellipse(ctx, px, py - h, 20, 10, 'rgba(230,60,50,0.35)', '#d23c32', 1.5); }
      }
    }
    const d = this.drag;
    if (d) {
      const hb = heightAt(d.x + d.w / 2, d.y + d.h / 2);
      const ok = !d.reason;
      this.drawFootprint(ctx, d.x, d.y, d.w, d.h, hb, ok ? 'rgba(80,220,90,0.4)' : 'rgba(230,60,50,0.4)', ok ? '#3fbf4f' : '#d23c32');
      ctx.save(); ctx.globalAlpha = 0.85;
      if (d.b) { const [x, y] = iso(d.x, d.y); drawSprite(ctx, buildingSprite({ ...d.b, x: d.x, y: d.y }, false), x, y - hb - 6); }
      else { const [x, y] = iso(d.x + 0.5, d.y + 0.5); drawSprite(ctx, treeSprite(d.t.k, 0), x, y - hb - 6, treeScale(d.t)); }
      ctx.restore();
    }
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
      G.s.trees.push({ x: p.x, y: p.y, k: pick(['oak', 'oak', 'birch', 'pine', 'apple']), ox: 0, oy: 0, s: 0.95, g: 0.3 });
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
    if (this.down && !this.drag && this.down.hit && this.down.hit.b && !this.edit && performance.now() - this.down.at > 420) {
      if (this.pressB !== this.down.hit.b) { this.pressB = this.down.hit.b; audio.click(); }
    }
    const dayT = this.dayT();
    G.rt.festival = festivalActive();
    this.fitZoom();
    if (this.march) this.updateMarch(dt);
    if (this.felled) { this.felled.t += dt; if (this.felled.t > 1.2) this.felled = null; }
    // smoke and sparks from the volcano
    if (Math.random() < dt * 2.2) this.particles.push({ x: VOLCANO.x + rand(-30, 30), y: VOLCANO.y - 345, vx: rand(6, 16), vy: rand(-26, -14), life: rand(4, 7), max: 7, r: rand(10, 18), c: 'vsmoke' });
    if (Math.random() < dt * 1.5) for (let i = 0; i < 4; i++) this.particles.push({ x: VOLCANO.x + rand(-25, 25), y: VOLCANO.y - 340, vx: rand(-40, 40), vy: rand(-110, -60), life: rand(0.8, 1.4), max: 1.4, r: 2, c: 'spark' });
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
      if (p.c === 'vsmoke') { p.r += dt * 7; p.vx += dt * 2; }
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    if (this.particles.length > 320) this.particles.splice(0, this.particles.length - 320);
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
    const fit = Math.max(this.cam.min, Math.min(this.game.W / (N * 64 + 120), this.game.H / (N * 32 + 220)));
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
    // the land around the village
    {
      const S = OUTER_GROUND.scale;
      const sx0 = Math.max(OUTER.x0, vx0 - 4), sy0 = Math.max(OUTER.y0, vy0 - 4);
      const sx1 = Math.min(OUTER.x1, vx1 + 4), sy1 = Math.min(OUTER.y1, vy1 + 4);
      if (sx1 > sx0 && sy1 > sy0) ctx.drawImage(OUTER_GROUND.canvas, (sx0 - OUTER.x0) * S, (sy0 - OUTER.y0) * S, (sx1 - sx0) * S, (sy1 - sy0) * S, sx0, sy0, sx1 - sx0, sy1 - sy0);
    }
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
    const inView = (x, y, m = 200) => x > vx0 - m && x < vx1 + m && y > vy0 - m && y < vy1 + m * 1.5;
    // forests behind the village
    for (const t of OUTER_TREES.back) if (inView(t.x, t.y, 70)) drawSprite(ctx, treeSprite(t.k, t.v), t.x, t.y, t.s);
    // ground layer buildings
    for (const b of G.s.buildings) {
      if (!GROUND_LAYER.has(b.type)) continue;
      if (this.drag && this.drag.b === b) continue;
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
      if (this.felled && this.felled.tree === t) return;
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
        if (this.drag && this.drag.b === b) continue;
        const hb = this.baseH(b);
        if (this.pressB === b) this.drawFootprint(ctx, b.x, b.y, ...BUILDINGS[b.type].size, hb, `rgba(120,200,255,${0.3 + 0.2 * Math.sin(this.t * 12)})`, '#5ab0ff');
        if (sel && sel.kind === 'b' && sel.id === b.id) this.drawFootprint(ctx, b.x, b.y, ...BUILDINGS[b.type].size, hb, 'rgba(255,230,120,0.45)', '#ffd84a');
        drawSprite(ctx, buildingSprite(b, lit && dark < 0.9 && !(n && this.lightOff(b))), o.x, o.y - hb);
        this.drawBuildingAnim(ctx, b, hb);
      } else if (o.k === 1) {
        const t = o.t;
        if (this.drag && this.drag.t === t) continue;
        if (isStump(t)) drawSprite(ctx, stumpSprite(), o.x, o.y, 1);
        else {
          if (growthOf(t) < 1) ellipse(ctx, o.x, o.y + 1, 6, 2.4, 'rgba(120,85,45,0.45)');
          drawSprite(ctx, treeSprite(t.k, (t.x * 7 + t.y) % 3), o.x, o.y, treeScale(t));
        }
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
    // a tree that was just chopped falls over
    if (this.felled) {
      const f = this.felled, k = Math.min(1, f.t / 0.7);
      ctx.save(); ctx.globalAlpha = 1 - Math.max(0, (f.t - 0.7) / 0.5);
      ctx.translate(f.x, f.y); ctx.rotate(k * k * 1.45 * f.dir);
      drawSprite(ctx, treeSprite(f.k, f.v), 0, 0, f.s);
      ctx.restore();
    }
    // forests, volcano and cave in front of the village
    let volcanoDrawn = false;
    for (const t of OUTER_TREES.front) {
      if (!volcanoDrawn && t.gx + t.gy > VOLCANO_DEPTH) { this.drawVolcano(ctx, inView); volcanoDrawn = true; }
      if (inView(t.x, t.y, 70)) drawSprite(ctx, treeSprite(t.k, t.v), t.x, t.y, t.s);
    }
    if (!volcanoDrawn) this.drawVolcano(ctx, inView);
    if (this.march) this.drawMarch(ctx);
    // placement ghost
    if (this.placing) this.drawGhost(ctx);
    if (this.edit || this.drag) this.drawEditOverlay(ctx);
    // particles
    for (const p of this.particles) {
      const a = clamp(p.life / p.max, 0, 1);
      if (p.c === 'smoke') circle(ctx, p.x, p.y, p.r, `rgba(235,235,235,${0.45 * a})`);
      else if (p.c === 'vsmoke') circle(ctx, p.x, p.y, p.r, `rgba(80,70,66,${0.42 * a})`);
      else if (p.c === 'chip') circle(ctx, p.x, p.y, p.r, `rgba(190,140,80,${a})`);
      else if (p.c === 'text') {
        ctx.globalAlpha = a; ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = '#ffe9a8'; ctx.fillText(p.text, p.x, p.y); ctx.globalAlpha = 1;
      }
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
    if (this.march) this.drawMarchCaption(ctx);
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
    for (let gx = -70; gx < N + 70; gx += 1) {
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

  // ------------------------------------------------------------ trees
  fellTree(t) {
    const gx = t.x + 0.5 + (t.ox || 0), gy = t.y + 0.5 + (t.oy || 0);
    const [x, y] = iso(gx, gy);
    const h = heightAt(gx, gy);
    this.felled = { tree: t, x, y: y - h, k: t.k, v: (t.x * 7 + t.y) % 3, s: treeScale(t), t: 0, dir: Math.random() < 0.5 ? -1 : 1 };
    for (let i = 0; i < 12; i++) this.particles.push({ x: x + rand(-6, 6), y: y - h - rand(4, 16), vx: rand(-50, 50), vy: rand(-90, -30), life: rand(0.5, 0.9), max: 0.9, r: rand(1.2, 2.4), c: 'chip' });
  }
  floatText(x, y, text) { this.particles.push({ x, y, vx: 0, vy: -24, life: 1.6, max: 1.6, r: 0, c: 'text', text }); }

  // ------------------------------------------------------------ Mount Emberfang
  drawVolcano(ctx, inView) {
    if (!inView(VOLCANO.x, VOLCANO.y - 200, 420)) return;
    const slain = G.s.dragons && G.s.dragons.slain;
    drawSprite(ctx, volcanoSprite(), VOLCANO.x, VOLCANO.y);
    // glowing crater
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.45 + Math.sin(this.t * 2.2) * 0.15;
    const g = ctx.createRadialGradient(VOLCANO.x, VOLCANO.y - 340, 5, VOLCANO.x, VOLCANO.y - 340, 110);
    g.addColorStop(0, `rgba(255,170,60,${pulse})`); g.addColorStop(1, 'rgba(255,80,20,0)');
    ctx.fillStyle = g; ctx.fillRect(VOLCANO.x - 110, VOLCANO.y - 450, 220, 220);
    ctx.restore();
    if (!slain) {
      drawHoard(ctx, CAVE.x, CAVE.y - 6, this.t);
      // a dragon circles high over the mountain
      if (!this.march) {
        const a = this.t * 0.45;
        const dx = VOLCANO.x + Math.cos(a) * 170, dy = VOLCANO.y - 440 + Math.sin(a) * 45;
        drawDragon(ctx, dx, dy, { t: this.t, face: -Math.sin(a) >= 0 ? 1 : -1, scale: 0.42 });
      }
      // sign
      if (this.march) return;
      const b = Math.sin(this.t * 3) * 4;
      ctx.font = 'bold 15px Georgia, serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(40,20,10,0.85)';
      const lab = '🐉 Dragon\'s Hoard — tap me!';
      ctx.strokeText(lab, CAVE.x, CAVE.y - 78 + b); ctx.fillStyle = '#ffd84a'; ctx.fillText(lab, CAVE.x, CAVE.y - 78 + b);
    } else {
      ctx.font = 'bold 13px Georgia, serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(40,20,10,0.8)';
      ctx.strokeText('🏆 Dragons slain', CAVE.x, CAVE.y - 70); ctx.fillStyle = '#fff4d6'; ctx.fillText('🏆 Dragons slain', CAVE.x, CAVE.y - 70);
    }
  }

  // The King and the army march from the castle to the volcano; near the cave the dragons attack.
  startMarch(ev) {
    G.hooks.closePanels && G.hooks.closePanels();
    this.placing = null; this.updatePlacingUI();
    this.selected = null;
    const pts = marchRoute();
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); segs.push(l); total += l; }
    // the column: King, commanders, then soldiers (a few sprites, like the battle)
    const party = [{ kind: 'king', gap: 0 }];
    let gap = 34;
    for (const id of ev.mine) {
      const c = G.s.commanders.find((x) => x.id === id);
      const def = COMMANDERS.find((x) => x.id === id);
      party.push({ kind: 'cmd', cape: def.look.cape, gap, side: party.length % 2 ? 7 : -7 }); gap += 26;
      const tot = UNIT_ORDER.reduce((a, u) => a + (c.troops[u] || 0), 0);
      for (const u of UNIT_ORDER) {
        const n = Math.min(5, Math.ceil((c.troops[u] || 0) / Math.max(1, tot) * 5));
        for (let i = 0; i < n; i++) { party.push({ kind: u, gap, side: i % 2 ? 9 : -9 }); gap += i % 2 ? 20 : 0; }
      }
      gap += 18;
    }
    this.march = { ev, t: 0, s: 0, pts, segs, total, party, phase: 'walk', fast: false, z0: this.cam.zoom, dragons: [] };
    G.hooks.hud && G.hooks.hud(false);
    audio.horn();
  }
  routeAt(s) {
    const m = this.march;
    s = clamp(s, 0, m.total);
    for (let i = 0; i < m.segs.length; i++) {
      if (s <= m.segs[i] || i === m.segs.length - 1) {
        const k = m.segs[i] ? clamp(s / m.segs[i], 0, 1) : 0;
        const a = m.pts[i], b = m.pts[i + 1];
        return { x: a[0] + (b[0] - a[0]) * k, y: a[1] + (b[1] - a[1]) * k, dx: b[0] - a[0], dy: b[1] - a[1] };
      }
      s -= m.segs[i];
    }
    return { x: m.pts[0][0], y: m.pts[0][1], dx: 1, dy: 0 };
  }
  updateMarch(dt) {
    const m = this.march;
    m.t += dt;
    const stopAt = m.total - 190;
    if (m.phase === 'walk') {
      m.s += dt * (m.fast ? 900 : 300);
      if (m.s >= stopAt) {
        m.s = stopAt; m.phase = 'dragons'; m.t = 0;
        audio.roar(); setTimeout(() => audio.roar(), 900);
        const lead = this.routeAt(m.s);
        for (let i = 0; i < 3; i++) m.dragons.push({ i, x: CAVE.x, y: CAVE.y, tx: lead.x + 120 + i * 70, ty: lead.y - 160 - i * 40 });
      }
      const k = this.routeAt(m.s);
      this.cam.x += (k.x + 60 - this.cam.x) * Math.min(1, dt * 3);
      this.cam.y += (k.y - 40 - this.cam.y) * Math.min(1, dt * 3);
      this.cam.zoom += (Math.max(this.cam.min, 0.9) - this.cam.zoom) * Math.min(1, dt * 1.5);
    } else {
      // the dragons burst out of the cave and swoop at the army
      for (const d of m.dragons) {
        const k = clamp((m.t - d.i * 0.45) / 1.6, 0, 1);
        d.cx = lerp(CAVE.x, d.tx, easeInOut(k)) + Math.sin(m.t * 2 + d.i) * 20 * k;
        d.cy = lerp(CAVE.y, d.ty, easeInOut(k)) - Math.sin(k * Math.PI) * 80;
        d.face = d.tx < CAVE.x ? -1 : 1;
      }
      const lead = this.routeAt(m.s);
      this.cam.x += ((lead.x + CAVE.x) / 2 - this.cam.x) * Math.min(1, dt * 2);
      this.cam.y += ((lead.y + CAVE.y) / 2 - 80 - this.cam.y) * Math.min(1, dt * 2);
      this.cam.zoom += (Math.max(this.cam.min, 0.75) - this.cam.zoom) * Math.min(1, dt * 2);
      if (m.t > 3.4 && !m.done) {
        m.done = true;
        const ev = m.ev;
        this.march = null;
        G.hooks.hud && G.hooks.hud(true);
        this.game.startBattle(ev);
      }
    }
    this.cam.clamp();
  }
  drawMarch(ctx) {
    const m = this.march;
    const items = [];
    for (const p of m.party) {
      const s = m.s - p.gap;
      if (s < 0) continue;
      const r = this.routeAt(s);
      const len = Math.hypot(r.dx, r.dy) || 1;
      const nx = -r.dy / len, ny = r.dx / len;
      items.push({ p, x: r.x + nx * (p.side || 0), y: r.y + ny * (p.side || 0) * 0.5, face: r.dx >= 0 ? 1 : -1 });
    }
    items.sort((a, b) => a.y - b.y);
    const moving = m.phase === 'walk';
    for (const it of items) {
      const o = { t: this.t + (it.p.gap || 0) * 0.01, moving, face: it.face };
      if (it.p.kind === 'king') {
        ctx.save(); ctx.translate(it.x, it.y); ctx.scale(0.72, 0.72);
        ellipse(ctx, 0, 2, 16, 6, 'rgba(255,216,74,0.35)', '#ffd84a', 1.5);
        drawKing(ctx, 0, 0, o); ctx.restore();
      } else if (it.p.kind === 'cmd') {
        ctx.save(); ctx.translate(it.x, it.y); ctx.scale(0.8, 0.8); drawCommander(ctx, 0, 0, it.p.cape, o); ctx.restore();
      } else drawSoldier(ctx, it.x, it.y, it.p.kind, '#2f6fd1', { ...o, scale: 0.8, seed: it.p.gap });
    }
    // banner over the King
    const k = this.routeAt(m.s);
    flag(ctx, k.x - 10, k.y - 40, '#2f6fd1', this.t, 1.1);
    for (const d of m.dragons) {
      if (d.cx === undefined) continue;
      drawDragon(ctx, d.cx, d.cy, { t: this.t + d.i, face: d.face, scale: 0.75 });
      if (m.t > 1.6 + d.i * 0.4 && m.t < 3.2 && d.i !== 1) {
        const mo = dragonMouth(d.face, 0.75);
        drawFlames(ctx, d.cx + mo[0], d.cy + mo[1], Math.atan2(k.y - d.cy, k.x - d.cx) + (d.i - 1) * 0.3, 150, this.t, 1);
      }
    }
  }
  drawMarchCaption(ctx) {
    const { W, H } = this.game;
    const m = this.march;
    const text = m.phase === 'walk' ? '👑 The King marches to Mount Emberfang...' : '🔥 The Fire Dragons attack!';
    ctx.save();
    ctx.font = `bold ${Math.round(Math.min(W, H) * 0.045)}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(30,20,10,0.8)';
    ctx.strokeText(text, W / 2, H * 0.14);
    ctx.fillStyle = m.phase === 'walk' ? '#fff4d6' : '#ffb14a'; ctx.fillText(text, W / 2, H * 0.14);
    if (m.phase === 'walk' && !m.fast) {
      ctx.font = `bold ${Math.round(Math.min(W, H) * 0.024)}px sans-serif`;
      ctx.lineWidth = 4; ctx.strokeText('Tap to march faster', W / 2, H * 0.14 + 34);
      ctx.fillStyle = '#fff'; ctx.fillText('Tap to march faster', W / 2, H * 0.14 + 34);
    }
    ctx.restore();
  }

  focusVolcano() {
    this.cam.x = CAVE.x - 200; this.cam.y = CAVE.y - 120;
    this.cam.zoom = Math.max(this.cam.min, 0.7);
    this.cam.clamp();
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
