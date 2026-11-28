export const state = { profile: { id: 'p1', color: '#FF8A4C', accessory: 'bow', stickers: {}, finished: {} }, settings: { sfx: true, voice: false }, session: { count: 0, lastAt: 0 }, ui: {} };
export async function saveSetting(k, v) { state.settings[k] = v; }
export async function saveProfile(p) { state.profile = p; }
export async function setProfile(p) { state.profile = p; }
