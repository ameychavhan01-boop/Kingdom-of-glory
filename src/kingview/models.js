// 3D models for King View, built from simple shapes (no model files): houses, castle, market, trees, people, the King.
import * as THREE from '../lib/three.module.min.js';
import { BUILDINGS } from '../core/config.js';

export const U = 2;            // metres per village tile
const texCache = new Map();
const matCache = new Map();

// ---------------------------------------------------------------- canvas textures
function canvasTex(key, w, h, draw) {
  if (texCache.has(key)) return texCache.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
const rnd = (() => { let s = 7; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; })();
export const TEX = {
  planks: () => canvasTex('planks', 128, 128, (g, w, h) => {
    g.fillStyle = '#a8713f'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      g.fillStyle = `hsl(28,45%,${36 + rnd() * 10}%)`; g.fillRect(0, y + 1, w, 14);
      g.fillStyle = 'rgba(60,30,10,0.6)'; g.fillRect(0, y, w, 2);
      for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(70,40,15,0.25)'; g.fillRect(rnd() * w, y + 4 + rnd() * 8, 20 + rnd() * 30, 1); }
    }
  }),
  plaster: () => canvasTex('plaster', 128, 128, (g, w, h) => {
    g.fillStyle = '#efe1c0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(150,120,80,${rnd() * 0.08})`; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
    g.fillStyle = '#5a3a22';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillRect(w / 2 - 4, 0, 8, h);
    g.save(); g.translate(0, h); g.rotate(-Math.atan2(h, w / 2)); g.fillRect(0, -3, Math.hypot(w / 2, h), 6); g.restore();
  }),
  stone: () => canvasTex('stone', 128, 128, (g, w, h) => {
    g.fillStyle = '#9d988d'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 16, r++) for (let x = (r % 2) * -16; x < w; x += 32) {
      g.fillStyle = `hsl(40,6%,${54 + rnd() * 14}%)`; g.fillRect(x + 1, y + 1, 30, 14);
    }
  }),
  thatch: () => canvasTex('thatch', 128, 128, (g, w, h) => {
    g.fillStyle = '#c9a04a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { g.strokeStyle = `hsla(42,55%,${30 + rnd() * 35}%,0.7)`; g.beginPath(); const x = rnd() * w, y = rnd() * h; g.moveTo(x, y); g.lineTo(x + rnd() * 3 - 1.5, y + 10 + rnd() * 10); g.stroke(); }
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(90,60,20,0.35)'; g.fillRect(0, y, w, 3); }
  }),
  tiles: () => canvasTex('tiles', 128, 128, (g, w, h) => {
    g.fillStyle = '#a8432f'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 16, r++) for (let x = (r % 2) * -10; x < w; x += 20) {
      g.fillStyle = `hsl(10,${50 + rnd() * 10}%,${36 + rnd() * 10}%)`; g.beginPath(); g.ellipse(x + 10, y + 10, 10, 9, 0, 0, Math.PI); g.fill();
    }
  }),
  slate: () => canvasTex('slate', 128, 128, (g, w, h) => {
    g.fillStyle = '#56657d'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 14, r++) for (let x = (r % 2) * -12; x < w; x += 24) { g.fillStyle = `hsl(218,16%,${34 + rnd() * 12}%)`; g.fillRect(x + 1, y + 1, 22, 12); }
  }),
  cobble: () => canvasTex('cobble', 128, 128, (g, w, h) => {
    g.fillStyle = '#a99e86'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) { g.fillStyle = `hsl(40,12%,${58 + rnd() * 16}%)`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 6 + rnd() * 4, 5 + rnd() * 3, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  }),
  wheat: () => canvasTex('wheat', 128, 128, (g, w, h) => {
    g.fillStyle = '#b98a2a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) { g.fillStyle = `hsl(44,${60 + rnd() * 20}%,${45 + rnd() * 25}%)`; g.fillRect(rnd() * w, rnd() * h, 2, 5); }
  }),
};

export function mat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}
export const col = (c, extra = {}) => mat('c' + c + JSON.stringify(extra), () => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, color: c, ...extra }));
function texMat(name, rx = 1, ry = 1, tint = 0xffffff) {
  return mat(`t${name}${rx}x${ry}${tint}`, () => {
    const t = TEX[name]().clone();
    t.needsUpdate = true;
    t.repeat.set(rx, ry);
    return new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, map: t, color: tint });
  });
}
export const WINDOW_MAT = new THREE.MeshStandardMaterial({ roughness: 0.15, metalness: 0.2, color: 0x34495e, emissive: 0x000000 });

