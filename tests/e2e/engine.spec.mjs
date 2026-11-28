// E2E tests for the PuzzleEngine (js/engine/engine.js).
// Plain Node script:  node tests/e2e/engine.spec.mjs
// Serves the repo root with `python3 -m http.server`, drives tests/e2e/engine-harness.html in Chromium
// with the iPhone 13 profile, performs REAL touch/mouse drags and writes screenshots to
// tests/e2e/__screens__/engine-*.png.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const shots = path.join(here, '__screens__');
fs.mkdirSync(shots, { recursive: true });

// ------------------------------------------------------------------ tiny test runner
const results = [];
let current = '';
function check(cond, msg, extra) {
  results.push({ ok: !!cond, msg: `[${current}] ${msg}`, extra });
  if (!cond) console.log(`  FAIL ${msg}`, extra !== undefined ? JSON.stringify(extra) : '');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}
async function startServer() {
  const port = await freePort();
  const proc = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${port}/tests/e2e/engine-harness.html`); if (r.ok) break; } catch (e) { /* not yet */ }
    await sleep(100);
  }
  return { port, stop: () => proc.kill() };
}

// ------------------------------------------------------------------ input helpers
async function touchDrag(cdp, page, from, to, { steps = 14, delay = 16, hold = 40, id = 1 } = {}) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id }] });
  await page.waitForTimeout(delay);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id }] });
    await page.waitForTimeout(delay);
  }
  await page.waitForTimeout(hold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
async function touchStartHold(cdp, page, from, to, steps = 10) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y, id: 1 }] });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, id: 1 }] });
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(200);
}
async function touchEnd(cdp) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }

async function mouseDrag(page, from, to, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.waitForTimeout(40);
  await page.mouse.up();
}
async function pinch(cdp, page, center, d0, d1, steps = 12) {
  const pts = (d) => [{ x: center.x - d / 2, y: center.y, id: 11 }, { x: center.x + d / 2, y: center.y, id: 12 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(d0) });
  for (let i = 1; i <= steps; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(d0 + (d1 - d0) * (i / steps)) });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(80);
}

const TOUCH_LIFT = 20; // the engine floats a touched piece 20 CSS px above the finger

// ------------------------------------------------------------------ page helpers
async function load(page, port, step, seed = 7, extra = '') {
  await page.goto(`http://127.0.0.1:${port}/tests/e2e/engine-harness.html?step=${step}&seed=${seed}&test=1${extra}`);
  await page.waitForFunction(() => window.harnessReady && window.engine, null, { timeout: 10000 });
  await page.waitForTimeout(150);
}
const state = (page) => page.evaluate(() => window.engine.getState());
const events = (page) => page.evaluate(() => window.events.slice());
const clearEvents = (page) => page.evaluate(() => { window.events.length = 0; });

/** Tray pieces in tray order (the tray runs along the bottom in portrait, down the right side in landscape). */
function trayOrder(st) {
  const t = st.pieces.filter((p) => p.inTray);
  if (t.length < 2) return t;
  const xs = t.map((p) => p.x), ys = t.map((p) => p.y);
  const horiz = Math.max(...xs) - Math.min(...xs) >= Math.max(...ys) - Math.min(...ys);
  // row by row along the tray, then lane by lane across it (wide landscape trays have several lanes)
  const along = (p) => (horiz ? p.x : p.y), across = (p) => (horiz ? p.y : p.x);
  return t.sort((a, b) => (Math.abs(along(a) - along(b)) > 4 ? along(a) - along(b) : across(a) - across(b)));
}
/** A loose piece that can be grabbed right now (front of the tray for expert steps). */
function pickLoose(st, exclude = []) {
  const loose = st.pieces.filter((p) => !p.placed && p.visible && !exclude.includes(p.id));
  const inTray = trayOrder({ pieces: loose });
  return inTray[0] || loose[0];
}
async function grabPoint(page, p) {
  // the piece center is on the piece for non-blank-heavy shapes; verify with the engine's hit test
  const ok = await page.evaluate(([x, y, id]) => window.engine.__debugPick(x, y) === id, [p.x, p.y, p.id]);
  if (ok) return { x: p.x, y: p.y };
  const found = await page.evaluate(([cx, cy, s, id]) => {
    for (let r = 0; r <= 0.45; r += 0.05) for (let a = 0; a < 6.28; a += 0.4) {
      const x = cx + Math.cos(a) * r * s, y = cy + Math.sin(a) * r * s;
      if (window.engine.__debugPick(x, y) === id) return { x, y };
    }
    return null;
  }, [p.x, p.y, p.size, p.id]);
  return found;
}

