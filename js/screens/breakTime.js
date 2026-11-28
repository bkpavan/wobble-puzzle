// Break time: Wobble yawns and leads a 20 second stretch the kid can copy.
import { go } from '../router.js';
import { state } from '../state.js';
import { createWobble } from '../mascot.js';
import { sfx } from '../sound.js';
import { speak, cancelSpeech } from '../speech.js';

export const STRETCH_MS = 20000;
export const ONE_MORE_DELAY = 10000;
const INTRO = 'Wow, 5 puzzles! Time to stretch. Reach up high!';
const CUES = [
  { at: 0, text: 'Reach up high!' },
  { at: 5000, text: 'Lean to one side... now the other!' },
  { at: 11000, text: 'Touch your toes!' },
  { at: 16000, text: 'Now wiggle, wiggle, wiggle!' },
];

function h(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html != null) e.innerHTML = html;
  return e;
}

/**
 * @param {HTMLElement} root empty screen host
 * @returns {Function} cleanup
 */
export function mount(root) {
  let dead = false;
  const timers = [];
  const later = (fn, ms) => { const t = setTimeout(() => { if (!dead) fn(); }, ms); timers.push(t); return t; };

  const wrap = h('div', 'brk');
  wrap.dataset.phase = 'yawn';
  const stars = h('div', 'brk-stars');
  for (let i = 0; i < 14; i++) {
    const s = h('i', 'brk-star');
    s.style.cssText = `left:${(i * 37 + 11) % 100}%;top:${(i * 53 + 7) % 60}%;animation-delay:${(i % 5) * 0.4}s`;
    stars.append(s);
  }
  const sun = h('div', 'brk-moon');
  const wob = createWobble({ color: state.profile?.color || '#4AA3FF', accessory: state.profile?.accessory || null, size: 190 });
  const stageEl = h('div', 'brk-wob');
  stageEl.append(wob.el);
  const meter = h('div', 'brk-meter', '<i></i>');
  const actions = h('div', 'brk-actions');
  const done = h('button', 'fn-btn fn-next brk-done', '<span class="fn-btn-lbl">All done for now</span>');
  done.type = 'button'; done.dataset.testid = 'break-done';
  const more = h('button', 'fn-btn fn-small brk-more', '<span class="fn-btn-lbl">One more</span>');
  more.type = 'button'; more.dataset.testid = 'break-more';
  actions.append(done, more);
  wrap.append(stars, sun, stageEl, meter, actions);
  root.append(wrap);

  done.addEventListener('click', () => { sfx('tap'); cancelSpeech(); go('profiles'); });
  more.addEventListener('click', () => { sfx('tap'); cancelSpeech(); go('home'); });

  (async () => {
    wob.mood('yawn');
    sfx('pop');
    const intro = wob.say(INTRO);
    await intro;
    if (dead) return;
    wrap.dataset.phase = 'stretch';
    wob.mood('stretch');
    meter.classList.add('brk-meter-run');
    CUES.forEach((c, i) => later(() => {
      if (i === 0) return; // the intro already said "Reach up high"
      wob.say(c.text);
    }, c.at));
    later(() => {
      wrap.dataset.phase = 'done';
      wob.mood('cheer');
      wob.say('Great stretching!');
      actions.classList.add('brk-actions-in');
      sfx('unlock');
      later(() => more.classList.add('brk-more-in'), ONE_MORE_DELAY);
    }, STRETCH_MS);
  })();

  return function cleanup() {
    dead = true;
    timers.forEach(clearTimeout);
    cancelSpeech();
    wob.destroy();
    wrap.remove();
  };
}