// ---------------------------------------------------------------- shape helpers
function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cyl(rt, rb, h, material, x = 0, y = 0, z = 0, seg = 12) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function cone(r, h, material, x = 0, y = 0, z = 0, seg = 12) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, seg), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  return m;
}
// gable roof: ridge along X, width (x) w, depth (z) d, height h, overhang o
function gable(w, d, h, material, y, alongZ = false, o = 0.35) {
  const W = (alongZ ? d : w) + o * 2, D = (alongZ ? w : d) + o * 2;
  const shape = new THREE.Shape();
  shape.moveTo(-D / 2, 0); shape.lineTo(D / 2, 0); shape.lineTo(0, h); shape.lineTo(-D / 2, 0);
  const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
  g.translate(0, 0, -W / 2);
  g.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, material);
  m.position.y = y;
  if (alongZ) m.rotation.y = Math.PI / 2;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
function pyramid(w, h, material, y) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(w * 0.72, h, 4), material);
  m.rotation.y = Math.PI / 4;
  m.position.y = y + h / 2;
  m.castShadow = true;
  return m;
}
// window on a wall facing +z (or rotated)
function windowMesh(w, h) {
  const g = new THREE.Group();
  const frame = box(w + 0.14, h + 0.14, 0.08, col(0x5a3a22));
  const glass = box(w, h, 0.1, WINDOW_MAT);
  frame.position.y = 0; glass.position.y = 0.07;
  g.add(frame, glass);
  const bar = box(0.05, h, 0.12, col(0x5a3a22)); bar.position.y = 0.07; g.add(bar);
  g.userData.window = true;
  return g;
}
function door(w, h) { return box(w, h, 0.12, col(0x6b4226)); }

// put windows on the 4 walls of a house body (w x d), at height y
function decorateWalls(group, w, d, y, wh = 0.8, doorSide = 1) {
  const add = (m, x, z, ry) => { m.position.x = x; m.position.z = z; m.rotation.y = ry; group.add(m); };
  const dm = door(0.95, 1.85); add(dm, -w * 0.2, d / 2 + 0.02 * doorSide, 0);
  const sides = [[0, d / 2 + 0.03, 0], [0, -d / 2 - 0.03, Math.PI], [w / 2 + 0.03, 0, Math.PI / 2], [-w / 2 - 0.03, 0, -Math.PI / 2]];
  sides.forEach(([x, z, ry], i) => {
    const off = i === 0 ? w * 0.22 : 0;
    const win = windowMesh(0.7, wh); win.position.y = y;
    add(win, x + (i < 2 ? off : 0), z + (i >= 2 ? 0 : 0), ry);
  });
}

// ---------------------------------------------------------------- buildings
export function buildingModel(b) {
  const def = BUILDINGS[b.type];
  const [fw, fh] = def.size;
  const W = fw * U, D = fh * U;
  const g = new THREE.Group();
  const L = b.level || 1;
  const f = FACTORY[b.type] || genericHall;
  f(g, W, D, L, b);
  g.position.set((b.x + fw / 2) * U, 0, (b.y + fh / 2) * U);
  return g;
}

function cottage(g, W, D, L, b) {
  const w = W * 0.78, d = D * 0.78, h = L >= 3 ? 4.2 : 2.9;
  const base = L >= 2 ? 0.4 : 0;
  if (base) g.add(box(w + 0.3, base, d + 0.3, texMat('stone', 2, 0.3)));
  g.add(box(w, h, d, L === 1 ? texMat('planks', 2, 1.4) : texMat('plaster', 2, L >= 3 ? 2 : 1.2), 0, base));
  decorateWalls(g, w, d, base + 1.3);
  if (L >= 3) { const w2 = windowMesh(0.6, 0.7); w2.position.set(w * 0.2, base + 3.1, d / 2 + 0.04); g.add(w2); }
  const roofMat = L === 1 ? texMat('thatch', 2, 2) : texMat('tiles', 2, 2, L >= 3 ? 0xcc9988 : 0xffffff);
  g.add(gable(w, d, 2.1, roofMat, base + h, (b.id || 0) % 2 === 0));
  if (L >= 2) g.add(box(0.5, 2.4, 0.5, texMat('stone', 0.5, 1), w * 0.25, base + h + 0.4, -d * 0.2));
}