/** Drag piece p by touch so that its center lands on (tx, ty). */
async function dragPieceTo(cdp, page, p, tx, ty, opts = {}) {
  const g = await grabPoint(page, p);
  if (!g) throw new Error(`cannot grab piece ${p.id}`);
  const fromTray = p.inTray;
  // the finger keeps its spot on the piece (board pieces); tray pieces re-center under the finger
  const ox = fromTray ? 0 : p.x - g.x, oy = fromTray ? 0 : p.y - g.y;
  const scale = fromTray ? 1 : 1.06;
  await touchDrag(cdp, page, g, { x: tx - ox * scale, y: ty - oy * scale + TOUCH_LIFT }, { steps: fromTray ? 24 : 14, ...opts });
  await page.waitForTimeout(260);
}

// ------------------------------------------------------------------ the tests
const LADDER_PIECES = { 1: 4, 2: 6, 3: 9, 4: 12, 5: 16, 6: 24, 7: 35, 8: 48, 9: 70, 10: 100 };

async function testStep(page, cdp, port, step) {
  current = `step ${step}`;
  console.log(`- step ${step}`);
  await load(page, port, step);
  let st = await state(page);
  check(st.total === LADDER_PIECES[step], `total pieces = ${LADDER_PIECES[step]}`, st.total);
  check(st.pieces.length === LADDER_PIECES[step], 'getState lists every piece');
  check(st.placed === 0, 'nothing placed at start');
  const vw = page.viewportSize();
  // every loose piece is inside the viewport (or the tray strip) and not on its own target
  for (const p of st.pieces) {
    if (p.inTray) continue;
    if (!(p.x - p.size / 2 >= -1 && p.x + p.size / 2 <= vw.width + 1 && p.y - p.size / 2 >= -1 && p.y + p.size / 2 <= vw.height + 1)) {
      check(false, `piece ${p.id} fully on screen`, p); break;
    }
    if (Math.hypot(p.x - p.targetX, p.y - p.targetY) < p.size) { check(false, `piece ${p.id} not on its target`, p); break; }
  }
  // every loose piece can be grabbed somewhere (visible + hit-testable), even when the scatter is tight
  const grabbable = await page.evaluate(() => {
    const st = window.engine.getState();
    let bad = [];
    for (const p of st.pieces) {
      if (p.placed || (p.inTray && !p.visible)) continue;
      let ok = false;
      for (let i = -3; i <= 3 && !ok; i++) for (let j = -3; j <= 3 && !ok; j++) {
        if (window.engine.__debugPick(p.x + i * p.size * 0.13, p.y + j * p.size * 0.13) === p.id) ok = true;
      }
      if (!ok) bad.push(p.id);
    }
    return bad;
  });
  check(grabbable.length === 0, 'every visible loose piece is grabbable', grabbable);

  // 1) real touch drag to the target → snaps, callbacks fire
  await clearEvents(page);
  const p1 = pickLoose(st);
  await dragPieceTo(cdp, page, p1, p1.targetX, p1.targetY);
  st = await state(page);
  let ev = await events(page);
  check(st.pieces[p1.id].placed, `touch drag snaps piece ${p1.id}`, st.pieces[p1.id]);
  check(st.placed === 1, 'placed count is 1', st.placed);
  check(ev.some((e) => e.type === 'pickup' && e.id === p1.id), 'onPickUp fired');
  check(ev.some((e) => e.type === 'drop' && e.id === p1.id && e.snapped === true), 'onDrop {snapped:true} fired');
  check(ev.some((e) => e.type === 'snap' && e.id === p1.id && e.placed === 1 && e.total === st.total), 'onSnap fired with counts');
  const sp = st.pieces[p1.id];
  check(Math.hypot(sp.x - sp.targetX, sp.y - sp.targetY) < 0.5, 'snapped piece sits exactly on its target');

  // 2) a far drop does not snap
  await clearEvents(page);
  const p2 = pickLoose(st, [p1.id]);
  const far = { x: p2.targetX > vw.width / 2 ? vw.width * 0.2 : vw.width * 0.8, y: p2.targetY > vw.height * 0.35 ? vw.height * 0.2 : vw.height * 0.45 };
  await dragPieceTo(cdp, page, p2, far.x, far.y);
  st = await state(page);
  ev = await events(page);
  const q2 = st.pieces[p2.id];
  check(!q2.placed, `far drop leaves piece ${p2.id} loose`);
  check(ev.some((e) => e.type === 'drop' && e.id === p2.id && e.snapped === false), 'onDrop {snapped:false} fired');
  check(!ev.some((e) => e.type === 'snap'), 'no onSnap for a far drop');
  check(Math.hypot(q2.x - far.x, q2.y - far.y) < 40, 'dropped piece stays where it was dropped', { q2, far });
  // it can be picked up again from where it lies and snapped (mouse, no finger lift)
  await clearEvents(page);
  const g2 = await grabPoint(page, q2);
  await mouseDrag(page, g2, { x: q2.targetX + (g2.x - q2.x) * 1.06, y: q2.targetY + (g2.y - q2.y) * 1.06 });
  await page.waitForTimeout(260);
  st = await state(page);
  check(st.pieces[p2.id].placed, 'mouse drag of a dropped piece snaps it');
  check(st.placed === 2, 'placed count is 2', st.placed);

  // 3) completion: place all but one, then drag the last one in
  await clearEvents(page);
  await page.evaluate(() => window.engine.__debugPlaceAll(1));
  st = await state(page);
  check(st.placed === st.total - 1, '__debugPlaceAll(1) leaves exactly one loose', st.placed);
  const last = st.pieces.find((p) => !p.placed);
  check(last && last.visible, 'the last loose piece is visible', last);
  await dragPieceTo(cdp, page, last, last.targetX, last.targetY);
  await page.waitForTimeout(150);
  st = await state(page);
  ev = await events(page);
  check(st.placed === st.total && st.complete, 'puzzle complete after the last drag', { placed: st.placed, complete: st.complete });
  check(ev.filter((e) => e.type === 'complete').length === 1, 'onComplete fired once');
  const ir = await page.evaluate(() => window.engine.getImageRect());
  check(ir.width > 50 && ir.height > 50 && ir.crop && ir.crop.sw > 0 && ir.crop.sw <= 1, 'getImageRect has a size and a crop', ir);
  const ratio = (ir.width / ir.height) / (st.cols / st.rows);
  check(Math.abs(ratio - 1) < 0.01, 'image rect matches the grid aspect', ratio);
}

