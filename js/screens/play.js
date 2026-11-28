// Play screen: top bar, engine, toolbar, small reacting Wobble, then the celebration.
import { go } from '../router.js';
import { state, saveSetting } from '../state.js';
import { getStep } from '../levels.js';
import * as packs from '../packs.js';
import * as rewards from '../rewards.js';
import { PuzzleEngine } from '../engine/engine.js';
import { createWobble } from '../mascot.js';
import { sfx } from '../sound.js';
import { speak, cancelSpeech } from '../speech.js';
import { runCelebration } from './celebrate.js';

const PIECE = '<path d="M5 8h4a3 3 0 1 1 6 0h4v4a3 3 0 1 0 0 6v3h-4a3 3 0 1 0-6 0H5v-4a3 3 0 1 1 0-6z"/>';
const SVG = (inner, s = 34) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const ICONS = {
  back: SVG('<path d="M15 5 8 12l7 7"/>'),
  peek: SVG('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>'),
  hint: SVG('<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>'),
  edges: SVG('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><rect x="8" y="8" width="8" height="8" rx="1.5" stroke-dasharray="2 3"/>'),
  zoom: SVG('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21M8 10.5h5"/>'),
  sound: SVG('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>'),
  mute: SVG('<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
};
const CHEERS = ['Yay!', 'Nice!', 'Wow!', 'You rock!', 'Great!'];

function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}
function btn(cls, icon, label, testid) {
  const b = h('button', 'fn-tool ' + cls, icon);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  if (testid) b.dataset.testid = testid;
  return b;
}

/**
 * @param {HTMLElement} root empty screen host
 * @param {{pictureId: string, step: number}} params
 * @returns {Function} cleanup
 */