function castle(g, W, D, L) {
  const stone = texMat('stone', 4, 1.5);
  const wallH = 3.4 + L * 0.25, th = 0.9;
  const half = W / 2 - 0.6;
  // courtyard
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(W - 1, D - 1), texMat('cobble', 3, 3));
  yard.rotation.x = -Math.PI / 2; yard.position.y = 0.03; yard.receiveShadow = true; g.add(yard);
  // curtain walls with a gate gap on the +z side
  g.add(box(W - 1.2, wallH, th, stone, 0, 0, -half));
  g.add(box(th, wallH, D - 1.2, stone, -half, 0, 0));
  g.add(box(th, wallH, D - 1.2, stone, half, 0, 0));
  g.add(box((W - 1.2) / 2 - 1.2, wallH, th, stone, -(W - 1.2) / 4 - 0.6, 0, half));
  g.add(box((W - 1.2) / 2 - 1.2, wallH, th, stone, (W - 1.2) / 4 + 0.6, 0, half));
  g.add(box(2.6, 1.0, th, stone, 0, wallH - 1.0, half)); // arch over the gate
  // crenellations
  const cren = col(0xb3ada0);
  for (let i = -half; i <= half; i += 0.9) {
    g.add(box(0.45, 0.5, 0.45, cren, i, wallH, -half)); g.add(box(0.45, 0.5, 0.45, cren, i, wallH, half));
    g.add(box(0.45, 0.5, 0.45, cren, -half, wallH, i)); g.add(box(0.45, 0.5, 0.45, cren, half, wallH, i));
  }
  // corner towers
  const roof = col(L >= 5 ? 0x2d4f9e : 0x3f5fae);
  for (const [x, z] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
    g.add(cyl(1.0, 1.1, wallH + 2, texMat('stone', 2, 2), x, 0, z));
    g.add(cone(1.35, 2.6, roof, x, wallH + 2, z));
  }
  // keep
  const kh = 6.5 + L * 0.5;
  g.add(box(3.4, kh, 3.4, texMat('stone', 2, 3), 0, 0, -0.4));
  for (const [x, z, r] of [[0, 1.33, 0], [1.73, -0.4, Math.PI / 2], [-1.73, -0.4, -Math.PI / 2]]) {
    for (const y of [3, kh - 1.6]) { const w = windowMesh(0.5, 0.9); w.position.set(x, y, z); w.rotation.y = r; g.add(w); }
  }
  for (let i = -1.5; i <= 1.5; i += 0.75) { g.add(box(0.4, 0.5, 0.4, cren, i, kh, 1.3)); g.add(box(0.4, 0.5, 0.4, cren, i, kh, -2.1)); }
  g.add(cyl(0.8, 0.8, 1.8, texMat('stone', 1, 1), 0, kh, -0.4));
  g.add(cone(1.1, 2.4, col(L >= 6 ? 0xc9a227 : 0x3f5fae), 0, kh + 1.8, -0.4));
  // royal banners
  const blue = col(0x2f6fd1, { side: THREE.DoubleSide });
  for (const x of [-1.1, 1.1]) { const ban = box(0.8, 2.2, 0.05, blue, x, wallH - 2.6, half + 0.5); g.add(ban); }
  // flag on top
  g.add(cyl(0.05, 0.05, 2, col(0x4a3a2a), 0, kh + 4.2, -0.4));
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), col(0x2f6fd1, { side: THREE.DoubleSide }));
  flag.position.set(0.65, kh + 5.8, -0.4); g.add(flag); g.userData.flag = flag;
  // gate doors
  const gd = box(2.2, 2.6, 0.15, col(0x4a3020)); gd.position.set(0, 0, half + 0.2); g.add(gd); gd.rotation.y = 0;
}

