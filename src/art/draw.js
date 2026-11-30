// Drawing primitives used to paint every sprite in code (no image files needed).
// All art lives in src/art so it can be swapped for image packs later.
import { shade } from '../core/util.js';

export const SS = 2; // sprite super-sampling (crisp on Retina iPads)
export const OUTLINE = 'rgba(45,28,18,0.9)';

export function makeSprite(w, h, ax, ay, fn, ss = SS) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * ss);
  c.height = Math.ceil(h * ss);
  const ctx = c.getContext('2d');
  ctx.scale(ss, ss);
  ctx.translate(ax, ay);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  fn(ctx);
  return { c, w, h, ax, ay };
}
export function drawSprite(ctx, s, x, y, scale = 1) {
  ctx.drawImage(s.c, x - s.ax * scale, y - s.ay * scale, s.w * scale, s.h * scale);
}

// Local iso projection: grid units (x,y) and height z (px)
export const P = (x, y, z = 0) => [(x - y) * 32, (x + y) * 16 - z];

export function path(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
export function poly(ctx, pts, fill, stroke = OUTLINE, lw = 1) {
  path(ctx, pts);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
// vertical gradient fill over the polygon's bounds
export function polyV(ctx, pts, c1, c2, stroke = OUTLINE, lw = 1) {
  let y0 = 1e9, y1 = -1e9;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const g = ctx.createLinearGradient(0, y0, 0, y1 + 0.01);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  poly(ctx, pts, g, stroke, lw);
}
export function line(ctx, a, b, col, lw = 1) {
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
}
export function circle(ctx, x, y, r, fill, stroke, lw = 1) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
export function ellipse(ctx, x, y, rx, ry, fill, stroke, lw = 1) {
  ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}
export function radial(ctx, x, y, r, c1, c2) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  return g;
}

// Soft ground shadow for a footprint
export function footShadow(ctx, x, y, w, h, grow = 0.15) {
  for (let i = 0; i < 3; i++) {
    const g = grow + i * 0.12;
    const pts = [P(x - g + 0.15, y - g + 0.1), P(x + w + g + 0.15, y - g + 0.1), P(x + w + g + 0.15, y + h + g + 0.1), P(x - g + 0.15, y + h + g + 0.1)];
    poly(ctx, pts, 'rgba(20,30,10,0.09)', null);
  }
}

// Faces of a box: L = front-left face (plane y+dy), R = front-right face (plane x+dx)
export const faceL = (x, y, z, dx, dy) => (u, v) => P(x + u, y + dy, z + v);
export const faceR = (x, y, z, dx, dy) => (u, v) => P(x + dx, y + u, z + v);
export function quad(ctx, f, u0, u1, v0, v1, fill, stroke = OUTLINE, lw = 1) {
  poly(ctx, [f(u0, v0), f(u1, v0), f(u1, v1), f(u0, v1)], fill, stroke, lw);
}

// A shaded box. col: base colour hex. tex: optional texture name.
export function box(ctx, x, y, z, dx, dy, dz, col, opt = {}) {
  const top = [P(x, y, z + dz), P(x + dx, y, z + dz), P(x + dx, y + dy, z + dz), P(x, y + dy, z + dz)];
  const left = [P(x, y + dy, z), P(x + dx, y + dy, z), P(x + dx, y + dy, z + dz), P(x, y + dy, z + dz)];
  const right = [P(x + dx, y, z), P(x + dx, y + dy, z), P(x + dx, y + dy, z + dz), P(x + dx, y, z + dz)];
  const ol = opt.outline === undefined ? OUTLINE : opt.outline;
  polyV(ctx, left, shade(col, 0.95), shade(col, 0.78), ol);
  polyV(ctx, right, shade(col, 0.74), shade(col, 0.6), ol);
  if (opt.tex) texture(ctx, opt.tex, x, y, z, dx, dy, dz, col);
  if (!opt.noTop) poly(ctx, top, opt.topCol || shade(col, 1.12), ol);
  // re-stroke edges for crispness
  if (ol) {
    poly(ctx, left, null, ol); poly(ctx, right, null, ol);
  }
}

export function texture(ctx, tex, x, y, z, dx, dy, dz, col) {
  const L = faceL(x, y, z, dx, dy), R = faceR(x, y, z, dx, dy);
  ctx.save();
  if (tex === 'planks' || tex === 'logs') {
    const step = tex === 'logs' ? 5 : 4;
    for (let v = step; v < dz; v += step) {
      line(ctx, L(0, v), L(dx, v), 'rgba(60,35,15,0.45)', tex === 'logs' ? 1.1 : 0.8);
      line(ctx, R(0, v), R(dy, v), 'rgba(40,20,10,0.5)', tex === 'logs' ? 1.1 : 0.8);
    }
    if (tex === 'logs') {
      // log ends at corners
      for (let v = step / 2; v < dz; v += step) {
        const p = L(dx, v);
        ellipse(ctx, p[0], p[1], 2.2, 2.2, shade(col, 1.25), 'rgba(60,35,15,0.7)', 0.6);
      }
    }
  } else if (tex === 'stone') {
    let row = 0;
    for (let v = 0; v < dz; v += 5, row++) {
      line(ctx, L(0, v), L(dx, v), 'rgba(40,40,50,0.35)', 0.7);
      line(ctx, R(0, v), R(dy, v), 'rgba(30,30,40,0.4)', 0.7);
      const off = row % 2 ? 0.18 : 0;
      for (let u = off; u < dx; u += 0.36) line(ctx, L(u, v), L(u, Math.min(dz, v + 5)), 'rgba(40,40,50,0.28)', 0.6);
      for (let u = off; u < dy; u += 0.36) line(ctx, R(u, v), R(u, Math.min(dz, v + 5)), 'rgba(30,30,40,0.3)', 0.6);
    }
  } else if (tex === 'timber') {
    // half-timbered: dark beams on plaster
    const beam = '#5a3a22';
    line(ctx, L(0, dz * 0.5), L(dx, dz * 0.5), beam, 2);
    line(ctx, R(0, dz * 0.5), R(dy, dz * 0.5), beam, 2);
    for (let u = 0; u <= dx + 0.01; u += dx / 3) line(ctx, L(u, 0), L(u, dz), beam, 2);
    for (let u = 0; u <= dy + 0.01; u += dy / 3) line(ctx, R(u, 0), R(u, dz), beam, 2);
    line(ctx, L(0, 0), L(dx / 3, dz * 0.5), beam, 1.6);
    line(ctx, R(dy, 0), R(dy * 2 / 3, dz * 0.5), beam, 1.6);
  }
  ctx.restore();
}

// Gable roof. axis 'x' => ridge runs along x. o = overhang (grid units)
export function gable(ctx, x, y, z, dx, dy, h, col, axis = 'x', o = 0.14, opt = {}) {
  x -= o; y -= o; dx += o * 2; dy += o * 2;
  const ol = OUTLINE;
  const dark = shade(col, 0.72), light = shade(col, 1.05);
  if (axis === 'x') {
    const back = [P(x, y, z), P(x + dx, y, z), P(x + dx, y + dy / 2, z + h), P(x, y + dy / 2, z + h)];
    const front = [P(x, y + dy, z), P(x + dx, y + dy, z), P(x + dx, y + dy / 2, z + h), P(x, y + dy / 2, z + h)];
    const end = [P(x + dx - o, y + o, z), P(x + dx - o, y + dy - o, z), P(x + dx - o, y + dy / 2, z + h)];
    polyV(ctx, back, shade(col, 0.9), shade(col, 0.8), ol);
    poly(ctx, end, opt.endCol || '#d9c29a', ol);
    if (opt.endTex) opt.endTex(end);
    polyV(ctx, front, light, shade(col, 0.88), ol);
    roofLines(ctx, front, opt.tex || 'tiles', col, 'x');
    line(ctx, P(x, y + dy / 2, z + h), P(x + dx, y + dy / 2, z + h), shade(col, 0.55), 2.2);
  } else {
    const back = [P(x, y, z), P(x, y + dy, z), P(x + dx / 2, y + dy, z + h), P(x + dx / 2, y, z + h)];
    const front = [P(x + dx, y, z), P(x + dx, y + dy, z), P(x + dx / 2, y + dy, z + h), P(x + dx / 2, y, z + h)];
    const end = [P(x + o, y + dy - o, z), P(x + dx - o, y + dy - o, z), P(x + dx / 2, y + dy - o, z + h)];
    polyV(ctx, back, shade(col, 0.95), shade(col, 0.85), ol);
    poly(ctx, end, opt.endCol || '#e6d3ad', ol);
    if (opt.endTex) opt.endTex(end);
    polyV(ctx, front, shade(col, 0.82), dark, ol);
    roofLines(ctx, front, opt.tex || 'tiles', col, 'y');
    line(ctx, P(x + dx / 2, y, z + h), P(x + dx / 2, y + dy, z + h), shade(col, 0.55), 2.2);
  }
}

// draw tile rows or thatch lines on a roof slope quad [a,b,c,d] (a,b eave; c,d ridge)
function roofLines(ctx, q, tex, col, axis) {
  const [a, b, c, d] = q;
  ctx.save();
  path(ctx, q); ctx.clip();
  if (tex === 'thatch') {
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const e = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const r = [d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t];
      line(ctx, e, r, shade(col, 0.78), 0.8);
    }
    // thick eave lip
    line(ctx, a, b, shade(col, 0.62), 2.5);
  } else {
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      const p1 = [a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t];
      const p2 = [b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t];
      line(ctx, p1, p2, shade(col, 0.7), 1);
    }
    for (let i = 1; i < 10; i++) {
      const t = i / 10;
      const e = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const r = [d[0] + (c[0] - d[0]) * t, d[1] + (c[1] - d[1]) * t];
      line(ctx, e, r, shade(col, 0.8), 0.5);
    }
    line(ctx, a, b, shade(col, 0.6), 1.5);
  }
  ctx.restore();
}