export function mount(root, params = {}) {
  let dead = false;
  let engine = null;
  let celebration = null;
  let gagTimer = null;
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!dead) fn(); }, ms); timers.add(t); return t; };
  const stepNum = Number(params.step) || 1;
  const step = getStep(stepNum);

  const wrap = h('div', 'play');
  const backBtn = btn('fn-back', ICONS.back, 'Back', 'play-back');
  const prog = h('div', 'play-prog');
  const progPieces = h('div', 'play-pieces');
  const progBar = h('div', 'play-bar', '<i></i>');
  const progText = h('div', 'play-count', '0/0');
  prog.append(progPieces, progBar, progText);
  const soundBtn = btn('fn-sound', '', 'Sound', 'play-sound');
  const stage = h('div', 'play-stage');
  stage.dataset.zoom = '1';
  const host = h('div', 'play-engine');
  host.dataset.wiggle = '1';
  stage.append(host);
  const tools = h('div', 'play-tools');
  const corner = h('div', 'play-wobble');
  backBtn.classList.add('g-back'); prog.classList.add('g-prog'); soundBtn.classList.add('g-sound');
  stage.classList.add('g-stage'); tools.classList.add('g-tools'); corner.classList.add('g-wob');
  wrap.append(backBtn, prog, soundBtn, stage, tools, corner);
  root.append(wrap);

  const wob = createWobble({ color: state.profile?.color || '#4AA3FF', accessory: state.profile?.accessory || null, size: 74 });
  corner.append(wob.el);
  const loadWob = createWobble({ color: state.profile?.color || '#4AA3FF', accessory: state.profile?.accessory || null, size: 120 });
  loadWob.mood('dance');
  const loading = h('div', 'play-loading');
  loading.append(loadWob.el, h('div', 'play-loading-txt', 'Getting your puzzle...'));
  stage.append(loading);

  // ----- sound toggle -----
  const paintSound = () => {
    const on = state.settings.sfx !== false;
    soundBtn.innerHTML = on ? ICONS.sound : ICONS.mute;
    soundBtn.classList.toggle('fn-off', !on);
    soundBtn.setAttribute('aria-pressed', String(!on));
  };
  paintSound();
  soundBtn.addEventListener('click', async () => {
    const turnOn = state.settings.sfx === false;
    if (!turnOn) cancelSpeech();
    try { await saveSetting('sfx', turnOn); await saveSetting('voice', turnOn); } catch (e) { state.settings.sfx = state.settings.voice = turnOn; }
    paintSound();
    if (turnOn) sfx('pop');
  });
  backBtn.addEventListener('click', () => {
    sfx('tap');
    go('pictures', { packId: picture ? picture.packId : params.packId });
  });

  // ----- progress row -----
  let segs = 0;
  function buildProgress(total) {
    const icons = total <= 12;
    prog.classList.toggle('play-prog-bar', !icons);
    segs = icons ? total : 0;
    progPieces.innerHTML = '';
    for (let i = 0; i < segs; i++) progPieces.append(h('span', 'pp-seg', SVG(PIECE, 22)));
    setProgress(0, total);
  }
  function setProgress(placed, total) {
    [...progPieces.children].forEach((c, i) => {
      if (i < placed && !c.classList.contains('pp-on')) { c.classList.add('pp-on'); c.classList.remove('pp-pop'); void c.offsetWidth; c.classList.add('pp-pop'); }
    });
    progBar.firstChild.style.transform = `scaleX(${total ? placed / total : 0})`;
    progText.textContent = `${placed}/${total}`;
  }

  // ----- Wobble reactions -----
  let snaps = 0, halfDone = false, lastOops = 0, finished = false;
  function scheduleGag() {
    gagTimer = later(() => {
      if (!finished) {
        if (Math.random() < 0.5) { wob.mood('sneeze'); later(() => sfx('sneeze'), 650); } else { wob.mood('trip'); wob.say('Whoops!', { speak: false, side: true }); later(() => sfx('boing'), 900); }
      }
      scheduleGag();
    }, 36000 + Math.random() * 8000);
  }

  function onSnap(id, info) {
    const placed = info?.placed ?? 0, total = info?.total ?? 0;
    snaps++;
    sfx('snap', { progress: total ? placed / total : 0 });
    setProgress(placed, total);
    if (!total || placed >= total) return;
    const remaining = total - placed;
    if (!halfDone && placed * 2 >= total) { halfDone = true; wob.mood('gasp'); wob.say('Halfway!', { side: true }); }
    else if (remaining === 2) { wob.mood('dance'); wob.say('Almost there!', { side: true }); }
    else if (remaining === 1) { wob.mood('cheer'); wob.say('One more!', { side: true }); }
    else if (snaps % 4 === 0) { wob.mood('cheer'); wob.say(CHEERS[snaps % CHEERS.length], { speak: false, side: true }); }
  }
  function onDrop(id, info) {
    if (info && info.snapped) return;
    sfx('drop');
    const now = Date.now();
    if (now - lastOops > 14000 && Math.random() < 0.2) { lastOops = now; wob.mood('oops'); wob.say('Hmm...', { speak: false, side: true }); }
  }

  async function onComplete() {
    if (finished || dead) return;
    finished = true;
    clearTimeout(gagTimer);
    wrap.classList.add('play-done');
    let result;
    try { result = await rewards.completePuzzle(picture, stepNum); } catch (e) {
      console.error(e);
      result = { stickerId: null, shiny: false, unlockedStep: null, breakDue: false, firstTimeFinished: false };
    }
    if (dead) return;
    corner.classList.add('play-wobble-hide');
    celebration = runCelebration(wrap, { engine, picture, step, result });
    const action = await celebration;
    if (dead || !action) return;
    if (action === 'home') go('home');
    else if (action === 'stickers') go('stickers');
    else if (action === 'break') go('break');
    else {
      const list = pack ? pack.pictures : [picture];
      const i = Math.max(0, list.findIndex((p) => p.id === picture.id));
      const next = list[(i + 1) % list.length] || picture;
      go('play', { pictureId: next.id, step: stepNum, packId: next.packId });
    }
  }

  // ----- load picture & start engine -----
  let picture = null, pack = null;
  (async () => {
    try {
      const all = await packs.listPacks();
      for (const p of all) { const f = p.pictures.find((x) => x.id === params.pictureId); if (f) { picture = f; pack = p; break; } }
      if (!picture) throw new Error('picture not found: ' + params.pictureId);
      const image = await packs.loadImage(picture);
      if (dead) return;
      loading.remove(); loadWob.destroy();
      engine = new PuzzleEngine(host, {
        image, step,
        onPickUp: () => sfx('pickup'),
        onDrop, onSnap,
        onComplete: () => { onComplete(); },
      });
      if (window.__wobble) window.__wobble.engine = engine;
      engine.start();
      buildProgress(engine.getState ? engine.getState().total : step.pieces);
      // tools
      const peek = btn('fn-peek', ICONS.peek, 'Peek at the picture', 'play-peek');
      const peekOn = (e) => { e.preventDefault(); try { peek.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ } peek.classList.add('fn-held'); engine.peek(true); };
      const peekOff = () => { if (peek.classList.contains('fn-held')) { peek.classList.remove('fn-held'); engine.peek(false); } };
      peek.addEventListener('pointerdown', peekOn);
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'pointerleave']) peek.addEventListener(ev, peekOff);
      tools.append(peek);
      if (step.hint) {
        const hint = btn('fn-hint', ICONS.hint, 'Hint', 'play-hint');
        hint.addEventListener('click', () => { sfx('tap'); engine.hint(); });
        tools.append(hint);
      }
      if (step.expert) {
        const edges = btn('fn-edges', ICONS.edges, 'Edges first', 'play-edges');
        edges.addEventListener('click', () => { sfx('tap'); engine.sortEdges(); });
        const zoom = btn('fn-zoom', ICONS.zoom, 'Reset zoom', 'play-zoom');
        zoom.addEventListener('click', () => { sfx('tap'); engine.resetZoom(); });
        tools.append(edges, zoom);
      }
      requestAnimationFrame(() => { const a = tools.getBoundingClientRect(), b = corner.getBoundingClientRect(); const gap = b.left - a.right - 16; corner.style.setProperty('--bubble-max', Math.max(120, Math.min(220, gap > 0 ? gap : 150)) + 'px'); });
      wob.mood('wave');
      wob.say(stepNum <= 2 ? 'Drag each piece to where it fits!' : "Let's puzzle!", { side: true });
      scheduleGag();
    } catch (e) {
      console.error(e);
      if (dead) return;
      loading.remove(); loadWob.destroy();
      const oops = createWobble({ color: state.profile?.color || '#4AA3FF', size: 120 });
      oops.mood('oops');
      const box = h('div', 'play-loading');
      box.append(oops.el, h('div', 'play-loading-txt', "Hmm, I can't find that picture."));
      stage.append(box);
      speak("Hmm, I can't find that picture.");
    }
  })();

  return function cleanup() {
    dead = true;
    clearTimeout(gagTimer);
    timers.forEach(clearTimeout);
    cancelSpeech();
    if (celebration && celebration.cancel) celebration.cancel();
    try { engine && engine.destroy(); } catch (e) { console.error(e); }
    if (window.__wobble && window.__wobble.engine === engine) window.__wobble.engine = null;
    try { wob.destroy(); loadWob.destroy(); } catch (e) { /* ignore */ }
    wrap.remove();
  };
}