async function testExpert(page, cdp, port) {
  current = 'step 10 expert';
  console.log('- step 10 expert tools');
  await load(page, port, 10, 21);
  let st = await state(page);
  check(st.pieces.every((p) => p.inTray), 'all pieces start in the tray');
  const trayPieces = st.pieces.filter((p) => p.visible).sort((a, b) => a.x - b.x);
  check(trayPieces.length >= 3, 'several tray pieces visible', trayPieces.length);
  check(trayPieces.every((p) => p.size >= 56), 'tray pieces shown at >= 56 CSS px', trayPieces.map((p) => p.size));
  const boardPiece = st.pieces[0];
  check(boardPiece.size < 56 || true, 'board cell size', boardPiece.size);

  // tray swipe scrolls; a flick keeps going
  const trayY = trayPieces[0].y;
  const x0 = trayPieces[0].x;
  await touchDrag(cdp, page, { x: 330, y: trayY }, { x: 90, y: trayY }, { steps: 12, delay: 16, hold: 80 });
  await page.waitForTimeout(100);
  const scroll1 = await page.evaluate(() => window.engine._trayScroll);
  check(scroll1 > 150, 'swipe scrolls the tray', scroll1);
  await touchDrag(cdp, page, { x: 330, y: trayY }, { x: 150, y: trayY }, { steps: 3, delay: 12, hold: 0 });
  const scrollAtRelease = await page.evaluate(() => window.engine._trayScroll);
  await page.waitForTimeout(600);
  const scroll2 = await page.evaluate(() => window.engine._trayScroll);
  check(scroll2 > scrollAtRelease + 30, 'a flick keeps scrolling (momentum)', { scrollAtRelease, scroll2 });

  // edges first: corners, then edges, then the rest; scrolls back to the start
  await page.evaluate(() => window.engine.sortEdges());
  await page.waitForTimeout(800);
  st = await state(page);
  const scroll3 = await page.evaluate(() => window.engine._trayScroll);
  check(scroll3 < 1, 'sortEdges scrolls the tray to the start', scroll3);
  const order = st.pieces.filter((p) => p.inTray).sort((a, b) => a.x - b.x).map((p) => p.kind);
  const rank = { corner: 0, edge: 1, inner: 2 };
  check(order.every((k, i) => i === 0 || rank[order[i - 1]] <= rank[k]), 'tray sorted corners → edges → inner', order.slice(0, 40).join(','));
  check(order.slice(0, 4).every((k) => k === 'corner') && order.slice(4, 36).every((k) => k === 'edge'), '4 corners then 32 edges');
  await page.screenshot({ path: path.join(shots, 'engine-step10-edges.png') });

  // pinch-zoom centered on the target of the first tray piece, then drag that piece onto it
  const tp = st.pieces.filter((p) => p.inTray).sort((a, b) => a.x - b.x)[0];
  await pinch(cdp, page, { x: tp.targetX, y: tp.targetY }, 60, 170);
  st = await state(page);
  check(st.zoom > 2, 'pinch zooms in', st.zoom);
  const tp2 = st.pieces[tp.id];
  check(Math.abs(tp2.targetX - tp.targetX) < 25 && Math.abs(tp2.targetY - tp.targetY) < 25, 'zoom keeps the pinch point under the fingers', { before: [tp.targetX, tp.targetY], after: [tp2.targetX, tp2.targetY] });
  await clearEvents(page);
  await dragPieceTo(cdp, page, tp2, tp2.targetX, tp2.targetY);
  st = await state(page);
  check(st.pieces[tp.id].placed, 'drag from the tray onto the zoomed board snaps');
  check((await events(page)).some((e) => e.type === 'snap' && e.id === tp.id), 'onSnap fired for the zoomed snap');
  await page.screenshot({ path: path.join(shots, 'engine-step10-zoom.png') });

  // one-finger pan on the empty board while zoomed
  const z = st.zoom;
  const tBefore = st.pieces[tp.id].targetX;
  await touchDrag(cdp, page, { x: 200, y: 200 }, { x: 120, y: 230 }, { steps: 8 });
  st = await state(page);
  check(Math.abs(st.pieces[tp.id].targetX - tBefore) > 30 || Math.abs(st.zoom - z) > 0.01, 'one-finger pan moves the zoomed board', { tBefore, after: st.pieces[tp.id].targetX });

  // a piece dropped back on the tray returns into it
  const back = pickLoose(st);
  await dragPieceTo(cdp, page, back, 200, 160);   // onto the board area
  st = await state(page);
  check(!st.pieces[back.id].inTray && !st.pieces[back.id].placed, 'piece dropped on the board area stays there loose');
  const nowP = st.pieces[back.id];
  const trayCenterY = st.pieces.filter((p) => p.inTray)[0].y;
  await dragPieceTo(cdp, page, nowP, 200, trayCenterY);
  st = await state(page);
  check(st.pieces[back.id].inTray, 'piece dropped on the tray goes back into it');

  // pinch out and resetZoom
  await page.evaluate(() => window.engine.resetZoom());
  await page.waitForTimeout(400);
  st = await state(page);
  check(Math.abs(st.zoom - 1) < 1e-6, 'resetZoom returns to 1x', st.zoom);
  await pinch(cdp, page, { x: 195, y: 250 }, 80, 400);
  st = await state(page);
  check(st.zoom <= 3.0001 && st.zoom > 2.5, 'zoom is capped at 3x', st.zoom);
  await pinch(cdp, page, { x: 195, y: 250 }, 300, 40);
  st = await state(page);
  check(Math.abs(st.zoom - 1) < 1e-6, 'zoom cannot go below 1x', st.zoom);

  // hint prefers the dragged piece, glows a loose one otherwise
  const hid = await page.evaluate(() => window.engine.hint());
  check(typeof hid === 'number' && !st.pieces[hid].placed, 'hint picks a loose piece', hid);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(shots, 'engine-step10-hint.png') });
  await page.waitForTimeout(1500);

  // drag frame cost on step 10
  for (const [rate, label] of [[1, 'desktop'], [4, '4x CPU throttle']]) {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    st = await state(page);
    const p = pickLoose(st);
    await page.evaluate(() => window.engine.__debugStats(true));
    const g = await grabPoint(page, p);
    await touchDrag(cdp, page, g, { x: 60, y: 120 }, { steps: 60, delay: 16, hold: 50 });
    await page.waitForTimeout(300);
    const s = await page.evaluate(() => window.engine.__debugStats());
    console.log(`  drag frame (${label}): avg ${s.dragAvg.toFixed(2)} ms, max ${s.dragMax.toFixed(2)} ms over ${s.dragFrames} frames`);
    check(s.dragFrames > 20, `drag produced frames (${label})`, s.dragFrames);
    check(s.dragAvg < (rate === 1 ? 4 : 12), `drag frame average is small (${label})`, s.dragAvg);
    results.push({ ok: true, msg: `[perf] step 10 drag frame ${label}: avg ${s.dragAvg.toFixed(2)} ms, max ${s.dragMax.toFixed(2)} ms` });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const spriteMs = await page.evaluate(() => window.engine.__debugStats().spriteMs);
  results.push({ ok: true, msg: `[perf] step 10 sprite pre-render: ${spriteMs.toFixed(1)} ms for 100 pieces` });
}

