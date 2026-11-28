// Grown-ups area: players, photo packs, sound toggles. Reached through parentGate (no lock on first run).
import { go } from '../router.js';
import { state, makeProfile, saveProfile, setProfile, saveSetting } from '../state.js';
import { all, del } from '../storage.js';
import { LADDER } from '../levels.js';
import { listPacks, createPack, addPhotos, removePhoto, renamePack, deletePack, MAX_PHOTOS } from '../packs.js';
import { h, icon, kbtn, avatar, confirmBox } from '../ui.js';

export const COLORS = ['#4AA3FF', '#FF7AA8', '#52CC6B', '#FF9A3C', '#9B6BFF', '#FFD04A', '#FF5C5C', '#2EC4B6'];
export const ACCESSORIES = [
  { id: null, emoji: '🚫', label: 'none' }, { id: 'crown', emoji: '👑', label: 'crown' }, { id: 'bow', emoji: '🎀', label: 'bow' },
  { id: 'cap', emoji: '🧢', label: 'cap' }, { id: 'glasses', emoji: '👓', label: 'glasses' }, { id: 'star', emoji: '⭐', label: 'star' },
  { id: 'flower', emoji: '🌸', label: 'flower' }, { id: 'headphones', emoji: '🎧', label: 'headphones' }, { id: 'bandana', emoji: '🧣', label: 'bandana' },
];

