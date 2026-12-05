// Touch / mouse input for the main canvas: tap, drag (pan), pinch (zoom), wheel.
// Scenes receive: onTap(x,y), onDragStart(x,y) -> bool (true = scene handles the drag), onDrag(x,y,dx,dy),
// onDragEnd(x,y), onPinch(factor, cx, cy), onPan(dx,dy)
export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.scene = null;
    this.pointers = new Map();
    this.dragging = false;
    this.sceneDrag = false;
    this.pinchDist = 0;
    this.downAt = null;
    this.enabled = true;
    const opts = { passive: false };
    canvas.addEventListener('pointerdown', (e) => this.down(e), opts);
    window.addEventListener('pointermove', (e) => this.move(e), opts);
    window.addEventListener('pointerup', (e) => this.up(e), opts);
    window.addEventListener('pointercancel', (e) => this.up(e, true), opts);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (!this.scene || !this.enabled) return;
      const f = Math.exp(-e.deltaY * 0.0015);
      this.scene.onPinch && this.scene.onPinch(f, e.clientX, e.clientY);
    }, opts);
    // stop iOS Safari gestures (page zoom / bounce)
    for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), opts);
    document.addEventListener('touchmove', (e) => { if (e.target === canvas) e.preventDefault(); }, opts);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  down(e) {
    if (!this.enabled) return;
    e.preventDefault();
    try { this.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    if (this.pointers.size === 1) {
      this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      this.dragging = false;
      this.sceneDrag = false;
      this.scene && this.scene.onDown && this.scene.onDown(e.clientX, e.clientY);
    } else if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.sceneDrag && this.scene.onDragCancel) this.scene.onDragCancel();
      this.sceneDrag = false;
      this.dragging = true;
    }
  }
  move(e) {
    const p = this.pointers.get(e.pointerId);
    if (!p || !this.scene) return;
    e.preventDefault();
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchDist > 0 && this.scene.onPinch) this.scene.onPinch(d / this.pinchDist, (a.x + b.x) / 2, (a.y + b.y) / 2);
      this.pinchDist = d;
      if (this.scene.onPan) this.scene.onPan(dx / 2, dy / 2);
      return;
    }
    if (!this.dragging) {
      if (Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y) > 9) {
        this.dragging = true;
        this.sceneDrag = !!(this.scene.onDragStart && this.scene.onDragStart(this.downAt.x, this.downAt.y));
        const ddx = e.clientX - this.downAt.x, ddy = e.clientY - this.downAt.y;
        if (this.sceneDrag) this.scene.onDrag(e.clientX, e.clientY, ddx, ddy);
        else if (this.scene.onPan) this.scene.onPan(ddx, ddy);
      }
      return;
    }
    if (this.sceneDrag) this.scene.onDrag(e.clientX, e.clientY, dx, dy);
    else if (this.scene.onPan) this.scene.onPan(dx, dy);
  }
  up(e, cancel) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    this.pointers.delete(e.pointerId);
    if (!this.scene) return;
    if (this.pointers.size === 0) {
      this.scene.onUp && this.scene.onUp(e.clientX, e.clientY);
      if (!this.dragging && !cancel && this.downAt && performance.now() - this.downAt.t < 700) {
        this.scene.onTap && this.scene.onTap(e.clientX, e.clientY);
      } else if (this.sceneDrag) {
        this.scene.onDragEnd && this.scene.onDragEnd(e.clientX, e.clientY);
      }
      if (this.scene.onPanEnd) this.scene.onPanEnd();
      this.dragging = false;
      this.sceneDrag = false;
    } else if (this.pointers.size === 1) {
      this.pinchDist = 0;
    }
  }
  reset() { this.pointers.clear(); this.dragging = false; this.sceneDrag = false; }
}

export class Camera {
  constructor(x = 0, y = 0, zoom = 1) {
    this.x = x; this.y = y; this.zoom = zoom;
    this.min = 0.3; this.max = 2.2;
    this.bounds = null; // {x0,y0,x1,y1}
    this.vx = 0; this.vy = 0;
  }
  toWorld(sx, sy, W, H) {
    return [(sx - W / 2) / this.zoom + this.x, (sy - H / 2) / this.zoom + this.y];
  }
  toScreen(wx, wy, W, H) {
    return [(wx - this.x) * this.zoom + W / 2, (wy - this.y) * this.zoom + H / 2];
  }
  pan(dx, dy) {
    this.x -= dx / this.zoom; this.y -= dy / this.zoom;
    this.clamp();
  }
  zoomAt(f, sx, sy, W, H) {
    const [wx, wy] = this.toWorld(sx, sy, W, H);
    const nz = Math.max(this.min, Math.min(this.max, this.zoom * f));
    this.zoom = nz;
    // keep the point under the fingers fixed
    this.x = wx - (sx - W / 2) / nz;
    this.y = wy - (sy - H / 2) / nz;
    this.clamp();
  }
  clamp() {
    if (!this.bounds) return;
    const b = this.bounds;
    if (this.view) {
      // keep the whole screen inside the bounds
      const { W, H } = this.view();
      const hw = W / 2 / this.zoom, hh = H / 2 / this.zoom;
      this.x = b.x1 - b.x0 <= hw * 2 ? (b.x0 + b.x1) / 2 : Math.max(b.x0 + hw, Math.min(b.x1 - hw, this.x));
      this.y = b.y1 - b.y0 <= hh * 2 ? (b.y0 + b.y1) / 2 : Math.max(b.y0 + hh, Math.min(b.y1 - hh, this.y));
      return;
    }
    this.x = Math.max(b.x0, Math.min(b.x1, this.x));
    this.y = Math.max(b.y0, Math.min(b.y1, this.y));
  }
  apply(ctx, W, H, dpr) {
    ctx.setTransform(dpr * this.zoom, 0, 0, dpr * this.zoom, dpr * (W / 2 - this.x * this.zoom), dpr * (H / 2 - this.y * this.zoom));
  }
}
