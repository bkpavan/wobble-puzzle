// The "dopamine moment": confetti, silly surprise, joke, present + sticker, new-level banner, buttons.
import { createWobble } from '../mascot.js';
import { runSurprise, confettiBurst } from '../surprise.js';
import { sfx } from '../sound.js';
import { speak, cancelSpeech } from '../speech.js';
import { pickJoke } from '../jokes.js';
import { getSticker } from '../stickers.js';
import { getStep } from '../levels.js';
import { state } from '../state.js';

/** Timings in ms (exported so tests can see them). */
export const TIMING = { fanfare: 1100, jokeAutoReveal: 8000, presentAutoOpen: 3500, stickerHold: 1000, banner: 2200 };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const ICON = {
  next: '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M12 5l7 7-7 7"/></svg>',
  book: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h8M8 12h5"/></svg>',
  home: '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11l8-7 8 7M6 10v10h12V10"/><path d="M10 20v-5h4v5"/></svg>',
  moon: '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/></svg>',
};

const GIFT = `<svg viewBox="0 0 120 120" width="100%" height="100%" overflow="visible">
  <ellipse cx="60" cy="112" rx="40" ry="6" fill="rgba(43,45,66,.18)"/>
  <g class="gift-body"><rect x="16" y="52" width="88" height="58" rx="10" fill="#FF5C7A" stroke="#2B2D42" stroke-width="4"/>
    <rect x="50" y="52" width="20" height="58" fill="#FFD23F" stroke="#2B2D42" stroke-width="4"/>
    <circle cx="30" cy="68" r="4" fill="#fff" opacity=".6"/><circle cx="90" cy="92" r="4" fill="#fff" opacity=".6"/></g>
  <g class="gift-lid"><rect x="10" y="36" width="100" height="22" rx="8" fill="#FF7A94" stroke="#2B2D42" stroke-width="4"/>
    <rect x="50" y="36" width="20" height="22" fill="#FFD23F" stroke="#2B2D42" stroke-width="4"/>
    <path d="M60 36 C40 12 22 20 34 32 C42 38 54 36 60 36 C66 36 78 38 86 32 C98 20 80 12 60 36Z" fill="#FFD23F" stroke="#2B2D42" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="60" cy="36" r="6" fill="#FFB020" stroke="#2B2D42" stroke-width="3.5"/></g></svg>`;

function jokeThemeFor(picture) {
  const pack = picture && picture.packId;
  const roll = Math.random();
  if (pack === 'dinos') return roll < 0.6 ? 'dinos' : 'dragons';
  if (pack === 'space') return roll < 0.55 ? 'space' : 'ocean';
  return roll < 0.5 ? 'puzzles' : 'general';
}

