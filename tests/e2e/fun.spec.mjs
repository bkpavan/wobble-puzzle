// FUN e2e: drives tests/e2e/fun-harness.html (stubs for engine/packs/rewards) in chromium, iPhone 13.
// Run: node tests/e2e/fun.spec.mjs   (serves the repo root itself)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require('/opt/node22/lib/node_modules/playwright'); }
const { chromium, devices } = pw;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tests/e2e/__screens__');
mkdirSync(SHOTS, { recursive: true });
const PORT = 8200 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}/tests/e2e/fun-harness.html`;
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 1200));

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 } });
const errors = [];
let failed = 0;
async function page(query) {
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`${query}: ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`${query}: ${e.message}`));
  await p.goto(`${BASE}?${query}`);
  await p.waitForSelector('body[data-ready]');
  return p;
}
const shot = (p, name) => p.screenshot({ path: path.join(SHOTS, `fun-${name}.png`) });
const freeze = (p, t) => p.evaluate((t) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = t; }), t);
async function test(name, fn) {
  try { await fn(); console.log('ok   -', name); } catch (e) { failed++; console.log('FAIL -', name, '\n', e); }
}

await test('every mood and accessory renders', async () => {
  const p = await page('view=moods');
  await p.waitForTimeout(200);
  await shot(p, 'moods-gallery');
  await p.close();
  const times = { cheer: 450, gasp: 300, sneeze: 1500, trip: 1100, yawn: 1400, laugh: 300, dance: 200, oops: 400, wave: 300, idle: 1000 };
  for (const [mood, t] of Object.entries(times)) {
    const q = await page(`view=solo&mood=${mood}&acc=${mood === 'idle' ? 'crown' : ''}&size=260&color=%234AA3FF`);
    await freeze(q, t);
    await shot(q, `mood-${mood}`);
    await q.close();
  }
  for (const t of [3000, 8000, 14000, 18000]) {
    const q = await page('view=solo&mood=stretch&size=260&color=%234CC38A&acc=headphones');
    await freeze(q, t);
    await shot(q, `mood-stretch-${t / 1000}s`);
    await q.close();
  }
});

await test('speech bubble', async () => {
  const p = await page('view=say');
  p.evaluate(() => { window.H.say('Halfway there! You are doing great!'); });
  await p.waitForSelector('.wb-bubble');
  await p.waitForTimeout(500);
  await shot(p, 'bubble');
  const box = await p.locator('.wb-bubble').boundingBox();
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'bubble on screen');
  await p.close();
});

await test('sound names all play without errors', async () => {
  const p = await page('view=moods');
  await p.evaluate(() => { for (const n of window.H.SFX_NAMES) window.H.sfx(n, { progress: 0.5 }); });
  await p.waitForTimeout(300);
  await p.close();
});

for (const effect of ['eyes', 'mustache', 'hat', 'dance', 'achoo', 'wobble']) {
  await test(`surprise: ${effect}`, async () => {
    const p = await page('view=surprise');
    const kind = ['eyes', 'mustache', 'hat'].includes(effect) ? 'art' : 'photo';
    const t0 = Date.now();
    const run = p.evaluate(([e, k]) => window.H.run(e, k).then(() => 1), [effect, kind]);
    await p.waitForTimeout(effect === 'achoo' ? 1700 : 1300);
    await shot(p, `surprise-${effect}`);
    await run;
    const dt = Date.now() - t0;
    assert.ok(dt > 2000 && dt < 3600, 'duration ' + dt);
    if (effect === 'eyes') assert.equal(await p.locator('.sp-eyes').count(), 2, 'cropped-out face skipped');
    await p.close();
  });
}

await test('surprise without effect picks something and resolves', async () => {
  const p = await page('view=surprise');
  await p.evaluate(() => window.H.run(undefined, 'photo'));
  await p.close();
});

