import test from 'node:test';
import assert from 'node:assert/strict';
import { LADDER, getStep, unlockedSteps, recordCompletion, PUZZLES_TO_UNLOCK } from '../../js/levels.js';

const prof = (o = {}) => ({ id: 'p', startStep: 1, maxStep: 1, completions: {}, finished: {}, stickers: {}, ...o });

test('ladder has 10 steps with matching grids', () => {
  assert.equal(LADDER.length, 10);
  LADDER.forEach((l, i) => { assert.equal(l.step, i + 1); assert.equal(l.cols * l.rows, l.pieces); });
  assert.equal(getStep(5).pieces, 16);
  assert.equal(getStep(99).step, 10);
  assert.equal(getStep(0).step, 1);
});

test('new profile only has step 1', () => {
  assert.deepEqual(unlockedSteps(prof()), [1]);
});

test('three completions at the top step unlock the next', () => {
  let p = prof();
  let r = recordCompletion(p, 1); assert.equal(r.unlockedStep, null); p = r.profile;
  r = recordCompletion(p, 1); assert.equal(r.unlockedStep, null); p = r.profile;
  r = recordCompletion(p, 1); assert.equal(r.unlockedStep, 2); p = r.profile;
  assert.deepEqual(unlockedSteps(p), [1, 2]);
  assert.equal(PUZZLES_TO_UNLOCK, 3);
});

test('completions at a lower step do not unlock', () => {
  let p = prof({ maxStep: 3 });
  for (let i = 0; i < 5; i++) { const r = recordCompletion(p, 1); assert.equal(r.unlockedStep, null); p = r.profile; }
  assert.deepEqual(unlockedSteps(p), [1, 2, 3]);
  assert.equal(p.completions[1], 5);
});

test('start step unlocks everything up to it, and counts from there', () => {
  let p = prof({ startStep: 5, maxStep: 5 });
  assert.deepEqual(unlockedSteps(p), [1, 2, 3, 4, 5]);
  p = recordCompletion(p, 3).profile;
  assert.equal(unlockedSteps(p).length, 5);
  for (let i = 0; i < 2; i++) p = recordCompletion(p, 5).profile;
  const r = recordCompletion(p, 5);
  assert.equal(r.unlockedStep, 6);
});

test('startStep higher than maxStep wins even if maxStep is stale', () => {
  assert.deepEqual(unlockedSteps(prof({ startStep: 3, maxStep: 1 })), [1, 2, 3]);
});

test('cannot exceed step 10', () => {
  let p = prof({ startStep: 10, maxStep: 10 });
  for (let i = 0; i < 6; i++) { const r = recordCompletion(p, 10); assert.equal(r.unlockedStep, null); p = r.profile; }
  assert.equal(p.maxStep, 10);
  assert.equal(unlockedSteps(p).length, 10);
});

test('recordCompletion does not mutate its input', () => {
  const p = prof();
  recordCompletion(p, 1);
  assert.deepEqual(p.completions, {});
});