function market(g, W, D) {
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.3, D - 0.3), texMat('cobble', 4, 4));
  plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.04; plaza.receiveShadow = true; g.add(plaza);
  wellModel(g, 0, 0);
  const stalls = [[-W / 2 + 1.6, -D / 2 + 1.4, 0xd64541], [W / 2 - 1.6, -D / 2 + 1.4, 0x2e6db4], [-W / 2 + 1.6, D / 2 - 1.4, 0x3c8d40], [W / 2 - 1.6, D / 2 - 1.4, 0x8e44ad]];
  for (const [x, z, c] of stalls) {
    const s = new THREE.Group();
    s.add(box(2, 0.9, 1, texMat('planks', 1, 0.5), 0, 0, 0));
    for (const [px, pz] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) s.add(cyl(0.05, 0.05, 2.3, col(0x5a3a22), px, 0, pz, 6));
    const aw = box(2.3, 0.08, 1.6, col(c), 0, 2.3, 0); aw.rotation.x = 0.25; s.add(aw);
    for (let i = 0; i < 6; i++) { const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), col([0xe74c3c, 0xf1c40f, 0x27ae60, 0xe67e22][i % 4])); fruit.position.set(-0.7 + i * 0.28, 1.0, 0); s.add(fruit); }
    s.position.set(x, 0, z);
    s.lookAt(0, 0, 0); s.rotation.x = 0; s.rotation.z = 0;
    g.add(s);
  }
}
function wellModel(g, x, z) {
  g.add(cyl(0.75, 0.8, 0.9, texMat('stone', 2, 0.5), x, 0, z, 14));
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.6, 14), col(0x2d5f86)); water.rotation.x = -Math.PI / 2; water.position.set(x, 0.85, z); g.add(water);
  g.add(box(0.12, 2, 0.12, col(0x5a3a22), x - 0.7, 0, z)); g.add(box(0.12, 2, 0.12, col(0x5a3a22), x + 0.7, 0, z));
  const r = gable(1.6, 1.2, 0.7, texMat('tiles', 1, 1), 2);
  r.position.x = x; r.position.z = z; g.add(r);
}

function farm(g, W, D) {
  const field = new THREE.Mesh(new THREE.BoxGeometry(W * 0.62, 0.38, D - 0.4), texMat('wheat', 3, 4));
  field.position.set(-W * 0.17, 0.19, 0); field.receiveShadow = true; g.add(field);
  // barn
  const barn = new THREE.Group();
  barn.add(box(1.5, 2.2, 2.2, mat('barn', () => new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, map: TEX.planks(), color: 0xd06a50 }))));
  barn.add(gable(1.5, 2.2, 1.3, col(0x6b4c3a), 2.2, true));
  const bd = door(0.8, 1.5); bd.position.set(0, 0, 1.12); barn.add(bd);
  barn.position.set(W / 2 - 1.0, 0, -D / 2 + 1.4);
  g.add(barn);
  // fence around the animal pen
  const fx0 = W * 0.2, fx1 = W / 2 - 0.1, fz0 = -D / 2 + 3, fz1 = D / 2 - 0.1;
  const rail = col(0x8a6238);
  for (const [a, b2, c, d] of [[fx0, fz0, fx1, fz0], [fx1, fz0, fx1, fz1], [fx1, fz1, fx0, fz1], [fx0, fz1, fx0, fz0]]) {
    const len = Math.hypot(c - a, d - b2);
    const r = box(len, 0.08, 0.08, rail, (a + c) / 2, 0.75, (b2 + d) / 2); r.rotation.y = -Math.atan2(d - b2, c - a); g.add(r);
    for (let t = 0; t <= len; t += 1) g.add(box(0.1, 0.9, 0.1, rail, a + (c - a) * t / len, 0, b2 + (d - b2) * t / len));
  }
  const hay = cyl(0.55, 0.55, 0.9, col(0xe3c25a), W / 2 - 0.8, 0, -D / 2 + 3.6, 12); hay.rotation.z = Math.PI / 2; hay.position.y = 0.55; g.add(hay);
}

function windmill(g, W) {
  g.add(cyl(1.0, 1.5, 5.6, col(0xe8e0cc), 0, 0, 0, 10));
  g.add(cone(1.3, 1.7, col(0x7a4a2a), 0, 5.6, 0, 10));
  const d = door(0.8, 1.6); d.position.set(0, 0, 1.48); g.add(d);
  const hub = new THREE.Group();
  hub.position.set(0, 5.2, 1.3);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.add(box(0.12, 3.8, 0.08, col(0x5a3a22), 0, 0, 0));
    arm.add(box(0.75, 2.8, 0.04, col(0xf5ecd6, { side: THREE.DoubleSide }), 0.42, 0.9, 0));
    arm.rotation.z = i * Math.PI / 2;
    hub.add(arm);
  }
  g.add(hub);
  g.userData.spin = hub;
  void W;
}

