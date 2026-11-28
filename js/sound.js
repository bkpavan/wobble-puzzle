// Cartoony WebAudio sound effects. No audio files. Everything is soft and short.
import { state } from './state.js';

let ctx = null;
let master = null;
let noiseBuf = null;

const MASTER_VOLUME = 0.55;
const PENTA = [0, 2, 4, 7, 9]; // major pentatonic semitones

function getCtx() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -18; comp.ratio.value = 4;
  master = ctx.createGain();
  master.gain.value = MASTER_VOLUME;
  master.connect(comp);
  comp.connect(ctx.destination);
  return ctx;
}

/** Call on the first user gesture (iOS needs this). Safe to call many times. */
export function unlockAudio() {
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state !== 'running') c.resume();
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b; s.connect(c.destination); s.start(0);
  } catch (e) { /* ignore */ }
}

function noise(c) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** A single enveloped oscillator. f2 = glide target, vib = {rate, depth} */
function tone(c, { f = 440, f2, t = 0, dur = 0.2, type = 'sine', vol = 0.3, a = 0.01, vib, filter, q = 1, dest }) {
  const t0 = c.currentTime + t;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  let node = o;
  if (filter) {
    const fl = c.createBiquadFilter();
    fl.type = filter.type || 'lowpass'; fl.frequency.value = filter.f; fl.Q.value = filter.q || q;
    if (filter.gain != null) fl.gain.value = filter.gain;
    o.connect(fl); node = fl;
  }
  node.connect(g); g.connect(dest || master);
  if (vib) {
    const l = c.createOscillator(); const lg = c.createGain();
    l.frequency.value = vib.rate; lg.gain.value = vib.depth;
    l.connect(lg); lg.connect(o.frequency);
    l.start(t0); l.stop(t0 + dur + 0.05);
  }
  o.start(t0); o.stop(t0 + dur + 0.05);
}

function hiss(c, { t = 0, dur = 0.3, vol = 0.2, f = 1000, f2, q = 1, type = 'bandpass', a = 0.02 }) {
  const t0 = c.currentTime + t;
  const s = c.createBufferSource(); s.buffer = noise(c); s.loop = true;
  const fl = c.createBiquadFilter(); fl.type = type; fl.Q.value = q;
  fl.frequency.setValueAtTime(f, t0);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(fl); fl.connect(g); g.connect(master);
  s.start(t0); s.stop(t0 + dur + 0.05);
}

const semi = (base, n) => base * Math.pow(2, n / 12);
function pentaNote(i, base = 523.25) {
  const oct = Math.floor(i / 5);
  return semi(base, PENTA[i % 5] + 12 * oct);
}
/** Round bell-ish note: sine + soft 2nd partial. */
function chime(c, f, t, vol = 0.22, dur = 0.55) {
  tone(c, { f, t, dur, vol, a: 0.008 });
  tone(c, { f: f * 2.01, t, dur: dur * 0.5, vol: vol * 0.25, a: 0.008 });
}
function kazoo(c, f, t, dur, vol = 0.12) {
  tone(c, {
    f, t, dur, type: 'sawtooth', vol, a: 0.02, vib: { rate: 6, depth: f * 0.012 },
    filter: { type: 'lowpass', f: 2400, q: 2 },
  });
  tone(c, { f: f * 0.5, t, dur, type: 'triangle', vol: vol * 0.7, a: 0.02 });
}

const SOUNDS = {
  tap: (c) => tone(c, { f: 700, f2: 900, dur: 0.07, vol: 0.12 }),
  pickup: (c) => tone(c, { f: 420, f2: 640, dur: 0.09, vol: 0.12, type: 'triangle' }),
  drop: (c) => { tone(c, { f: 260, f2: 170, dur: 0.1, vol: 0.14, type: 'triangle' }); },
  snap: (c, o = {}) => {
    const p = Math.max(0, Math.min(1, o.progress ?? 0));
    tone(c, { f: 520, f2: 140, dur: 0.07, vol: 0.28, type: 'sine' }); // soft pop
    hiss(c, { dur: 0.04, vol: 0.05, f: 2500 });
    chime(c, pentaNote(Math.round(p * 9)), 0.045, 0.2, 0.6);
  },
  complete: (c) => {
    [[523.25, 0, 0.13], [659.25, 0.15, 0.13], [783.99, 0.3, 0.13], [1046.5, 0.45, 0.6]].forEach(([f, t, d]) => kazoo(c, f, t, d));
    [1318.5, 1568, 2093].forEach((f, i) => chime(c, f, 0.6 + i * 0.07, 0.1, 0.5));
  },
  sticker: (c) => { [0, 2, 4, 5, 7, 9].forEach((n, i) => chime(c, 1046.5 * Math.pow(2, PENTA[i % 5] / 12) * (i > 4 ? 2 : 1), i * 0.06, 0.1, 0.35)); },
  unlock: (c) => { [0, 4, 7, 12].forEach((n, i) => chime(c, semi(523.25, n), i * 0.11, 0.2, 0.5)); chime(c, 2093, 0.5, 0.1, 0.6); },
  whoosh: (c) => hiss(c, { dur: 0.45, vol: 0.18, f: 300, f2: 2400, q: 0.9, a: 0.18 }),
  boing: (c) => tone(c, { f: 180, f2: 520, dur: 0.45, vol: 0.28, type: 'sine', vib: { rate: 16, depth: 55 } }),
  sneeze: (c) => {
    tone(c, { f: 380, f2: 620, dur: 0.18, vol: 0.12, type: 'triangle', t: 0 });
    tone(c, { f: 440, f2: 760, dur: 0.2, vol: 0.14, type: 'triangle', t: 0.3 });
    hiss(c, { t: 0.62, dur: 0.22, vol: 0.22, f: 3200, f2: 600, q: 0.6, a: 0.01 });
    tone(c, { f: 300, f2: 120, t: 0.62, dur: 0.18, vol: 0.2, type: 'triangle' });
  },
  pop: (c) => { tone(c, { f: 700, f2: 180, dur: 0.08, vol: 0.25 }); },
  giggle: (c) => {
    for (let i = 0; i < 6; i++) {
      const f = 620 + (i % 2) * 190 + Math.random() * 40;
      tone(c, { f, f2: f * 1.12, t: i * 0.085, dur: 0.07, vol: 0.12, type: 'triangle', vib: { rate: 30, depth: 20 } });
    }
  },
};

/**
 * Play a named effect. Respects state.settings.sfx. Never throws.
 * @param {string} name tap|pickup|drop|snap|complete|sticker|unlock|whoosh|boing|sneeze|pop|giggle
 * @param {{progress?: number}} [opts]
 */
export function sfx(name, opts) {
  try {
    if (state && state.settings && state.settings.sfx === false) return;
    const fn = SOUNDS[name];
    if (!fn) return;
    const c = getCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume();
    fn(c, opts || {});
  } catch (e) { /* audio must never break the game */ }
}

/** Names of all effects (used by tests). */
export const SFX_NAMES = Object.keys(SOUNDS);