/** @param {HTMLElement} root @param {{firstRun?:boolean}} params */
export function mount(root, params = {}) {
  let wobbles = [];
  const screen = h('div', { class: 'screen ga' });
  root.append(screen);
  const track = (w) => { wobbles.push(w); return w; };
  const reset = () => { wobbles.forEach((w) => w.destroy?.()); wobbles = []; screen.replaceChildren(); screen.scrollTop = 0; };
  const back = (fn, tid = 'ga-back') => kbtn({ ico: 'back', color: 'orange', cls: 'round', aria: 'Back', testid: tid, onClick: fn });
  const toggle = (on, onChange, testid) => {
    const t = h('button', { class: `toggle${on ? ' on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(on), 'data-testid': testid });
    t.addEventListener('click', () => { on = !on; t.classList.toggle('on', on); t.setAttribute('aria-checked', String(on)); onChange(on); });
    return t;
  };

  // ---------------- main ----------------
  async function viewMain() {
    reset();
    const profiles = (await all('profiles')).sort((a, b) => a.createdAt - b.createdAt);
    const packs = (await listPacks()).filter((p) => p.kind === 'custom');
    reset();
    const playersCard = h('div', { class: 'card', 'data-testid': 'players-card' });
    for (const p of profiles) {
      const w = track(avatar(p, 56));
      playersCard.append(h('div', { class: 'row', 'data-testid': 'player-row' },
        h('div', { class: 'av' }, w.el),
        h('div', { class: 'grow' }, p.name || 'Player', h('small', { text: `Starts at ${LADDER[Math.max(1, p.startStep || 1) - 1].pieces} pieces` })),
        kbtn({ ico: 'pencil', color: 'blue', cls: 'mini', aria: `Edit ${p.name || 'player'}`, testid: 'edit-player', onClick: () => viewProfile(p) })));
    }
    if (profiles.length < 4) playersCard.append(kbtn({ ico: 'plus', label: 'Add player', color: 'green', testid: 'add-player', onClick: () => viewProfile(null) }));

    const packsCard = h('div', { class: 'card', 'data-testid': 'packs-card' });
    for (const k of packs) {
      packsCard.append(h('div', { class: 'row', 'data-testid': 'pack-row' },
        k.cover ? h('img', { class: 'thumb', src: k.cover, alt: '' }) : h('div', { class: 'thumb' }, icon('camera', 28)),
        h('div', { class: 'grow' }, k.name, h('small', { text: `${k.pictures.length} / ${MAX_PHOTOS} photos` })),
        kbtn({ ico: 'pencil', color: 'blue', cls: 'mini', aria: `Edit ${k.name}`, testid: 'edit-pack', onClick: () => viewPack(k.id) })));
    }
    packsCard.append(kbtn({ ico: 'camera', label: 'New photo pack', color: 'purple', testid: 'new-pack', onClick: async () => { const pk = await createPack('My Photos'); viewPack(pk.id, { focusName: true }); } }));

    const soundCard = h('div', { class: 'card' },
      h('div', { class: 'row' }, h('div', { class: 'grow', text: 'Sound effects' }), toggle(state.settings.sfx, (v) => saveSetting('sfx', v), 'toggle-sfx')),
      h('div', { class: 'row' }, h('div', { class: 'grow', text: "Wobble's voice" }), toggle(state.settings.voice, (v) => saveSetting('voice', v), 'toggle-voice')));

    screen.append(
      h('div', { class: 'topbar' }, back(() => go('profiles')), h('div', { class: 'grow' }, h('h1', { class: 'title', text: 'Grown-ups' }))),
      h('h2', { text: 'Players' }), playersCard,
      h('h2', { text: 'Photo packs' }), packsCard,
      h('h2', { text: 'Sounds' }), soundCard,
      h('p', { class: 'note', text: 'Photos stay on this phone. Nothing is sent anywhere.' }));
  }

  // ---------------- profile editor ----------------
  function viewProfile(existing) {
    reset();
    const first = !!params.firstRun && !existing;
    const draft = existing ? { ...existing } : makeProfile({ color: COLORS[0] });
    const previewEl = h('div', { class: 'preview', 'data-testid': 'preview' });
    let pw = null;
    const drawPreview = () => {
      pw?.destroy?.(); wobbles = wobbles.filter((w) => w !== pw);
      pw = track(avatar(draft, 130)); pw.mood?.('wave');
      previewEl.replaceChildren(pw.el);
    };
    const nameIn = h('input', { class: 'txt', type: 'text', maxlength: '16', value: draft.name || '', placeholder: 'Name (optional)', 'data-testid': 'name-input', autocomplete: 'off', enterkeyhint: 'done' });
    nameIn.addEventListener('input', () => { draft.name = nameIn.value; });

    const sw = h('div', { class: 'swatches', 'data-testid': 'colors' }, COLORS.map((c) => {
      const b = h('button', { class: 'swatch', type: 'button', style: `background:${c}`, 'aria-label': 'Color', 'data-color': c });
      b.addEventListener('click', () => { draft.color = c; mark(); drawPreview(); });
      return b;
    }));
    const ac = h('div', { class: 'accs', 'data-testid': 'accessories' }, ACCESSORIES.map((a) => {
      const b = h('button', { class: 'acc', type: 'button', text: a.emoji, 'aria-label': a.label, 'data-acc': a.id || 'none' });
      b.addEventListener('click', () => { draft.accessory = a.id; mark(); drawPreview(); });
      return b;
    }));
    const sg = h('div', { class: 'stepgrid', 'data-testid': 'start-steps' }, LADDER.map((l) => {
      const b = h('button', { class: 'sg', type: 'button', 'data-step': l.step, 'aria-label': `${l.pieces} pieces` }, String(l.pieces), h('small', { text: 'pieces' }));
      b.addEventListener('click', () => { draft.startStep = l.step; mark(); });
      return b;
    }));
    const mark = () => {
      [...sw.children].forEach((b) => b.classList.toggle('sel', b.dataset.color === draft.color));
      [...ac.children].forEach((b) => b.classList.toggle('sel', b.dataset.acc === (draft.accessory || 'none')));
      [...sg.children].forEach((b) => b.classList.toggle('sel', Number(b.dataset.step) === draft.startStep));
    };

    const save = kbtn({ ico: 'check', label: 'Save', color: 'green', cls: 'big', testid: 'save-profile', onClick: async () => {
      draft.name = nameIn.value.trim();
      draft.maxStep = Math.max(draft.maxStep || 1, draft.startStep || 1);
      await saveProfile(draft);
      if (first) { await setProfile(draft); go('home', { greet: true }); } else viewMain();
    } });

    screen.append(
      h('div', { class: 'topbar' }, first ? null : back(viewMain), h('div', { class: 'grow' }, h('h1', { class: 'title', text: existing ? 'Edit player' : first ? 'Make a player' : 'New player' }))),
      previewEl,
      h('div', { class: 'card' },
        h('div', { class: 'field' }, h('label', { text: 'Name' }), nameIn),
        h('div', { class: 'field' }, h('span', { class: 'lab', text: 'Color' }), sw),
        h('div', { class: 'field' }, h('span', { class: 'lab', text: 'Accessory' }), ac),
        h('div', { class: 'field' }, h('span', { class: 'lab', text: 'Start puzzle size (pieces)' }), sg)),
      save);
    if (existing) {
      screen.append(
        kbtn({ ico: 'trash', label: 'Reset progress', color: 'orange', testid: 'reset-progress', onClick: async () => {
          if (!(await confirmBox(`Reset all progress and stickers for ${existing.name || 'this player'}?`, { yes: 'Reset', no: 'Cancel', danger: true }))) return;
          await saveProfile({ ...draft, completions: {}, finished: {}, stickers: {}, maxStep: draft.startStep });
          viewMain();
        } }),
        kbtn({ ico: 'trash', label: 'Delete player', color: 'red', testid: 'delete-player', onClick: async () => {
          if (!(await confirmBox(`Delete ${existing.name || 'this player'} for good?`, { yes: 'Delete', no: 'Cancel', danger: true }))) return;
          await del('profiles', existing.id);
          if (state.profile && state.profile.id === existing.id) state.profile = null;
          if (!(await all('profiles')).length) { params = { firstRun: true }; viewProfile(null); } else viewMain();
        } }));
    }
    mark(); drawPreview();
  }

  // ---------------- photo pack editor ----------------
  async function viewPack(packId, { message = null, error = false, focusName = false } = {}) {
    const pack = (await listPacks()).find((p) => p.id === packId);
    if (!pack) { viewMain(); return; }
    reset();
    const nameIn = h('input', { class: 'txt', type: 'text', maxlength: '24', value: pack.name, 'data-testid': 'pack-name', enterkeyhint: 'done', autocomplete: 'off' });
    const commit = () => renamePack(pack.id, nameIn.value);
    nameIn.addEventListener('change', commit);
    nameIn.addEventListener('blur', commit);
    const grid = h('div', { class: 'photo-grid', 'data-testid': 'photos' }, pack.pictures.map((pic) => h('div', { class: 'photo', 'data-testid': 'photo' },
      h('img', { src: pic.thumb, alt: '' }),
      h('button', { type: 'button', 'aria-label': 'Remove photo', 'data-testid': 'remove-photo', onClick: async () => {
        if (!(await confirmBox('Take this photo out?', { yes: 'Remove', no: 'Keep', danger: true }))) return;
        await removePhoto(pic.photoId); viewPack(pack.id);
      } }, icon('x', 22)))));
    const full = pack.pictures.length >= MAX_PHOTOS;
    const input = h('input', { type: 'file', accept: 'image/*', multiple: true, 'data-testid': 'photo-input', 'aria-label': 'Add photos' });
    const addBtn = h('label', { class: `kbtn c-blue filebtn${full ? ' disabled' : ''}`, style: full ? 'opacity:.45;pointer-events:none' : '' }, icon('plus', 32), h('span', { class: 'lbl', text: 'Add photos' }), input);
    const msgEl = h('div', { class: `msg${error ? ' err' : ''}`, 'data-testid': 'pack-msg', style: message ? '' : 'display:none', text: message || '' });
    input.addEventListener('change', async () => {
      const files = Array.from(input.files || []);
      if (!files.length) return;
      msgEl.style.display = ''; msgEl.classList.remove('err'); msgEl.textContent = 'Adding photos...';
      addBtn.style.pointerEvents = 'none';
      const r = await addPhotos(pack.id, files);
      let m = `Added ${r.added} photo${r.added === 1 ? '' : 's'}.`; let err = false;
      if (r.failed) { m += ` ${r.failed} couldn't be opened. Try a different picture (JPG or PNG).`; err = true; }
      if (r.skipped) { m += ` A pack holds up to ${MAX_PHOTOS} photos.`; err = true; }
      viewPack(pack.id, { message: m, error: err });
    });
    screen.append(
      h('div', { class: 'topbar' }, back(viewMain), h('div', { class: 'grow' }, h('h1', { class: 'title', text: 'Photo pack' }))),
      h('div', { class: 'card' },
        h('div', { class: 'field' }, h('label', { text: 'Pack name' }), nameIn),
        h('div', { class: 'lab', 'data-testid': 'photo-count', text: `${pack.pictures.length} / ${MAX_PHOTOS} photos` }),
        msgEl,
        pack.pictures.length ? grid : h('div', { class: 'empty', text: 'No photos yet.' }),
        addBtn),
      kbtn({ ico: 'trash', label: 'Delete pack', color: 'red', testid: 'delete-pack', onClick: async () => {
        if (!(await confirmBox(`Delete "${nameIn.value}" and its photos?`, { yes: 'Delete', no: 'Cancel', danger: true }))) return;
        await deletePack(pack.id); viewMain();
      } }));
    if (focusName) { nameIn.focus(); nameIn.select(); }
  }

  if (params.firstRun) viewProfile(null); else viewMain();
  return () => wobbles.forEach((w) => w.destroy?.());
}