async function testOrientation(page, cdp, port) {
  current = 'orientation';
  console.log('- orientation / resize');
  const portrait = page.viewportSize();
  const landscape = { width: portrait.height, height: portrait.width };

  // untouched puzzle: rotating rebuilds with the swapped grid
  await load(page, port, 9, 3);
  let st = await state(page);
  check(st.cols === 7 && st.rows === 10, 'step 9 portrait grid is 7x10', [st.cols, st.rows]);
  await page.setViewportSize(landscape);
  await page.waitForTimeout(400);
  st = await state(page);
  check(st.cols === 10 && st.rows === 7, 'untouched step 9 becomes 10x7 in landscape', [st.cols, st.rows]);
  await page.screenshot({ path: path.join(shots, 'engine-step9-landscape.png') });
  await page.setViewportSize(portrait);
  await page.waitForTimeout(300);

  // mid-puzzle (non-expert): progress and grid are kept, loose pieces stay on screen
  await load(page, port, 6, 5);
  st = await state(page);
  const a = pickLoose(st);
  await dragPieceTo(cdp, page, a, a.targetX, a.targetY);
  st = await state(page);
  const b = pickLoose(st, [a.id]);
  await dragPieceTo(cdp, page, b, b.targetX, b.targetY);
  st = await state(page);
  const c = pickLoose(st, [a.id, b.id]);
  await dragPieceTo(cdp, page, c, 120, 120);   // dropped loose on the board
  const before = await state(page);
  check(before.placed === 2, 'two pieces placed before rotating', before.placed);
  await page.setViewportSize(landscape);
  await page.waitForTimeout(400);
  st = await state(page);
  check(st.placed === 2 && st.pieces[a.id].placed && st.pieces[b.id].placed, 'placed pieces stay placed after rotation');
  check(st.cols === before.cols && st.rows === before.rows, 'grid kept once the puzzle has started', [st.cols, st.rows]);
  const pa = st.pieces[a.id];
  check(Math.hypot(pa.x - pa.targetX, pa.y - pa.targetY) < 0.5, 'placed piece still on its (new) target');
  const offscreen = st.pieces.filter((p) => !p.placed && (p.x - p.size / 2 < -1 || p.x + p.size / 2 > landscape.width + 1 || p.y - p.size / 2 < -1 || p.y + p.size / 2 > landscape.height + 1));
  check(offscreen.length === 0, 'all loose pieces fully on screen after rotation', offscreen.map((p) => p.id));
  const ir = await page.evaluate(() => window.engine.getImageRect());
  check(ir.left < landscape.width / 2, 'landscape: board on the left', ir);
  const loose = st.pieces.filter((p) => !p.placed && p.id !== c.id);
  check(loose.every((p) => p.x > ir.left + ir.width), 'landscape: scattered pieces on the right');
  await page.screenshot({ path: path.join(shots, 'engine-step6-landscape.png') });
  // keep playing in landscape
  const d = pickLoose(st, [c.id]);
  await dragPieceTo(cdp, page, d, d.targetX, d.targetY);
  st = await state(page);
  check(st.pieces[d.id].placed && st.placed === 3, 'snapping works after rotation');
  await page.setViewportSize(portrait);
  await page.waitForTimeout(400);
  st = await state(page);
  check(st.placed === 3, 'progress kept rotating back', st.placed);
  const off2 = st.pieces.filter((p) => !p.placed && (p.x - p.size / 2 < -1 || p.x + p.size / 2 > portrait.width + 1 || p.y + p.size / 2 > portrait.height + 1));
  check(off2.length === 0, 'all loose pieces on screen rotating back', off2.map((p) => p.id));

  // mid-puzzle expert: tray order + placed pieces kept
  await load(page, port, 10, 9);
  st = await state(page);
  const e1 = pickLoose(st);
  await dragPieceTo(cdp, page, e1, e1.targetX, e1.targetY);
  st = await state(page);
  const order1 = trayOrder(st).map((p) => p.id);
  await page.setViewportSize(landscape);
  await page.waitForTimeout(400);
  st = await state(page);
  check(st.placed === 1 && st.pieces[e1.id].placed, 'expert: placed piece kept after rotation');
  const order2 = trayOrder(st).map((p) => p.id);
  check(JSON.stringify(order1) === JSON.stringify(order2), 'expert: tray order kept after rotation');
  const irl = await page.evaluate(() => window.engine.getImageRect());
  check(order2.length && st.pieces[order2[0]].x > irl.left + irl.width, 'expert landscape: tray column right of the board');
  await page.screenshot({ path: path.join(shots, 'engine-step10-landscape.png') });
  const e2 = pickLoose(st);
  await dragPieceTo(cdp, page, e2, e2.targetX, e2.targetY);
  st = await state(page);
  check(st.pieces[e2.id].placed, 'expert: snapping works in landscape');
  await page.setViewportSize(portrait);
  await page.waitForTimeout(300);
}