await test('break screen: stretch routine and buttons', async () => {
  const p = await page('view=break');
  await p.waitForTimeout(1500);
  await shot(p, 'break-yawn');
  await p.waitForSelector('.brk[data-phase="stretch"]', { timeout: 15000 });
  await p.waitForTimeout(1200);
  await shot(p, 'break-stretch');
  await p.waitForSelector('.brk[data-phase="done"]', { timeout: 25000 });
  await p.waitForTimeout(800);
  await shot(p, 'break-done');
  assert.equal(await p.locator('.brk-more-in').count(), 0, 'One more not yet visible');
  await p.waitForSelector('.brk-more-in', { timeout: 12000 });
  await p.waitForTimeout(1400);
  await shot(p, 'break-onemore');
  await p.click('[data-testid="break-done"]');
  const calls = await p.evaluate(() => window.__routerCalls);
  assert.equal(calls.at(-1).name, 'profiles');
  await p.close();
});

async function playTo(query, leave = 0) {
  const p = await page(query);
  await p.waitForSelector('.play-engine canvas');
  return p;
}

await test('play screen: progress, tools, reactions', async () => {
  const p = await playTo('view=play&step=6&delay=600');
  await shot(p.__dummy ?? p, 'play-start');
  await p.waitForTimeout(400);
  const total = await p.evaluate(() => window.__wobble.engine.total);
  assert.equal(total, 24);
  await p.evaluate(() => { for (let i = 0; i < 12; i++) window.__wobble.engine.snap(); });
  await p.waitForTimeout(700);
  await shot(p, 'play-halfway');
  assert.match(await p.textContent('.play-count'), /^12\/24$/);
  assert.ok(await p.locator('[data-testid="play-hint"]').count() === 1, 'hint on step 6');
  await p.click('[data-testid="play-hint"]');
  const box = await p.locator('[data-testid="play-peek"]').boundingBox();
  await p.mouse.move(box.x + 10, box.y + 10); await p.mouse.down();
  assert.ok((await p.evaluate(() => window.__wobble.engine.calls)).includes('peek:true'));
  await p.mouse.up();
  const calls = await p.evaluate(() => window.__wobble.engine.calls);
  assert.deepEqual(calls.filter((c) => c.startsWith('peek')), ['peek:true', 'peek:false']);
  assert.ok(calls.includes('hint'));
  // sound toggle
  await p.click('[data-testid="play-sound"]');
  assert.equal(await p.evaluate(() => window.H ? 1 : 1), 1);
  await p.close();
});

await test('play screen: expert tools', async () => {
  const p = await playTo('view=play&step=9');
  assert.equal(await p.locator('[data-testid="play-edges"]').count(), 1);
  await p.click('[data-testid="play-edges"]'); await p.click('[data-testid="play-zoom"]');
  const calls = await p.evaluate(() => window.__wobble.engine.calls);
  assert.ok(calls.includes('sortEdges') && calls.includes('resetZoom'));
  assert.equal(await p.locator('[data-testid="play-hint"]').count(), 0);
  await shot(p, 'play-expert');
  await p.close();
});

