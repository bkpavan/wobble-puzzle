// Wobble: the puzzle-piece mascot. Inline SVG + CSS keyframe moods (see css/fun.css).
import { speak, cancelSpeech } from './speech.js';

export const MOODS = ['idle', 'cheer', 'gasp', 'sneeze', 'trip', 'yawn', 'stretch', 'laugh', 'dance', 'oops', 'wave'];
export const ACCESSORIES = ['crown', 'bow', 'cap', 'glasses', 'star', 'flower', 'headphones', 'bandana'];
export const WOBBLE_COLORS = ['#4AA3FF', '#FF6B8A', '#4CC38A', '#FFB020', '#9B7BFF', '#FF8A4C', '#2EC4C4', '#F2597B'];

const MOOD_MS = { cheer: 1800, gasp: 1500, sneeze: 2500, trip: 1900, yawn: 2800, stretch: 20000, laugh: 2000, dance: 3200, oops: 1700, wave: 2200 };
const DARK = '#2B2D42';
let uid = 0;

const ACC = {
  crown: `<path d="M44 20 L46 3 L54 12 L60 0 L66 12 L74 3 L76 20 Z" fill="#FFD23F" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="46" cy="4" r="2.6" fill="#FF5C7A"/><circle cx="60" cy="1.5" r="2.8" fill="#4AA3FF"/><circle cx="74" cy="4" r="2.6" fill="#FF5C7A"/>`,
  bow: `<g transform="translate(74 16) rotate(14)"><path d="M0 0 L-17 -11 L-17 11 Z M0 0 L17 -11 L17 11 Z" fill="#FF6B9D" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
    <circle r="5" fill="#FF8FB8" stroke="${DARK}" stroke-width="3"/></g>`,
  cap: `<path d="M40 24 Q42 -4 60 -4 Q78 -4 80 24 Z" fill="#E94B4B" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M72 22 Q96 18 100 28 Q84 31 72 29 Z" fill="#C73737" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="60" cy="-4" r="3" fill="#fff" stroke="${DARK}" stroke-width="2"/>
    <path d="M52 8 L60 -2 L68 8" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`,
  glasses: `<circle cx="46" cy="62" r="14" fill="#fff" fill-opacity=".18" stroke="${DARK}" stroke-width="3.5"/>
    <circle cx="74" cy="62" r="14" fill="#fff" fill-opacity=".18" stroke="${DARK}" stroke-width="3.5"/>
    <path d="M60 60 q0 -3 0 0" stroke="${DARK}" stroke-width="3.5" fill="none"/><path d="M58 59 h4" stroke="${DARK}" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M32 58 L27 54 M88 58 L93 54" stroke="${DARK}" stroke-width="3" stroke-linecap="round"/>`,
  star: `<path transform="translate(60 8)" d="M0 -14 L4 -5 L14 -4 L7 3 L9 13 L0 8 L-9 13 L-7 3 L-14 -4 L-4 -5 Z" fill="#FFD23F" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>`,
  flower: `<g transform="translate(46 16)">${[0, 72, 144, 216, 288].map((a) => `<circle cx="0" cy="-8" r="6.5" transform="rotate(${a})" fill="#FF8FB8" stroke="${DARK}" stroke-width="2.5"/>`).join('')}<circle r="5" fill="#FFD23F" stroke="${DARK}" stroke-width="2.5"/></g>`,
  headphones: `<path d="M21 62 C19 -6 101 -6 99 62" fill="none" stroke="${DARK}" stroke-width="9" stroke-linecap="round"/>
    <path d="M21 62 C19 -6 101 -6 99 62" fill="none" stroke="#7B7F9E" stroke-width="4.5" stroke-linecap="round"/>
    <rect x="9" y="52" width="16" height="30" rx="8" fill="#FF6B6B" stroke="${DARK}" stroke-width="3.5"/>
    <rect x="95" y="52" width="16" height="30" rx="8" fill="#FF6B6B" stroke="${DARK}" stroke-width="3.5"/>`,
  bandana: `<path d="M24 40 Q60 28 96 40 L96 50 Q60 38 24 50 Z" fill="#E94B4B" stroke="${DARK}" stroke-width="3" stroke-linejoin="round"/>
    <circle cx="40" cy="42" r="2" fill="#fff"/><circle cx="56" cy="39.5" r="2" fill="#fff"/><circle cx="72" cy="39.5" r="2" fill="#fff"/><circle cx="85" cy="42.5" r="2" fill="#fff"/>
    <path d="M96 44 L108 38 L106 52 Z" fill="#E94B4B" stroke="${DARK}" stroke-width="2.5" stroke-linejoin="round"/>`,
};

