// The only global mutable state in the app.
import { get, put, all, openDB, requestPersistence } from './storage.js';

export const state = {
  profile: null,
  settings: { sfx: true, voice: true },
  session: { count: 0, lastAt: 0 },
  ui: {}, // screen conveniences (selected step etc.)
};

/** Open DB, load settings. @returns {Promise<{profiles: object[], lastProfileId: string|null}>} */
export async function loadState() {
  await openDB();
  requestPersistence();
  for (const key of ['sfx', 'voice']) {
    const r = await get('settings', key);
    if (r) state.settings[key] = !!r.value;
  }
  const last = await get('settings', 'lastProfileId');
  return { profiles: await all('profiles'), lastProfileId: last ? last.value : null };
}

/** Make a brand-new profile record. */
export function makeProfile({ name = '', color = '#4AA3FF', accessory = null, startStep = 1 } = {}) {
  const step = Math.min(10, Math.max(1, startStep | 0 || 1));
  return {
    id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name, color, accessory, startStep: step, maxStep: step,
    completions: {}, finished: {}, stickers: {}, createdAt: Date.now(),
  };
}

/** Select the active profile; persists lastProfileId and resets the session. */
export async function setProfile(profile) {
  state.profile = profile;
  state.session = { count: 0, lastAt: 0 };
  if (profile) await put('settings', { key: 'lastProfileId', value: profile.id });
}

/** Write a profile to IndexedDB; updates state.profile if it is the active one. */
export async function saveProfile(profile) {
  await put('profiles', profile);
  if (state.profile && state.profile.id === profile.id) state.profile = profile;
}

/** Persist a setting (sfx, voice) and mirror it in state. */
export async function saveSetting(key, value) {
  state.settings[key] = value;
  await put('settings', { key, value });
}
