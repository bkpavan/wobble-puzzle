// Small DOM helpers shared by the CORE screens: element builder, icons, modals.
import { speak } from './speech.js';
import { createWobble } from './mascot.js';
import { sfx } from './sound.js';

/** Hyperscript-style element builder. props: class, text, html, on<Event>, dataset, style, other attrs. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style' && typeof v === 'string') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
  return el;
}

const P = (d) => `<path d="${d}"/>`;
const ICONS = {
  back: P('M15 5 8 12l7 7'),
  next: P('M9 5l7 7-7 7'),
  lock: '<rect x="5" y="11" width="14" height="10" rx="3"/>' + P('M8 11V8a4 4 0 0 1 8 0v3'),
  plus: P('M12 5v14M5 12h14'),
  x: P('M6 6l12 12M18 6 6 18'),
  check: P('M5 12.5l4.5 4.5L19 7.5'),
  trash: P('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13'),
  pencil: P('M4 20l1-5L16 4l4 4L9 19z'),
  book: '<rect x="4" y="3.5" width="16" height="17" rx="3"/>' + P('M12 7.5l1.2 2.4 2.6.4-1.9 1.8.5 2.6-2.4-1.3-2.4 1.3.5-2.6-1.9-1.8 2.6-.4z'),
  star: P('M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1L3.2 9.4l6.1-.8z'),
  sound: P('M4 9v6h4l5 4V5L8 9z') + P('M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11'),
  mute: P('M4 9v6h4l5 4V5L8 9z') + P('M17 9l5 6M22 9l-5 6'),
  camera: '<rect x="3" y="7" width="18" height="13" rx="3"/><circle cx="12" cy="13.5" r="3.5"/>' + P('M8 7l1.5-3h5L16 7'),
  people: '<circle cx="9" cy="8" r="3.5"/>' + P('M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6'),
  piece: P('M5 8h4a3 3 0 1 1 6 0h4v4a3 3 0 1 0 0 6v3h-4a3 3 0 1 0-6 0H5v-4a3 3 0 1 1 0-6z'),
};
/** @returns {HTMLElement} span.icon containing an inline stroke SVG */
export function icon(name, size = 32) {
  return h('span', {
    class: 'icon', 'aria-hidden': 'true',
    html: `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`,
  });
}

/** Kid button: big round-rect, colour vars --c / --cd, optional label. */
export function kbtn({ ico, emoji, label, color = 'blue', cls = '', size, onClick, aria, testid }) {
  const b = h('button', {
    class: `kbtn c-${color} ${cls}`, type: 'button', 'aria-label': aria || label || ico || emoji,
    'data-testid': testid, onClick,
  });
  if (size) b.style.setProperty('--s', size + 'px');
  if (ico) b.append(icon(ico, 34));
  if (emoji) b.append(h('span', { class: 'emo', text: emoji }));
  if (label) b.append(h('span', { class: 'lbl', text: label }));
  return b;
}

/** Say something in Wobble's voice (never throws). */
export function say(text) {
  try { return Promise.resolve(speak(text)).catch(() => {}); } catch (e) { return Promise.resolve(); }
}

/** A Wobble avatar for a profile (falls back to a coloured blob if the mascot fails). */
export function avatar(profile, size = 100) {
  try {
    const w = createWobble({ color: profile?.color || '#4AA3FF', accessory: profile?.accessory || null, size });
    return w;
  } catch (e) {
    console.error(e);
    return { el: h('div', { style: `width:${size}px;height:${size}px;border-radius:30%;background:${profile?.color || '#4AA3FF'}` }), mood() {}, say() { return Promise.resolve(); }, destroy() {} };
  }
}

/** Restart a CSS animation class on an element. */
export function pulse(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 900);
}

/** Yes/no modal. @returns {Promise<boolean>} */
export function confirmBox(message, { yes = 'Yes', no = 'No', danger = false } = {}) {
  return new Promise((resolve) => {
    const done = (v) => { overlay.remove(); resolve(v); };
    const overlay = h('div', { class: 'overlay', 'data-testid': 'confirm' },
      h('div', { class: 'modal' },
        h('p', { class: 'modal-text', text: message }),
        h('div', { class: 'modal-row' },
          h('button', { class: 'kbtn c-gray', type: 'button', 'data-testid': 'confirm-no', onClick: () => done(false) }, icon('x', 30), h('span', { class: 'lbl', text: no })),
          h('button', { class: `kbtn ${danger ? 'c-red' : 'c-green'}`, type: 'button', 'data-testid': 'confirm-yes', onClick: () => done(true) }, icon('check', 30), h('span', { class: 'lbl', text: yes })))));
    document.body.append(overlay);
  });
}

export { sfx };
