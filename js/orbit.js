// Drag-to-spin viewer: a ring of photoreal Blender frames around a vertical axis.
// Mobile-aware: uses half-stride (every 2nd frame) on touch devices & smaller decode batches
// so exterior spinning stays silky-smooth at 60fps without blowing up mobile VRAM.
const IS_MOBILE = typeof matchMedia === 'function' && matchMedia('(max-width: 980px), (pointer: coarse)').matches;

export class OrbitView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = IS_MOBILE ? 'medium' : 'high';
    this.frames = [];
    this.n = 0;
    this.f = 0;           // current (fractional during spins) frame
    this.key = '';
    this.onFrame = null;
    this.anim = null;
    this._drawRaf = 0;
    this._cw = 0;
    this._ch = 0;
  }

  _disposeFrames() {
    for (const entry of this.frames) {
      if (entry && entry.img && typeof entry.img.close === 'function') {
        try { entry.img.close(); } catch {}
      }
    }
  }

  async show(kind, time, n, startFrame = 0) {
    const key = `${kind}_${time}`;
    this.kind = kind;
    if (key !== this.key) {
      this._disposeFrames();
      this.key = key; this.n = n;
      this.frames = new Array(n).fill(null);
      this.base = `renders/orbit_${kind}_${time}/`;
      await this.loadFrame(startFrame);
      this.stream(startFrame);
    }
    this.setFrame(startFrame, true);
  }

  loadFrame(i) {
    i = ((i % this.n) + this.n) % this.n;
    if (this.frames[i]) return this.frames[i].ready;
    const entry = { img: null, ready: null, ok: false };
    const url = `${this.base}${String(i).padStart(3, '0')}.jpg`;
    const key = this.key;
    entry.ready = (async () => {
      try {
        if (typeof createImageBitmap === 'function') {
          const res = await fetch(url);
          if (!res.ok) return null;
          const blob = await res.blob();
          const bmp = await createImageBitmap(blob);
          if (key !== this.key) { bmp.close(); return null; }
          entry.img = bmp;
        } else {
          const img = new Image();
          img.decoding = 'async';
          await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
          entry.img = img;
        }
        entry.ok = true;
        if (this.index() === i) this.scheduleDraw();
        return entry.img;
      } catch {
        return null;
      }
    })();
    this.frames[i] = entry;
    return entry.ready;
  }

  stream(from) { // nearest-first; mobile loads every 2nd frame in small batches to stay fast & light
    const step = IS_MOBILE && this.n >= 36 ? 2 : 1;
    const batchSize = IS_MOBILE ? 2 : 3;
    const order = [];
    for (let d = step; d <= this.n / 2; d += step) order.push(from + d, from - d);
    const key = this.key;
    let k = 0;
    const next = () => {
      if (key !== this.key || k >= order.length) return;
      const batch = order.slice(k, k + batchSize); k += batchSize;
      Promise.all(batch.map((i) => this.loadFrame(i))).then(() => {
        if (typeof requestIdleCallback === 'function') requestIdleCallback(next, { timeout: 120 });
        else setTimeout(next, 16);
      });
    };
    next();
  }

  nearestLoaded(i) {
    for (let d = 0; d <= this.n / 2; d++) {
      for (const j of [i + d, i - d]) {
        const k = ((j % this.n) + this.n) % this.n;
        if (this.frames[k] && this.frames[k].ok) return k;
      }
    }
    return -1;
  }

  index() { return ((Math.round(this.f) % this.n) + this.n) % this.n; }

  setFrame(f, force = false) {
    const prev = this.index();
    this.f = f;
    const i = this.index();
    if (i !== prev || force) { this.scheduleDraw(); this.onFrame && this.onFrame(i); }
  }

  scheduleDraw() {
    if (this._drawRaf) return;
    this._drawRaf = requestAnimationFrame(() => {
      this._drawRaf = 0;
      this.draw();
    });
  }

  draw() {
    const c = this.canvas;
    const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(devicePixelRatio || 1, IS_MOBILE ? 1 : 1.25);
    const rw = Math.round(w * dpr), rh = Math.round(h * dpr);
    if (rw !== this._cw || rh !== this._ch) {
      c.width = rw; c.height = rh;
      this._cw = rw; this._ch = rh;
      this.ctx.imageSmoothingEnabled = true;
      this.ctx.imageSmoothingQuality = IS_MOBILE ? 'medium' : 'high';
    }
    const k = this.nearestLoaded(this.index());
    if (k < 0) return;
    this.ctx.drawImage(this.frames[k].img, 0, 0, c.width, c.height);
  }

  spinTo(target, ms = 600) {
    cancelAnimationFrame(this.anim);
    const n = this.n, from = this.f;
    let d = ((target - from) % n + n) % n; if (d > n / 2) d -= n;
    if (Math.abs(d) < 0.5) { this.setFrame(target, true); return Promise.resolve(); }
    const t0 = performance.now();
    return new Promise((res) => {
      const step = (t) => {
        const k = Math.min(1, (t - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        this.setFrame(from + d * e);
        if (k < 1) this.anim = requestAnimationFrame(step); else { this.f = target; res(); }
      };
      this.anim = requestAnimationFrame(step);
    });
  }

  coast(v) { // smooth exponential inertia after a drag (frames per ms)
    cancelAnimationFrame(this.anim);
    let last = performance.now();
    const step = (t) => {
      const dt = Math.min(50, t - last); last = t;
      v *= Math.pow(0.9935, dt);
      if (Math.abs(v) < 0.0015) { this.f = Math.round(this.f); this.setFrame(this.f, true); return; }
      this.setFrame(this.f + v * dt);
      this.anim = requestAnimationFrame(step);
    };
    this.anim = requestAnimationFrame(step);
  }

  stop() {
    cancelAnimationFrame(this.anim);
    if (this._drawRaf) { cancelAnimationFrame(this._drawRaf); this._drawRaf = 0; }
  }
}