function mk(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

/**
 * Run the celebration sequence on top of the finished puzzle.
 * @param {HTMLElement} root positioned element (the play screen) the overlay is added to
 * @param {{engine: {getImageRect(): object}, picture: object, step: object, result: {stickerId: string, shiny: boolean, unlockedStep: number|null, breakDue: boolean}}} ctx
 * @returns {Promise<'next'|'stickers'|'home'|'break'|null>} the chosen action (null if cancelled); promise.cancel() aborts
 */
export function runCelebration(root, { engine, picture, step, result }) {
  let aborted = false;
  let resolveAction;
  const out = new Promise((r) => { resolveAction = r; });
  const cleanups = [];

  const rr = root.getBoundingClientRect();
  const ir = (engine && engine.getImageRect && engine.getImageRect()) || { left: rr.left, top: rr.top, width: rr.width, height: rr.height * 0.6 };
  const pic = { left: ir.left - rr.left, top: ir.top - rr.top, width: ir.width, height: ir.height };
  const stageTop = Math.min(pic.top + pic.height + 4, rr.height - 220);
  const stageH = rr.height - stageTop;

  // ----- DOM -----
  const el = mk('div', 'cel');
  const tap = mk('div', 'cel-tap');
  const fx = mk('div', 'fn-layer cel-fx');
  const wob = createWobble({ color: state.profile?.color || '#4AA3FF', accessory: state.profile?.accessory || null, size: clamp(Math.min(96, (stageH - 70) / 1.25), 64, 100) });
  const wobBox = mk('div', 'cel-wob');
  wobBox.append(wob.el);
  const tapMe = mk('button', 'cel-tapme', 'Tap me!');
  tapMe.type = 'button'; tapMe.hidden = true;
  const gift = mk('button', 'cel-gift', GIFT);
  gift.type = 'button'; gift.hidden = true; gift.setAttribute('aria-label', 'Open the present');
  const actions = mk('div', 'cel-actions');
  const nextBtn = mk('button', 'fn-btn fn-next');
  nextBtn.type = 'button'; nextBtn.dataset.testid = 'celebrate-next';
  const label = result.breakDue ? 'Break time' : 'Next picture';
  nextBtn.innerHTML = `<span class="fn-btn-ico">${result.breakDue ? ICON.moon : ''}</span><span class="fn-btn-lbl">${label}</span>${result.breakDue ? '' : `<span class="fn-btn-ico">${ICON.next}</span>`}`;
  nextBtn.setAttribute('aria-label', label);
  const row = mk('div', 'cel-row');
  const bookBtn = mk('button', 'fn-btn fn-small fn-book', `${ICON.book}<span class="fn-btn-lbl">Stickers</span>`);
  const homeBtn = mk('button', 'fn-btn fn-small fn-home', `${ICON.home}<span class="fn-btn-lbl">Home</span>`);
  bookBtn.type = homeBtn.type = 'button';
  bookBtn.dataset.testid = 'celebrate-stickers'; homeBtn.dataset.testid = 'celebrate-home';
  bookBtn.setAttribute('aria-label', 'Sticker book'); homeBtn.setAttribute('aria-label', 'Home');
  row.append(bookBtn, homeBtn);
  actions.append(nextBtn, row);
  el.append(tap, fx, wobBox, tapMe, gift, actions);
  root.append(el);
  el.dataset.stage = 'start';

  const setStage = (s) => { el.dataset.stage = s; };
  const wobSize = parseFloat(wob.el.style.getPropertyValue('--wb-size'));
  const placeWob = (x, y, scale = 1) => { wobBox.style.transform = `translate(${x}px, ${y}px) scale(${scale})`; };
  const stageX = rr.width / 2 - wobSize / 2;
  const stageY = Math.min(rr.height - wobSize * 1.25 - 14, stageTop + stageH * 0.42);
  placeWob(stageX, stageY);
  wobBox.style.width = wobSize + 'px'; wobBox.style.height = wobSize * 1.25 + 'px';
  // buttons live at the bottom; the gift in the stage centre
  const giftSize = clamp(stageH - 40, 70, 120);
  gift.style.cssText = `width:${giftSize}px;height:${giftSize}px;left:${rr.width / 2 - giftSize / 2}px;top:${stageTop + (stageH - giftSize) / 2}px`;

  // ----- tap-to-skip plumbing -----
  let waiters = [];
  const onTap = () => { const w = waiters; waiters = []; w.forEach((f) => f()); };
  tap.addEventListener('pointerdown', onTap);
  const nextTap = () => new Promise((r) => waiters.push(r));
  const guard = (p) => Promise.race([p, nextTap()]);
  const alive = () => !aborted;

  // ----- stages -----
  async function stageFanfare() {
    setStage('fanfare');
    sfx('complete');
    wob.mood('cheer');
    wob.say('You did it!', { speak: true });
    confettiBurst(fx, { x: rr.width * 0.2, y: rr.height * 0.55, count: 60, spread: 1.6, power: 1.2 });
    confettiBurst(fx, { x: rr.width * 0.8, y: rr.height * 0.55, count: 60, spread: 1.6, power: 1.2 });
    confettiBurst(fx, { x: rr.width / 2, y: pic.top + pic.height * 0.4, count: 90, power: 1.1 });
    await guard(wait(TIMING.fanfare));
  }

  async function stageSurprise() {
    setStage('surprise');
    cancelSpeech();
    await guard(runSurprise(fx, { imageRect: ir, faces: picture.faces || [], kind: picture.kind || 'photo', targetEl: el.parentElement && el.parentElement.querySelector('[data-wiggle]') || undefined, color: state.profile?.color }));
  }

  async function stageJoke() {
    setStage('joke');
    const seen = (state.session.seenJokes = state.session.seenJokes || []);
    const joke = pickJoke(jokeThemeFor(picture), seen);
    seen.push(joke.id);
    el.dataset.joke = joke.id;
    wob.mood('wave');
    wobBox.classList.add('cel-wob-in');
    placeWob(stageX, stageY);
    await guard(wob.say(joke.setup));
    if (!alive()) return;
    wob.mood('idle');
    cancelSpeech();
    tapMe.hidden = false;
    tapMe.style.left = rr.width / 2 + wobSize * 0.55 + 'px';
    tapMe.style.top = stageY + wobSize * 0.45 + 'px';
    setStage('joke-wait');
    sfx('pop');
    await Promise.race([nextTap(), new Promise((r) => { tapMe.addEventListener('click', r, { once: true }); }), wait(TIMING.jokeAutoReveal)]);
    if (!alive()) return;
    tapMe.hidden = true;
    setStage('joke-punch');
    wob.mood('laugh');
    sfx('giggle');
    const talk = wob.say(joke.punchline);
    await guard(talk);
    if (!alive()) return;
    cancelSpeech();
    wob.mood('laugh');
    await guard(wait(500));
  }

  async function stagePresent() {
    setStage('present');
    wob.mood('idle');
    // move Wobble to the side so the present is the star
    placeWob(rr.width * 0.12, stageY, 0.9);
    gift.hidden = false;
    gift.classList.add('cel-gift-in');
    sfx('pop');
    await Promise.race([nextTap(), new Promise((r) => { gift.addEventListener('click', r, { once: true }); }), wait(TIMING.presentAutoOpen)]);
    if (!alive()) return;
    setStage('sticker');
    gift.classList.add('cel-gift-open');
    sfx('sticker');
    confettiBurst(fx, { x: rr.width / 2, y: stageTop + stageH / 2, count: 50, power: 0.8 });
    wob.mood('cheer');
    const sticker = getSticker(result.stickerId) || { emoji: '⭐', name: 'Star' };
    const sz = clamp(stageH + 20, 110, 150);
    const st = mk('div', 'cel-sticker' + (result.shiny ? ' cel-shiny' : ''),
      `<div class="cel-sticker-in"><span class="cel-sticker-emoji">${sticker.emoji}</span>${result.shiny ? '<i class="cel-shine"></i>' : ''}</div>`);
    st.style.cssText = `width:${sz}px;height:${sz}px;left:${rr.width / 2 - sz / 2}px;top:${stageTop + stageH / 2 - sz / 2}px`;
    st.setAttribute('aria-label', `New sticker: ${sticker.name}`);
    el.append(st);
    if (result.shiny) setTimeout(() => sfx('unlock'), 300);
    await guard(wait(TIMING.stickerHold));
    if (!alive()) return;
    // reveal the buttons (so the sticker has somewhere to fly), then fly
    actions.classList.add('cel-actions-in');
    await wait(150);
    const target = bookBtn.getBoundingClientRect();
    const tx = target.left - rr.left + target.width / 2, ty = target.top - rr.top + target.height / 2;
    const sx = rr.width / 2, sy = stageTop + stageH / 2;
    sfx('whoosh');
    gift.classList.add('cel-gift-out');
    const dur = reduced() ? 250 : 750;
    const anim = st.animate([
      { transform: 'translate(0,0) scale(1) rotate(0deg)', opacity: 1, offset: 0 },
      { transform: `translate(${(tx - sx) * 0.4}px, ${(ty - sy) * 0.4 - 50}px) scale(.7) rotate(160deg)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${tx - sx}px, ${ty - sy}px) scale(.22) rotate(340deg)`, opacity: 0.9, offset: 1 },
    ], { duration: dur, easing: 'cubic-bezier(.5,0,.7,.6)', fill: 'forwards' });
    await anim.finished.catch(() => {});
    st.remove();
    if (!alive()) return;
    sfx('pop');
    bookBtn.classList.add('fn-bump');
  }

  async function stageBanner() {
    if (!result.unlockedStep) return;
    setStage('banner');
    let pieces = '';
    try { pieces = getStep(result.unlockedStep).pieces; } catch (e) { /* ignore */ }
    const b = mk('div', 'cel-banner', `<div class="cel-banner-card"><div class="cel-banner-title">New level!</div>
      <div class="cel-bubble"><b>${pieces || result.unlockedStep}</b><span>pieces</span></div></div>`);
    el.append(b);
    sfx('unlock');
    confettiBurst(fx, { x: rr.width / 2, y: rr.height * 0.4, count: 70, power: 1.1 });
    wob.mood('cheer');
    speak(`New level! Now you can do ${pieces || 'more'} pieces!`);
    await guard(wait(TIMING.banner));
    b.classList.add('cel-banner-out');
    await wait(250);
    b.remove();
    cancelSpeech();
  }

  async function stageButtons() {
    setStage('buttons');
    actions.classList.add('cel-actions-in');
    // Wobble hops to the corner of the picture and dances
    placeWob(pic.left + pic.width - wobSize * 0.95, pic.top + pic.height - wobSize * 1.05, 0.9);
    wob.mood('dance');
    await wait(800);
    if (!alive()) return;
    wob.say(result.breakDue ? 'Time to stretch!' : 'Ready for another?', { speak: true });
    const choose = (a) => () => { sfx('tap'); cancelSpeech(); resolveAction(a); };
    nextBtn.addEventListener('click', choose(result.breakDue ? 'break' : 'next'));
    bookBtn.addEventListener('click', choose('stickers'));
    homeBtn.addEventListener('click', choose('home'));
    tap.style.pointerEvents = 'none';
  }

  (async () => {
    try {
      await stageFanfare(); if (!alive()) return;
      await stageSurprise(); if (!alive()) return;
      await stageJoke(); if (!alive()) return;
      await stagePresent(); if (!alive()) return;
      await stageBanner(); if (!alive()) return;
      await stageButtons();
    } catch (e) {
      console.warn('celebration error', e);
      if (alive()) { try { await stageButtons(); } catch (e2) { resolveAction('home'); } }
    }
  })();

  const cancel = () => {
    if (aborted) return;
    aborted = true;
    cancelSpeech();
    waiters.splice(0).forEach((f) => f());
    cleanups.forEach((c) => c());
    wob.destroy();
    el.remove();
    resolveAction(null);
  };
  out.cancel = cancel;
  return out;
}