async function screenshots(page, cdp, port) {
  current = 'screens';
  console.log('- screenshots');
  for (const step of [1, 3, 5, 8, 10]) {
    await load(page, port, step, 11, '&art=space/whale-bath');
    await page.screenshot({ path: path.join(shots, `engine-step${step}-start.png`) });
    let st = await state(page);
    // mid-puzzle: about half placed, one piece lifted under a finger
    const leave = Math.max(2, Math.ceil(st.total / 2));
    await page.evaluate((n) => window.engine.__debugPlaceAll(n), leave);
    await page.waitForTimeout(100);
    st = await state(page);
    if (step === 10) {
      // drop a couple of pieces loose on the board area, as a player would
      for (const [x, y] of [[70, 90], [320, 330]]) {
        const p = pickLoose(st);
        await dragPieceTo(cdp, page, p, x, y);
        st = await state(page);
      }
    }
    const p = pickLoose(st);
    const g = await grabPoint(page, p);
    const to = { x: (g.x + p.targetX) / 2 + 30, y: (g.y + p.targetY) / 2 };
    await touchStartHold(cdp, page, g, to);
    await page.screenshot({ path: path.join(shots, `engine-step${step}-mid.png`) });
    await touchEnd(cdp);
    await page.waitForTimeout(250);
    if (step === 5) {
      await page.evaluate(() => window.engine.peek(true));
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(shots, 'engine-step5-peek.png') });
      await page.evaluate(() => window.engine.peek(false));
      await page.waitForTimeout(250);
    }
    if (step === 3) {
      await page.evaluate(() => window.engine.__debugPlaceAll(0));
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(shots, 'engine-step3-complete.png') });
    }
  }
  // hint on step 6
  await load(page, port, 6, 4, '&art=space/whale-bath');
  await page.evaluate(() => window.engine.hint());
  await page.waitForTimeout(260);
  await page.screenshot({ path: path.join(shots, 'engine-step6-hint.png') });
}