function watermill(g, W, D, L, b) {
  cottage(g, W, D, 2, b);
  const wheel = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.1, 6, 20), col(0x5a3a22));
  wheel.add(rim);
  for (let i = 0; i < 8; i++) { const sp = box(0.12, 2.6, 0.12, col(0x6b4a2a), 0, -1.3, 0); sp.rotation.z = i * Math.PI / 4; const p = new THREE.Group(); p.add(sp); p.rotation.z = i * Math.PI / 4; wheel.add(box(0.5, 0.3, 0.5, col(0x8a6238), Math.cos(i * Math.PI / 4) * 1.3, Math.sin(i * Math.PI / 4) * 1.3 - 0.15, 0)); }
  if (b.dir === 'x') { wheel.position.set(W / 2 + 0.4, 1.2, 0); wheel.rotation.y = Math.PI / 2; } else wheel.position.set(0, 1.2, D / 2 + 0.4);
  g.add(wheel);
  g.userData.wheel = wheel;
}

function chapel(g, W, D) {
  g.add(box(W * 0.62, 3.6, D * 0.68, texMat('stone', 2, 1.5, 0xf0ece0), -W * 0.08, 0, D * 0.1));
  g.add(gable(W * 0.62, D * 0.68, 2.4, texMat('slate', 2, 2), 3.6, true).translateX(0));
  g.children[g.children.length - 1].position.set(-W * 0.08, 3.6, D * 0.1);
  const t = new THREE.Group();
  t.add(box(1.3, 6, 1.3, texMat('stone', 1, 3, 0xf0ece0)));
  t.add(pyramid(1.6, 3, texMat('slate', 1, 1), 6));
  t.add(box(0.06, 1, 0.06, col(0xd4a837), 0, 9, 0)); t.add(box(0.5, 0.06, 0.06, col(0xd4a837), 0, 9.6, 0));
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), col(0xd4a837)); bell.position.y = 4.6; t.add(bell);
  t.position.set(W * 0.3, 0, -D * 0.3);
  g.add(t);
  const d = door(1, 2); d.position.set(-W * 0.08, 0, D * 0.44 + 0.05); g.add(d);
  for (const x of [-1.4, 0, 1.4]) { const win = windowMesh(0.35, 1.2); win.position.set(W * 0.23, 1.6, D * 0.1 + x * 0.6); win.rotation.y = Math.PI / 2; g.add(win); }
}

function watchtower(g, W) {
  const H = 6;
  for (const [x, z] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) g.add(box(0.18, H, 0.18, col(0x5a3a22), x, 0, z));
  g.add(box(1.8, 0.2, 1.8, texMat('planks', 1, 1), 0, H, 0));
  g.add(box(1.8, 0.7, 0.08, texMat('planks', 1, 0.4), 0, H + 0.2, 0.86)); g.add(box(1.8, 0.7, 0.08, texMat('planks', 1, 0.4), 0, H + 0.2, -0.86));
  g.add(pyramid(2.2, 1.4, col(0xa8432f), H + 1.8));
  for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) g.add(box(0.1, 1.8, 0.1, col(0x5a3a22), x, H, z));
  void W;
}

function fishery(g, W, D, L, b) {
  g.add(box(W * 0.5, 2.2, D * 0.45, texMat('planks', 1, 1), -W * 0.2, 0, -D * 0.2));
  g.add(gable(W * 0.5, D * 0.45, 1.4, texMat('thatch', 1, 1), 2.2));
  g.children[g.children.length - 1].position.set(-W * 0.2, 2.2, -D * 0.2);
  const deckLen = 4.5;
  const deck = box(1.2, 0.15, deckLen, texMat('planks', 0.5, 2), 0, 0.15, 0);
  if (b.dir === 'x') { deck.rotation.y = Math.PI / 2; deck.position.set(W / 2 + deckLen / 2 - 1, 0.15, 0.6); } else deck.position.set(0.6, 0.15, D / 2 + deckLen / 2 - 1);
  g.add(deck);
}