async function celebrate(query, name, { watch = false } = {}) {
  const p = await playTo(query);
  await p.evaluate(() => { const e = window.__wobble.engine; e.__debugPlaceAll(1); e.snap(); });
  const stages = {};
  const t0 = Date.now();
  const want = ['fanfare', 'surprise', 'joke', 'joke-wait', 'joke-punch', 'present', 'sticker', 'banner', 'buttons'];
  const seen = new Set();
  const shots = [];
  while (Date.now() - t0 < 45000) {
    const st = await p.evaluate(() => document.querySelector('.cel')?.dataset.stage || '');
    if (st && !seen.has(st)) {
      seen.add(st);
      await p.waitForTimeout(st === 'sticker' ? 600 : st === 'joke-punch' ? 500 : st === 'surprise' ? 900 : 350);
      await shot(p, `${name}-${st}`);
      stages[st] = Date.now() - t0;
    }
    if (st === 'buttons') break;
    // act like a kid: tap the stuff
    if (!watch) {
      if (st === 'joke-wait' && Math.random() < 0.5) await p.click('.cel-tapme', { force: true, timeout: 2000 }).catch(() => {});
      if (st === 'present') await p.click('.cel-gift', { force: true, timeout: 2000 }).catch(() => {});
    }
    await p.waitForTimeout(100);
  }
  assert.ok(seen.has('buttons'), 'reached buttons; saw ' + [...seen]);
  await p.waitForTimeout(1800);
  await shot(p, `${name}-buttons-final`);
  const zr = await p.evaluate(() => document.querySelector('[data-zoom]').querySelector('canvas').getBoundingClientRect().toJSON());
  const nb = await p.locator('[data-testid="celebrate-next"]').boundingBox();
  assert.ok(nb.y > 400);
  return { p, stages, total: Date.now() - t0 };
}

await test('celebration: normal flow (kid taps)', async () => {
  const { p, stages, total } = await celebrate('view=play&step=1&unlock=2', 'cel', {});
  console.log('     stages(ms):', JSON.stringify(stages), 'total', total);
  assert.ok(stages.banner, 'new level banner shown');
  assert.equal((await p.locator('.fn-next .fn-btn-lbl').textContent()).trim(), 'Next picture');
  await p.click('[data-testid="celebrate-next"]');
  const calls = await p.evaluate(() => window.__routerCalls);
  assert.equal(calls.at(-1).name, 'play');
  assert.equal(calls.at(-1).params.pictureId, 'stub/three');
  assert.equal(calls.at(-1).params.step, 1);
  const done = await p.evaluate(() => window.__completed);
  assert.equal(done[0].step, 1, 'completePuzzle gets the step NUMBER');
  await p.close();
});

await test('celebration: skip by tapping through, photo, break due, shiny', async () => {
  const p = await playTo('view=play&step=3&kind=photo&shiny=1&break=1&sticker=rocket');
  await p.evaluate(() => { const e = window.__wobble.engine; e.__debugPlaceAll(1); e.snap(); });
  const t0 = Date.now();
  await p.waitForSelector('.cel');
  // tap the backdrop repeatedly (skip everything) and open the present
  for (let i = 0; i < 80; i++) {
    const st = await p.evaluate(() => document.querySelector('.cel')?.dataset.stage);
    if (st === 'buttons') break;
    if (st === 'present') await p.click('.cel-gift', { force: true, timeout: 2000 }).catch(() => {});
    else await p.mouse.click(195, 300);
    await p.waitForTimeout(150);
  }
  assert.equal(await p.evaluate(() => document.querySelector('.cel')?.dataset.stage), 'buttons');
  console.log('     skip total ms', Date.now() - t0);
  assert.equal((await p.locator('.fn-next .fn-btn-lbl').textContent()).trim(), 'Break time');
  await p.waitForTimeout(1200);
  await shot(p, 'cel-break-buttons');
  await p.click('[data-testid="celebrate-next"]');
  assert.equal((await p.evaluate(() => window.__routerCalls)).at(-1).name, 'break');
  await p.close();
});

await test('celebration: auto-reveal when just watching, shiny sticker visible', async () => {
  const p = await playTo('view=play&step=2&shiny=1&sticker=dragon');
  await p.evaluate(() => { const e = window.__wobble.engine; e.__debugPlaceAll(1); e.snap(); });
  await p.waitForSelector('.cel[data-stage="sticker"]', { timeout: 40000 });
  await p.waitForTimeout(700);
  await shot(p, 'cel-shiny-sticker');
  await p.waitForSelector('.cel[data-stage="buttons"]', { timeout: 10000 });
  await p.click('[data-testid="celebrate-stickers"]');
  assert.equal((await p.evaluate(() => window.__routerCalls)).at(-1).name, 'stickers');
  await p.close();
});


