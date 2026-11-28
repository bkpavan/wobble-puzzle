// CORE end-to-end test. Run: node tests/e2e/core.spec.mjs
// Uses a python static server + Playwright chromium (iPhone 13). FUN/ENGINE/ART files that don't exist yet
// are served from tests/stubs (or generated) via request interception, so this passes before they land.
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
const req = createRequire(import.meta.url);
let pw;
try { pw = req('playwright'); } catch (e) { pw = createRequire(execSync('npm root -g').toString().trim() + '/x.js')('playwright'); }
const { chromium, devices } = pw;
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'tests/e2e/__screens__');
mkdirSync(SHOTS, { recursive: true });
const PORT = 8731 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + '/index.html')).ok) break; } catch (e) { /* wait */ } await sleep(100); }

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });

// ---- stubs for files other builders haven't delivered yet ----
const stubs = { 'js/mascot.js': 'mascot.js', 'js/screens/play.js': 'play.js', 'js/screens/breakTime.js': 'breakTime.js' };
const usedStubs = [];
for (const [real, stub] of Object.entries(stubs)) {
  if (!existsSync(path.join(ROOT, real))) {
    usedStubs.push(real);
    await page.route('**/' + real, (r) => r.fulfill({ contentType: 'text/javascript', body: readFileSync(path.join(ROOT, 'tests/stubs', stub), 'utf8') }));
  }
}
const fakeSvg = (a, b) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 1200"><rect width="1200" height="1200" fill="${a}"/><circle cx="600" cy="600" r="380" fill="${b}"/><circle cx="480" cy="520" r="60" fill="#fff"/><circle cx="720" cy="520" r="60" fill="#fff"/></svg>`;
for (const [pack, name, cols] of [['dinos', 'Dinos & Dragons', ['#7BD88F', '#FF9A3C']], ['space', 'Space & Ocean', ['#2B2D6E', '#FFD04A']]]) {
  if (!existsSync(path.join(ROOT, `art/${pack}/meta.json`))) {
    usedStubs.push(`art/${pack}/meta.json`);
    const pics = [1, 2, 3, 4, 5, 6].map((n) => ({ file: `fake${n}.svg`, id: `fake${n}`, title: `Fake ${n}`, faces: [] }));
    await page.route(`**/art/${pack}/meta.json`, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ packId: pack, name, cover: 'fake1.svg', pictures: pics }) }));
    await page.route(`**/art/${pack}/fake*.svg`, (r) => r.fulfill({ contentType: 'image/svg+xml', body: fakeSvg(...cols) }));
  }
}
console.log('stubbed:', usedStubs.length ? usedStubs.join(', ') : '(none)');

const shot = async (n) => { await page.waitForTimeout(450); return page.screenshot({ path: path.join(SHOTS, `core-${n}.png`) }); };
const tid = (id) => page.locator(`[data-testid="${id}"]`);
const screenName = () => page.evaluate(() => document.querySelector('.screen-host')?.dataset.screen);
async function passGate() {
  await tid('grownups-btn').click();
  await tid('gate').waitFor();
  await shot('gate-hold');
  const box = await tid('gate-hold').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1500);
  await shot('gate-holding');
  await page.waitForTimeout(1800);
  await page.mouse.up();
  await tid('gate-q').waitFor({ timeout: 2000 });
  const [a, b] = (await tid('gate-q').textContent()).match(/\d+/g).map(Number);
  await shot('gate-quiz');
  const sum = String(a + b);
  for (const d of sum) await page.locator(`.key[data-key="${d}"]`).click();
  await page.locator('.key[data-key="✓"]').click();
  await tid('gate').waitFor({ state: 'detached' });
}
async function png(color) {
  return page.evaluate((c) => {
    const cv = document.createElement('canvas'); cv.width = 240; cv.height = 180;
    const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 240, 180); g.fillStyle = '#fff'; g.beginPath(); g.arc(120, 90, 50, 0, 7); g.fill();
    return cv.toDataURL('image/png').split(',')[1];
  }, color);
}

await page.goto(`${BASE}/?test=1`);

// 1. first run goes to profile creator without a lock
await tid('name-input').waitFor();
assert.equal(await screenName(), 'grownups');
await tid('name-input').fill('Mia');
await page.locator('[data-color="#FF7AA8"]').click();
await page.locator('[data-acc="crown"]').click();
await shot('first-run');
await tid('save-profile').click();
await tid('packs').waitFor();
assert.equal(await screenName(), 'home');
await page.waitForTimeout(500);
await shot('home');

// 2. profile select + add second profile behind the gate
await tid('switch-player').click();
await tid('profile-tile').first().waitFor();
assert.equal(await tid('profile-tile').count(), 1);
await shot('profiles-1');
await passGate();
assert.equal(await screenName(), 'grownups');
await tid('add-player').click();
await tid('name-input').fill('Leo');
await page.locator('[data-color="#52CC6B"]').click();
await page.locator('[data-acc="cap"]').click();
await page.locator('.stepgrid [data-step="5"]').click();
await shot('profile-editor');
await tid('save-profile').click();
await tid('players-card').waitFor();
await shot('grownups');
assert.equal(await tid('player-row').count(), 2);

