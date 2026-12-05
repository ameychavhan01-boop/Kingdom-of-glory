// King View: walk through your village in 3D as the King (third person, behind him).
import * as THREE from '../lib/three.module.min.js';
import { G, log, toast } from '../core/state.js';
import { BUILDINGS, DAY_MS } from '../core/config.js';
import { N, T, tileAt, heightAt, occ, treeAt, riverCenter } from '../village/map.js';
import { actors, syncActors } from '../village/villagers.js';
import { look, stageOf, fullName, removePerson, familyMembers } from '../village/life.js';
import { isStump, treeScale } from '../village/trees.js';
import { VOLCANO } from '../village/outland.js';
import { clamp, fbm, el, esc } from '../core/util.js';
import { audio } from '../core/audio.js';
import { EffectComposer } from '../lib/addons/postprocessing/EffectComposer.js';
import { RenderPass } from '../lib/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from '../lib/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '../lib/addons/postprocessing/OutputPass.js';
import { U, buildingModel, makeTrees, personModel, animalModel, WINDOW_MAT, col, mergeStatic } from './models.js';

const HS = 0.055;                  // village height (px) -> metres
const WATER_Y = -0.45;
const HITS_TO_KILL = 6;            // the 6th strike kills a villager

export class KingView {
  constructor(game) {
    this.game = game;
    this.t = 0;
    this.yaw = Math.PI; this.pitch = 0.32;
    this.joy = { x: 0, y: 0 };
    this.vy = 0;
    this.hits = new Map();
    this.people = new Map();
    this.bubbles = [];
    this.dead = [];
    // renderer on its own canvas, on top of the 2D game canvas
    this.high = (G.s.settings.kvQuality || 'high') === 'high';
    this.canvas = document.createElement('canvas');
    this.canvas.id = 'gl';
    document.body.insertBefore(this.canvas, document.getElementById('ui'));
    const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.high, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.high ? 1.5 : 1.15));
    r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = this.high ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.85;
    this.renderer = r;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
    this.onResize = () => { r.setSize(window.innerWidth, window.innerHeight); if (this.composer) this.composer.setSize(window.innerWidth, window.innerHeight); this.camera.aspect = window.innerWidth / window.innerHeight; this.camera.updateProjectionMatrix(); };
    window.addEventListener('resize', this.onResize);
    this.build();
    if (this.high) {
      // cinematic look: multisampled render, soft bloom on bright things (windows at night, lava, the sun)
      const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, { type: THREE.HalfFloatType, samples: 4 });
      const comp = new EffectComposer(r, rt);
      comp.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth / 2, window.innerHeight / 2), 0.32, 0.55, 0.92);
      comp.addPass(this.bloom);
      comp.addPass(new OutputPass());
      this.composer = comp;
    }
    this.fpsT = 0; this.fpsN = 0;
    this.mountControls();
  }

  // ---------------------------------------------------------------- world
  groundY(gx, gy) {
    const t = tileAt(Math.floor(gx), Math.floor(gy));
    if (t === T.WATER) return WATER_Y - 0.6;
    if (t === T.BRIDGE) return 0.35;
    return heightAt(clamp(gx, 0, N), clamp(gy, 0, N)) * HS;
  }
  build() {
    const s = this.scene;
    // physically based sky with a moving sun
    this.sunDir = new THREE.Vector3(0.4, 0.6, 0.3).normalize();
    this.skyU = {
      top: { value: new THREE.Color(0x3d8fd9) }, horizon: { value: new THREE.Color(0xbfe0f5) }, ground: { value: new THREE.Color(0x6f8f5a) },
      sunDir: { value: this.sunDir }, sunCol: { value: new THREE.Color(1, 0.95, 0.8) }, sunVis: { value: 1 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position + cameraPosition, 1.0); gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunCol; uniform float sunVis; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); float h = d.y;
          vec3 c = h > 0.0 ? mix(horizon, top, pow(h, 0.55)) : mix(horizon, ground, min(1.0, -h * 6.0));
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          c += sunCol * (pow(sd, 400.0) * 6.0 + pow(sd, 18.0) * 0.35) * sunVis;
          gl_FragColor = vec4(c, 1.0); }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 16), skyMat);
    dome.frustumCulled = false; dome.renderOrder = -1;
    s.add(dome);
    // stars for the night
    const sp = new Float32Array(1500 * 3);
    for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.05, Math.random() - 0.5).normalize().multiplyScalar(280); sp.set([v.x, v.y, v.z], i * 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    s.add(this.stars);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat); this.envScene.add(envDome);
    s.fog = new THREE.FogExp2(0xa8c8e0, 0.0052);
    this.hemi = new THREE.HemisphereLight(0xcfe6ff, 0x4a6f2a, 0.35);
    s.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(this.high ? 4096 : 1536, this.high ? 4096 : 1536);
    sun.shadow.radius = 3;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 120;
    sun.shadow.bias = -0.0008;
    s.add(sun); s.add(sun.target);
    this.sun = sun;

    // terrain: 2 vertices per tile, coloured by tile type
    const seg = N * 2;
    const geo = new THREE.PlaneGeometry(N * U, N * U, seg, seg);
    geo.rotateX(-Math.PI / 2);
    geo.translate(N * U / 2, 0, N * U / 2);
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const C = new THREE.Color();
    const grassA = new THREE.Color(0x6fae48), grassB = new THREE.Color(0x96cc62), path = new THREE.Color(0xc9a26b), sand = new THREE.Color(0xe3cf96), wet = new THREE.Color(0x8a7a5a);
    for (let i = 0; i < pos.count; i++) {
      const gx = pos.getX(i) / U, gy = pos.getZ(i) / U;
      // look at the tiles around this vertex
      let water = 0, pth = 0, snd = 0;
      for (const [dx, dy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) {
        const t = tileAt(Math.floor(gx + dx), Math.floor(gy + dy));
        if (t === T.WATER || t === T.BRIDGE) water++; else if (t === T.PATH) pth++; else if (t === T.SAND) snd++;
      }
      let h = heightAt(clamp(gx, 0, N), clamp(gy, 0, N)) * HS;
      if (water === 4) h = WATER_Y - 0.7; else if (water) h = Math.min(h, -0.15);
      pos.setY(i, h);
      const n = fbm(gx * 0.18, gy * 0.18, 1);
      C.copy(grassA).lerp(grassB, n);
      if (snd) C.lerp(sand, snd / 4);
      if (pth) C.lerp(path, Math.min(1, pth / 2.5));
      if (water) C.lerp(wet, water / 4);
      colors[i * 3] = C.r; colors[i * 3 + 1] = C.g; colors[i * 3 + 2] = C.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const detail = grassDetail();
    detail.repeat.set(N * 1.5, N * 1.5);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true, map: detail, bumpMap: detail, bumpScale: 1.2 }));
    ground.receiveShadow = true;
    s.add(ground);
    // the land around the village
    const od = grassDetail().clone(); od.needsUpdate = true; od.repeat.set(330, 330);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, color: 0x7fb956, map: od }));
    outer.rotation.x = -Math.PI / 2; outer.position.set(N * U / 2, -0.05, N * U / 2); outer.receiveShadow = true;
    s.add(outer);
    // river water (and its continuation beyond the village)
    this.waterNormal = waterNormals();
    this.waterNormal.repeat.set(40, 40);
    const waterMat = new THREE.MeshStandardMaterial({ color: 0x2a78b8, roughness: 0.06, metalness: 0.15, normalMap: this.waterNormal, normalScale: new THREE.Vector2(0.6, 0.6), transparent: true, opacity: 0.9 });
    this.waterMat = waterMat;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(N * U + 300, N * U + 300), waterMat);
    water.rotation.x = -Math.PI / 2; water.position.set(N * U / 2, WATER_Y, N * U / 2);
    s.add(water);
    this.water = water;
    for (const [x0, x1, c] of [[-80, 0, riverCenter(0)], [N, N + 80, riverCenter(N)]]) {
      // the river flows on beyond the village
      const strip = new THREE.Mesh(new THREE.PlaneGeometry((x1 - x0) * U, 3.2 * U), waterMat);
      strip.rotation.x = -Math.PI / 2; strip.position.set((x0 + x1) / 2 * U, -0.02, c * U);
      s.add(strip);
    }
    // bridges
    this.bridgeG = new THREE.Group();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (tileAt(x, y) === T.BRIDGE) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(U * 0.85, 0.2, U), col(0xa57a4a));
      b.position.set((x + 0.5) * U, 0.3, (y + 0.5) * U); b.castShadow = b.receiveShadow = true; this.bridgeG.add(b);
      for (const dx of [-0.4, 0.4]) { const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.7, U), col(0x6b4a2a)); rail.position.set((x + 0.5 + dx) * U, 0.75, (y + 0.5) * U); this.bridgeG.add(rail); }
    }
    s.add(mergeStatic(this.bridgeG, new Set()));
    // buildings
    this.spinners = []; this.wheels = []; this.flags = [];
    const staticG = new THREE.Group();
    s.add(staticG);
    for (const b of G.s.buildings) {
      const m = buildingModel(b);
      const [w, h] = BUILDINGS[b.type].size;
      m.position.y = heightAt(b.x + w / 2, b.y + h / 2) * HS;
      staticG.add(m);
      if (m.userData.spin) this.spinners.push(m.userData.spin);
      if (m.userData.wheel) this.wheels.push(m.userData.wheel);
      if (m.userData.flag) this.flags.push(m.userData.flag);
    }
    const keep = new Set([...this.spinners, ...this.wheels, ...this.flags]);
    const merged = mergeStatic(staticG, keep);
    s.add(merged);
    this.solid = merged.children;   // for the camera to bump into
    // trees (village + a forest ring outside)
    const list = [];
    this.treePts = [];
    for (const t of G.s.trees) {
      if (isStump(t)) continue;
      const gx = t.x + 0.5 + (t.ox || 0), gy = t.y + 0.5 + (t.oy || 0);
      list.push({ x: gx * U, z: gy * U, y: heightAt(gx, gy) * HS, k: t.k, s: treeScale(t) * (t.s || 1) * 1.15 });
      this.treePts.push([gx * U, gy * U, 1.5 * treeScale(t) * (t.s || 1)]);
    }
    let seed = 11;
    const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    for (let i = 0; i < 900; i++) {
      const gx = -40 + r() * (N + 80), gy = -40 + r() * (N + 80);
      if (gx > -2 && gy > -2 && gx < N + 2 && gy < N + 2) continue;
      if (Math.abs(gy - riverCenter(clamp(gx, 0, N))) < 3) continue;
      list.push({ x: gx * U, z: gy * U, k: ['oak', 'pine', 'oak', 'birch', 'pine'][Math.floor(r() * 5)], s: 1 + r() * 0.6 });
    }
    s.add(makeTrees(list));
    this.addGrass();
    // the volcano on the horizon
    if (VOLCANO) {
      const vgx = (VOLCANO.x / 32 + VOLCANO.y / 16) / 2, vgy = (VOLCANO.y / 16 - VOLCANO.x / 32) / 2;
      const v = new THREE.Mesh(new THREE.ConeGeometry(26, 30, 18, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, color: 0x4a3a34, flatShading: true }));
      v.position.set(vgx * U, 14, vgy * U); s.add(v);
      const lava = new THREE.Mesh(new THREE.CircleGeometry(5, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.9, 0.2) }));
      lava.rotation.x = -Math.PI / 2; lava.position.set(vgx * U, 25.5, vgy * U); s.add(lava);
    }
    // farm animals
    this.animals = [];
    for (const a of this.game.village.animals || []) { const m = animalModel(a.k); s.add(m); this.animals.push([a, m]); }
    // the King starts in front of the castle gate
    const castle = G.s.buildings.find((b) => b.type === 'castle');
    let sx = castle ? castle.x + 3.5 : N / 2, sy = castle ? castle.y + 7 : N / 2;
    let bestD = 1e9;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (tileAt(x, y) !== T.PATH) continue;
      const d = Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
      if (d >= bestD) continue;
      if (G.s.trees.some((t) => !isStump(t) && Math.hypot(t.x - x, t.y - y) < 2.2)) continue;
      bestD = d; this.spawn = [x + 0.5, y + 0.5];
    }
    if (this.spawn) [sx, sy] = this.spawn;
    this.king = { gx: sx, gy: sy, face: Math.PI / 4, swing: 0, cd: 0, walk: 0 };
    this.yaw = Math.PI / 4 + Math.PI;
    this.kingModel = personModel({ skin: '#f0c8a0', hair: '#7a4a20', stage: 2, tunic: '#2f6fd1' }, { king: true });
    s.add(this.kingModel);
  }

  // ---------------------------------------------------------------- controls
  mountControls() {
    const wrap = el('div', 'kv-ui');
    wrap.innerHTML = `
      <button class="btn red small kv-exit" id="kvExit">🏰 Leave King View</button>
      <button class="btn small kv-q" id="kvQ">${this.high ? '✨ High quality' : '⚡ Smooth'}</button>
      <div class="kv-hint" id="kvHint">Move with the joystick • drag the screen to look around • ⚔️ to swing your sword</div>
      <div class="joy" id="kvJoy"><div class="knob" id="kvKnob"></div></div>
      <button class="atk" id="kvAtk">⚔️</button>
      <button class="kv-jump" id="kvJump">⬆️</button>`;
    document.getElementById('layer').appendChild(wrap);
    this.dom = wrap;
    wrap.querySelector('#kvExit').onclick = () => { audio.click(); this.game.exitKingView(); };
    wrap.querySelector('#kvQ').onclick = () => {
      audio.click();
      G.s.settings.kvQuality = this.high ? 'smooth' : 'high';
      const k = { ...this.king }, yaw = this.yaw;
      this.game.exitKingView();
      this.game.enterKingView().then(() => { const kv = this.game.kv; if (kv) { Object.assign(kv.king, k); kv.yaw = yaw; } });
    };
    const joy = wrap.querySelector('#kvJoy'), knob = wrap.querySelector('#kvKnob');
    let jid = null;
    const setJoy = (cx, cy) => {
      const r = joy.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2), dy = cy - (r.top + r.height / 2);
      const max = r.width / 2, d = Math.min(max, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
      this.joy.x = Math.cos(a) * d / max; this.joy.y = Math.sin(a) * d / max;
      knob.style.transform = `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px)`;
    };
    joy.addEventListener('pointerdown', (e) => { e.preventDefault(); jid = e.pointerId; joy.setPointerCapture(e.pointerId); setJoy(e.clientX, e.clientY); });
    joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) { e.preventDefault(); setJoy(e.clientX, e.clientY); } });
    const endJoy = (e) => { if (e.pointerId === jid) { jid = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; } };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    wrap.querySelector('#kvAtk').addEventListener('pointerdown', (e) => { e.preventDefault(); this.swing(); });
    wrap.querySelector('#kvJump').addEventListener('pointerdown', (e) => { e.preventDefault(); this.jump(); });
    // drag anywhere else on the 3D view to look around
    const looks = new Map();
    this.canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); looks.set(e.pointerId, [e.clientX, e.clientY]); try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* */ } });
    this.canvas.addEventListener('pointermove', (e) => {
      const p = looks.get(e.pointerId);
      if (!p) return;
      e.preventDefault();
      this.yaw -= (e.clientX - p[0]) * 0.006;
      this.pitch = clamp(this.pitch + (e.clientY - p[1]) * 0.004, -0.15, 1.05);
      looks.set(e.pointerId, [e.clientX, e.clientY]);
    });
    const endLook = (e) => looks.delete(e.pointerId);
    this.canvas.addEventListener('pointerup', endLook); this.canvas.addEventListener('pointercancel', endLook);
    this.canvas.style.touchAction = 'none';
    this.keys = new Set();
    this.kd = (e) => { this.keys.add(e.key.toLowerCase()); if (e.key === ' ') { this.swing(); e.preventDefault(); } if (e.key.toLowerCase() === 'j') this.jump(); };
    this.ku = (e) => this.keys.delete(e.key.toLowerCase());
    window.addEventListener('keydown', this.kd); window.addEventListener('keyup', this.ku);
    setTimeout(() => { const h = wrap.querySelector('#kvHint'); if (h) h.classList.add('fade'); }, 6000);
  }
  dispose() {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.kd); window.removeEventListener('keyup', this.ku);
    this.dom.remove();
    if (this.env) this.env.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }

  jump() { if (this.king.z === undefined || this.king.z <= 0.001) { this.vy = 5.2; this.king.z = 0.01; } }

  // ---------------------------------------------------------------- the sword
  swing() {
    const k = this.king;
    if (k.cd > 0) return;
    k.cd = 0.45; k.swing = 0.001;
    audio.swing();
    const fx = Math.sin(k.face), fz = Math.cos(k.face);
    for (const p of [...G.s.people]) {
      const a = actors.get(p.id);
      if (!a || !a.visible) continue;
      const dx = (a.gx - k.gx) * U, dz = (a.gy - k.gy) * U;
      const d = Math.hypot(dx, dz);
      if (d > 2.0) continue;
      if (d > 0.4 && (dx * fx + dz * fz) / d < 0.3) continue;   // must be in front of the King
      this.hitPerson(p, a, dx / (d || 1), dz / (d || 1));
      break;
    }
  }
  hitPerson(p, a, nx, nz) {
    const n = (this.hits.get(p.id) || 0) + 1;
    this.hits.set(p.id, n);
    audio.hit();
    p.mood = (p.mood || 0) - 12;
    // knocked back, then they run away
    a.gx += nx * 0.35; a.gy += nz * 0.35;
    a.timer = 0; a.path = null; a.mode = 'idle';
    const pm = this.people.get(p.id);
    if (pm) pm.userData.hurtT = this.t;
    if (n >= HITS_TO_KILL) {
      this.say(a, 'Aargh…', '#ff6a5a');
      this.killPerson(p, a);
    } else {
      this.say(a, ['Ouch!', 'Mercy, my King!', 'Ow! Why?!', 'Please stop!', 'Help!'][Math.min(4, n - 1)], '#fff');
    }
  }
  killPerson(p, a) {
    const pm = this.people.get(p.id);
    if (pm) { this.dead.push({ m: pm, t: 0 }); this.people.delete(p.id); }
    const fam = familyMembers(p.fam).filter((x) => x.id !== p.id);
    removePerson(p);
    actors.delete(p.id);
    for (const x of fam) x.mood = (x.mood || 0) - 30;
    for (const x of G.s.people) x.mood = (x.mood || 0) - 6;
    log(`${fullName(p)} was struck down by the King's own sword. The village is shocked.`, '🗡️');
    toast(`${fullName(p)} has died. The village is shocked and afraid.`, '🗡️');
    this.hits.delete(p.id);
    G.hooks.peopleChanged && G.hooks.peopleChanged();
    void a;
  }
  say(a, text, color) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = 'bold 30px Georgia, serif'; g.textAlign = 'center';
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(text, 128, 42);
    g.fillStyle = color; g.fillText(text, 128, 42);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
    sp.scale.set(2.6, 0.65, 1);
    this.scene.add(sp);
    this.bubbles.push({ sp, a, t: 0 });
  }

  // ---------------------------------------------------------------- update
  blocked(gx, gy) {
    if (gx < -30 || gy < -30 || gx > N + 30 || gy > N + 30) return true;
    if (gx < 0 || gy < 0 || gx >= N || gy >= N) return false;
    const x = Math.floor(gx), y = Math.floor(gy);
    const t = tileAt(x, y);
    if (t === T.WATER) return true;
    const o = occ[y * N + x];
    if (o) { const b = G.rt.bById.get(o); if (b && !BUILDINGS[b.type].walk) return true; }
    const ti = treeAt[y * N + x];
    if (ti) { const tr = G.s.trees[ti - 1]; if (tr && !isStump(tr) && Math.hypot(gx - (tr.x + 0.5 + (tr.ox || 0)), gy - (tr.y + 0.5 + (tr.oy || 0))) < 0.28) return true; }
    return false;
  }
  update(dt) {
    dt = Math.min(dt, 0.05);
    this.t += dt;
    const k = this.king;
    // movement relative to the camera
    let jx = this.joy.x, jy = this.joy.y;
    if (this.keys) {
      if (this.keys.has('a') || this.keys.has('arrowleft')) jx = -1;
      if (this.keys.has('d') || this.keys.has('arrowright')) jx = 1;
      if (this.keys.has('w') || this.keys.has('arrowup')) jy = -1;
      if (this.keys.has('s') || this.keys.has('arrowdown')) jy = 1;
    }
    const mag = Math.min(1, Math.hypot(jx, jy));
    k.moving = mag > 0.1;
    if (k.moving) {
      // camera looks along (-sin yaw, -cos yaw); forward = up on the joystick
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      const mx = (fx * -jy + rx * jx), mz = (fz * -jy + rz * jx);
      const ml = Math.hypot(mx, mz) || 1;
      const sp = 4.2 * mag / U;
      const nx = k.gx + mx / ml * sp * dt, ny = k.gy + mz / ml * sp * dt;
      if (!this.blocked(nx, k.gy)) k.gx = nx;
      if (!this.blocked(k.gx, ny)) k.gy = ny;
      const want = Math.atan2(mx, mz);
      let d = want - k.face; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
      k.face += d * Math.min(1, dt * 12);
      k.walk += dt * 9 * mag;
    }
    if (k.z !== undefined && k.z > 0) { this.vy -= 15 * dt; k.z = Math.max(0, k.z + this.vy * dt); }
    k.cd -= dt;
    if (k.swing) { k.swing += dt * 3.4; if (k.swing >= 1) k.swing = 0; }
    // King model
    const gy0 = this.groundY(k.gx, k.gy);
    const km = this.kingModel;
    km.position.set(k.gx * U, Math.max(gy0, WATER_Y) + (k.z || 0), k.gy * U);
    km.rotation.y = k.face;
    this.animateBody(km.userData, k.moving ? k.walk : 0, k.moving);
    const ud = km.userData;
    if (k.swing) { ud.armR.rotation.x = -2.4 + Math.sin(k.swing * Math.PI) * 2.6; ud.armR.rotation.z = -0.5 * Math.sin(k.swing * Math.PI); }
    else ud.armR.rotation.z = 0;
    // camera behind the King
    const dist = 6.5, h = 1.6;
    const cx = km.position.x + Math.sin(this.yaw) * Math.cos(this.pitch) * dist;
    const cz = km.position.z + Math.cos(this.yaw) * Math.cos(this.pitch) * dist;
    let cy = km.position.y + h + Math.sin(this.pitch) * dist;
    cy = Math.max(cy, this.groundY(cx / U, cz / U) + 0.6, WATER_Y + 0.5);
    const head = new THREE.Vector3(km.position.x, km.position.y + 1.7, km.position.z);
    const want = new THREE.Vector3(cx, cy, cz);
    // don't let the camera go inside walls: pull it in front of anything in the way
    this.ray = this.ray || new THREE.Raycaster();
    const dir = want.clone().sub(head); const len = dir.length(); dir.normalize();
    this.ray.set(head, dir); this.ray.far = len;
    const hit = this.ray.intersectObjects(this.solid, false)[0];
    let best = hit ? hit.distance - 0.4 : len;
    // ...and stay in front of tree crowns too
    for (const [tx, tz, r] of this.treePts) {
      const ox = tx - head.x, oz = tz - head.z;
      const along = ox * dir.x + oz * dir.z;
      if (along < 0.3 || along > best) continue;
      const px = head.x + dir.x * along - tx, pz = head.z + dir.z * along - tz;
      if (px * px + pz * pz < r * r) best = Math.min(best, along - r * 0.7);
    }
    if (best < len) want.copy(head).addScaledVector(dir, Math.max(0.9, best));
    this.camera.position.lerp(want, Math.min(1, dt * 12));
    this.camera.lookAt(km.position.x, km.position.y + 1.7, km.position.z);
    // sun follows the King so shadows stay sharp nearby
    this.sun.position.copy(km.position).addScaledVector(this.lightDir || this.sunDir, 60);
    this.sun.target.position.copy(km.position);
    this.updateDaylight();
    // villagers
    syncActors();
    const seen = new Set();
    for (const p of G.s.people) {
      const a = actors.get(p.id);
      if (!a) continue;
      seen.add(p.id);
      let m = this.people.get(p.id);
      const lk = look(p);
      const key = lk.stage + lk.tunic;
      if (m && m.userData.key !== key) { this.scene.remove(m); m = null; }
      if (!m) { m = personModel(lk); m.userData.key = key; this.scene.add(m); this.people.set(p.id, m); m.userData.lx = a.gx; m.userData.ly = a.gy; }
      m.visible = !!a.visible;
      if (!m.visible) continue;
      const dx = a.gx - m.userData.lx, dy = a.gy - m.userData.ly;
      const moving = Math.hypot(dx, dy) > 0.0005;
      if (moving) m.rotation.y = Math.atan2(dx, dy);
      m.userData.lx = a.gx; m.userData.ly = a.gy;
      m.position.set(a.gx * U, Math.max(this.groundY(a.gx, a.gy), 0.05), a.gy * U);
      this.animateBody(m.userData, moving ? this.t * 9 + p.id : 0, moving, a.mode === 'work' ? a.act : null);
      const hurt = this.t - (m.userData.hurtT || -9) < 0.25;
      m.userData.body.position.y = hurt ? 0.1 : 0;
      m.userData.body.rotation.x = hurt ? -0.4 : 0;
    }
    for (const [id, m] of this.people) if (!seen.has(id)) { this.scene.remove(m); this.people.delete(id); }
    // the fallen sink away
    for (const d of this.dead) { d.t += dt; d.m.rotation.z = Math.min(Math.PI / 2, d.t * 4); d.m.position.y -= d.t > 2 ? dt * 0.5 : 0; }
    this.dead = this.dead.filter((d) => { if (d.t > 4) { this.scene.remove(d.m); return false; } return true; });
    // speech bubbles
    for (const b of this.bubbles) {
      b.t += dt;
      b.sp.position.set(b.a.gx * U, this.groundY(b.a.gx, b.a.gy) + 2.4 + b.t * 0.4, b.a.gy * U);
      b.sp.material.opacity = clamp(2 - b.t, 0, 1);
    }
    this.bubbles = this.bubbles.filter((b) => { if (b.t > 2) { this.scene.remove(b.sp); return false; } return true; });
    // animals, mills, flags, water
    for (const [a, m] of this.animals) { m.position.set(a.x * U, this.groundY(a.x, a.y), a.y * U); m.rotation.y = a.face > 0 ? 0 : Math.PI; }
    for (const sp of this.spinners) sp.rotation.z += dt * 0.9;
    for (const w of this.wheels) w.rotation.z -= dt * 1.2;
    for (const f of this.flags) f.rotation.y = Math.sin(this.t * 3) * 0.25;
    this.water.position.y = WATER_Y + Math.sin(this.t * 1.5) * 0.03;
    this.waterNormal.offset.set(this.t * 0.012, this.t * 0.02);
    if (this.grassTime) this.grassTime.value = this.t;
    // if High is too slow on this iPad, suggest Smooth once
    this.fpsT += dt; this.fpsN++;
    if (this.fpsT > 6 && !this.fpsTold) { this.fpsTold = true; if (this.high && this.fpsN / this.fpsT < 22) toast('Tip: tap ⚡ Smooth at the top for smoother movement on this iPad.', '⚡'); }
  }
  animateBody(ud, phase, moving, act) {
    const s = moving ? Math.sin(phase) : 0;
    ud.hipL.rotation.x = s * 0.6; ud.hipR.rotation.x = -s * 0.6;
    ud.armL.rotation.x = -s * 0.5;
    if (act && !moving) ud.armR.rotation.x = -1.2 + Math.sin(this.t * 7) * 0.8;
    else if (!ud.sword) ud.armR.rotation.x = s * 0.5;
    else if (!this.king.swing) ud.armR.rotation.x = -0.4 + s * 0.3;
  }
  updateDaylight() {
    const dayT = clamp((Date.now() - G.s.day.start) / DAY_MS, 0, 1);
    // sun rises in the east, peaks at noon, sets in the evening; after 21:00 it is below the horizon
    const el = Math.sin(clamp(dayT / 0.93, 0, 1) * Math.PI) * 1.05 - (dayT > 0.93 ? (dayT - 0.93) * 6 : 0) + (dayT < 0.03 ? -0.05 : 0);
    const az = 0.6 + dayT * 2.2;
    this.sunDir.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
    const T = (a, b2, c, d) => new THREE.Color(a).lerp(new THREE.Color(b2), c).lerp(new THREE.Color(d[0]), d[1]);
    const up = clamp(this.sunDir.y * 3, 0, 1);
    const night = clamp(1 - this.sunDir.y * 6, 0, 1) * (this.sunDir.y < 0.17 ? 1 : 0);
    const dusk = clamp(1 - Math.abs(this.sunDir.y - 0.08) * 6, 0, 1);
    this.skyU.top.value.copy(T(0x3d8fd9, 0x3b5a99, dusk, [0x070b1e, night]));
    this.skyU.horizon.value.copy(T(0xbfe0f5, 0xffa868, dusk, [0x1c2650, night]));
    this.skyU.ground.value.copy(T(0x7a9a62, 0x7a6a50, dusk, [0x0a0f1a, night]));
    this.skyU.sunCol.value.setRGB(1, 0.8 + 0.15 * up, 0.55 + 0.4 * up);
    this.skyU.sunVis.value = clamp(this.sunDir.y * 8 + 0.3, 0, 1);
    this.stars.material.opacity = night;
    this.stars.position.copy(this.camera.position);
    // by day the sun lights the village; by night a soft blue moon does
    if (this.sunDir.y > 0.02) {
      this.lightDir = this.sunDir;
      this.sun.intensity = 2.8 * up;
      this.sun.color.setRGB(1, 0.75 + 0.25 * up, 0.55 + 0.42 * up);
    } else {
      this.lightDir = (this.moonDir = this.moonDir || new THREE.Vector3(-0.5, 0.75, -0.3).normalize());
      this.sun.intensity = 0.55 * night;
      this.sun.color.setRGB(0.6, 0.7, 1.0);
    }
    this.hemi.intensity = 0.15 + 0.25 * up;
    this.renderer.toneMappingExposure = 0.5 + 0.22 * up + night * 0.3;
    this.scene.fog.color.copy(this.skyU.horizon.value).lerp(new THREE.Color(0x9fb8c8), 0.3 * up);
    WINDOW_MAT.emissive.setRGB(night > 0.05 || dayT > 0.86 ? 2.2 : 0, night > 0.05 || dayT > 0.86 ? 1.4 : 0, night > 0.05 || dayT > 0.86 ? 0.5 : 0);
    // refresh the sky reflections now and then
    this.envT = (this.envT || 99) + 1;
    if (this.envT > 300 || !this.env) {
      this.envT = 0;
      const old = this.env;
      this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 500);
      this.scene.environment = this.env.texture;
      this.scene.environmentIntensity = 0.25 + 0.25 * up;
      if (old) old.dispose();
    }
  }
  render() {
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }

  // waving grass blades over the meadows
  addGrass() {
    const count = this.high ? 26000 : 9000;
    const blade = new THREE.PlaneGeometry(0.08, 0.36, 1, 3);
    const p = blade.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.18; p.setX(i, p.getX(i) * (1 - y / 0.4)); p.setY(i, y); }
    const nrm = blade.attributes.normal; for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);   // lit like the ground
    const matG = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.3 });
    this.grassTime = { value: 0 };
    matG.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.grassTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float h = position.y;
        vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        transformed.x += sin(uTime * 1.8 + wp.x * 0.35 + wp.z * 0.2) * 0.12 * h;
        transformed.z += cos(uTime * 1.3 + wp.z * 0.3) * 0.06 * h;`);
    };
    const im = new THREE.InstancedMesh(blade, matG, count);
    im.receiveShadow = true;
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), C = new THREE.Color(), E = new THREE.Euler();
    let n = 0, tries = 0;
    while (n < count && tries++ < count * 4) {
      const gx = -8 + Math.random() * (N + 16), gy = -8 + Math.random() * (N + 16);
      const inside = gx >= 0 && gy >= 0 && gx < N && gy < N;
      if (inside) {
        const t = tileAt(Math.floor(gx), Math.floor(gy));
        if (t !== T.GRASS) continue;
        if (occ[Math.floor(gy) * N + Math.floor(gx)]) continue;
      } else if (Math.abs(gy - riverCenter(clamp(gx, 0, N))) < 2.6) continue;
      P.set(gx * U, (inside ? heightAt(gx, gy) * HS : -0.05) - 0.02, gy * U);
      E.set(0, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3); q.setFromEuler(E);
      const sc = 0.6 + Math.random() * 0.8;
      S.set(sc, sc * (0.7 + Math.random() * 0.6), sc);
      M.compose(P, q, S);
      im.setMatrixAt(n, M);
      im.setColorAt(n, C.setHSL(0.25 + Math.random() * 0.05, 0.6, 0.22 + Math.random() * 0.12));
      n++;
    }
    im.count = n;
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
    this.scene.add(im);
  }
}

export { stageOf, esc };

// ---------------------------------------------------------------- generated textures
let grassTex = null;
function grassDetail() {
  if (grassTex) return grassTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) {
    const v = 170 + Math.random() * 85 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    const x = Math.random() * 256, y = Math.random() * 256;
    g.fillRect(x, y, 1.5, 3 + Math.random() * 4);
  }
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 10 + Math.random() * 30, 0, Math.PI * 2); g.fill(); }
  grassTex = new THREE.CanvasTexture(c);
  grassTex.wrapS = grassTex.wrapT = THREE.RepeatWrapping;
  grassTex.colorSpace = THREE.SRGBColorSpace;
  grassTex.anisotropy = 8;
  return grassTex;
}
function waterNormals() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  const h = new Float32Array(S * S);
  const waves = Array.from({ length: 14 }, () => [Math.random() * 6.28, (Math.random() * 6 + 2) | 0, (Math.random() * 6 + 1) | 0, Math.random() * 0.6 + 0.2]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const [ph, fx, fy, a] of waves) v += Math.sin((x / S * fx + y / S * fy) * Math.PI * 2 + ph) * a;
    h[y * S + x] = v;
  }
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)];
    const dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
    const nx = -dx * 0.5, ny = -dy * 0.5, nz = 1, l = Math.hypot(nx, ny, nz);
    const i = (y * S + x) * 4;
    img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