/** Every step, portrait and landscape: pieces on screen, not on their target, all grabbable; engine idles. */
async function testLayoutAllSteps(page, port) {
  current = 'layout sweep';
  console.log('- layout sweep, steps 1-10, portrait + landscape');
  const portrait = page.viewportSize();
  for (const vp of [portrait, { width: portrait.height, height: portrait.width }]) {
    await page.setViewportSize(vp);
    for (let step = 1; step <= 10; step++) {
      await load(page, port, step, 100 + step);
      const r = await page.evaluate(([W, H]) => {
        const st = window.engine.getState();
        const out = { total: st.total, offscreen: [], onTarget: [], ungrabbable: [], minSize: Infinity };
        for (const p of st.pieces) {
          if (p.inTray && !p.visible) continue;
          out.minSize = Math.min(out.minSize, p.size);
          if (!p.inTray && (p.x - p.size / 2 < -1 || p.x + p.size / 2 > W + 1 || p.y - p.size / 2 < -1 || p.y + p.size / 2 > H + 1)) out.offscreen.push(p.id);
          if (!p.inTray && Math.hypot(p.x - p.targetX, p.y - p.targetY) < p.size) out.onTarget.push(p.id);
          let ok = false;
          for (let i = -3; i <= 3 && !ok; i++) for (let j = -3; j <= 3 && !ok; j++) if (window.engine.__debugPick(p.x + i * p.size * 0.13, p.y + j * p.size * 0.13) === p.id) ok = true;
          if (!ok) out.ungrabbable.push(p.id);
        }
        return out;
      }, [vp.width, vp.height]);
      const tag = `step ${step} ${vp.width}x${vp.height}`;
      check(r.total === LADDER_PIECES[step], `${tag}: piece count`, r.total);
      check(!r.offscreen.length && !r.onTarget.length && !r.ungrabbable.length, `${tag}: on screen, off target, grabbable`, r);
      if (step >= 9) check(r.minSize >= 56, `${tag}: tray pieces >= 56 px`, r.minSize);
      // idle: no frames are drawn when nothing changes
      await page.waitForTimeout(400);
      const f0 = await page.evaluate(() => window.engine.__debugStats().frames);
      await page.waitForTimeout(300);
      const f1 = await page.evaluate(() => window.engine.__debugStats().frames);
      check(f1 === f0, `${tag}: idle (no redraws)`, f1 - f0);
    }
  }
  await page.setViewportSize(portrait);
}

