# Wobble Puzzles — Architecture & Module Contracts

Read `docs/DESIGN.md` first. This file is the contract every builder follows. If you must change a contract, write the change in your final report. Never silently diverge.

## Tech rules
- **No build step.** Plain HTML + CSS + vanilla JS **ES modules** (`<script type="module">`). No frameworks and no npm runtime deps. It must work when served as static files from a sub-path (GitHub Pages: `https://<user>.github.io/wobble-puzzles/`), so **all URLs are relative** (`./art/...`, never `/art/...`).
- Target: iOS Safari 16+ standalone (Home Screen) on iPhone (portrait first; landscape for expert steps). Must also run in desktop Chromium for testing.
- Use Pointer Events (`pointerdown/move/up/cancel`) with `touch-action: none` on interactive surfaces. Support multi-touch pinch on the board in expert steps.
- Canvas: scale by `Math.min(devicePixelRatio, 2)` to keep memory safe on iPhone.
- Fonts: system rounded stack `ui-rounded, "SF Pro Rounded", system-ui, sans-serif`.
- No `localStorage` for important data. Use IndexedDB via `js/storage.js`.
- Code style: small modules, JSDoc on exported functions, no global mutable state except `js/state.js`.
- Test hooks: when the URL has `?test=1`, expose `window.__wobble` (see below). Never ship behavior that depends on it.

## File ownership (one builder per file. Don't edit files you don't own; ask in your report instead)
```
CORE  : index.html, manifest.webmanifest, sw.js, css/app.css, icons/*
        js/main.js router.js state.js storage.js levels.js rewards.js packs.js builtinPacks.js stickers.js parentGate.js
        js/screens/profiles.js home.js pictures.js stickerBook.js grownups.js
FUN   : css/fun.css, js/mascot.js surprise.js sound.js speech.js jokes.js
        js/screens/play.js celebrate.js breakTime.js
ENGINE: css/engine.css, js/engine/geometry.js engine.js
ART   : art/dinos/* (ART-DINOS), art/space/* (ART-SPACE). Each delivers 6 SVGs + meta.json; CORE's builtinPacks.js reads meta.json via fetch.
tests : tests/unit/<module>.test.mjs, tests/e2e/<area>.spec.mjs → owner of that module/area
```
index.html (CORE) links css/app.css, css/fun.css, css/engine.css and loads js/main.js. main.js (CORE) statically imports every screen module, including FUN's.
Builders run in parallel in the same folder. **Do not run git commands** (no commit/add/stash); the lead integrates.

## Folder layout
```
index.html  manifest.webmanifest  sw.js
css/app.css  css/engine.css
js/main.js router.js state.js storage.js levels.js rewards.js packs.js builtinPacks.js
   sound.js speech.js jokes.js stickers.js mascot.js surprise.js parentGate.js
js/screens/profiles.js home.js pictures.js play.js celebrate.js stickerBook.js breakTime.js grownups.js
css/app.css fun.css engine.css
js/engine/geometry.js engine.js
art/dinos/*.svg + meta.json   art/space/*.svg + meta.json
icons/icon-180.png icon-192.png icon-512.png icon.svg
tests/unit/*.test.mjs (run: node --test tests/unit)   tests/e2e/*.spec.mjs (Playwright, chromium, iPhone viewport)
```

## Contract: levels (`js/levels.js`, pure, no DOM)
```js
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
export function getStep(n) {}                       // → LADDER entry
export function unlockedSteps(profile) {}           // → number[] of steps the profile may play
export function recordCompletion(profile, step) {}  // → { profile: updatedCopy, unlockedStep: number|null }
```

