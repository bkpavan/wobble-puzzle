import test from 'node:test';
import assert from 'node:assert/strict';
import { pickSticker, isBreakDue, bumpSession, SESSION_GAP_MS } from '../../js/rewards.js';
import { STICKERS, PAGES, getSticker } from '../../js/stickers.js';

test('60 stickers, 12 per page, unique ids, 5 pages', () => {
  assert.equal(STICKERS.length, 60);
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, 60);
  assert.equal(PAGES.length, 5);
  for (const p of PAGES) assert.equal(STICKERS.filter((s) => s.page === p.id).length, 12);
  assert.equal(getSticker('trex').emoji, '🦖');
});

test('unowned stickers come first', () => {
  const owned = {};
  for (const s of STICKERS.slice(0, 59)) owned[s.id] = 1;
  const r = pickSticker({ stickers: owned }, () => 0.9);
  assert.equal(r.stickerId, STICKERS[59].id);
  assert.equal(r.shiny, false);
});

test('picking repeatedly collects all 60 with no duplicates, then goes shiny', () => {
  const p = { stickers: {} };
  for (let i = 0; i < 60; i++) {
    const r = pickSticker(p);
    assert.equal(r.shiny, false);
    assert.ok(!p.stickers[r.stickerId], 'no duplicate before all are owned');
    p.stickers[r.stickerId] = 1;
  }
  const r = pickSticker(p);
  assert.equal(r.shiny, true);
  assert.ok(getSticker(r.stickerId));
});

test('rng edge values stay in range', () => {
  assert.ok(getSticker(pickSticker({ stickers: {} }, () => 0.999999).stickerId));
  assert.ok(getSticker(pickSticker({ stickers: {} }, () => 0).stickerId));
});

test('break is due every 5 puzzles', () => {
  assert.equal(isBreakDue({ count: 0 }), false);
  for (const c of [1, 2, 3, 4, 6, 9]) assert.equal(isBreakDue({ count: c }), false);
  for (const c of [5, 10, 15]) assert.equal(isBreakDue({ count: c }), true);
});

test('session resets after 30 minutes of inactivity', () => {
  const s = { count: 0, lastAt: 0 };
  let t = 1_000_000;
  for (let i = 0; i < 4; i++) bumpSession(s, t += 60_000);
  assert.equal(s.count, 4);
  bumpSession(s, t += SESSION_GAP_MS + 1);
  assert.equal(s.count, 1);
  bumpSession(s, t += SESSION_GAP_MS - 1);
  assert.equal(s.count, 2);
});