function shapes(extra) {
  // Puzzle-piece body: rounded square with a notch (blank) at the bottom and three tabs (top, left, right).
  // Drawn twice (outline pass + color pass).
  const body = 'M40 34 H80 Q95 34 95 49 V89 Q95 104 80 104 H71 A11 11 0 0 0 49 104 H40 Q25 104 25 89 V49 Q25 34 40 34 Z';
  return `<path d="${body}" ${extra}/>
    <rect x="52" y="24" width="16" height="16" ${extra}/><circle cx="60" cy="25" r="12" ${extra}/>
    <rect x="14" y="62" width="16" height="14" ${extra}/><circle cx="16" cy="69" r="11.5" ${extra}/>
    <rect x="90" y="62" width="16" height="14" ${extra}/><circle cx="104" cy="69" r="11.5" ${extra}/>`;
}

function svgMarkup(accessory) {
  const id = 'wb' + (++uid);
  const eye = (cx, cls) => `<g class="wb-eye ${cls}"><circle cx="${cx}" cy="62" r="11.5" fill="#fff" stroke="${DARK}" stroke-width="3.5"/>
      <g class="wb-pupil"><circle cx="${cx}" cy="63" r="5.6" fill="${DARK}"/><circle cx="${cx - 1.8}" cy="60.6" r="1.9" fill="#fff"/></g></g>`;
  const arm = (side, d, x) => `<g class="wb-arm wb-arm-${side}"><path d="${d}" fill="none" stroke="${DARK}" stroke-width="7" stroke-linecap="round"/><path d="${d}" fill="none" class="wb-noodle" stroke-width="3" stroke-linecap="round"/><circle cx="${x[0]}" cy="${x[1]}" r="4" class="wb-hand" stroke="${DARK}" stroke-width="2.5"/></g>`;
  const leg = (side, d, foot) => `<g class="wb-leg wb-leg-${side}"><path d="${d}" fill="none" stroke="${DARK}" stroke-width="7" stroke-linecap="round"/><path d="${d}" fill="none" class="wb-noodle" stroke-width="3" stroke-linecap="round"/><ellipse cx="${foot[0]}" cy="${foot[1]}" rx="9" ry="5.5" fill="#fff" stroke="${DARK}" stroke-width="3"/></g>`;
  return `<svg class="wb-svg" viewBox="0 0 120 150" overflow="visible" aria-hidden="true" focusable="false">
  <defs><clipPath id="${id}c">${shapes('')}</clipPath></defs>
  <ellipse class="wb-shadow" cx="60" cy="144" rx="30" ry="5"/>
  <g class="wb-root">
    ${leg('l', 'M45 105 Q42 122 40 134', [37, 139])}
    ${leg('r', 'M75 105 Q78 122 80 134', [83, 139])}
    <g class="wb-bodyfx"><g class="wb-body">
      <g class="wb-shape-out" fill="${DARK}" stroke="${DARK}" stroke-width="7" stroke-linejoin="round">${shapes('')}</g>
      <g class="wb-shape">${shapes('class="wb-fill"')}</g>
      <g clip-path="url(#${id}c)"><rect x="0" y="92" width="120" height="30" fill="#000" opacity=".1"/>
        <ellipse cx="38" cy="45" rx="14" ry="7" fill="#fff" opacity=".35" transform="rotate(-25 38 45)"/></g>
      ${arm('l', 'M23 88 Q7 93 3 115', [3, 115])}
      ${arm('r', 'M97 88 Q113 93 117 115', [117, 115])}
      <circle cx="35" cy="78" r="6" fill="#FF7A9A" opacity=".5"/><circle cx="85" cy="78" r="6" fill="#FF7A9A" opacity=".5"/>
      <g class="wb-eyes">${eye(46, 'wb-eye-l')}${eye(74, 'wb-eye-r')}</g>
      <g class="wb-lids"><path class="wb-squint" d="M36 66 Q46 53 56 66 M64 66 Q74 53 84 66" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>
        <path class="wb-closed" d="M36 62 Q46 69 56 62 M64 62 Q74 69 84 62" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/></g>
      <g class="wb-mouth">
        <path class="wb-m wb-m-smile" d="M49 82 Q60 93 71 82" fill="none" stroke="${DARK}" stroke-width="4" stroke-linecap="round"/>
        <g class="wb-m wb-m-grin"><path d="M46 80 Q60 104 74 80 Z" fill="#6B1F33" stroke="${DARK}" stroke-width="3.5" stroke-linejoin="round"/><ellipse cx="60" cy="90" rx="6" ry="3.6" fill="#FF7A9A"/></g>
        <ellipse class="wb-m wb-m-o" cx="60" cy="85" rx="5" ry="6.5" fill="#6B1F33" stroke="${DARK}" stroke-width="3.5"/>
        <ellipse class="wb-m wb-m-yawn" cx="60" cy="86" rx="8" ry="10.5" fill="#6B1F33" stroke="${DARK}" stroke-width="3.5"/>
        <ellipse class="wb-m wb-m-wide" cx="60" cy="86" rx="11" ry="9" fill="#6B1F33" stroke="${DARK}" stroke-width="3.5"/>
        <path class="wb-m wb-m-wavy" d="M47 86 q3.2 -5 6.4 0 t6.4 0 t6.4 0 t6.4 0" fill="none" stroke="${DARK}" stroke-width="3.8" stroke-linecap="round"/>
      </g>
      <g class="wb-acc">${ACC[accessory] || ''}</g>
    </g></g>
  </g>
  <g class="wb-puff"><circle cx="0" cy="0" r="9"/><circle cx="10" cy="-6" r="7"/><circle cx="12" cy="6" r="7"/><circle cx="22" cy="0" r="5"/></g>
  <text class="wb-achoo" x="92" y="28" text-anchor="middle">ACHOO!</text>
</svg>`;
}