function genericHall(g, W, D, L, b) {
  const look = {
    forge: [texMat('stone', 2, 1), texMat('slate', 2, 2), 2.8], bakery: [texMat('stone', 2, 1, 0xf2c4a6), texMat('tiles', 2, 2), 2.8],
    tavern: [texMat('plaster', 2, 2), texMat('tiles', 2, 2, 0xb88070), 4.4], lumber: [texMat('planks', 2, 1), texMat('thatch', 2, 2), 2.4],
    workshop: [texMat('planks', 2, 1), col(0x8a6a4a), 2.6], granary: [texMat('planks', 2, 1, 0xdcb98a), texMat('thatch', 2, 2), 3],
    barracks: [texMat('stone', 3, 1), texMat('tiles', 3, 2), 3.2], stables: [texMat('planks', 3, 1), col(0x6b4c3a), 2.8],
    archery: [texMat('planks', 1, 1), col(0x3c7a3a), 2.4], siege: [texMat('planks', 3, 1), col(0x6f5a44), 3],
    quarry: [texMat('stone', 1, 1), col(0x8a6a4a), 2], mine: [texMat('stone', 1, 1), col(0x6b5a3e), 2.2],
  }[b.type] || [texMat('planks', 2, 1), texMat('thatch', 2, 2), 2.6];
  const big = W > 5;
  const w = big ? W * 0.85 : W * 0.7, d = big ? D * 0.45 : D * 0.7;
  const z = big ? -D * 0.22 : 0;
  const body = box(w, look[2], d, look[0], 0, 0, z);
  g.add(body);
  const roof = gable(w, d, 1.8, look[1], look[2]);
  roof.position.z = z; g.add(roof);
  const dm = door(1, 1.9); dm.position.set(0, 0, z + d / 2 + 0.05); g.add(dm);
  for (const x of [-w * 0.32, w * 0.32]) { const win = windowMesh(0.7, 0.8); win.position.set(x, 1.3, z + d / 2 + 0.05); g.add(win); }
  if (b.type === 'forge' || b.type === 'bakery' || b.type === 'tavern') g.add(box(0.6, 2.6, 0.6, texMat('stone', 0.5, 1), w * 0.3, look[2], z - d * 0.2));
  if (b.type === 'forge') { g.add(box(0.5, 0.5, 0.5, col(0xff8a3a, { emissive: 0xff6a1a }), -0.8, 0, z + d / 2 + 0.6)); g.add(box(0.6, 0.6, 0.4, col(0x2c2c30), 0.8, 0, z + d / 2 + 1)); }
  if (b.type === 'quarry' || b.type === 'mine') for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.5 + i * 0.12), col(0x8f8c88, { flatShading: true })); r.position.set(-W / 3 + i * 0.6, 0.4, D / 3 - (i % 2)); r.castShadow = true; g.add(r); }
  if (b.type === 'archery') for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.15, 16), col(0xd64541)); t.rotation.x = Math.PI / 2; t.position.set(-W / 3 + i * W / 3, 1.2, D / 2 - 0.8); g.add(t); }
  if (big && b.type !== 'archery') { const yard = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, D * 0.45), col(0xc8b48a)); yard.rotation.x = -Math.PI / 2; yard.position.set(0, 0.04, D * 0.26); yard.receiveShadow = true; g.add(yard); }
}
function garden(g) { const bed = box(1.6, 0.25, 1.6, col(0x6b4a2a)); g.add(bed); for (let i = 0; i < 16; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), col([0xe84a5f, 0xf6d743, 0xff8fb1, 0xffffff, 0xb07cf0][i % 5])); f.position.set(-0.6 + (i % 4) * 0.4, 0.45, -0.6 + Math.floor(i / 4) * 0.4); g.add(f); } }
function statue(g) { g.add(box(1.2, 1, 1.2, texMat('stone', 1, 1))); g.add(cyl(0.3, 0.45, 1.6, col(0x9fa6ad), 0, 1, 0, 8)); const h = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), col(0xb3bac1)); h.position.y = 2.9; g.add(h); g.add(cyl(0.3, 0.3, 0.2, col(0xf2c94c), 0, 3.15, 0, 8)); }
function well(g) { wellModel(g, 0, 0); }

const FACTORY = { cottage, castle, market, farm, windmill, watermill, chapel, watchtower, fishery, garden, statue, well };

