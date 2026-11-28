import test from 'node:test';
import assert from 'node:assert/strict';
import { JOKES, THEMES, pickJoke } from '../../js/jokes.js';

test('about 80 jokes with required fields', () => {
  assert.ok(JOKES.length >= 75 && JOKES.length <= 110, `count ${JOKES.length}`);
  for (const j of JOKES) {
    assert.ok(j.id && j.setup && j.punchline && j.theme, j.id);
    assert.ok(j.setup.length < 120 && j.punchline.length < 100, j.id);
  }
});
test('unique ids and unique setups', () => {
  assert.equal(new Set(JOKES.map((j) => j.id)).size, JOKES.length);
  assert.equal(new Set(JOKES.map((j) => j.setup)).size, JOKES.length);
});
test('at least 12 per main theme, and some general', () => {
  for (const t of ['dinos', 'dragons', 'space', 'ocean', 'puzzles', 'magic']) {
    assert.ok(JOKES.filter((j) => j.theme === t).length >= 12, t);
  }
  assert.ok(JOKES.filter((j) => j.theme === 'general').length >= 5);
  for (const j of JOKES) assert.ok(THEMES.includes(j.theme));
});
test('no forbidden words', () => {
  const bad = /\b(poop|pee|fart|butt|stupid|dumb|idiot|ugly|fat|kill|dead|die|blood|gun|sword|snot|vomit|barf|booger)\b/i;
  for (const j of JOKES) assert.ok(!bad.test(j.setup + ' ' + j.punchline), j.id);
});
test('pickJoke prefers unseen jokes of the theme', () => {
  const seen = JOKES.filter((j) => j.theme === 'space').slice(0, 3).map((j) => j.id);
  for (let i = 0; i < 30; i++) {
    const j = pickJoke('space', seen);
    assert.equal(j.theme, 'space');
    assert.ok(!seen.includes(j.id));
  }
});
test('pickJoke falls back when the theme is exhausted or unknown', () => {
  const seen = new Set(JOKES.filter((j) => j.theme === 'ocean').map((j) => j.id));
  const j = pickJoke('ocean', seen);
  assert.ok(!seen.has(j.id));
  assert.ok(pickJoke('nope', []));
  const all = JOKES.map((x) => x.id);
  assert.equal(pickJoke('dinos', all).theme, 'dinos');
  assert.ok(pickJoke('zzz', all));
});