// A window on a face. lit = glowing yellow.
export function windowOn(ctx, f, u0, u1, v0, v1, lit, shutters = true) {
  quad(ctx, f, u0 - 0.03, u1 + 0.03, v0 - 1, v1 + 1, '#5a3a22', null);
  quad(ctx, f, u0, u1, v0, v1, lit ? '#ffd66b' : '#34495e', 'rgba(40,25,15,0.9)', 0.8);
  if (!lit) quad(ctx, f, u0, (u0 + u1) / 2, (v0 + v1) / 2, v1, 'rgba(160,200,230,0.35)', null);
  line(ctx, f((u0 + u1) / 2, v0), f((u0 + u1) / 2, v1), '#5a3a22', 0.9);
  line(ctx, f(u0, (v0 + v1) / 2), f(u1, (v0 + v1) / 2), '#5a3a22', 0.9);
  if (shutters) {
    const w = (u1 - u0) * 0.45;
    quad(ctx, f, u0 - w, u0 - 0.02, v0, v1, '#3f6b3a', 'rgba(40,25,15,0.8)', 0.7);
    quad(ctx, f, u1 + 0.02, u1 + w, v0, v1, '#3f6b3a', 'rgba(40,25,15,0.8)', 0.7);
  }
}
export function doorOn(ctx, f, u0, u1, h, col = '#6b4226') {
  const pts = [];
  const steps = 8;
  pts.push(f(u0, 0));
  pts.push(f(u0, h * 0.7));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = u0 + (u1 - u0) * t;
    pts.push(f(u, h * 0.7 + Math.sin(t * Math.PI) * h * 0.3));
  }
  pts.push(f(u1, 0));
  poly(ctx, pts, col, OUTLINE, 1);
  line(ctx, f((u0 + u1) / 2, 0), f((u0 + u1) / 2, h * 0.98), 'rgba(30,15,5,0.6)', 0.7);
  const k = f(u0 + (u1 - u0) * 0.78, h * 0.42);
  circle(ctx, k[0], k[1], 0.9, '#e0b84a');
}