// ---------------------------------------------------------------- trees (instanced)
export function makeTrees(list) {
  // list: [{x, z, k, s}]
  const group = new THREE.Group();
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.24, 1.8, 6); trunkGeo.translate(0, 0.9, 0);
  // soft, lumpy leaf clumps (smooth shading looks far nicer than flat facets)
  const blobGeo = new THREE.SphereGeometry(1, 12, 9);
  { const bp = blobGeo.attributes.position; let sd = 5; const rr = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
    const bump = new Map();
    for (let i = 0; i < bp.count; i++) { const k = `${bp.getX(i).toFixed(3)},${bp.getY(i).toFixed(3)},${bp.getZ(i).toFixed(3)}`; if (!bump.has(k)) bump.set(k, 0.88 + rr() * 0.24); const f = bump.get(k); bp.setXYZ(i, bp.getX(i) * f, bp.getY(i) * f, bp.getZ(i) * f); }
    blobGeo.computeVertexNormals(); }
  const coneGeo = new THREE.ConeGeometry(1, 1.8, 8); coneGeo.translate(0, 0.9, 0);
  const trunks = list.length, blobs = list.filter((t) => t.k !== 'pine').length * 4, cones = list.filter((t) => t.k === 'pine').length * 3;
  const mk = (geo, n, material) => { const m = new THREE.InstancedMesh(geo, material, Math.max(1, n)); m.castShadow = true; m.receiveShadow = true; m.count = 0; group.add(m); return m; };
  const tm = mk(trunkGeo, trunks, new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, color: 0xffffff }));
  const bm = mk(blobGeo, blobs, new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, color: 0xffffff }));
  const cm = mk(coneGeo, cones, new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, color: 0xffffff, flatShading: true }));
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color();
  const put = (im, x, y, z, sx, sy, sz, color) => { P.set(x, y, z); S.set(sx, sy, sz); M.compose(P, q, S); im.setMatrixAt(im.count, M); im.setColorAt(im.count, C.set(color)); im.count++; };
  let seed = 3;
  const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (const t of list) {
    const s = t.s || 1;
    put(tm, t.x, t.y || 0, t.z, s, s * (t.k === 'pine' ? 0.8 : 1), s, t.k === 'birch' ? 0xeeeeea : 0x6b4a2a);
    if (t.k === 'pine') {
      for (let i = 0; i < 3; i++) put(cm, t.x, (t.y || 0) + s * (1 + i * 1.0), t.z, s * (1.5 - i * 0.35), s * 1.1, s * (1.5 - i * 0.35), [0x2f6b3a, 0x3a7d44, 0x4a9250][i]);
    } else {
      const green = t.k === 'birch' ? [0x8fbf3a, 0x7aaf32] : [0x3f8a2a, 0x4f9a33, 0x36802a];
      for (let i = 0; i < 4; i++) {
        const a = i * 1.7 + r(), rr = i === 3 ? 0 : 0.6 * s;
        put(bm, t.x + Math.cos(a) * rr, (t.y || 0) + s * (2.1 + (i === 3 ? 0.9 : r() * 0.4)), t.z + Math.sin(a) * rr, s * (0.95 + r() * 0.3), s * (0.85 + r() * 0.2), s * (0.95 + r() * 0.3), green[i % green.length]);
      }
      if (t.k === 'apple') for (let i = 0; i < 3; i++) put(bm, t.x + (r() - 0.5) * 1.4 * s, (t.y || 0) + s * (2 + r()), t.z + (r() - 0.5) * 1.4 * s + 0.9 * s, 0.12, 0.12, 0.12, 0xd9382c);
    }
  }
  for (const im of [tm, bm, cm]) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
  return group;
}

