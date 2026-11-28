// Sticker rewards and break logic. pickSticker/isBreakDue/bumpSession are pure.
import { state, saveProfile } from './state.js';
import { STICKERS } from './stickers.js';
import { recordCompletion } from './levels.js';

export const BREAK_EVERY = 5;
export const SESSION_GAP_MS = 30 * 60 * 1000;

/** Unowned stickers first; once all 60 are owned, a random one comes back shiny. */
export function pickSticker(profile, rng = Math.random) {
  const owned = profile.stickers || {};
  const unowned = STICKERS.filter((x) => !owned[x.id]);
  const pool = unowned.length ? unowned : STICKERS;
  const sticker = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  return { stickerId: sticker.id, shiny: unowned.length === 0 };
}

/** @returns {boolean} true when this puzzle was a multiple of 5 in the session */
export function isBreakDue(session) {
  return session.count > 0 && session.count % BREAK_EVERY === 0;
}

/** Count one puzzle in the session (resets first if idle more than 30 minutes). Mutates and returns the session. */
export function bumpSession(session, now = Date.now()) {
  if (session.lastAt && now - session.lastAt > SESSION_GAP_MS) session.count = 0;
  session.count += 1;
  session.lastAt = now;
  return session;
}

/**
 * Finish a puzzle for state.profile: levels, finished flag, sticker, session, persistence.
 * @returns {Promise<{stickerId:string, shiny:boolean, unlockedStep:number|null, breakDue:boolean, firstTimeFinished:boolean}>}
 */
export async function completePuzzle(picture, step) {
  bumpSession(state.session);
  const { profile, unlockedStep } = recordCompletion(state.profile, step);
  const firstTimeFinished = !(profile.finished || {})[picture.id];
  profile.finished = { ...(profile.finished || {}), [picture.id]: true };
  const { stickerId, shiny } = pickSticker(profile);
  profile.stickers = { ...(profile.stickers || {}), [stickerId]: ((profile.stickers || {})[stickerId] || 0) + 1 };
  await saveProfile(profile);
  return { stickerId, shiny, unlockedStep, breakDue: isBreakDue(state.session), firstTimeFinished };
}
