// Sticker book: 5 pages x 12 slots. Die-cut stickers, shiny shimmer, '?' silhouettes.
import { go } from '../router.js';
import { state } from '../state.js';
import { PAGES, stickersOnPage, getSticker, STICKERS } from '../stickers.js';
import { h, kbtn, say, pulse, icon } from '../ui.js';

const PAGE_EMOJI = { dinos: '🦖', dragons: '🏰', space: '🚀', ocean: '🐙', silly: '🤪' };
const rot = (id) => { let n = 0; for (const c of id) n = (n * 31 + c.charCodeAt(0)) % 97; return ((n % 13) - 6) + 'deg'; };

/** @param {HTMLElement} root @param {{back?:string, highlight?:string}} params */
export function mount(root, params = {}) {
  const profile = state.profile;
  if (!profile) { go('profiles'); return; }
  const owned = profile.stickers || {};
  const hi = params.highlight && getSticker(params.highlight);
  let page = hi ? PAGES.findIndex((p) => p.id === hi.page) : 0;
  if (page < 0) page = 0;

  const titleEl = h('div', { class: 'book-title' });
  const pageEl = h('div', { class: 'book-page', 'data-testid': 'book-page' });
  const dots = h('div', { class: 'dots' }, PAGES.map(() => h('i')));
  const prev = kbtn({ ico: 'back', color: 'blue', cls: 'round', aria: 'Previous page', testid: 'prev-page', onClick: () => flip(-1) });
  const next = kbtn({ ico: 'next', color: 'blue', cls: 'round', aria: 'Next page', testid: 'next-page', onClick: () => flip(1) });

  function render(dir = 0) {
    const pg = PAGES[page];
    const list = stickersOnPage(pg.id);
    const have = list.filter((s) => owned[s.id] > 0).length;
    titleEl.replaceChildren(h('div', { class: 'pg', text: `${PAGE_EMOJI[pg.id] || ''} ${pg.title}` }), h('div', { class: 'cnt', text: `${have} / ${list.length}` }));
    pageEl.replaceChildren(...list.map((s) => {
      const n = owned[s.id] || 0;
      const el = h('button', {
        class: `sticker${n > 1 ? ' shiny' : ''}${n === 0 ? ' unknown' : ''}${hi && hi.id === s.id ? ' new' : ''}`,
        type: 'button', 'data-sticker': s.id, 'data-owned': n > 0 ? '1' : '0', 'aria-label': n > 0 ? s.name : 'Secret sticker',
        style: `--rot:${rot(s.id)}`,
      }, n > 0 ? h('span', { text: s.emoji }) : [h('span', { class: 'sil', text: s.emoji }), h('span', { class: 'q', text: '?' })]);
      el.addEventListener('click', () => {
        pulse(el, n > 0 ? 'wiggle' : 'shake');
        say(n > 0 ? s.name : 'A secret sticker! Finish a puzzle to find it.');
      });
      return h('div', { class: 'slot' }, el);
    }));
    pageEl.classList.remove('slide-l', 'slide-r');
    if (dir) { void pageEl.offsetWidth; pageEl.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === page));
    prev.disabled = page === 0; next.disabled = page === PAGES.length - 1;
  }
  function flip(d) {
    const n = page + d;
    if (n < 0 || n >= PAGES.length) return;
    page = n; render(d);
  }

  let x0 = null;
  pageEl.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  pageEl.addEventListener('pointerup', (e) => {
    if (x0 != null && Math.abs(e.clientX - x0) > 55) flip(e.clientX < x0 ? 1 : -1);
    x0 = null;
  });
  pageEl.addEventListener('pointercancel', () => { x0 = null; });

  const total = Object.keys(owned).filter((k) => owned[k] > 0).length;
  root.append(h('div', { class: 'screen' },
    h('div', { class: 'topbar' },
      kbtn({ ico: 'back', color: 'orange', cls: 'round', aria: 'Back', testid: 'back', onClick: () => go(params.back && params.back !== 'play' ? params.back : 'home') }),
      h('div', { class: 'grow' }, titleEl),
      h('div', { class: 'badge-pill', text: `${total}/${STICKERS.length}`, style: 'font-size:18px;font-weight:900;background:#fff;border-radius:99px;padding:8px 14px;box-shadow:0 4px 10px rgba(58,42,92,.15)' })),
    pageEl,
    h('div', { class: 'pager' }, prev, dots, next)));
  render();
  if (hi) setTimeout(() => say(hi.name), 500);
}