// ---------------------------------------------------------------- people
const skinMats = new Map();
export function personModel(look, opts = {}) {
  const g = new THREE.Group();
  const sc = look.stage === 0 ? 0.45 : look.stage === 1 ? 0.65 : 1;
  const tunic = col(new THREE.Color(look.tunic || '#8c8c8c').getHex());
  const skin = skinMats.get(look.skin) || (skinMats.set(look.skin, new THREE.MeshStandardMaterial({ roughness: 0.88, metalness: 0, color: look.skin })), skinMats.get(look.skin));
  const hairC = look.stage === 3 ? '#d8d8d8' : look.hair;
  const hair = col(new THREE.Color(hairC).getHex());
  const legs = col(0x4a3a2a);
  const body = new THREE.Group();
  const legL = box(0.18, 0.75, 0.2, legs, -0.13, -0.75, 0); const legR = box(0.18, 0.75, 0.2, legs, 0.13, -0.75, 0);
  const hipL = new THREE.Group(); hipL.position.y = 0.8; hipL.add(legL); legL.position.y = -0.75;
  const hipR = new THREE.Group(); hipR.position.y = 0.8; hipR.add(legR); legR.position.y = -0.75;
  body.add(hipL, hipR);
  if (look.female) body.add(cyl(0.22, 0.42, 0.95, tunic, 0, 0.35, 0, 10));
  body.add(cyl(0.24, 0.27, 0.65, tunic, 0, 0.8, 0, 10));
  const armL = new THREE.Group(), armR = new THREE.Group();
  armL.position.set(-0.32, 1.38, 0); armR.position.set(0.32, 1.38, 0);
  armL.add(box(0.13, 0.6, 0.13, tunic, 0, -0.6, 0)); armR.add(box(0.13, 0.6, 0.13, tunic, 0, -0.6, 0));
  body.add(armL, armR);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), skin); head.position.y = 1.68; head.castShadow = true; body.add(head);
  const hairM = new THREE.Mesh(new THREE.SphereGeometry(0.235, 12, 8, 0, Math.PI * 2, 0, Math.PI * (look.female ? 0.62 : 0.5)), hair);
  hairM.position.y = 1.7; hairM.rotation.x = -0.25; body.add(hairM);
  if (look.female && look.stage >= 2) { const coif = new THREE.Mesh(new THREE.SphereGeometry(0.245, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.35), col(0xf3ead8)); coif.position.y = 1.72; body.add(coif); }
  const eyes = col(0x222222);
  for (const x of [-0.08, 0.08]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 4), eyes); e.position.set(x, 1.72, 0.2); body.add(e); }
  body.scale.setScalar(sc);
  g.add(body);
  g.userData = { body, hipL, hipR, armL, armR, head, sc };
  if (opts.king) {
    const gold = col(0xf2c94c, { metalness: 0.9, roughness: 0.3 });
    const crown = cyl(0.24, 0.22, 0.14, gold, 0, 1.86, 0, 10); body.add(crown);
    for (let i = 0; i < 5; i++) { const sp = cone(0.05, 0.16, gold, Math.cos(i * 1.256) * 0.21, 1.98, Math.sin(i * 1.256) * 0.21, 4); body.add(sp); }
    const cape = box(0.62, 1.2, 0.06, col(0xa01d2e, { side: THREE.DoubleSide }), 0, 0.35, -0.3); cape.rotation.x = 0.12; body.add(cape);
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), col(0x7a4a20)); beard.position.set(0, 1.65, 0.07); body.add(beard);
    // sword in the right hand
    const sword = new THREE.Group();
    sword.add(box(0.07, 1.0, 0.03, col(0xdfe6ec, { metalness: 0.95, roughness: 0.18 }), 0, 0, 0));
    sword.add(box(0.3, 0.06, 0.06, col(0xd4a837, { metalness: 0.9, roughness: 0.3 }), 0, -0.04, 0));
    sword.add(box(0.06, 0.25, 0.06, col(0x6b4226), 0, -0.3, 0));
    sword.position.set(0, -0.62, 0.15); sword.rotation.x = Math.PI / 2;
    armR.add(sword);
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.06, 14), col(0x2f6fd1)); shield.rotation.z = Math.PI / 2; shield.position.set(-0.08, -0.45, 0.05); armL.add(shield);
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), gold); boss.position.set(-0.12, -0.45, 0.05); armL.add(boss);
    body.scale.setScalar(1.08);
    g.userData.sword = sword;
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export function animalModel(kind) {
  const g = new THREE.Group();
  const c = { cow: 0xf6f2ea, sheep: 0xf4f1ea, pig: 0xf4a7b0, chicken: 0xffffff, horse: 0x8a5a32 }[kind] || 0xffffff;
  const s = kind === 'chicken' ? 0.3 : kind === 'pig' || kind === 'sheep' ? 0.65 : 1;
  g.add(box(1.2 * s, 0.6 * s, 0.6 * s, col(c), 0, 0.55 * s, 0));
  g.add(box(0.4 * s, 0.4 * s, 0.4 * s, col(kind === 'sheep' ? 0x333333 : c), 0.75 * s, 0.85 * s, 0));
  for (const [x, z] of [[-0.4, -0.2], [0.4, -0.2], [-0.4, 0.2], [0.4, 0.2]]) g.add(box(0.12 * s, 0.55 * s, 0.12 * s, col(0x4a3a2a), x * s, 0, z * s));
  if (kind === 'cow') g.add(box(0.3, 0.25, 0.62, col(0x3a2a20), -0.1, 0.7, 0));
  return g;
}

// Merge every static mesh under root into one mesh per material (far fewer draw calls = smooth on iPad).
export function mergeStatic(root, keep) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const remove = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    for (let p = o; p; p = p.parent) if (keep.has(p)) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    const key = o.material.uuid;
    if (!groups.has(key)) groups.set(key, { mat: o.material, list: [], cast: false });
    const e = groups.get(key);
    e.list.push(g); e.cast = e.cast || o.castShadow;
    remove.push(o);
  });
  for (const o of remove) o.parent.remove(o);
  const out = new THREE.Group();
  for (const { mat: m, list, cast } of groups.values()) {
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let i = 0;
    for (const g of list) {
      pos.set(g.attributes.position.array, i * 3); nor.set(g.attributes.normal.array, i * 3); uv.set(g.attributes.uv.array, i * 2);
      i += g.attributes.position.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