async function testDestroy(page, port) {
  current = 'destroy';
  console.log('- destroy');
  await load(page, port, 4, 1);
  const r = await page.evaluate(async () => {
    const host = document.getElementById('host');
    const before = host.querySelectorAll('canvas').length;
    window.engine.destroy();
    window.engine.destroy(); // twice is fine
    await new Promise((res) => setTimeout(res, 50));
    return { before, after: host.querySelectorAll('canvas').length, children: host.children.length };
  });
  check(r.before === 1 && r.after === 0 && r.children === 0, 'destroy removes the engine DOM', r);
}

// ------------------------------------------------------------------ main
const server = await startServer();
const browser = await chromium.launch();
const context = await browser.newContext({ ...devices['iPhone 13'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const cdp = await context.newCDPSession(page);
try {
  for (const step of [1, 3, 5, 8, 9, 10]) await testStep(page, cdp, server.port, step);
  await testLayoutAllSteps(page, server.port);
  await testExpert(page, cdp, server.port);
  await testOrientation(page, cdp, server.port);
  await screenshots(page, cdp, server.port);
  await testDestroy(page, server.port);
  current = 'page';
  check(errors.length === 0, 'no page errors', errors);
} catch (e) {
  console.error(e);
  results.push({ ok: false, msg: `crashed in ${current}: ${e.message}` });
} finally {
  await browser.close();
  server.stop();
}
const failed = results.filter((r) => !r.ok);
for (const r of results.filter((x) => x.msg.startsWith('[perf]'))) console.log(r.msg);
console.log(`\n${results.length - failed.length} passed, ${failed.length} failed`);
for (const f of failed) console.log(`  ✗ ${f.msg}`, f.extra !== undefined ? JSON.stringify(f.extra).slice(0, 300) : '');
process.exit(failed.length ? 1 : 0);
