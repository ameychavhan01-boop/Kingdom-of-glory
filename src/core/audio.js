// Medieval music and sound effects, synthesised live with the Web Audio API (no files needed, works offline).
const SCALES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.mode = 'title';
    this.nextNote = 0;
    this.beat = 0;
    this.phrases = [];
    this.timer = null;
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(ctx.destination);
    this.music = ctx.createGain(); this.music.gain.value = 0.55; this.music.connect(this.master);
    this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(this.master);
    // simple reverb (feedback delay) for a hall feeling
    this.verb = ctx.createDelay(); this.verb.delayTime.value = 0.13;
    const fb = ctx.createGain(); fb.gain.value = 0.32;
    const vf = ctx.createBiquadFilter(); vf.type = 'lowpass'; vf.frequency.value = 2200;
    this.verb.connect(vf); vf.connect(fb); fb.connect(this.verb);
    const vout = ctx.createGain(); vout.gain.value = 0.35; vf.connect(vout); vout.connect(this.music);
    // noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = i % 2 ? w : last * 3.5; }
    // iOS: play a silent buffer inside the gesture
    const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    this.startAmbience();
    this.nextNote = ctx.currentTime + 0.2;
    this.timer = setInterval(() => this.schedule(), 90);
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend(); else this.ctx.resume();
    });
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05);
  }
  setMode(mode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.phrases = [];
    this.beat = 0;
    if (this.ctx) {
      this.nextNote = Math.max(this.nextNote, this.ctx.currentTime + 0.1);
      const target = mode === 'village' ? 0.05 : mode === 'night' ? 0.035 : 0;
      this.amb.gain.setTargetAtTime(target, this.ctx.currentTime, 0.6);
      this.cricketsOn = mode === 'night';
    }
  }

  // ---------------- instruments
  env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  pluck(f, t, dur, vol = 0.18, dest) {
    const c = this.ctx;
    const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = f;
    o2.type = 'sine'; o2.frequency.value = f * 2.005;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g2 = c.createGain(); g2.gain.value = 0.3;
    o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
    this.env(g, t, 0.006, vol, dur);
    g.connect(dest || this.music); g.connect(this.verb);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  flute(f, t, dur, vol = 0.07) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), lfo = c.createOscillator(), lg = c.createGain();
    o.type = 'sine'; o.frequency.value = f;
    lfo.frequency.value = 5.2; lg.gain.value = f * 0.008;
    lfo.connect(lg); lg.connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.setValueAtTime(vol, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.music); g.connect(this.verb);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }
  brass(f, t, dur, vol = 0.09, dest) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(600, t); lp.frequency.linearRampToValueAtTime(1800, t + 0.08); lp.frequency.linearRampToValueAtTime(1100, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.05);
    g.gain.setValueAtTime(vol, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp); lp.connect(g); g.connect(dest || this.music); g.connect(this.verb);
    o.start(t); o.stop(t + dur + 0.05);
  }
  drum(t, low = true, vol = 0.35, dest) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = low ? 'lowpass' : 'bandpass'; bp.frequency.value = low ? 180 : 1500; bp.Q.value = low ? 1 : 2;
    const g = c.createGain();
    this.env(g, t, 0.003, vol, low ? 0.35 : 0.08);
    s.connect(bp); bp.connect(g); g.connect(dest || this.music);
    s.start(t, Math.random()); s.stop(t + 0.4);
    if (low) {
      const o = c.createOscillator(), og = c.createGain();
      o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.25);
      this.env(og, t, 0.003, vol * 0.8, 0.3);
      o.connect(og); og.connect(dest || this.music); o.start(t); o.stop(t + 0.35);
    }
  }
  noiseHit(t, freq, q, dur, vol, type = 'bandpass') {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); this.env(g, t, 0.002, vol, dur);
    s.connect(f); f.connect(g); g.connect(this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(f, t, dur, vol, type = 'sine', f2) {
    const c = this.ctx;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    this.env(g, t, 0.004, vol, dur);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + dur + 0.05);
  }

  // ---------------- ambience
  startAmbience() {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120;
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 180;
    lfo.connect(lg); lg.connect(lp.frequency);
    s.connect(hp); hp.connect(lp); lp.connect(this.amb);
    s.start(); lfo.start();
  }

  // ---------------- music sequencer
  makePhrase(scale, root, len, density) {
    const notes = [];
    let deg = Math.floor(Math.random() * 3) * 2;
    for (let i = 0; i < len; i++) {
      if (Math.random() < density) {
        deg += [-2, -1, -1, 1, 1, 2, 0, 3, -3][Math.floor(Math.random() * 9)];
        deg = Math.max(-2, Math.min(9, deg));
        if (i === len - 1 || i === len - 2) deg = Math.random() < 0.5 ? 0 : 4;
        const oct = Math.floor(deg / 7), d = ((deg % 7) + 7) % 7;
        notes.push({ i, m: root + oct * 12 + scale[d], len: Math.random() < 0.3 ? 2 : 1 });
      }
    }
    return notes;
  }
  schedule() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx;
    const mode = this.mode;
    const cfg = {
      title:   { bpm: 76, scale: SCALES.dorian, root: 62, dens: 0.7, drums: false, inst: 'pluck', drone: true },
      village: { bpm: 84, scale: SCALES.dorian, root: 62, dens: 0.65, drums: true, inst: 'mix', drone: true },
      night:   { bpm: 56, scale: SCALES.minor, root: 62, dens: 0.35, drums: false, inst: 'flute', drone: true },
      map:     { bpm: 70, scale: SCALES.minor, root: 57, dens: 0.55, drums: true, inst: 'brassy', drone: true },
      battle:  { bpm: 132, scale: SCALES.minor, root: 57, dens: 0.8, drums: true, inst: 'battle', drone: false },
      festival:{ bpm: 120, scale: SCALES.major, root: 62, dens: 0.85, drums: true, inst: 'pluck', drone: true },
    }[mode] || null;
    if (!cfg) return;
    const spb = 60 / cfg.bpm / 2; // eighth notes
    while (this.nextNote < c.currentTime + 0.35) {
      const t = this.nextNote;
      const bar = Math.floor(this.beat / 8) % 4;
      const pos = this.beat % 8;
      if (this.beat % 32 === 0 || !this.phrases.length) {
        const A = this.makePhrase(cfg.scale, cfg.root, 8, cfg.dens);
        const B = this.makePhrase(cfg.scale, cfg.root, 8, cfg.dens);
        this.phrases = [A, A, B, A];
      }
      const ph = this.phrases[bar];
      for (const n of ph) if (n.i === pos) {
        const f = mtof(n.m);
        const d = spb * (n.len + 0.6);
        if (cfg.inst === 'pluck') this.pluck(f, t, d * 1.6);
        else if (cfg.inst === 'flute') this.flute(f, t, d * 1.8, 0.05);
        else if (cfg.inst === 'brassy') { this.pluck(f, t, d * 1.5, 0.14); if (pos % 4 === 0) this.brass(f / 2, t, d * 2, 0.04); }
        else if (cfg.inst === 'battle') { this.brass(f, t, d * 1.1, 0.06); }
        else { if (bar === 2) this.flute(f * 2, t, d * 1.5, 0.045); else this.pluck(f, t, d * 1.6, 0.16); }
      }
      // bass / drone notes
      if (pos === 0) {
        const bassDeg = [0, 0, 3, 4][bar];
        const bm = cfg.root - 24 + cfg.scale[bassDeg];
        if (cfg.drone) this.pluck(mtof(bm), t, spb * 8, 0.12);
        if (cfg.drone) this.flute(mtof(bm + 12), t, spb * 8, 0.018);
      }
      if (cfg.drums) {
        if (mode === 'battle') {
          if (pos % 2 === 0) this.drum(t, true, 0.25);
          if (pos === 3 || pos === 7) this.drum(t, false, 0.12);
        } else {
          if (pos === 0 || pos === 5) this.drum(t, true, 0.16);
          if (pos === 2 || pos === 6) this.drum(t, false, 0.05);
        }
      }
      if (this.cricketsOn && Math.random() < 0.4) {
        for (let k = 0; k < 3; k++) this.tone(4200 + Math.random() * 300, t + k * 0.04, 0.025, 0.012);
      }
      this.nextNote += spb;
      this.beat++;
    }
  }

  // ---------------- sound effects
  ok() { return this.ctx && this.ctx.state === 'running' && !this.muted; }
  click() { if (!this.ok()) return; const t = this.ctx.currentTime; this.tone(900, t, 0.05, 0.08, 'triangle', 600); }
  coin() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.tone(1318, t, 0.08, 0.12, 'square'); this.tone(1760, t + 0.07, 0.25, 0.1, 'square');
  }
  build() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) { this.noiseHit(t + i * 0.16, 1800, 3, 0.07, 0.4); this.tone(140, t + i * 0.16, 0.12, 0.25, 'sine', 70); }
    this.tone(660, t + 0.55, 0.2, 0.08, 'triangle'); this.tone(880, t + 0.65, 0.3, 0.08, 'triangle');
  }
  sword() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.noiseHit(t, 5000, 1, 0.12, 0.25, 'highpass');
    for (const f of [2100, 3350, 5230]) this.tone(f * (0.95 + Math.random() * 0.1), t, 0.35, 0.05);
  }
  swing() { if (!this.ok()) return; const t = this.ctx.currentTime; this.noiseHit(t, 1200, 0.8, 0.15, 0.18); }
  hit() { if (!this.ok()) return; const t = this.ctx.currentTime; this.noiseHit(t, 400, 1, 0.12, 0.35, 'lowpass'); }
  arrow() { if (!this.ok()) return; const t = this.ctx.currentTime; this.noiseHit(t, 3000, 4, 0.12, 0.12); }
  boom() { if (!this.ok()) return; const t = this.ctx.currentTime; this.drum(t, true, 0.5, this.sfx); }
  error() { if (!this.ok()) return; const t = this.ctx.currentTime; this.tone(180, t, 0.18, 0.12, 'square', 140); }
  bell() { if (!this.ok()) return; const t = this.ctx.currentTime; for (const [f, v] of [[440, 0.1], [880, 0.05], [1320, 0.03], [554, 0.03]]) this.tone(f, t, 2.2, v); }
  horn() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.brass(196, t, 0.5, 0.18, this.sfx); this.brass(262, t + 0.45, 0.4, 0.18, this.sfx); this.brass(294, t + 0.8, 1.0, 0.2, this.sfx);
  }
  fanfare() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    const seq = [[392, 0, 0.18], [392, 0.2, 0.18], [392, 0.4, 0.18], [523, 0.6, 0.6], [466, 1.2, 0.3], [523, 1.5, 0.9]];
    for (const [f, d, l] of seq) { this.brass(f, t + d, l, 0.16, this.sfx); this.brass(f * 1.5, t + d, l, 0.06, this.sfx); }
    this.drum(t, true, 0.4, this.sfx); this.drum(t + 0.6, true, 0.4, this.sfx);
  }
  defeat() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    for (const [f, d] of [[392, 0], [349, 0.4], [311, 0.8], [262, 1.2]]) this.brass(f, t + d, 0.6, 0.12, this.sfx);
  }
  birds() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) { const s = t + i * 0.13 + Math.random() * 0.05; this.tone(2600 + Math.random() * 900, s, 0.08, 0.025, 'sine', 3800 + Math.random() * 600); }
  }
  rooster() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    const parts = [[700, 900, 0.12], [900, 1100, 0.15], [1100, 1300, 0.35], [1300, 800, 0.4]];
    let d = 0;
    for (const [a, b, l] of parts) { this.tone(a, t + d, l, 0.05, 'sawtooth', b); d += l * 0.85; }
  }
  nightfall() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    for (const [f, d] of [[880, 0], [660, 0.35], [587, 0.7], [440, 1.05]]) this.tone(f, t + d, 1.2, 0.05, 'triangle');
  }
  roar() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    this.tone(110, t, 1.0, 0.16, 'sawtooth', 55); this.tone(150, t + 0.05, 0.9, 0.08, 'sawtooth', 70);
    this.noiseHit(t, 300, 0.7, 1.0, 0.35, 'lowpass');
  }
  fire() { if (!this.ok()) return; const t = this.ctx.currentTime; this.noiseHit(t, 900, 0.5, 1.4, 0.28, 'lowpass'); }
  chop() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) { this.noiseHit(t + i * 0.18, 1500, 2, 0.08, 0.35); this.tone(220, t + i * 0.18, 0.08, 0.15, 'triangle', 120); }
    this.noiseHit(t + 0.5, 500, 1, 0.5, 0.3, 'lowpass');
  }
  cheer() {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    for (let i = 0; i < 8; i++) this.noiseHit(t + Math.random() * 0.5, 900 + Math.random() * 1500, 2, 0.4, 0.08);
  }
}

export const audio = new AudioEngine();