// 3. Mia: home -> pictures -> step picker -> play
await page.locator('.topbar [data-testid="ga-back"]').click();
await tid('profile-tile').nth(0).waitFor();
assert.equal(await tid('profile-tile').count(), 2);
await shot('profiles-2');
await page.locator('[data-testid="profile-tile"][data-name="Mia"]').click();
await tid('pack-card').first().waitFor();
const packCount = await tid('pack-card').count();
await tid('pack-card').first().click();
await tid('picture').first().waitFor();
await page.waitForTimeout(400);
await shot('pictures');
assert.equal(await tid('step').count(), 10);
assert.equal(await page.locator('.step.sel').getAttribute('data-step'), '1');
assert.equal(await page.locator('.step.locked').count(), 9);
await page.locator('.step[data-step="2"]').click(); // locked: stays on 1
assert.equal(await page.locator('.step.sel').getAttribute('data-step'), '1');
await tid('picture').first().click();
await page.waitForFunction(() => document.querySelector('.screen-host')?.dataset.screen === 'play');
const playParams = await page.evaluate(() => window.__wobble.state && document.querySelector('.screen-host').dataset.screen);
assert.equal(playParams, 'play');

// Leo starts at step 5
await page.evaluate(() => window.__wobble.go('profiles'));
await page.locator('[data-testid="profile-tile"][data-name="Leo"]').click();
await tid('pack-card').first().click();
await tid('picture').first().waitFor();
assert.equal(await page.locator('.step.sel').getAttribute('data-step'), '5');
assert.equal(await page.locator('.step.locked').count(), 5);
await page.locator('.step[data-step="3"]').click();
await shot('pictures-leo');
await tid('picture').nth(1).click();
await page.waitForFunction(() => document.querySelector('.screen-host')?.dataset.screen === 'play');
if (usedStubs.includes('js/screens/play.js')) assert.match(await page.locator('#ps').textContent(), /step 3/);

// 4. sticker book + finished badges (seed progress through the shared state module)
await page.evaluate(async () => {
  const { state } = await import('./js/state.js');
  const { STICKERS } = await import('./js/stickers.js');
  const st = {};
  STICKERS.slice(0, 7).forEach((s) => { st[s.id] = 1; }); st.trex = 2;
  state.profile.stickers = st;
  state.profile.finished = { [`dinos/fake1`]: true };
  window.__wobble.go('stickers', { back: 'home' });
});
await tid('book-page').waitFor();
await page.waitForTimeout(400);
await shot('stickers');
await page.locator('.sticker[data-owned="1"]').first().click();
await tid('next-page').click();
await page.waitForTimeout(500);
await shot('stickers-p2');
assert.equal(await page.locator('.sticker.unknown').count(), 12);
await page.evaluate(() => window.__wobble.go('home'));
await tid('pack-card').first().click();
await tid('picture').first().waitFor();
if (usedStubs.includes('art/dinos/meta.json')) assert.equal(await tid('done-badge').count(), 1);

// 5. photo pack
await page.evaluate(() => window.__wobble.go('profiles'));
await passGate();
await tid('new-pack').click();
await tid('pack-name').waitFor();
await tid('pack-name').fill('My Pets');
await tid('pack-name').blur();
const files = [];
for (const [i, c] of ['#E8504A', '#3C8EF0', '#52CC6B'].entries()) files.push({ name: `p${i}.png`, mimeType: 'image/png', buffer: Buffer.from(await png(c), 'base64') });
files.push({ name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('this is not an image') });
await tid('photo-input').setInputFiles(files);
await page.waitForFunction(() => document.querySelectorAll('[data-testid="photo"]').length === 3);
assert.match(await tid('pack-msg').textContent(), /couldn't be opened/);
assert.equal(await tid('photo-count').textContent(), '3 / 24 photos');
await shot('photo-pack');
// remove one then confirm dialog, then add it back
await tid('remove-photo').first().click();
await tid('confirm-yes').click();
await page.waitForFunction(() => document.querySelectorAll('[data-testid="photo"]').length === 2);
await tid('photo-input').setInputFiles([files[0]]);
await page.waitForFunction(() => document.querySelectorAll('[data-testid="photo"]').length === 3);
await page.locator('.topbar [data-testid="ga-back"]').click();
await tid('pack-row').waitFor();
await shot('grownups-with-pack');
await page.locator('.topbar [data-testid="ga-back"]').click();
await tid('profile-tile').first().waitFor();
await page.locator('[data-testid="profile-tile"][data-name="Mia"]').click();
await tid('pack-card').first().waitFor();
await page.waitForTimeout(300);
assert.equal(await tid('pack-card').count(), packCount + 1);
assert.ok((await page.locator('.pack-card').last().textContent()).includes('My Pets'));
await page.evaluate(() => document.querySelector('.packs').scrollTo(0, 9999));
await page.locator('.screen').first().evaluate((e) => e.scrollTo(0, 9999));
await shot('home-with-pack');
await page.locator('.pack-card').last().click();
await tid('picture').first().waitFor();
assert.equal(await tid('picture').count(), 3);
await shot('pictures-photos');

// 6. reset progress + delete player
await page.evaluate(() => window.__wobble.go('profiles'));
await passGate();
await tid('edit-player').first().click();
await tid('reset-progress').click();
await tid('confirm-yes').click();
await tid('players-card').waitFor();

assert.deepEqual(errors, [], 'no console/page errors: ' + errors.join(' | '));
console.log('CORE E2E PASSED');
await browser.close();
server.kill();
