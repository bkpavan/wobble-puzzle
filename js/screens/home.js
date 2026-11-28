// Pack picker: big cover cards, sticker book button, avatar switch.
import { go } from '../router.js';
import { state } from '../state.js';
import { listPacks } from '../packs.js';
import { STICKERS } from '../stickers.js';
import { h, kbtn, avatar, say } from '../ui.js';

/** @param {HTMLElement} root @param {{greet?:boolean}} params */
export async function mount(root, params = {}) {
  const profile = state.profile;
  if (!profile) { go('profiles'); return; }
  const me = avatar(profile, 66);
  me.mood?.('wave');
  const owned = Object.keys(profile.stickers || {}).filter((id) => profile.stickers[id] > 0).length;

  const switchBtn = h('button', { class: 'kbtn avatar-btn', type: 'button', 'aria-label': 'Change player', 'data-testid': 'switch-player', onClick: () => go('profiles') }, me.el);
  const book = kbtn({ ico: 'book', color: 'purple', cls: 'round', aria: 'Sticker book', testid: 'sticker-book-btn', onClick: () => go('stickers', { back: 'home' }) });
  book.append(h('span', { class: 'badge-count', text: `${owned}/${STICKERS.length}` }));
  const packsEl = h('div', { class: 'packs', 'data-testid': 'packs' });
  const screen = h('div', { class: 'screen' },
    h('div', { class: 'home-head' }, switchBtn, h('div', { class: 'bubble', text: "Let's puzzle!" }), book),
    packsEl);
  root.append(screen);

  const say1 = params.greet ? "Hi! Let's puzzle!" : 'Pick a puzzle pack!';
  setTimeout(() => say(say1), 250);

  const packs = (await listPacks()).filter((p) => p.pictures.length > 0);
  if (!packs.length) packsEl.append(h('div', { class: 'empty', text: 'No puzzles yet! Ask a grown-up to add some.' }));
  for (const p of packs) {
    const card = h('button', {
      class: `pack-card${p.cover ? '' : ' empty-cover'}`, type: 'button', 'data-testid': 'pack-card', 'data-pack': p.id, 'aria-label': p.name,
      onClick: () => go('pictures', { packId: p.id }),
    }, p.cover ? h('img', { src: p.cover, alt: '', draggable: 'false' }) : null,
    h('div', { class: 'cap' }, h('span', { text: p.name }), h('span', { class: 'count', text: `🧩 ${p.pictures.length}` })));
    packsEl.append(card);
  }
  return () => me.destroy?.();
}
