// Thumbnail grid with finished badges and the step picker (piece-count bubbles with padlocks).
import { go } from '../router.js';
import { state } from '../state.js';
import { listPacks } from '../packs.js';
import { LADDER, unlockedSteps, topStep, PUZZLES_TO_UNLOCK } from '../levels.js';
import { h, icon, kbtn, say, pulse } from '../ui.js';

/** @param {HTMLElement} root @param {{packId:string}} params */
export async function mount(root, params = {}) {
  const profile = state.profile;
  if (!profile) { go('profiles'); return; }
  const pack = (await listPacks()).find((p) => p.id === params.packId);
  if (!pack) { go('home'); return; }

  const open = unlockedSteps(profile);
  const top = topStep(profile);
  state.ui.step ||= {};
  let sel = state.ui.step[profile.id];
  if (!sel || sel > top) sel = top;
  state.ui.step[profile.id] = sel;

  const stepsEl = h('div', { class: 'steps', 'data-testid': 'steps' });
  const bubbles = LADDER.map((l) => {
    const locked = !open.includes(l.step);
    const b = h('button', {
      class: `step${locked ? ' locked' : ''}`, type: 'button', 'data-step': l.step, 'data-testid': 'step',
      'aria-label': `${l.pieces} pieces${locked ? ', locked' : ''}`,
    }, h('span', { text: String(l.pieces) }));
    if (locked) b.append(h('span', { class: 'lockico' }, icon('lock', 20)));
    if (l.step === top && top < LADDER.length) {
      const done = Math.min(PUZZLES_TO_UNLOCK, (profile.completions || {})[top] || 0);
      b.append(h('span', { class: 'pips' }, Array.from({ length: PUZZLES_TO_UNLOCK }, (_, i) => h('i', { class: i < done ? 'on' : '' }))));
    }
    b.addEventListener('click', () => {
      if (locked) { pulse(b, 'shake'); say('Finish more puzzles to unlock this one!'); return; }
      sel = l.step; state.ui.step[profile.id] = sel; paint();
    });
    stepsEl.append(b);
    return b;
  });
  const paint = () => bubbles.forEach((b, i) => b.classList.toggle('sel', LADDER[i].step === sel));
  paint();

  const finished = pack.pictures.filter((p) => (profile.finished || {})[p.id]).length;
  const grid = h('div', { class: 'pic-grid', 'data-testid': 'pictures' });
  for (const pic of pack.pictures) {
    const isDone = !!(profile.finished || {})[pic.id];
    const card = h('button', {
      class: 'pic', type: 'button', 'data-testid': 'picture', 'data-id': pic.id, 'aria-label': pic.title,
      onClick: () => go('play', { pictureId: pic.id, step: sel, packId: pack.id }),
    }, h('img', { src: pic.thumb || pic.src, alt: '', loading: 'lazy', draggable: 'false' }));
    if (isDone) card.append(h('span', { class: 'done', 'data-testid': 'done-badge' }, icon('check', 28)));
    grid.append(card);
  }

  root.append(h('div', { class: 'screen' },
    h('div', { class: 'topbar' },
      kbtn({ ico: 'back', color: 'orange', cls: 'round', aria: 'Back', testid: 'back', onClick: () => go('home') }),
      h('div', { class: 'grow' }, h('h1', { class: 'title', text: pack.name }), h('p', { class: 'sub', text: `${finished} / ${pack.pictures.length} finished` }))),
    stepsEl, grid));
  setTimeout(() => say('Pick a picture!'), 250);
}