## Contract: engine (`js/engine/engine.js`, ENGINE owns)
```js
export class PuzzleEngine {
  /**
   * @param {HTMLElement} container  fills it completely; engine creates its own canvas(es) and DOM inside
   * @param {object} opts
   *   image: HTMLImageElement|HTMLCanvasElement|ImageBitmap (fully loaded; any aspect ratio — engine crops centered)
   *   step:  LADDER entry (see levels.js)
   *   seed:  number (optional; deterministic shuffle + tab pattern for tests)
   *   onPickUp(pieceId), onDrop(pieceId, {snapped:boolean}),
   *   onSnap(pieceId, {placed:number, total:number}), onComplete()
   */
  constructor(container, opts) {}
  start() {}                 // lay out, scatter pieces, begin input handling
  peek(on) {}                // show/hide full picture overlay on board (true while held)
  hint() {}                  // only meaningful when step.hint: glow a loose piece AND its target for ~1.5s
  sortEdges() {}             // expert: move edge pieces to the front of the tray
  resetZoom() {}             // expert
  getImageRect() {}          // → { left, top, width, height } in CSS px (client coords) of the board/picture,
                             //   plus crop: { sx, sy, sw, sh } normalized 0..1 of the source image that is visible.
                             //   Used by surprise.js to place googly eyes via art meta coordinates.
  getState() {}              // → { placed, total, pieces:[{id, placed, x, y, targetX, targetY}] } (client coords, centers)
  destroy() {}               // remove listeners, free canvases
}
```
Engine behavior requirements:
- Layout fits the container. Portrait: board on top (largest area that fits about 62% of the height), scatter area below. Expert steps: board with pinch-zoom/pan + a horizontally scrollable tray strip at the bottom. Re-layout on resize/orientation change without losing progress (pieces keep their relative positions; placed pieces stay placed). In landscape the grid swaps cols/rows **only when the puzzle hasn't started yet** (or keep the original orientation once started; document your choice).
- Pieces are pre-rendered once (offscreen canvases with the image clipped by the piece path, a subtle bevel/edge stroke and a shadow drawn at render time). Square shape for steps 1–2, big round "chunky" tabs for 3–4, classic jigsaw tabs with slight random variation for 5+.
- Dragging lifts the piece (scale 1.06, bigger shadow, brought to top). Drop within `snap × pieceWidth` of the target → animate into place (~120 ms ease-out), lock it, call `onSnap`. Placed pieces are not draggable and are drawn under loose ones.
- Never let a loose piece get lost off-screen. Clamp to the visible area or tray.
- 60 fps on iPhone for 100 pieces: redraw only on change (requestAnimationFrame loop while dragging or animating, idle otherwise).
- The ghost (`step.ghost > 0`) draws the picture at that opacity in the board area. Outline (`step.outline`) draws faint piece outlines on the board.
- Board background: soft rounded rectangle with a subtle inner shadow so kids can see where the puzzle goes.

## Contract: storage (`js/storage.js`, CORE)
IndexedDB database `wobble`, version 1. Stores:
- `profiles` key `id`: `{ id, name, color, accessory, startStep, maxStep, completions: {[step]: count}, finished: {[pictureId]: true}, stickers: {[stickerId]: count}, createdAt }`
- `packs` key `id`: custom packs `{ id, name, createdAt, photoIds: [] }`
- `photos` key `id`: `{ id, packId, blob, width, height, thumbBlob }`
- `settings` key `key`: `{ key, value }` (`sfx`, `voice`, `lastProfileId`)
API: `get(store, key)`, `put(store, value)`, `del(store, key)`, `all(store)`. Call `navigator.storage.persist()` on first run.

## Contract: packs (`js/packs.js`, CORE)
```js
// Picture descriptor used everywhere:
// { id: 'dinos/trex-bed', packId: 'dinos', title: 'T-Rex Makes the Bed', src: './art/dinos/trex-bed.svg' | blobURL,
//   kind: 'art'|'photo', faces: [{x, y, r}]  /* normalized 0..1 in source image space; may be [] */ }
export async function listPacks() {}          // → [{ id, name, kind:'builtin'|'custom', cover: src, pictures: Picture[] }]
export async function loadImage(picture) {}   // → HTMLCanvasElement rasterized at ≤1600px long edge (SVG rasterized here)
export async function createPack(name) {}, addPhotos(packId, FileList), removePhoto(photoId), renamePack(id,name), deletePack(id)
```

## Contract: art (`art/<pack>/`, ART builders)
- 6 SVG files per pack, `viewBox="0 0 1200 1200"`, square. Keep the main subjects inside the central 800×800 region: the engine crops to the grid's aspect (as narrow as 2:3), so the outer bands may be cut.
- Style: bright, flat cartoon with bold dark outlines (stroke ~6–10), lots of distinct detail and color variety across the **whole** canvas (sky textures, patterns, small props). Big flat single-color areas make 100-piece puzzles unsolvable, so avoid them.
- Technical: no `<filter>`, no `<foreignObject>`, no `<text>`, no external refs or fonts, no scripts. Gradients and patterns are OK. Under 150 KB each. Must render correctly when drawn to a canvas via `drawImage` in Safari and Chromium.
- Each picture has one clear visual gag and contains nothing from the forbidden list in DESIGN.md.
- `meta.json`:
```json
{ "packId": "dinos", "name": "Dinos & Dragons", "cover": "trex-bed.svg",
  "pictures": [ { "file": "trex-bed.svg", "id": "trex-bed", "title": "T-Rex Makes the Bed",
                  "gag": "one-line description of the joke",
                  "faces": [ { "x": 0.52, "y": 0.31, "r": 0.06 } ] } ] }
```
  `faces`: the center of each main character's face (normalized to the 1200 box) and `r` = approximate face radius (normalized). surprise.js puts googly eyes, mustaches and hats there, so give 1–3 per picture and be accurate.