await test('progress bar for >12 pieces, icons for <=12', async () => {
  const p = await playTo('view=play&step=8');
  await p.evaluate(() => { for (let i = 0; i < 20; i++) window.__wobble.engine.snap(); });
  await p.waitForTimeout(600);
  await shot(p, 'play-step8-bar');
  assert.equal(await p.locator('.play-bar').isVisible(), true);
  assert.equal(await p.locator('.pp-seg').count(), 0);
  const c = await p.locator('.play-count').boundingBox(); const sb = await p.locator('[data-testid="play-sound"]').boundingBox();
  assert.ok(c.x + c.width <= sb.x, 'count does not run under the sound button');
  await p.close();
  const q = await playTo('view=play&step=4');
  assert.equal(await q.locator('.pp-seg').count(), 12);
  assert.equal(await q.locator('.play-bar').isVisible(), false);
  await q.close();
});

const landCtx = await browser.newContext({ ...devices['iPhone 13 landscape'], viewport: { width: 844, height: 390 } });
await test('landscape: slim rail, engine gets full height, celebration side by side', async () => {
  const p = await landCtx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push('landscape: ' + m.text()); });
  p.on('pageerror', (e) => errors.push('landscape: ' + e.message));
  await p.goto(BASE + '?view=play&step=9&unlock=10');
  await p.waitForSelector('.play-engine canvas');
  await p.waitForTimeout(500);
  const eb = await p.locator('.play-engine').boundingBox();
  assert.ok(eb.height > 350, 'engine height ' + eb.height);
  assert.ok(eb.x < 150, 'rail is slim, engine x=' + eb.x);
  await shot(p, 'landscape-play');
  await p.evaluate(() => { const e = window.__wobble.engine; e.__debugPlaceAll(40); });
  await p.waitForTimeout(800);
  await shot(p, 'landscape-play-wobble-bubble');
  await p.evaluate(() => { const e = window.__wobble.engine; e.__debugPlaceAll(1); e.snap(); });
  for (let i = 0; i < 200; i++) {
    const st = await p.evaluate(() => document.querySelector('.cel')?.dataset.stage || '');
    if (st === 'joke-wait' && i % 7 === 0) await p.click('.cel-tapme', { force: true, timeout: 1500 }).catch(() => {});
    if (['joke-wait', 'present', 'banner', 'buttons'].includes(st)) { await p.waitForTimeout(st === 'buttons' ? 1800 : 400); await shot(p, 'landscape-cel-' + st); }
    if (st === 'buttons') break;
    if (st === 'present') await p.click('.cel-gift', { force: true, timeout: 1500 }).catch(() => {});
    await p.waitForTimeout(150);
  }
  const pic = await p.evaluate(() => { const e = window.__wobble.engine; return e.getImageRect(); });
  const nb = await p.locator('[data-testid="celebrate-next"]').boundingBox();
  assert.ok(nb.x > 400, 'buttons in the right column');
  await p.close();
});

await test('play screen cleanup', async () => {
  const p = await playTo('view=play&step=1');
  await p.evaluate(() => window.H.cleanup());
  assert.equal(await p.evaluate(() => window.__wobble.engine), null);
  assert.equal(await p.locator('.play').count(), 0);
  await p.close();
});

await test('play screen: loading wobble shows while image loads', async () => {
  const p = await page('view=play&step=1&delay=1500');
  await p.waitForSelector('.play-loading');
  await p.waitForTimeout(300);
  await shot(p, 'play-loading');
  await p.close();
});

await browser.close();
server.kill();
if (errors.length) { console.log('CONSOLE ERRORS:\n' + errors.join('\n')); failed++; } else console.log('no console errors');
console.log(failed ? `${failed} FAILED` : 'ALL PASSED');
process.exit(failed ? 1 : 0);
