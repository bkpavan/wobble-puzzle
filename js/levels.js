// Difficulty ladder and unlock rules. Pure logic, no DOM.

export const PUZZLES_TO_UNLOCK = 3;
export const LADDER = [
  // shape: 'square' | 'chunky' | 'jigsaw'; ghost: 0..1 opacity of the faded picture under the board (0 = off)
  // snap: snap radius as a fraction of piece width; expert: zoom + tray + edges-first + landscape allowed
  { step: 1,  pieces: 4,   cols: 2,  rows: 2,  shape: 'square', ghost: 0.35, outline: false, hint: false, snap: 0.60, expert: false },
  { step: 2,  pieces: 6,   cols: 2,  rows: 3,  shape: 'square', ghost: 0.30, outline: false, hint: false, snap: 0.55, expert: false },
  { step: 3,  pieces: 9,   cols: 3,  rows: 3,  shape: 'chunky', ghost: 0.30, outline: false, hint: false, snap: 0.50, expert: false },
  { step: 4,  pieces: 12,  cols: 3,  rows: 4,  shape: 'chunky', ghost: 0.25, outline: false, hint: false, snap: 0.45, expert: false },
  { step: 5,  pieces: 16,  cols: 4,  rows: 4,  shape: 'jigsaw', ghost: 0,    outline: true,  hint: false, snap: 0.40, expert: false },
  { step: 6,  pieces: 24,  cols: 4,  rows: 6,  shape: 'jigsaw', ghost: 0,    outline: false, hint: true,  snap: 0.35, expert: false },
  { step: 7,  pieces: 35,  cols: 5,  rows: 7,  shape: 'jigsaw', ghost: 0,    outline: false, hint: true,  snap: 0.32, expert: false },
  { step: 8,  pieces: 48,  cols: 6,  rows: 8,  shape: 'jigsaw', ghost: 0,    outline: false, hint: false, snap: 0.30, expert: false },
  { step: 9,  pieces: 70,  cols: 7,  rows: 10, shape: 'jigsaw', ghost: 0,    outline: false, hint: false, snap: 0.28, expert: true  },
  { step: 10, pieces: 100, cols: 10, rows: 10, shape: 'jigsaw', ghost: 0,    outline: false, hint: false, snap: 0.25, expert: true  },
];

const MAX = LADDER.length;
const clampStep = (n) => Math.min(MAX, Math.max(1, Math.round(Number(n)) || 1));

/** @param {number} n step number (clamped to 1..10) @returns {object} LADDER entry */
export function getStep(n) {
  return LADDER[clampStep(n) - 1];
}

/** Highest step the profile may play (start step unlocks everything up to it). */
export function topStep(profile) {
  return clampStep(Math.max(profile?.maxStep || 1, profile?.startStep || 1));
}

/** @returns {number[]} steps the profile may play, e.g. [1,2,3] */
export function unlockedSteps(profile) {
  const top = topStep(profile);
  return Array.from({ length: top }, (_, i) => i + 1);
}

/**
 * Record a finished puzzle. Finishing PUZZLES_TO_UNLOCK puzzles at the highest unlocked step unlocks the next.
 * @returns {{profile: object, unlockedStep: number|null}} updated copy (input is not mutated)
 */
export function recordCompletion(profile, step) {
  const top = topStep(profile);
  const s = clampStep(step);
  const next = { ...profile, completions: { ...(profile.completions || {}) } };
  next.completions[s] = (next.completions[s] || 0) + 1;
  next.maxStep = top;
  let unlockedStep = null;
  if (s === top && top < MAX && next.completions[s] >= PUZZLES_TO_UNLOCK) {
    next.maxStep = top + 1;
    unlockedStep = top + 1;
  }
  return { profile: next, unlockedStep };
}