// cylinder tower in screen space at local point (cx,cy) on ground
export function tower(ctx, cx, cy, r, h, col, roofCol, opt = {}) {
  const ry = r * 0.5;
  const g = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
  g.addColorStop(0, shade(col, 1.08)); g.addColorStop(0.45, shade(col, 0.92)); g.addColorStop(1, shade(col, 0.6));
  ctx.beginPath();
  ctx.moveTo(cx - r, cy - h);
  ctx.lineTo(cx - r, cy);
  ctx.ellipse(cx, cy, r, ry, 0, Math.PI, 0, true);
  ctx.lineTo(cx + r, cy - h);
  ctx.closePath();
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1; ctx.stroke();
  // stone courses
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - r, cy - h, r * 2, h + ry); ctx.clip();
  for (let v = 6; v < h; v += 6) {
    ctx.beginPath(); ctx.ellipse(cx, cy - v, r, ry, 0, 0, Math.PI);
    ctx.strokeStyle = 'rgba(40,40,50,0.25)'; ctx.lineWidth = 0.7; ctx.stroke();
  }
  ctx.restore();
  // windows
  if (opt.window) {
    ellipse(ctx, cx - r * 0.2, cy - h * 0.55, 2, 4, opt.lit ? '#ffd66b' : '#2c3440', OUTLINE, 0.8);
  }
  // top
  ellipse(ctx, cx, cy - h, r, ry, shade(col, 1.15), OUTLINE);
  if (opt.crenel !== false) {
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (i / 6);
      const px = cx + Math.cos(a) * r * 0.95, py = cy - h + Math.sin(a) * ry * 0.95;
      ctx.fillStyle = shade(col, i < 3 ? 1.05 : 0.8);
      ctx.fillRect(px - 2.2, py - 5, 4.4, 5);
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.6; ctx.strokeRect(px - 2.2, py - 5, 4.4, 5);
    }
  }
  if (roofCol) {
    const rh = opt.roofH || r * 2.2;
    const base = cy - h - (opt.crenel === false ? 0 : 3);
    const rg = ctx.createLinearGradient(cx - r, 0, cx + r, 0);
    rg.addColorStop(0, shade(roofCol, 1.2)); rg.addColorStop(0.5, roofCol); rg.addColorStop(1, shade(roofCol, 0.6));
    ctx.beginPath();
    ctx.moveTo(cx - r * 1.15, base);
    ctx.ellipse(cx, base, r * 1.15, ry * 1.15, 0, Math.PI, 0, true);
    ctx.lineTo(cx, base - rh);
    ctx.closePath();
    ctx.fillStyle = rg; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.stroke();
    return [cx, base - rh];
  }
  return [cx, cy - h - 5];
}

export function flag(ctx, x, y, col, t = 0, size = 1) {
  line(ctx, [x, y], [x, y - 16 * size], '#4a3a2a', 1.2);
  ctx.beginPath();
  const w = 12 * size, hh = 7 * size;
  ctx.moveTo(x, y - 16 * size);
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    ctx.lineTo(x + u * w, y - 16 * size + Math.sin(t * 5 + u * 4) * 1.6 * u);
  }
  for (let i = 6; i >= 0; i--) {
    const u = i / 6;
    ctx.lineTo(x + u * w, y - 16 * size + hh + Math.sin(t * 5 + u * 4) * 1.6 * u);
  }
  ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 0.7; ctx.stroke();
}
