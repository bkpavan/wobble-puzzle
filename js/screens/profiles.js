// "Who's playing?": big avatar tiles. First run (no profiles) goes straight to the profile creator.
import { go } from '../router.js';
import { all } from '../storage.js';
import { setProfile } from '../state.js';
import { parentGate } from '../parentGate.js';
import { h, kbtn, avatar, say } from '../ui.js';

/** @param {HTMLElement} root */
export async function mount(root) {
  const list = (await all('profiles')).sort((a, b) => a.createdAt - b.createdAt).slice(0, 4);
  if (!list.length) { go('grownups', { firstRun: true }); return; }

  const wobbles = [];
  const grid = h('div', { class: `profiles-grid${list.length === 1 ? ' one' : ''}`, 'data-testid': 'profiles' });
  for (const p of list) {
    const w = avatar(p, 112);
    wobbles.push(w);
    w.mood?.('wave');
    const tile = h('button', {
      class: 'tile', type: 'button', 'data-testid': 'profile-tile', 'data-name': p.name, 'aria-label': p.name || 'Player',
      onClick: async () => { await setProfile(p); go('home', { greet: true }); },
    }, h('div', { class: 'avatar-wrap' }, w.el), h('span', { class: 'name', text: p.name || '' }));
    grid.append(tile);
  }
  const lock = kbtn({ ico: 'lock', color: 'gray', cls: 'round', aria: 'Grown-ups', testid: 'grownups-btn',
    onClick: async () => { if (await parentGate()) go('grownups'); } });

  root.append(h('div', { class: 'screen' },
    h('h1', { class: 'hello', text: "Who's playing?" }),
    grid,
    h('div', { class: 'corner-actions' }, h('span'), lock)));
  setTimeout(() => say("Who's playing?"), 350);
  return () => wobbles.forEach((w) => w.destroy?.());
}