/**
 * Create a Wobble mascot.
 * @param {{color?: string, accessory?: string|null, size?: number}} [opts] size = width in px
 * @returns {{el: HTMLElement, mood(name: string): void, say(text: string, o?: {speak?: boolean}): Promise<void>, destroy(): void}}
 */
export function createWobble({ color = '#4AA3FF', accessory = null, size = 120 } = {}) {
  const el = document.createElement('div');
  el.className = 'wobble';
  el.style.setProperty('--wb-color', color);
  el.style.setProperty('--wb-size', size + 'px');
  el.dataset.mood = 'idle';
  el.innerHTML = svgMarkup(accessory);
  let moodTimer = null;
  let bubble = null;
  let bubbleTimer = null;
  let dead = false;

  function mood(name) {
    if (dead) return;
    if (!MOODS.includes(name)) name = 'idle';
    clearTimeout(moodTimer);
    if (el.dataset.mood !== 'idle') { el.dataset.mood = 'idle'; void el.offsetWidth; } // restart animations
    el.dataset.mood = name;
    if (name !== 'idle') moodTimer = setTimeout(() => { if (!dead) el.dataset.mood = 'idle'; }, MOOD_MS[name] || 2000);
  }

  function hideBubble(b) {
    if (!b) return;
    b.classList.add('wb-bubble-out');
    setTimeout(() => b.remove(), 280);
    if (b === bubble) bubble = null;
  }

  function placeBubble(b) {
    // keep the bubble on screen horizontally
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    let dx = 0;
    if (r.left < 8) dx = 8 - r.left;
    else if (r.right > vw - 8) dx = vw - 8 - r.right;
    b.style.setProperty('--dx', dx + 'px');
    const tail = Math.max(14, Math.min(r.width - 14, r.width / 2 - dx));
    b.style.setProperty('--tail', tail + 'px');
  }

  /** Show a speech bubble and (optionally) speak it. Resolves when finished talking. */
  function say(text, { speak: doSpeak = true, side = false } = {}) {
    if (dead) return Promise.resolve();
    clearTimeout(bubbleTimer);
    hideBubble(bubble);
    const b = document.createElement('div');
    b.className = 'wb-bubble' + (side ? ' wb-bubble-side' : '');
    b.setAttribute('role', 'status');
    b.textContent = text;
    el.append(b);
    bubble = b;
    if (!side) placeBubble(b);
    const readMs = Math.min(5200, 1300 + text.length * 55);
    const talk = doSpeak ? speak(text) : Promise.resolve();
    const minShow = new Promise((r) => setTimeout(r, readMs));
    return Promise.all([talk, minShow]).then(() => {
      bubbleTimer = setTimeout(() => hideBubble(b), 700);
    });
  }

  function destroy() {
    dead = true;
    clearTimeout(moodTimer); clearTimeout(bubbleTimer);
    el.remove();
  }

  return { el, mood, say, destroy, hush() { cancelSpeech(); } };
}