## Contract: mascot (`js/mascot.js`, FUN)
```js
export function createWobble({ color='#4AA3FF', accessory=null, size=120 }) {}
// → { el: HTMLElement, mood(name), say(text, {speak=true}) → Promise, destroy() }
// moods: 'idle','cheer','gasp','sneeze','trip','yawn','stretch','laugh','dance','oops','wave'
```
Wobble is an inline SVG puzzle-piece body (4 tabs), two googly eyes (white with black pupils that jiggle and look around), a mouth that changes per mood, and tiny arms/legs. Moods are CSS keyframe animations.

## Contract: router & screens (`js/router.js`, CORE)
```js
export function go(name, params = {}) {}   // unmounts current screen (calls its cleanup), mounts next into #app
export function current() {}               // → { name, params }
// Screen names → modules:  'profiles' profiles.js | 'home' home.js (pack picker) | 'pictures' pictures.js {packId}
//   'play' play.js {pictureId, step} | 'stickers' stickerBook.js | 'break' breakTime.js | 'grownups' grownups.js
// Every screen module:  export function mount(root /*HTMLElement, empty*/, params) { ...; return cleanupFn /*optional*/ }
```
The celebration runs **inside the play screen** (the finished picture must stay visible): play.js calls
`runCelebration(root, { engine, picture, step, result })` from celebrate.js (FUN), then goes to 'play' (next picture), 'stickers', 'home' or 'break'.

## Contract: state (`js/state.js`, CORE)
```js
export const state = { profile: null, settings: { sfx: true, voice: true }, session: { count: 0, lastAt: 0 } };
export async function setProfile(profile) {}   // sets state.profile, persists lastProfileId, resets session
export async function saveProfile(profile) {}  // writes to IndexedDB and updates state.profile
export async function saveSetting(key, value) {}
```

## Contract: rewards & stickers (`js/rewards.js`, `js/stickers.js`, CORE)
```js
// stickers.js
export const PAGES = [{ id:'dinos', title:'Dinos' }, { id:'dragons', title:'Dragons & Castles' }, { id:'space', title:'Space' }, { id:'ocean', title:'Ocean' }, { id:'silly', title:'Silly Stuff' }];
export const STICKERS = [ { id:'trex', emoji:'🦖', page:'dinos', name:'T-Rex' }, ... ]; // exactly 60, 12 per page
export function getSticker(id) {}
// rewards.js
export function pickSticker(profile, rng = Math.random) {} // → { stickerId, shiny } (unowned first; all owned → random, shiny:true)
export function isBreakDue(session) {}                     // → true when session.count > 0 && session.count % 5 === 0
export async function completePuzzle(picture, step) {}
//   Uses state.profile; applies levels.recordCompletion, marks picture finished, awards sticker, bumps
//   state.session (resets if lastAt is more than 30 min ago), persists the profile.
//   → { stickerId, shiny, unlockedStep: number|null, breakDue: boolean, firstTimeFinished: boolean }
```

## Contract: sound & speech (`js/sound.js`, `js/speech.js`, FUN)
```js
// sound.js: all sounds synthesized with WebAudio (no audio files). Respects state.settings.sfx.
export function unlockAudio() {}    // call on the first user gesture (main.js wires it up)
export function sfx(name, opts) {}  // 'tap','pickup','drop','snap'({progress:0..1} raises pitch),'complete','sticker','unlock','whoosh','boing','sneeze','pop','giggle'
// speech.js: speechSynthesis wrapper, picks a friendly en-US/en-GB voice, Wobble pitch ~1.3. Respects state.settings.voice.
export function unlockSpeech() {}   // speak a silent utterance on the first gesture (iOS requirement)
export function speak(text, opts) {}   // → Promise resolving when done (or ~immediately if voice off / unsupported)
export function cancelSpeech() {}
```

## Contract: test hooks (`?test=1`)
```js
window.__wobble = {
  engine,                    // current PuzzleEngine or null
  solveAllButOne(),          // places all pieces except one (via engine internals) — ENGINE provides engine.__debugPlaceAll(exceptN)
  go(screenName, params),    // router jump
  state,                     // js/state.js export
}
```
ENGINE must provide `__debugPlaceAll(leaveLoose = 0)` on the engine instance.

## Testing expectations
- Unit tests (node --test) for pure logic: geometry (path generation, edge matching: a tab on piece A is a blank on neighbor B), levels (unlock rules), rewards (sticker selection, break logic).
- E2E (Playwright, chromium, `devices['iPhone 13']`, local static server `python3 -m http.server`) per area. Take screenshots into `tests/e2e/__screens__/` and LOOK at them to judge visual quality.
- Playwright is preinstalled: `require('playwright')` works. Do NOT run `playwright install`. Use `--trace off`.
