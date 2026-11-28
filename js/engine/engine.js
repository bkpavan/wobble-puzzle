// Wobble Puzzles — PuzzleEngine: a canvas jigsaw engine for small fingers.
//
// Rendering model (all drawing on one visible <canvas>, DPR capped at 2):
//   board layer  (offscreen): board well, ghost picture, outlines, placed pieces   — rebuilt on layout/zoom/snap
//   scene layer  (offscreen): board layer + resting loose pieces + tray             — rebuilt when they change
//   visible frame           : scene + peek + hint glow + active (dragged/animating) pieces + sparkles
// While a piece is dragged only the scene blit + one sprite are drawn per frame. Nothing is drawn
// when nothing changes (rAF runs only while dragging, gesturing or animating).
//
// Coordinates: "world" = container CSS px at zoom 1. Non-expert steps never zoom (world == screen).
// Expert steps (step.expert) zoom/pan the board area (screen = area.origin + (world - area.origin)·z + t)
// and keep loose pieces in a bottom tray (screen space) until they are dragged onto the board.
//
// Orientation: the grid is chosen when the puzzle is built: a landscape container (w > 1.05·h) swaps
// cols/rows. If the container flips orientation BEFORE the first piece is picked up, the puzzle is
// rebuilt with the swapped grid; after that the grid is kept and only the layout adapts (progress kept).

import * as G from './geometry.js';

const DPR_CAP = 2;
const LIFT = 1.06;             // scale of a lifted piece
const SNAP_MS = 120;           // snap-into-place animation
const SETTLE_MS = 150;         // drop (no snap) settle animation
const TOUCH_LIFT_PX = 20;      // touch: piece floats this far above the finger
const HIT_SLOP = 10;           // CSS px of extra grab area around a piece outline
const HINT_MS = 1500;
const PEEK_MS = 140;
const COMPLETE_MS = 750;
const MAX_ZOOM = 3;
const MIN_TRAY_PIECE = 56;     // CSS px
const BOARD_FRACTION = 0.62;   // non-expert: board gets at most this share of the height (portrait) / width (landscape)
const LOOSE_SCALE_GOAL = 0.85; // loose pieces may rest smaller than board size, but ideally not by more than this
const MIN_LOOSE_SCALE = 0.52;  // ...and not below about half of it
const SCATTER_MAX_COVER = 0.28;   // no resting piece more than this share covered (estimate; real target 35%)
const SCATTER_AVG_OVERLAP = 0.11; // mean overlap of overlapping pairs (estimate; real target 15%)
const SCATTER_GROW_COVER = 0.15;   // loose pieces are only grown while the pile stays this airy
const SCATTER_GROW_OVERLAP = 0.07;
const SPRITE_BUDGET = 8e6;     // device px for all piece sprites together (iOS canvas memory)
const MAX_PICTURE_PX = 2048;   // cap for the pre-scaled board picture (peek / ghost / finish)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);
const now = () => performance.now();

function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

function freeCanvas(c) {
  if (c) { c.width = 0; c.height = 0; }
}

function normalizeInsets(p) {
  if (typeof p === 'number') p = { top: p, right: p, bottom: p, left: p };
  const v = (x) => (Number.isFinite(+x) && +x > 0 ? Math.round(+x) : 0);
  return { top: v(p && p.top), right: v(p && p.right), bottom: v(p && p.bottom), left: v(p && p.left) };
}

function imageSize(img) {
  const w = img.naturalWidth || img.videoWidth || img.width || 0;
  const h = img.naturalHeight || img.videoHeight || img.height || 0;
  return [w, h];
}

export class PuzzleEngine {
  /**
   * @param {HTMLElement} container  filled completely; the engine creates its own canvas inside
   * @param {object} opts
   * @param {HTMLImageElement|HTMLCanvasElement|ImageBitmap} opts.image fully loaded, any aspect (cropped centered)
   * @param {object} opts.step LADDER entry (levels.js)
   * @param {number} [opts.seed] deterministic shuffle + tab pattern
   * @param {(id:number)=>void} [opts.onPickUp]
   * @param {(id:number, info:{snapped:boolean})=>void} [opts.onDrop]  fired on release
   * @param {(id:number, info:{placed:number,total:number})=>void} [opts.onSnap]  fired when the piece lands (~120 ms after release)
   * @param {()=>void} [opts.onComplete]
   * @param {{top?:number, right?:number, bottom?:number, left?:number}} [opts.padding] see setPadding()
   */
  constructor(container, opts = {}) {
    if (!container) throw new Error('PuzzleEngine: container is required');
    if (!opts.image) throw new Error('PuzzleEngine: opts.image is required');
    if (!opts.step) throw new Error('PuzzleEngine: opts.step is required');
    this.container = container;
    this.image = opts.image;
    this.step = opts.step;
    this.seed = Number.isFinite(opts.seed) ? (opts.seed >>> 0) : ((Math.random() * 4294967296) >>> 0);
    const fn = (f) => (typeof f === 'function' ? f : () => {});
    this._cb = { onPickUp: fn(opts.onPickUp), onDrop: fn(opts.onDrop), onSnap: fn(opts.onSnap), onComplete: fn(opts.onComplete) };

    this._started = false;
    this._destroyed = false;
    this._built = false;
    this._pieces = [];
    this._order = [];          // loose pieces on the board area, bottom → top
    this._tray = [];           // expert: loose pieces in the tray, in order
    this._anims = new Set();   // pieces with a running move animation
    this._view = { z: 1, tx: 0, ty: 0 };
    this._pointers = new Map();
    this._gesture = null;
    this._drag = null;
    this._fx = [];
    this._hintState = null;
    this._peekState = { a: 0, target: 0 };
    this._placed = 0;
    this._complete = false;
    this._completeT0 = 0;
    this._interacted = false;
    this._trayScroll = 0;
    this._scrollAnim = null;
    this._momentum = 0;
    this._zoomAnim = null;
    this._lastTap = null;
    this._raf = 0;
    this._lastT = 0;
    this._W = 0;
    this._H = 0;
    this._insets = normalizeInsets(opts.padding);
    this._stats = { frames: 0, total: 0, max: 0, dragFrames: 0, dragTotal: 0, dragMax: 0 };
    this._frame = this._frame.bind(this);
  }

  // ===================================================================== public API

  /** Lay out, scatter pieces and begin input handling. */
  start() {
    if (this._started || this._destroyed) return;
    this._started = true;
    this._buildDom();
    this._bindInput();
    this._measure();
    if (this._W > 0 && this._H > 0) this._setup();
  }

  /** Show (true, while held) or hide the full picture over the board. */
  peek(on) {
    if (this._destroyed) return;
    this._peekState.target = on ? 1 : 0;
    this._invalidate();
  }

  /**
   * Keep the board, the tray and resting loose pieces out of these container edges (CSS px), e.g. under
   * a toolbar or the mascot. The canvas still covers the whole container (a dragged piece can pass over
   * the insets), but nothing is laid out or left lying there. Re-lays out, keeping progress.
   * @param {{top?:number, right?:number, bottom?:number, left?:number}|number} padding
   */
  setPadding(padding) {
    if (this._destroyed) return;
    const n = normalizeInsets(padding), o = this._insets;
    if (n.top === o.top && n.right === o.right && n.bottom === o.bottom && n.left === o.left) return;
    this._insets = n;
    if (this._built) this._relayout(true);
  }

  /**
   * Glow a loose piece (the dragged one if any) and its target for ~1.5 s.
   * @returns {number|null} id of the hinted piece
   */
  hint() {
    if (!this._built || this._complete || this._destroyed) return null;
    let p = this._drag ? this._drag.p : null;
    if (!p) {
      const loose = this._pieces.filter((x) => !x.placed);
      if (!loose.length) return null;
      // prefer pieces that fit next to what is already done (or edges when nothing is placed yet)
      let best = null, bestScore = -1;
      for (const x of loose) {
        let s = Math.random() * 0.9;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = this._pieceAt(x.col + dc, x.row + dr);
          if (n && n.placed) s += 1;
        }
        if (this._placed === 0 && x.kind !== 'inner') s += x.kind === 'corner' ? 1.5 : 1;
        if (x.loc === 'tray' && !this._trayVisible(x)) s -= 0.5;
        if (s > bestScore) { bestScore = s; best = x; }
      }
      p = best;
    }
    if (p.loc === 'tray' && !p.placed) this._scrollTrayTo(p);
    this._hintState = { p, t0: now() };
    this._invalidate();
    return p.id;
  }

  /** Expert: reorder the tray so corner and edge pieces come first, then scroll to the start. */
  sortEdges() {
    if (!this._built || !this._L.expert) return;
    const rank = (p) => (p.kind === 'corner' ? 0 : p.kind === 'edge' ? 1 : 2);
    const idx = new Map(this._tray.map((p, i) => [p, i]));
    this._tray.sort((a, b) => rank(a) - rank(b) || idx.get(a) - idx.get(b));
    this._momentum = 0;
    this._scrollAnim = { from: this._trayScroll, to: 0, t0: now(), dur: 450 };
    this._dirtyScene = true;
    this._invalidate();
  }

  /** Expert: animate back to the whole-board view. */
  resetZoom() {
    if (!this._built || !this._L.expert) return;
    this._animateView(1, 0, 0, 260);
  }

  /**
   * Board picture rectangle in client CSS px, plus the normalized crop of the source image.
   * @returns {{left:number, top:number, width:number, height:number, crop:{sx:number, sy:number, sw:number, sh:number}}}
   */
  getImageRect() {
    const r = this._rect();
    if (!this._built) return { left: r.left, top: r.top, width: 0, height: 0, crop: { sx: 0, sy: 0, sw: 1, sh: 1 } };
    const b = this._boardScreen();
    return { left: r.left + b.x, top: r.top + b.y, width: b.w, height: b.h, crop: { ...this._crop.norm } };
  }

  /**
   * @returns {{placed:number, total:number, complete:boolean, cols:number, rows:number, zoom:number,
   *   pieces:Array<{id:number, placed:boolean, x:number, y:number, targetX:number, targetY:number,
   *   size:number, inTray:boolean, visible:boolean, col:number, row:number, kind:string}>}}
   *   x/y/targetX/targetY are piece centers in client CSS px.
   */
  getState() {
    const r = this._rect();
    if (!this._built) return { placed: 0, total: this.step.pieces || 0, complete: false, cols: 0, rows: 0, zoom: 1, pieces: [] };
    const pieces = this._pieces.map((p) => {
      const d = this._displayOf(p);
      const t = this._targetScreen(p);
      return {
        id: p.id, placed: p.placed,
        x: r.left + d.x, y: r.top + d.y, targetX: r.left + t.x, targetY: r.top + t.y, size: d.size,
        inTray: !p.placed && p.loc === 'tray',
        visible: d.x > -d.size / 2 && d.x < this._W + d.size / 2 && d.y > -d.size / 2 && d.y < this._H + d.size / 2,
        col: p.col, row: p.row, kind: p.kind,
      };
    });
    return { placed: this._placed, total: this._pieces.length, complete: this._complete, cols: this._grid.cols, rows: this._grid.rows, zoom: this._view.z, pieces };
  }

  /** Remove listeners, DOM and free canvases. Safe to call twice. */
  destroy() {
    if (this._destroyed) return;
    this._destroyed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    this._raf = 0;
    if (this._abort) this._abort.abort();
    if (this._ro) this._ro.disconnect();
    if (this._resizeRaf) cancelAnimationFrame(this._resizeRaf);
    this._freePieces();
    for (const k of ['_boardLayer', '_sceneLayer', '_boardBg', '_boardImg', '_cv', '_hitCv']) { freeCanvas(this[k]); this[k] = null; }
    if (this._root && this._root.parentNode) this._root.parentNode.removeChild(this._root);
    if (this._restorePosition !== undefined) this.container.style.position = this._restorePosition;
    this._root = null;
    this._ctx = null;
    this._pieces = [];
    this._order = [];
    this._tray = [];
    this._anims.clear();
    this._pointers.clear();
    this._drag = null;
    this._gesture = null;
    const noop = () => {};
    this._cb = { onPickUp: noop, onDrop: noop, onSnap: noop, onComplete: noop };
  }

  /**
   * Test hook: place every piece except `leaveLoose` (they stay loose and reachable).
   * Fires one onSnap with the final counts (if anything was placed) and onComplete if nothing is left.
   * @param {number} [leaveLoose=0]
   */
  __debugPlaceAll(leaveLoose = 0) {
    if (!this._built || this._destroyed) return;
    this._finishTransients();
    const loose = this._pieces.filter((p) => !p.placed);
    // keep the most reachable ones loose: front of the tray / top of the pile
    const keep = new Set();
    const pref = this._L.expert ? [...this._tray, ...this._order.slice().reverse()] : this._order.slice().reverse();
    for (const p of pref) { if (keep.size >= leaveLoose) break; keep.add(p); }
    let last = null;
    for (const p of loose) {
      if (keep.has(p)) continue;
      p.placed = true;
      last = p;
    }
    this._order = this._order.filter((p) => !p.placed);
    this._tray = this._tray.filter((p) => !p.placed);
    if (this._L.expert) {
      this._tray.forEach((p, i) => { p.trayX = this._slotX(i); p.trayDY = this._slotCross(i); p.traySize = this._L.tps; });
      this._trayScroll = clamp(this._trayScroll, 0, this._maxScroll());
    }
    this._placed = this._pieces.filter((p) => p.placed).length;
    this._interacted = true;
    this._dirtyBoard = this._dirtyScene = true;
    this._invalidate();
    if (last) this._emit('onSnap', last.id, { placed: this._placed, total: this._pieces.length });
    if (this._placed === this._pieces.length) this._finish();
  }

  /** Test hook: frame timing statistics (ms). Pass true to reset after reading. */
  __debugStats(reset = false) {
    const s = { ...this._stats, spriteMs: this._spriteMs || 0 };
    s.avg = s.frames ? s.total / s.frames : 0;
    s.dragAvg = s.dragFrames ? s.dragTotal / s.dragFrames : 0;
    if (reset) this._stats = { frames: 0, total: 0, max: 0, dragFrames: 0, dragTotal: 0, dragMax: 0 };
    return s;
  }

  /**
   * Test hook: for each resting loose piece on the board area, the share of its own shape (sampled on a
   * 9×9 grid over its cell) that no other piece covers, using the real piece outlines.
   * @returns {Array<{id:number, vis:number}>}
   */
  __debugVisibility() {
    if (!this._built) return [];
    const ctx = this._hitCtx, out = [];
    const inside = (p, d, x, y) => {
      ctx.setTransform(d.size, 0, 0, d.size, d.x - d.size / 2, d.y - d.size / 2);
      return ctx.isPointInPath(p.path, x, y);
    };
    const disp = this._order.map((p) => [p, this._displayOf(p)]);
    disp.forEach(([p, d], i) => {
      let own = 0, seen = 0;
      for (let u = 0; u < 9; u++) for (let v = 0; v < 9; v++) {
        const x = d.x + ((u + 0.5) / 9 - 0.5) * d.size, y = d.y + ((v + 0.5) / 9 - 0.5) * d.size;
        if (!inside(p, d, x, y)) continue;
        own++;
        let covered = false;
        for (let j = i + 1; j < disp.length && !covered; j++) {
          const [q, e] = disp[j];
          if (Math.abs(e.x - x) < e.size && Math.abs(e.y - y) < e.size && inside(q, e, x, y)) covered = true;
        }
        if (!covered) seen++;
      }
      out.push({ id: p.id, vis: own ? seen / own : 1 });
    });
    return out;
  }

  /**
   * Test hook: overlap among resting loose pieces off the board, from the real outlines (9×9 samples):
   * maxCover = worst share of a piece hidden by pieces above it; avgOverlap = mean shared share of the
   * overlapping pairs (each pair's overlap as a share of piece area, averaged both ways); pairs = count.
   */
  __debugScatterStats() {
    if (!this._built || this._L.expert) return { maxCover: 0, avgOverlap: 0, pairs: 0, n: 0 };
    const ctx = this._hitCtx;
    const list = this._order.filter((p) => !this._overBoard(p));
    const disp = list.map((p) => [p, this._displayOf(p)]);
    const inside = (p, d, x, y) => { ctx.setTransform(d.size, 0, 0, d.size, d.x - d.size / 2, d.y - d.size / 2); return ctx.isPointInPath(p.path, x, y); };
    const samples = disp.map(([p, d]) => {
      const pts = [];
      for (let u = 0; u < 9; u++) for (let v = 0; v < 9; v++) {
        const x = d.x + ((u + 0.5) / 9 - 0.5) * d.size, y = d.y + ((v + 0.5) / 9 - 0.5) * d.size;
        if (inside(p, d, x, y)) pts.push([x, y]);
      }
      return pts;
    });
    let maxCover = 0, sum = 0, pairs = 0;
    for (let i = 0; i < disp.length; i++) {
      let covered = 0;
      for (const [x, y] of samples[i]) {
        for (let j = i + 1; j < disp.length; j++) { const [q, e] = disp[j]; if (Math.abs(e.x - x) < e.size && Math.abs(e.y - y) < e.size && inside(q, e, x, y)) { covered++; break; } }
      }
      maxCover = Math.max(maxCover, covered / Math.max(1, samples[i].length));
      for (let j = i + 1; j < disp.length; j++) {
        const [pi, di] = disp[i], [pj, dj] = disp[j];
        if (Math.abs(di.x - dj.x) > (di.size + dj.size) || Math.abs(di.y - dj.y) > (di.size + dj.size)) continue;
        const a = samples[i].filter(([x, y]) => inside(pj, dj, x, y)).length / Math.max(1, samples[i].length);
        const b = samples[j].filter(([x, y]) => inside(pi, di, x, y)).length / Math.max(1, samples[j].length);
        if (a + b > 0) { sum += (a + b) / 2; pairs++; }
      }
    }
    return { maxCover, avgOverlap: pairs ? sum / pairs : 0, pairs, n: disp.length };
  }

  /** Test hook: id of the loose piece a finger at client (x, y) would pick, or null. */
  __debugPick(clientX, clientY) {
    if (!this._built) return null;
    const r = this._rect();
    const x = clientX - r.left, y = clientY - r.top;
    const p = this._L.expert && this._inTray(x, y) ? this._pickTrayAt(x, y) : this._pickLooseAt(x, y);
    return p ? p.id : null;
  }

  // ===================================================================== setup & layout

  _buildDom() {
    const root = document.createElement('div');
    root.className = 'wp-engine';
    const cv = document.createElement('canvas');
    cv.className = 'wp-canvas';
    cv.setAttribute('aria-label', 'Puzzle board');
    root.appendChild(cv);
    const pos = getComputedStyle(this.container).position;
    if (pos === 'static' || !pos) { this._restorePosition = this.container.style.position; this.container.style.position = 'relative'; }
    this.container.appendChild(root);
    this._root = root;
    this._cv = cv;
    this._ctx = cv.getContext('2d');
    this._hitCv = makeCanvas(1, 1);
    this._hitCtx = this._hitCv.getContext('2d');
    this._boardLayer = makeCanvas(1, 1);
    this._sceneLayer = makeCanvas(1, 1);
  }

  _measure() {
    const r = this._root.getBoundingClientRect();
    this._W = Math.round(r.width);
    this._H = Math.round(r.height);
    this._dpr = Math.min(window.devicePixelRatio || 1, DPR_CAP);
    const cw = Math.max(1, Math.round(this._W * this._dpr)), ch = Math.max(1, Math.round(this._H * this._dpr));
    for (const c of [this._cv, this._boardLayer, this._sceneLayer]) {
      if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    }
    this._clientRect = r;
  }

  _rect() {
    return this._root ? this._root.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
  }

  _setup() {
    const st = this.step;
    const C0 = this._contentRect();
    this._landscape = C0.w > C0.h * 1.05 && st.cols !== st.rows;
    this._grid = G.gridFor(st, this._landscape);
    const { cols, rows } = this._grid;
    this._edges = G.generateEdges(cols, rows, st.shape, G.mixSeed(this.seed, 0xed6e));
    this._pad = G.maxProtrusion(st.shape);
    const [iw, ih] = imageSize(this.image);
    this._crop = G.cropRect(iw || 1, ih || 1, cols, rows);
    this._freePieces();
    this._pieces = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const { cmds } = G.pieceOutline(this._edges, col, row);
        const path = G.tracePath(new Path2D(), cmds);
        this._pieces.push({
          id: row * cols + col, col, row, kind: G.pieceKind(cols, rows, col, row), cmds, path,
          sides: G.pieceSides(this._edges, col, row),
          placed: false, loc: 'board', x: 0, y: 0, trayX: 0, trayDY: 0, traySize: 0, anim: null, sprite: null,
        });
      }
    }
    this._placed = 0;
    this._complete = false;
    this._order = [];
    this._tray = [];
    this._anims.clear();
    this._view = { z: 1, tx: 0, ty: 0 };
    this._L = this._computeLayout();
    this._renderAssets(true);
    this._initialPlacement();
    this._built = true;
    this._dirtyBoard = this._dirtyScene = true;
    this._invalidate();
  }

  /** The rectangle pieces and board are laid out in: the container minus setPadding() insets. */
  _contentRect() {
    const i = this._insets;
    return { x: i.left, y: i.top, w: Math.max(40, this._W - i.left - i.right), h: Math.max(40, this._H - i.top - i.bottom) };
  }

  _computeLayout() {
    const W = this._W, H = this._H;
    const C = this._contentRect();
    const { cols, rows } = this._grid;
    const m = Math.round(clamp(Math.min(C.w, C.h) * 0.03, 8, 16));
    const prot = (G.SHAPES[this.step.shape] || G.SHAPES.jigsaw).protrusion;
    const L = { W, H, C, m, cols, rows, prot, expert: !!this.step.expert, portrait: C.h >= C.w, looseScale: 1 };
    if (L.expert) {
      // portrait: tray strip along the bottom (~22% of the height); landscape: a column on the right
      L.trayAxis = C.w > C.h * 1.15 ? 'y' : 'x';
      if (L.trayAxis === 'x') {
        const th = Math.round(clamp(C.h * 0.22, 100, 190));
        L.area = { x: C.x, y: C.y, w: C.w, h: Math.max(60, C.h - th) };
        L.tray = { x: C.x, y: C.y + L.area.h, w: C.w, h: C.h - L.area.h };
      } else {
        // the board is height-limited in landscape: the tray column takes whatever width the board can't use
        const pwH = (C.h - 2 * m - 12) / rows;
        const boardNeed = cols * pwH + 2 * m + 12;
        const tw = Math.round(clamp(C.w - boardNeed, clamp(C.w * 0.2, 100, 190), C.w * 0.4));
        L.area = { x: C.x, y: C.y, w: Math.max(60, C.w - tw), h: C.h };
        L.tray = { x: C.x + L.area.w, y: C.y, w: C.w - L.area.w, h: C.h };
      }
      L.bp = 6;
      L.pw = Math.max(4, Math.min((L.area.w - 2 * m - 2 * L.bp) / cols, (L.area.h - 2 * m - 2 * L.bp) / rows));
      L.board = { x: L.area.x + (L.area.w - cols * L.pw) / 2, y: L.area.y + (L.area.h - rows * L.pw) / 2, w: cols * L.pw, h: rows * L.pw };
      const thick = L.trayAxis === 'x' ? L.tray.h : L.tray.w;
      const fit = (thick - 14) / (1 + 2 * this._pad);
      L.tps = Math.round(Math.max(MIN_TRAY_PIECE, Math.min(clamp(Math.min(thick, 140) * 0.42, MIN_TRAY_PIECE, 72), fit)));
      L.slotW = L.tps * (1 + 2 * prot * 0.92) + 4;
      // a wide tray column holds several lanes of pieces
      L.trayLanes = Math.max(1, Math.floor((thick - 16) / L.slotW));
      L.laneW = L.trayLanes > 1 ? Math.min(L.slotW, (thick - 16) / L.trayLanes) : 0;
      L.trayPad = m;
      L.regions = [];
      return L;
    }
    L.area = { ...C };
    L.tray = null;
    Object.assign(L, this._layoutCasual(L));
    return L;
  }

  /**
   * Non-expert layout. The board takes a step-dependent share of the width (portrait: 80% for 4–6 pieces,
   * 85% for 9–16, 75% for 24+; landscape: about 50–55%, height permitting) and loose pieces are spread over
   * all the free space around it. Loose pieces may rest smaller than board size (down to ~0.5) so they
   * barely overlap; they grow to board size when lifted.
   */
  _layoutCasual(L) {
    const { C, cols, rows } = L;
    const N = cols * rows;
    const fFloor = L.portrait ? (N <= 6 ? 0.80 : N <= 16 ? 0.85 : 0.75) : 0.5;
    const fMax = L.portrait ? 0.92 : 0.55;
    let choice = null, last = null;
    for (let i = 0; i <= 62; i++) {
      const f = fMax - i * 0.01;
      const cand = this._bestBoardPlacement((f * C.w) / cols, L);
      if (!cand) continue;
      last = cand;
      if (f >= fFloor - 1e-9 && cand.looseScale >= LOOSE_SCALE_GOAL) { choice = cand; break; }
      // (the estimate is conservative: the real scatter usually lets pieces grow past it)
      if (f <= fFloor + 1e-9 && cand.looseScale >= MIN_LOOSE_SCALE * 0.9) { choice = cand; break; }
    }
    return choice || last || this._bestBoardPlacement(Math.max(8, Math.min(C.w / cols, C.h / rows) * 0.5), L, true);
  }

  /** Board of cell size pw: try a couple of positions and keep the one leaving the most usable room. */
  _bestBoardPlacement(pw, L, force = false) {
    const { C, m, cols, rows, prot } = L;
    const bp = Math.round(clamp(pw * 0.08, 4, 10));
    const bw = cols * pw, bh = rows * pw, fw = bw + 2 * bp, fh = bh + 2 * bp;
    if (!force && (fw + 2 * m > C.w + 0.5 || fh + 2 * m > C.h + 0.5)) return null;
    const options = L.portrait
      ? [{ x: C.x + (C.w - fw) / 2, y: C.y + m }, { x: C.x + m, y: C.y + m }]                      // top: centered, left
      : [{ x: C.x + m + Math.max(0, C.w - fw - 2 * m) * 0.3, y: C.y + (C.h - fh) / 2 }, { x: C.x + m, y: C.y + (C.h - fh) / 2 }];
    let best = null;
    for (const o of options) {
      const regions = this._freeRegions({ x: o.x, y: o.y, w: fw, h: fh }, L);
      const q = this._estimateLooseSize(regions, cols * rows, pw, prot);
      const cand = { pw, bp, board: { x: o.x + bp, y: o.y + bp, w: bw, h: bh }, regions, looseScale: q / pw };
      if (!best || cand.looseScale > best.looseScale * 1.03) best = cand;
    }
    return best;
  }

  /** Free space around the board frame (minus margins): columns beside it, full-width bands above/below. */
  _freeRegions(frame, L) {
    const { C, m } = L;
    const x0 = C.x + m, y0 = C.y + m, x1 = C.x + C.w - m, y1 = C.y + C.h - m;
    const fl = frame.x - m, fr = frame.x + frame.w + m, ft = frame.y - m, fb = frame.y + frame.h + m;
    const top = Math.max(y0, ft), bot = Math.min(y1, fb);
    return [
      { x: x0, y: top, w: fl - x0, h: bot - top },     // left of the board
      { x: fr, y: top, w: x1 - fr, h: bot - top },     // right of the board
      { x: x0, y: y0, w: x1 - x0, h: ft - y0 },        // above
      { x: x0, y: fb, w: x1 - x0, h: y1 - fb },        // below
    ].filter((r) => r.w > 16 && r.h > 16);
  }

  _spacing(q) {
    const prot = this._L ? this._L.prot : 0;
    return { foot: q * (1 + 2 * prot * 0.6) + 2, gap: q * (1 + 2 * prot * 0.5) + 5, edge: q / 2 + prot * q * 0.8 };
  }

  /** Largest loose size (≤ pw) whose pieces would fit the free regions with hardly any overlap. */
  _estimateLooseSize(regions, N, pw, prot) {
    const cap = (q) => {
      const foot = q * (1 + 2 * prot * 0.6) + 2, gap = q * (1 + 2 * prot * 0.45) + 4;   // tabs interleave a bit
      let n = 0;
      for (const r of regions) {
        if (Math.min(r.w, r.h) < q * 0.95) continue;
        n += (r.w >= foot ? 1 + (r.w - foot) / gap : 1) * (r.h >= foot ? 1 + (r.h - foot) / gap : 1);
      }
      return n;
    };
    if (cap(pw) >= N * 1.05) return pw;
    let lo = pw * 0.2, hi = pw;
    for (let i = 0; i < 20; i++) { const mid = (lo + hi) / 2; if (cap(mid) >= N * 1.05) lo = mid; else hi = mid; }
    return lo;
  }

  /**
   * Scatter centers for n pieces of size q over the free regions: best-candidate seeding (blue noise) and a
   * few rounds of gentle repulsion, so pieces spread evenly without forming rows or columns.
   */
  _placeScatter(n, q, regions, rng) {
    const L = this._L;
    const { gap, edge } = this._spacing(q);
    let cr = regions.filter((r) => Math.min(r.w, r.h) >= q * 0.95).map((r) => {
      const ex = Math.min(edge, r.w / 2), ey = Math.min(edge, r.h / 2);
      return { x: r.x + ex, y: r.y + ey, w: r.w - 2 * ex, h: r.h - 2 * ey };
    });
    if (!cr.length) cr = [{ x: L.C.x + q / 2, y: L.C.y + L.C.h * 0.75, w: Math.max(0, L.C.w - q), h: Math.max(0, L.C.h * 0.25 - q / 2) }];
    const weights = cr.map((r) => Math.max(r.w, 4) * Math.max(r.h, 4));
    const total = weights.reduce((a, b) => a + b, 0);
    const sample = () => {
      let t = rng() * total, i = 0;
      while (i < cr.length - 1 && t > weights[i]) { t -= weights[i]; i++; }
      const r = cr[i];
      return { x: r.x + rng() * r.w, y: r.y + rng() * r.h };
    };
    const project = (p) => {
      let best = p, bd = Infinity;
      for (const r of cr) {
        const x = clamp(p.x, r.x, r.x + r.w), y = clamp(p.y, r.y, r.y + r.h);
        const d = (x - p.x) ** 2 + (y - p.y) ** 2;
        if (d < bd) { bd = d; best = { x, y }; if (d === 0) break; }
      }
      return best;
    };
    const pts = [];
    for (let i = 0; i < n; i++) {
      let best = null, bs = -1;
      for (let k = 0; k < 24; k++) {
        const c = sample();
        let dmin = Infinity;
        for (const p of pts) dmin = Math.min(dmin, Math.hypot(p.x - c.x, p.y - c.y));
        if (dmin > bs) { bs = dmin; best = c; }
      }
      pts.push(best);
    }
    for (let it = 0; it < 70; it++) {
      let moved = 0;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = pts[i], b = pts[j];
          let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d >= gap) continue;
          if (d < 0.01) { const t = rng() * 6.283; dx = Math.cos(t); dy = Math.sin(t); d = 1; }
          const push = (gap - d) * 0.25;
          a.x -= (dx / d) * push; a.y -= (dy / d) * push;
          b.x += (dx / d) * push; b.y += (dy / d) * push;
          moved++;
        }
      }
      for (let i = 0; i < n; i++) pts[i] = project(pts[i]);
      if (!moved) break;
    }
    // a final nudge so pieces squeezed into a thin band don't line up like a ruler
    const j = Math.min(5, q * 0.07);
    return pts.map((p) => {
      const t = { x: p.x + (rng() * 2 - 1) * j, y: p.y + (rng() * 2 - 1) * j };
      const r = cr.find((c) => p.x >= c.x - 0.01 && p.x <= c.x + c.w + 0.01 && p.y >= c.y - 0.01 && p.y <= c.y + c.h + 0.01) || cr[0];
      return { x: clamp(t.x, r.x - j, r.x + r.w + j), y: clamp(t.y, r.y - j, r.y + r.h + j) };
    });
  }

  /**
   * Lay `list` (resting loose pieces) out over the free space at the current rest scale; if pieces would
   * overlap too much, shrink their rest size a little and try again. With `prev` (piece → old position),
   * pieces keep their relative arrangement.
   */
  _scatterPieces(list, rng, prev = null) {
    const L = this._L;
    if (!list.length) return;
    const place = (scale) => {
      L.looseScale = scale;
      const pts = this._placeScatter(list.length, L.pw * scale, L.regions, rng);
      if (prev) {
        const norm = (arr) => {
          let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
          for (const q of arr) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
          return arr.map((q) => ({ u: x1 > x0 ? (q.x - x0) / (x1 - x0) : 0.5, v: y1 > y0 ? (q.y - y0) / (y1 - y0) : 0.5 }));
        };
        const np = norm(list.map((p) => prev.get(p))), ns = norm(pts);
        const free = new Set(list.map((_, i) => i));
        const sIdx = pts.map((_, i) => i).sort((a, b) => (ns[a].v - ns[b].v) || (ns[a].u - ns[b].u));
        for (const si of sIdx) {
          let bi = -1, bd = Infinity;
          for (const pi of free) { const d = (ns[si].u - np[pi].u) ** 2 + (ns[si].v - np[pi].v) ** 2; if (d < bd) { bd = d; bi = pi; } }
          free.delete(bi);
          list[bi].x = pts[si].x; list[bi].y = pts[si].y;
        }
      } else {
        list.forEach((p, i) => { p.x = pts[i].x; p.y = pts[i].y; });
      }
      this._stackOrder(rng, 0.75);
      const m = this._scatterMetrics(list);
      // square pieces (the youngest players) stay almost overlap-free
      const sq = this.step.shape === 'square';
      const ok = m.maxCover <= (sq ? 0.14 : SCATTER_MAX_COVER) && m.avgOverlap <= (sq ? 0.08 : SCATTER_AVG_OVERLAP);
      const roomy = m.maxCover <= SCATTER_GROW_COVER && m.avgOverlap <= SCATTER_GROW_OVERLAP;
      return { ok, roomy, score: m.maxCover + m.avgOverlap, scale, pos: list.map((p) => [p.x, p.y]), order: this._order.slice() };
    };
    const apply = (r) => { L.looseScale = r.scale; list.forEach((p, i) => { p.x = r.pos[i][0]; p.y = r.pos[i][1]; }); this._order = r.order; };
    // shrink until the pile is loose enough, then grow back while it still is (biggest pieces that fit)
    let scale = Math.min(1, L.looseScale), good = null, best = null;
    for (let attempt = 0; attempt < 10 && !good; attempt++) {
      const r = place(scale);
      if (r.ok) good = r;
      else if (!best || r.score < best.score) best = r;
      if (scale <= MIN_LOOSE_SCALE * 0.8) break;
      if (!good) scale *= 0.94;
    }
    if (!good) { apply(best); return; }
    // grow only while the pile stays airy (a scattered look, not a packed mosaic)
    for (let grow = 0; grow < 8 && good.scale < 1 && good.roomy; grow++) {
      const r = place(Math.min(1, good.scale * 1.06));
      if (!r.ok || !r.roomy) break;
      good = r;
    }
    apply(good);
  }

  /** Overlap of the scattered pieces (cover model, current stacking): worst covered share, mean pair overlap. */
  _scatterMetrics(list) {
    const set = new Set(list);
    const items = this._coverModel(this._order.filter((p) => set.has(p)));
    const z = new Map(items.map((it, i) => [it, i]));
    let maxCover = 0;
    const pairs = new Map();
    for (const a of items) {
      const n = a.pts.length || 1;
      let covered = 0;
      a.pts.forEach((_, k) => { if (a.nb.some((nb) => z.get(nb.b) > z.get(a) && nb.mask[k])) covered++; });
      maxCover = Math.max(maxCover, covered / n);
      for (const nb of a.nb) {
        const key = a.p.id < nb.b.p.id ? `${a.p.id}:${nb.b.p.id}` : `${nb.b.p.id}:${a.p.id}`;
        const f = nb.mask.filter(Boolean).length / n;
        pairs.set(key, (pairs.get(key) || 0) + f / 2);
      }
    }
    let sum = 0;
    for (const v of pairs.values()) sum += v;
    return { maxCover, avgOverlap: pairs.size ? sum / pairs.size : 0 };
  }

  /** Knob boxes (units of the piece size, relative to its center) for its tabs (sign +1) or blanks (-1). */
  _knobBoxes(p, sign) {
    const S = G.SHAPES[this.step.shape] || G.SHAPES.jigsaw;
    const r = [];
    if (!S.tabs) return r;
    const depth = S.protrusion, half = S.radius * 1.05;
    for (const [k, dx, dy] of [['top', 0, -1], ['right', 1, 0], ['bottom', 0, 1], ['left', -1, 0]]) {
      if (p.sides[k] !== sign) continue;
      const a = sign > 0 ? 0.5 : 0.5 - depth, b = sign > 0 ? 0.5 + depth : 0.5;
      if (dx) r.push(dx > 0 ? [a, -half, b, half] : [-b, -half, -a, half]);
      else r.push(dy > 0 ? [-half, a, half, b] : [-half, -b, half, -a]);
    }
    return r;
  }

  /**
   * Coverage model for a set of resting loose pieces: each piece is its body square plus a box per tab
   * (minus a box per blank), sampled on a 7×7 grid. For every overlapping pair (a below b) it records which
   * of a's samples b would cover. Cheap arithmetic only (no canvas).
   */
  _coverModel(list) {
    const K = 7;
    const S = G.SHAPES[this.step.shape] || G.SHAPES.jigsaw;
    const reach = 0.5 + (S.tabs ? S.protrusion : 0);
    const items = list.map((p) => {
      const d = this._displayOf(p);
      return { p, x: d.x, y: d.y, s: d.size, tabs: this._knobBoxes(p, 1), blanks: this._knobBoxes(p, -1), pts: [], nb: [] };
    });
    const inBoxes = (it, x, y, bxs) => {
      const u = (x - it.x) / it.s, v = (y - it.y) / it.s;
      for (const [x0, y0, x1, y1] of bxs) if (u >= x0 && u <= x1 && v >= y0 && v <= y1) return true;
      return false;
    };
    const covers = (it, x, y) => {
      const u = (x - it.x) / it.s, v = (y - it.y) / it.s;
      if (Math.abs(u) <= 0.5 && Math.abs(v) <= 0.5) return !inBoxes(it, x, y, it.blanks);
      return inBoxes(it, x, y, it.tabs);
    };
    for (const a of items) {
      for (let u = 0; u < K; u++) for (let v = 0; v < K; v++) {
        const x = a.x + ((u + 0.5) / K - 0.5) * a.s, y = a.y + ((v + 0.5) / K - 0.5) * a.s;
        if (!inBoxes(a, x, y, a.blanks)) a.pts.push([x, y]);
      }
    }
    for (const a of items) {
      for (const b of items) {
        if (a === b) continue;
        const d = (a.s + b.s) * reach;
        if (Math.abs(a.x - b.x) >= d || Math.abs(a.y - b.y) >= d) continue;
        const mask = a.pts.map(([x, y]) => covers(b, x, y));
        if (mask.some(Boolean)) a.nb.push({ b, mask });
      }
    }
    return items;
  }

  /** Visible share of each piece for a given stacking order (bottom → top). Map piece → share. */
  _estimateVisibility(list) {
    const items = this._coverModel(list);
    const z = new Map(items.map((it, i) => [it, i]));
    const out = new Map();
    for (const a of items) {
      const za = z.get(a);
      let seen = 0;
      a.pts.forEach((_, k) => { if (!a.nb.some((n) => z.get(n.b) > za && n.mask[k])) seen++; });
      out.set(a.p, a.pts.length ? seen / a.pts.length : 1);
    }
    return out;
  }

  /**
   * Stack the pile bottom-up: each layer takes a piece that stays visible enough under everything still
   * above it (randomly among the good candidates, so the layering looks natural). Returns min share.
   */
  _stackOrder(rng, goal) {
    const items = this._coverModel(this._order);
    // cov[k] = how many pieces still above would cover sample k
    for (const a of items) a.cov = a.pts.map((_, k) => a.nb.reduce((c, n) => c + (n.mask[k] ? 1 : 0), 0));
    const byB = new Map(items.map((it) => [it, []]));
    for (const a of items) for (const n of a.nb) byB.get(n.b).push({ a, mask: n.mask });
    const vis = (a) => (a.pts.length ? a.cov.filter((c) => c === 0).length / a.pts.length : 1);
    const left = new Set(items), order = [];
    let worst = 1;
    while (left.size) {
      const cand = [...left].map((a) => [a, vis(a)]);
      const good = cand.filter(([, v]) => v >= goal);
      let pick;
      if (good.length) pick = good[Math.floor(rng() * good.length)];
      else pick = cand.reduce((m, c) => (c[1] > m[1] ? c : m));
      const [a, v] = pick;
      worst = Math.min(worst, v);
      order.push(a.p);
      left.delete(a);
      for (const { a: under, mask } of byB.get(a)) if (left.has(under)) mask.forEach((m, k) => { if (m) under.cov[k]--; });
    }
    this._order = order;
    return worst;
  }

  _initialPlacement() {
    const L = this._L;
    const rng = G.mulberry32(G.mixSeed(this.seed, 0x5ca7));
    const order = G.shuffle(this._pieces.slice(), rng);
    if (L.expert) {
      this._tray = order;
      this._trayScroll = 0;
      order.forEach((p, i) => { p.loc = 'tray'; p.trayX = this._slotX(i); p.trayDY = this._slotCross(i); p.traySize = L.tps; });
      return;
    }
    order.forEach((p) => { p.loc = 'board'; });
    this._order = order.slice();
    this._scatterPieces(order, rng);   // spread over the free space, natural (random) layering
  }

  // ----- sprites & static assets

  _spriteRes(L) {
    const dpr = this._dpr;
    if (!L.expert) return Math.max(8, Math.ceil(L.pw * dpr * LIFT));
    const k = 1 + 2 * this._pad + 0.08;
    const cap = Math.sqrt(SPRITE_BUDGET / Math.max(1, this._pieces.length)) / k;
    const trayNeed = L.tps * dpr * LIFT;
    const want = Math.max(L.pw * dpr * 2.5, trayNeed);
    return Math.max(8, Math.ceil(Math.max(Math.min(want, cap), trayNeed)));
  }

  _renderAssets(force) {
    const L = this._L;
    const res = this._spriteRes(L);
    if (force || !this._res || Math.abs(res - this._res) / this._res > 0.15) {
      this._res = res;
      const t0 = now();
      for (const p of this._pieces) { this._freeSprite(p); p.sprite = this._renderSprite(p, res); }
      this._spriteMs = now() - t0;
    }
    this._renderBoardBg();
    this._renderBoardImg();
    this._buildOutline();
  }

  _renderSprite(p, res) {
    const pad = this._pad;
    const bleed = Math.ceil(2 + res * 0.02);
    const size = Math.ceil(res * (1 + 2 * pad) + 2 * bleed);
    const o = bleed + pad * res;   // cell origin inside the sprite
    const cv = makeCanvas(size, size);
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const path = G.tracePath(new Path2D(), p.cmds, res, o, o);
    const { cols, rows } = this._grid;
    const crop = this._crop;
    const cellW = crop.sw / cols, cellH = crop.sh / rows;

    ctx.save();
    ctx.clip(path);
    // picture: only the padded cell region, clamped inside the crop
    const u0 = Math.max(0, p.col - pad - 0.02), u1 = Math.min(cols, p.col + 1 + pad + 0.02);
    const v0 = Math.max(0, p.row - pad - 0.02), v1 = Math.min(rows, p.row + 1 + pad + 0.02);
    ctx.fillStyle = '#ddd';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(this.image,
      crop.sx + u0 * cellW, crop.sy + v0 * cellH, (u1 - u0) * cellW, (v1 - v0) * cellH,
      o + (u0 - p.col) * res, o + (v0 - p.row) * res, (u1 - u0) * res, (v1 - v0) * res);
    // bevel: soft inner light top-left, soft inner shade bottom-right
    const hole = new Path2D();
    hole.rect(-size, -size, size * 3, size * 3);
    G.tracePath(hole, p.cmds, res, o, o);
    const d = Math.max(1, res * 0.02);
    ctx.fillStyle = '#000';
    ctx.shadowBlur = Math.max(1, res * 0.035);
    ctx.shadowColor = 'rgba(255,255,255,0.75)';
    ctx.shadowOffsetX = d; ctx.shadowOffsetY = d;
    ctx.fill(hole, 'evenodd');
    ctx.shadowColor = 'rgba(40,20,0,0.42)';
    ctx.shadowOffsetX = -d; ctx.shadowOffsetY = -d;
    ctx.fill(hole, 'evenodd');
    ctx.restore();
    // crisp thin outline
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(1, res * 0.011);
    ctx.strokeStyle = 'rgba(60,40,25,0.55)';
    ctx.stroke(path);

    // low-res soft shadow silhouette (drawn under resting loose pieces; cheap to blit)
    const q = 0.25, sp = 4;
    const sw = Math.ceil(size * q) + sp * 2;
    const sh = makeCanvas(sw, sw);
    const sctx = sh.getContext('2d');
    const spath = G.tracePath(new Path2D(), p.cmds, res * q, o * q + sp, o * q + sp);
    sctx.shadowColor = 'rgba(0,0,0,1)';
    sctx.shadowBlur = Math.max(1.5, res * q * 0.05);
    sctx.shadowOffsetX = sw * 2;
    sctx.translate(-sw * 2, 0);
    sctx.fillStyle = '#000';
    sctx.fill(spath);
    return { cv, sh, res, o, size, shPad: sp / q, shSize: sw / q };
  }

  _freeSprite(p) {
    if (p.sprite) { freeCanvas(p.sprite.cv); freeCanvas(p.sprite.sh); p.sprite = null; }
  }

  _freePieces() {
    for (const p of this._pieces) this._freeSprite(p);
  }

  _boardRadius() {
    const L = this._L;
    return G.CORNER_RADIUS * L.pw + L.bp;
  }

  _renderBoardBg() {
    const L = this._L;
    const s = this._boardBgScale();
    const pad = 10;
    const w = L.board.w + 2 * L.bp, h = L.board.h + 2 * L.bp;
    freeCanvas(this._boardBg);
    const cv = makeCanvas((w + 2 * pad) * s, (h + 2 * pad) * s);
    const ctx = cv.getContext('2d');
    ctx.scale(s, s);
    ctx.translate(pad, pad);
    const r = this._boardRadius();
    const rr = new Path2D();
    roundRectPath(rr, 0, 0, w, h, r);
    // light lip under the well
    ctx.save();
    ctx.translate(0, 1.5);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fill(rr);
    ctx.restore();
    // the well
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(176,128,64,0.24)');
    g.addColorStop(1, 'rgba(176,128,64,0.15)');
    ctx.fillStyle = g;
    ctx.fill(rr);
    // inner shadow
    ctx.save();
    ctx.clip(rr);
    const hole = new Path2D();
    hole.rect(-w, -h, w * 3, h * 3);
    roundRectPath(hole, 0, 0, w, h, r);
    ctx.shadowColor = 'rgba(90,55,20,0.38)';
    ctx.shadowBlur = 9 * s;
    ctx.shadowOffsetY = 2.5 * s;
    ctx.fillStyle = '#000';
    ctx.fill(hole, 'evenodd');
    ctx.restore();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(120,80,35,0.22)';
    ctx.stroke(rr);
    this._boardBg = cv;
    this._boardBgPad = pad;
  }

  _boardBgScale() {
    return this._dpr * (this._L.expert ? 1.25 : 1);   // a soft panel: slight upscaling when zoomed is fine
  }

  _renderBoardImg() {
    const L = this._L;
    // sharper than the screen in expert steps (zoom), capped for memory
    const s = Math.min(this._dpr * (L.expert ? 2 : 1), MAX_PICTURE_PX / Math.max(L.board.w, L.board.h));
    freeCanvas(this._boardImg);
    const cv = makeCanvas(L.board.w * s, L.board.h * s);
    const ctx = cv.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const c = this._crop;
    ctx.drawImage(this.image, c.sx, c.sy, c.sw, c.sh, 0, 0, cv.width, cv.height);
    this._boardImg = cv;
  }

  _buildOutline() {
    this._outlinePath = null;
    if (!this.step.outline) return;
    const L = this._L;
    const path = new Path2D();
    for (const segs of G.internalEdgePaths(this._edges)) G.traceSegs(path, segs, L.pw, L.board.x, L.board.y);
    this._outlinePath = path;
  }

  // ===================================================================== coordinates

  _w2s(wx, wy) {
    const v = this._view, a = this._L.area;
    return { x: a.x + (wx - a.x) * v.z + v.tx, y: a.y + (wy - a.y) * v.z + v.ty };
  }

  _s2w(sx, sy) {
    const v = this._view, a = this._L.area;
    return { x: a.x + (sx - a.x - v.tx) / v.z, y: a.y + (sy - a.y - v.ty) / v.z };
  }

  _applyView(ctx) {
    const v = this._view, a = this._L.area;
    ctx.transform(v.z, 0, 0, v.z, a.x * (1 - v.z) + v.tx, a.y * (1 - v.z) + v.ty);
  }

  _targetWorld(p) {
    const L = this._L;
    return { x: L.board.x + (p.col + 0.5) * L.pw, y: L.board.y + (p.row + 0.5) * L.pw };
  }

  _targetScreen(p) {
    const t = this._targetWorld(p);
    const s = this._w2s(t.x, t.y);
    return { x: s.x, y: s.y, size: this._L.pw * this._view.z };
  }

  _boardScreen() {
    const L = this._L;
    const a = this._w2s(L.board.x, L.board.y);
    return { x: a.x, y: a.y, w: L.board.w * this._view.z, h: L.board.h * this._view.z };
  }

  _inTray(x, y) {
    const t = this._L.tray;
    return !!t && x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h + 1;
  }

  /** Tray length along its scroll axis. */
  _trayLen() {
    const t = this._L.tray;
    return this._L.trayAxis === 'x' ? t.w : t.h;
  }

  /** Point → [along, across] tray coordinates (along: from the tray start, across: from its middle line). */
  _trayUV(x, y) {
    const t = this._L.tray;
    return this._L.trayAxis === 'x' ? [x - t.x, y - (t.y + t.h / 2)] : [y - t.y, x - (t.x + t.w / 2)];
  }

  _trayContent(n = this._tray.length) {
    const L = this._L;
    return 2 * L.trayPad + Math.ceil(n / L.trayLanes) * L.slotW;
  }

  /** Slot center (along the tray, content coordinates) of tray index i (`n` = pieces in the tray). */
  _slotX(i, n = this._tray.length) {
    const L = this._L;
    const len = this._trayLen();
    const content = this._trayContent(n);
    const base = content < len ? (len - content) / 2 : 0;
    return base + L.trayPad + L.slotW * (Math.floor(i / L.trayLanes) + 0.5);
  }

  /** Cross-axis offset (lane) of tray index i. */
  _slotCross(i) {
    const L = this._L;
    return L.trayLanes > 1 ? ((i % L.trayLanes) - (L.trayLanes - 1) / 2) * L.laneW : 0;
  }

  _maxScroll() {
    if (!this._L.tray) return 0;
    return Math.max(0, this._trayContent() - this._trayLen());
  }

  _trayScreen(p) {
    const t = this._L.tray;
    const u = p.trayX - this._trayScroll;
    return this._L.trayAxis === 'x'
      ? { x: t.x + u, y: t.y + t.h / 2 + p.trayDY, size: p.traySize }
      : { x: t.x + t.w / 2 + p.trayDY, y: t.y + u, size: p.traySize };
  }

  _trayVisible(p) {
    const u = p.trayX - this._trayScroll;
    return u > 0 && u < this._trayLen();
  }

  _displayOf(p) {
    if (this._drag && this._drag.p === p) { const d = this._drag; return { x: d.x, y: d.y, size: d.size * d.scale }; }
    if (p.anim && p.anim.cur) return p.anim.cur;
    if (p.placed) return this._targetScreen(p);
    if (p.loc === 'tray') return this._trayScreen(p);
    const s = this._w2s(p.x, p.y);
    return { x: s.x, y: s.y, size: this._restSize(p) };
  }

  /**
   * Screen size of a resting loose piece: board size on (or near) the board; in a crowded scatter area
   * it may rest smaller (L.looseScale) and grows to board size when lifted.
   */
  _restSize(p) {
    const L = this._L;
    if (L.expert || L.looseScale >= 0.999) return L.pw * this._view.z;
    return this._overBoard(p) ? L.pw : L.pw * L.looseScale;
  }

  /** Is a loose piece's center on (or right next to) the board? */
  _overBoard(p) {
    const b = this._L.board, m = this._L.pw * 0.25;
    return p.x > b.x - m && p.x < b.x + b.w + m && p.y > b.y - m && p.y < b.y + b.h + m;
  }

  /** Clamp a loose piece center (world) so its body stays fully inside the layout area. */
  _clampLooseWorld(wx, wy, size = this._L.pw) {
    const L = this._L, a = L.area, h = Math.min(size / 2 + 4, a.w / 2, a.h / 2);
    return { x: clamp(wx, a.x + h, a.x + a.w - h), y: clamp(wy, a.y + h, a.y + a.h - h) };
  }

  _pieceAt(col, row) {
    const { cols, rows } = this._grid;
    if (col < 0 || row < 0 || col >= cols || row >= rows) return null;
    return this._pieces[row * cols + col];
  }

  // ===================================================================== hit testing

  _hit(p, x, y, cx, cy, size, slop) {
    const ext = size * (0.5 + this._pad) + slop;
    if (Math.abs(x - cx) > ext || Math.abs(y - cy) > ext) return 0;
    const ctx = this._hitCtx;
    ctx.setTransform(size, 0, 0, size, cx - size / 2, cy - size / 2);
    if (ctx.isPointInPath(p.path, x, y)) return 2;
    if (slop > 0) {
      ctx.lineWidth = (2 * slop) / size;
      if (ctx.isPointInStroke(p.path, x, y)) return 1;
    }
    return 0;
  }

  /** Topmost loose (board-area) piece under a point: real shape first, then the enlarged halo. */
  _pickLooseAt(x, y) {
    if (this._L.expert && !this._inArea(x, y)) return null;
    let halo = null;
    for (let i = this._order.length - 1; i >= 0; i--) {
      const p = this._order[i];
      if (p.placed) continue;
      const d = this._displayOf(p);
      const h = this._hit(p, x, y, d.x, d.y, d.size, HIT_SLOP);
      if (h === 2) return p;
      if (h === 1 && !halo) halo = p;
    }
    return halo;
  }

  _pickTrayAt(x, y) {
    const L = this._L;
    let halo = null, near = null, nearD = Infinity;
    const [u, v] = this._trayUV(x, y);
    for (let i = this._tray.length - 1; i >= 0; i--) {
      const p = this._tray[i];
      const pu = p.trayX - this._trayScroll;
      if (pu < -L.slotW || pu > this._trayLen() + L.slotW) continue;
      const d = this._trayScreen(p);
      const h = this._hit(p, x, y, d.x, d.y, d.size, HIT_SLOP);
      if (h === 2) return p;
      if (h === 1 && !halo) halo = p;
      const du = Math.abs(u - pu);
      if (du < L.slotW / 2 && Math.abs(v - p.trayDY) < d.size * 0.85 && du < nearD) { nearD = du; near = p; }
    }
    return halo || near;
  }

  _inArea(x, y) {
    const a = this._L.area;
    return x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h;
  }

  // ===================================================================== input

  _bindInput() {
    this._abort = new AbortController();
    const o = { signal: this._abort.signal };
    const cv = this._cv;
    cv.addEventListener('pointerdown', (e) => this._onDown(e), o);
    cv.addEventListener('pointermove', (e) => this._onMove(e), o);
    cv.addEventListener('pointerup', (e) => this._onUp(e, false), o);
    cv.addEventListener('pointercancel', (e) => this._onUp(e, true), o);
    cv.addEventListener('lostpointercapture', (e) => { if (this._pointers.has(e.pointerId)) this._onUp(e, true); }, o);
    cv.addEventListener('wheel', (e) => this._onWheel(e), { signal: this._abort.signal, passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault(), o);
    // iOS Safari page-zoom gestures
    this._root.addEventListener('gesturestart', (e) => e.preventDefault(), o);
    this._root.addEventListener('gesturechange', (e) => e.preventDefault(), o);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this._scheduleResize());
      this._ro.observe(this.container);
    }
    window.addEventListener('resize', () => this._scheduleResize(), o);
    window.addEventListener('orientationchange', () => this._scheduleResize(), o);
  }

  _local(e) {
    const r = this._clientRect = this._cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  _onDown(e) {
    if (!this._built || this._destroyed) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const pt = this._local(e);
    this._pointers.set(e.pointerId, { x: pt.x, y: pt.y, type: e.pointerType });
    try { this._cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (this._complete) return;
    if (this._drag) return;                       // one piece at a time; extra fingers are ignored
    const L = this._L;
    const g = this._gesture;
    if (L.expert) {
      if (g && g.kind === 'board' && this._pointers.has(g.id)) { this._startPinch(g.id, e.pointerId); return; }
      if (g) return;
    } else if (g) return;

    this._momentum = 0;
    this._scrollAnim = null;
    if (L.expert && this._inTray(pt.x, pt.y)) {
      const p = this._pickTrayAt(pt.x, pt.y);
      this._gesture = p
        ? { kind: 'trayPending', id: e.pointerId, p, x0: pt.x, y0: pt.y, type: e.pointerType }
        : { kind: 'tray', id: e.pointerId, lastU: this._trayUV(pt.x, pt.y)[0], lastT: e.timeStamp || now(), vel: 0 };
      return;
    }
    const p = this._pickLooseAt(pt.x, pt.y);
    if (p) { this._startDrag(p, e.pointerId, e.pointerType, pt, false); return; }
    if (L.expert && this._inArea(pt.x, pt.y)) {
      this._gesture = { kind: 'board', id: e.pointerId, lastX: pt.x, lastY: pt.y, x0: pt.x, y0: pt.y, t0: now(), moved: false };
    }
  }

  _onMove(e) {
    const ptr = this._pointers.get(e.pointerId);
    if (!ptr || this._destroyed) return;
    const pt = this._local(e);
    ptr.x = pt.x; ptr.y = pt.y;
    const d = this._drag;
    if (d && d.id === e.pointerId) {
      d.px = clamp(pt.x, 0, this._W);
      d.py = clamp(pt.y, 0, this._H);
      this._invalidate();
      return;
    }
    const g = this._gesture;
    if (!g) return;
    if (g.kind === 'pinch') { this._updatePinch(); return; }
    if (g.id !== e.pointerId) return;
    if (g.kind === 'trayPending') {
      const dx = pt.x - g.x0, dy = pt.y - g.y0;
      if (Math.hypot(dx, dy) < 8) return;
      const [da, dc] = this._L.trayAxis === 'x' ? [dx, dy] : [dy, dx];
      if (Math.abs(da) > Math.abs(dc) * 1.3) {   // swipe along the tray scrolls it; anything else lifts the piece
        this._gesture = { kind: 'tray', id: g.id, lastU: this._trayUV(g.x0, g.y0)[0], lastT: e.timeStamp || now(), vel: 0 };
        this._onMove(e);
      } else {
        this._gesture = null;
        this._startDrag(g.p, g.id, g.type, { x: g.x0, y: g.y0 }, true);
        this._drag.px = pt.x; this._drag.py = pt.y;
        this._invalidate();
      }
      return;
    }
    if (g.kind === 'tray') {
      const t = e.timeStamp || now();
      const u = this._trayUV(pt.x, pt.y)[0];
      const du = u - g.lastU;
      const dt = Math.max(1, t - g.lastT);
      g.vel = g.vel * 0.6 + (du / dt) * 0.4;
      g.lastU = u; g.lastT = t;
      this._trayScroll = clamp(this._trayScroll - du, 0, this._maxScroll());
      this._dirtyScene = true;
      this._invalidate();
      return;
    }
    if (g.kind === 'board') {
      const dx = pt.x - g.lastX, dy = pt.y - g.lastY;
      g.lastX = pt.x; g.lastY = pt.y;
      if (Math.hypot(pt.x - g.x0, pt.y - g.y0) > 6) g.moved = true;
      if (this._view.z > 1.001) {
        this._setView(this._view.z, this._view.tx + dx, this._view.ty + dy);
      }
    }
  }

  _onUp(e, cancelled) {
    if (!this._pointers.has(e.pointerId)) return;
    const pt = e.clientX !== undefined ? this._local(e) : null;
    this._pointers.delete(e.pointerId);
    if (this._destroyed) return;
    const d = this._drag;
    if (d && d.id === e.pointerId) {
      if (pt && !cancelled) { d.px = clamp(pt.x, 0, this._W); d.py = clamp(pt.y, 0, this._H); this._updateDrag(now(), 0, true); }
      this._drop(cancelled);
      return;
    }
    const g = this._gesture;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (!g.ids.includes(e.pointerId)) return;
      const rest = g.ids.find((id) => id !== e.pointerId && this._pointers.has(id));
      if (rest !== undefined) {
        const p = this._pointers.get(rest);
        this._gesture = { kind: 'board', id: rest, lastX: p.x, lastY: p.y, x0: p.x, y0: p.y, t0: now(), moved: true };
      } else this._gesture = null;
      return;
    }
    if (g.id !== e.pointerId) return;
    this._gesture = null;
    if (g.kind === 'tray') {
      if (!cancelled && Math.abs(g.vel) > 0.25) { this._momentum = clamp(g.vel, -4, 4); this._invalidate(); }
    } else if (g.kind === 'board') {
      // double tap on the board zooms in / out (expert)
      if (!g.moved && !cancelled && now() - g.t0 < 300) {
        const t = now();
        if (this._lastTap && t - this._lastTap.t < 350 && Math.hypot(this._lastTap.x - g.x0, this._lastTap.y - g.y0) < 30) {
          this._lastTap = null;
          if (this._view.z > 1.4) this._animateView(1, 0, 0, 260);
          else {
            const w = this._s2w(g.x0, g.y0), z = 2.2, a = this._L.area;
            this._animateView(z, g.x0 - a.x - (w.x - a.x) * z, g.y0 - a.y - (w.y - a.y) * z, 260);
          }
        } else this._lastTap = { t, x: g.x0, y: g.y0 };
      }
    }
  }

  _onWheel(e) {
    if (!this._built || !this._L.expert || this._complete) return;
    e.preventDefault();
    const pt = this._local(e);
    if (this._inTray(pt.x, pt.y)) {
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      this._trayScroll = clamp(this._trayScroll + delta, 0, this._maxScroll());
      this._dirtyScene = true;
      this._invalidate();
      return;
    }
    if (this._drag) return;
    const v = this._view;
    const z = clamp(v.z * Math.exp(-e.deltaY * 0.0025), 1, MAX_ZOOM);
    const w = this._s2w(pt.x, pt.y), a = this._L.area;
    this._setView(z, pt.x - a.x - (w.x - a.x) * z, pt.y - a.y - (w.y - a.y) * z);
  }

  _startPinch(id1, id2) {
    const ids = [id1, id2];
    const [a, b] = ids.map((id) => this._pointers.get(id));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this._zoomAnim = null;
    this._gesture = { kind: 'pinch', ids, d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), z0: this._view.z, wMid: this._s2w(mid.x, mid.y) };
  }

  _updatePinch() {
    const g = this._gesture;
    const a = this._pointers.get(g.ids[0]), b = this._pointers.get(g.ids[1]);
    if (!a || !b) return;
    const dist = Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const z = clamp(g.z0 * (dist / g.d0), 1, MAX_ZOOM);
    const ar = this._L.area;
    this._setView(z, mid.x - ar.x - (g.wMid.x - ar.x) * z, mid.y - ar.y - (g.wMid.y - ar.y) * z);
  }

  _clampView(z, tx, ty) {
    const a = this._L.area;
    return { z, tx: clamp(tx, a.w * (1 - z), 0), ty: clamp(ty, a.h * (1 - z), 0) };
  }

  _setView(z, tx, ty) {
    this._view = this._clampView(z, tx, ty);
    this._dirtyBoard = this._dirtyScene = true;
    this._invalidate();
  }

  _animateView(z, tx, ty, dur) {
    const to = this._clampView(clamp(z, 1, MAX_ZOOM), tx, ty);
    this._zoomAnim = { from: { ...this._view }, to, t0: now(), dur };
    this._invalidate();
  }

  // ----- drag & drop

  _startDrag(p, pointerId, pointerType, pt, fromTray) {
    const disp = this._displayOf(p);
    if (p.anim) { this._anims.delete(p); p.anim = null; }
    if (fromTray) this._tray = this._tray.filter((x) => x !== p);
    else this._order = this._order.filter((x) => x !== p);
    this._drag = {
      p, id: pointerId, isTouch: pointerType !== 'mouse', fromTray,
      gx: (disp.x - pt.x) / disp.size, gy: (disp.y - pt.y) / disp.size,
      px: pt.x, py: pt.y, x: disp.x, y: disp.y, size: disp.size, scale: 1, lift: 0, t0: now(),
    };
    this._interacted = true;
    this._dirtyScene = true;
    this._invalidate();
    this._emit('onPickUp', p.id);
  }

  _updateDrag(t, dt, final = false) {
    const d = this._drag, L = this._L;
    let more = false;
    const over = L.expert && this._inTray(d.px, d.py);
    const targetSize = over ? L.tps : L.pw * this._view.z;
    if (Math.abs(d.size - targetSize) > 0.3) { d.size += (targetSize - d.size) * (1 - Math.exp(-dt / 60)); more = true; } else d.size = targetSize;
    const k = clamp((t - d.t0) / 110, 0, 1);
    d.scale = lerp(1, LIFT, easeOut(k));
    d.lift = (d.isTouch ? TOUCH_LIFT_PX : 0) * easeOut(k);
    if (k < 1) more = true;
    if (d.fromTray && !over && (Math.abs(d.gx) > 0.005 || Math.abs(d.gy) > 0.005)) {
      const f = Math.exp(-dt / 90);
      d.gx *= f; d.gy *= f;
      more = true;
    }
    const s = d.size * d.scale;
    d.x = d.px + d.gx * s;
    d.y = d.py + d.gy * s - d.lift;
    return more && !final;
  }

  _drop(cancelled) {
    const d = this._drag;
    this._drag = null;
    const p = d.p, L = this._L;
    const from = { x: d.x, y: d.y, size: d.size * d.scale };
    if (L.expert && this._inTray(d.px, d.py)) {
      // back into the tray, where the finger let go
      const [fu, fv] = this._trayUV(d.px, d.py);
      const cu = fu + this._trayScroll;
      const n = this._tray.length + 1;
      let idx = 0, best = Infinity;
      for (let i = 0; i < n; i++) {
        const dd = (this._slotX(i, n) - cu) ** 2 + (this._slotCross(i) - fv) ** 2;
        if (dd < best) { best = dd; idx = i; }
      }
      this._tray.splice(idx, 0, p);
      p.loc = 'tray';
      const [pu, pv] = this._trayUV(d.x, d.y);
      p.trayX = pu + this._trayScroll;
      p.trayDY = pv;
      p.traySize = from.size;
      this._dirtyScene = true;
      this._invalidate();
      this._emit('onDrop', p.id, { snapped: false });
      return;
    }
    const w = this._s2w(d.x, d.y);
    const tw = this._targetWorld(p);
    const snapped = !cancelled && Math.hypot(w.x - tw.x, w.y - tw.y) <= this.step.snap * L.pw;
    if (snapped) {
      p.placed = true;
      p.loc = 'board';
      this._placed++;
      const done = this._placed === this._pieces.length;
      this._animate(p, from, () => this._targetScreen(p), SNAP_MS, () => {
        this._dirtyBoard = this._dirtyScene = true;
        const ts = this._targetScreen(p);
        this._fx.push({ x: ts.x, y: ts.y, size: ts.size, t0: now() });
        this._emit('onSnap', p.id, { placed: this._placed, total: this._pieces.length });
        if (done) this._finish();
      });
      this._emit('onDrop', p.id, { snapped: true });
      return;
    }
    // settle where dropped (kept fully visible)
    let sx = d.x, sy = d.y;
    if (L.expert) {
      const a = L.area, h = Math.min(L.pw * this._view.z / 2 + 4, a.w / 2, a.h / 2);
      sx = clamp(sx, a.x + h, a.x + a.w - h);
      sy = clamp(sy, a.y + h, a.y + a.h - h);
    }
    const ww = this._s2w(sx, sy);
    p.loc = 'board';
    p.x = ww.x; p.y = ww.y;
    const c = this._clampLooseWorld(ww.x, ww.y, this._restSize(p));
    p.x = c.x; p.y = c.y;
    this._order.push(p);
    this._animate(p, from, () => { const s = this._w2s(p.x, p.y); return { x: s.x, y: s.y, size: this._restSize(p) }; }, SETTLE_MS, () => {
      this._dirtyScene = true;
    });
    this._emit('onDrop', p.id, { snapped: false });
  }

  _animate(p, from, toFn, dur, done) {
    p.anim = { from, to: toFn, t0: now(), dur, done, cur: { ...from } };
    this._anims.add(p);
    this._dirtyScene = true;
    this._invalidate();
  }

  _finish() {
    if (this._complete) return;
    this._complete = true;
    this._completeT0 = now();
    this._hintState = null;
    if (this._L.expert && this._view.z > 1.001) this._animateView(1, 0, 0, 400);
    this._invalidate();
    this._emit('onComplete');
  }

  /** End drags/animations immediately (used before re-layout and debug placement). */
  _finishTransients() {
    if (this._drag) {
      const d = this._drag;
      this._drag = null;
      const p = d.p;
      if (d.fromTray) { this._tray.unshift(p); p.loc = 'tray'; p.trayX = this._slotX(0); p.trayDY = this._slotCross(0); p.traySize = this._L.tps; }
      else {
        const w = this._s2w(d.x, d.y);
        p.loc = 'board'; p.x = w.x; p.y = w.y;
        const c = this._clampLooseWorld(w.x, w.y, this._restSize(p));
        p.x = c.x; p.y = c.y; this._order.push(p);
      }
    }
    this._gesture = null;
    for (const p of [...this._anims]) {
      const a = p.anim;
      this._anims.delete(p);
      p.anim = null;
      if (a && a.done) a.done();
    }
    this._zoomAnim = null;
    this._scrollAnim = null;
    this._momentum = 0;
  }

  _emit(name, ...args) {
    try { this._cb[name](...args); } catch (err) { console.error(`PuzzleEngine ${name} callback failed`, err); }
  }

  _scrollTrayTo(p) {
    const i = this._tray.indexOf(p);
    if (i < 0) return;
    const to = clamp(this._slotX(i) - this._trayLen() / 2, 0, this._maxScroll());
    this._momentum = 0;
    this._scrollAnim = { from: this._trayScroll, to, t0: now(), dur: 400 };
    this._invalidate();
  }

  // ===================================================================== resize

  _scheduleResize() {
    if (this._destroyed || this._resizeRaf) return;
    this._resizeRaf = requestAnimationFrame(() => { this._resizeRaf = 0; this._relayout(); });
  }

  _relayout(force = false) {
    if (this._destroyed || !this._started) return;
    const oldW = this._W, oldH = this._H, oldDpr = this._dpr;
    this._measure();
    if (this._W <= 0 || this._H <= 0) return;
    if (!this._built) { this._setup(); return; }
    if (!force && this._W === oldW && this._H === oldH && this._dpr === oldDpr) return;
    const st = this.step;
    const C = this._contentRect();
    const wantLandscape = C.w > C.h * 1.05 && st.cols !== st.rows;
    if (!this._interacted && this._placed === 0 && wantLandscape !== this._landscape) {
      this._setup();     // nothing touched yet: rebuild with the grid that suits the new orientation
      return;
    }
    this._finishTransients();
    const old = this._L;
    const L = this._computeLayout();
    this._L = L;
    this._view = { z: 1, tx: 0, ty: 0 };
    const ratio = L.pw / old.pw;
    const mapBoard = (p) => {
      p.x = L.board.x + (p.x - old.board.x) * ratio;
      p.y = L.board.y + (p.y - old.board.y) * ratio;
      const c = this._clampLooseWorld(p.x, p.y, this._restSize(p));
      p.x = c.x; p.y = c.y;
    };
    if (L.expert) {
      for (const p of this._order) mapBoard(p);
      this._tray.forEach((p, i) => { p.trayX = this._slotX(i); p.trayDY = this._slotCross(i); p.traySize = L.tps; });
      this._trayScroll = clamp(this._trayScroll, 0, this._maxScroll());
    } else {
      // pieces lying on/near the board keep their spot relative to the board; the rest are re-slotted
      // in the new scatter area, each going to the slot nearest its old relative position.
      const ob = old.board, near = old.pw * 0.5;
      const onBoard = [], scattered = [];
      for (const p of this._order) {
        if (p.x > ob.x - near && p.x < ob.x + ob.w + near && p.y > ob.y - near && p.y < ob.y + ob.h + near) onBoard.push(p);
        else scattered.push(p);
      }
      onBoard.forEach(mapBoard);
      if (scattered.length) {
        const prev = new Map(scattered.map((p) => [p, { x: p.x, y: p.y }]));
        this._scatterPieces(scattered, G.mulberry32(G.mixSeed(this.seed, this._W, this._H)), prev);
      }
    }
    this._renderAssets(false);
    this._dirtyBoard = this._dirtyScene = true;
    this._invalidate();
  }

  // ===================================================================== frame loop

  _invalidate() {
    if (!this._raf && !this._destroyed && this._built) this._raf = requestAnimationFrame(this._frame);
  }

  _frame(t) {
    this._raf = 0;
    if (this._destroyed || !this._built) return;
    const t0 = now();
    const more = this._update(t0);
    if (this._destroyed) return;
    this._render(t0);
    const ms = now() - t0;
    const s = this._stats;
    s.frames++; s.total += ms; s.max = Math.max(s.max, ms);
    if (this._drag) { s.dragFrames++; s.dragTotal += ms; s.dragMax = Math.max(s.dragMax, ms); }
    if (more) this._invalidate();
  }

  _update(t) {
    const dt = this._lastT ? clamp(t - this._lastT, 0, 64) : 16;
    this._lastT = t;
    let more = false;
    const L = this._L;

    if (this._zoomAnim) {
      const za = this._zoomAnim;
      const k = clamp((t - za.t0) / za.dur, 0, 1), e = easeOut(k);
      this._view = { z: lerp(za.from.z, za.to.z, e), tx: lerp(za.from.tx, za.to.tx, e), ty: lerp(za.from.ty, za.to.ty, e) };
      this._dirtyBoard = this._dirtyScene = true;
      if (k >= 1) this._zoomAnim = null; else more = true;
    }
    if (this._drag) more = this._updateDrag(t, dt) || more;

    for (const p of [...this._anims]) {
      const a = p.anim;
      if (!a) { this._anims.delete(p); continue; }
      const k = clamp((t - a.t0) / a.dur, 0, 1), e = easeOut(k);
      const to = a.to();
      a.cur = { x: lerp(a.from.x, to.x, e), y: lerp(a.from.y, to.y, e), size: lerp(a.from.size, to.size, e) };
      if (k >= 1) {
        this._anims.delete(p);
        p.anim = null;
        a.done();
        if (this._destroyed) return false;
      } else more = true;
    }

    if (L.expert) {
      const k = 1 - Math.exp(-dt / 70);
      let moving = false;
      this._tray.forEach((p, i) => {
        const tx = this._slotX(i), ty = this._slotCross(i);
        if (Math.abs(p.trayX - tx) > 0.25) { p.trayX += (tx - p.trayX) * k; moving = true; } else p.trayX = tx;
        if (Math.abs(p.trayDY - ty) > 0.25) { p.trayDY += (ty - p.trayDY) * k; moving = true; } else p.trayDY = ty;
        if (Math.abs(p.traySize - L.tps) > 0.25) { p.traySize += (L.tps - p.traySize) * k; moving = true; } else p.traySize = L.tps;
      });
      const max = this._maxScroll();
      if (this._scrollAnim) {
        const sa = this._scrollAnim;
        const kk = clamp((t - sa.t0) / sa.dur, 0, 1);
        this._trayScroll = clamp(lerp(sa.from, Math.min(sa.to, max), easeOut(kk)), 0, max);
        moving = true;
        if (kk >= 1) this._scrollAnim = null;
      } else if (this._momentum) {
        this._trayScroll -= this._momentum * dt;
        this._momentum *= Math.exp(-dt / 325);
        if (this._trayScroll <= 0 || this._trayScroll >= max || Math.abs(this._momentum) < 0.02) this._momentum = 0;
        this._trayScroll = clamp(this._trayScroll, 0, max);
        moving = true;
      } else if (this._trayScroll > max) { this._trayScroll = max; moving = true; }
      if (moving) { this._dirtyScene = true; more = true; }
    }

    const pk = this._peekState;
    if (pk.a !== pk.target) {
      const step = dt / PEEK_MS;
      pk.a = pk.target > pk.a ? Math.min(pk.target, pk.a + step) : Math.max(pk.target, pk.a - step);
      more = true;
    }
    if (this._hintState) {
      if (t - this._hintState.t0 > HINT_MS || this._hintState.p.placed) this._hintState = null;
      else more = true;
    }
    if (this._fx.length) {
      this._fx = this._fx.filter((f) => t - f.t0 < 520);
      more = true;
    }
    if (this._complete && t - this._completeT0 < COMPLETE_MS + 900) more = true;
    return more;
  }

  // ===================================================================== drawing

  _render(t) {
    const ctx = this._ctx, dpr = this._dpr;
    if (this._dirtyBoard) { this._renderBoardLayer(); this._dirtyBoard = false; this._dirtyScene = true; }
    if (this._dirtyScene) { this._renderSceneLayer(); this._dirtyScene = false; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this._cv.width, this._cv.height);
    ctx.drawImage(this._sceneLayer, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const L = this._L;

    // completion: the seams melt away, then a shine sweeps across
    if (this._complete) this._drawComplete(ctx, t);

    // peek at the box
    const pa = this._peekState.a;
    if (pa > 0) {
      const b = this._boardScreen();
      ctx.save();
      if (L.expert) { ctx.beginPath(); ctx.rect(L.area.x, L.area.y, L.area.w, L.area.h); ctx.clip(); }
      ctx.globalAlpha = easeOut(pa);
      ctx.shadowColor = 'rgba(40,25,60,0.35)';
      ctx.shadowBlur = 14 * dpr;
      ctx.shadowOffsetY = 4 * dpr;
      ctx.beginPath();
      roundRectPath(ctx, b.x, b.y, b.w, b.h, G.CORNER_RADIUS * L.pw * this._view.z);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.clip();
      ctx.drawImage(this._boardImg, b.x, b.y, b.w, b.h);
      ctx.restore();
    }

    // hint glow
    const hs = this._hintState;
    if (hs) this._drawHint(ctx, hs, t);

    // pieces in flight (snapping / settling), then the dragged piece on top
    for (const p of this._anims) {
      if (p.anim && p.anim.cur) { const c = p.anim.cur; this._drawPiece(ctx, p, c.x, c.y, c.size, p.placed ? 0 : 1); }
    }
    if (this._drag) {
      const d = this._drag;
      this._drawPiece(ctx, d.p, d.x, d.y, d.size * d.scale, 2);
    }
    if (this._fx.length) this._drawFx(ctx, t);
  }

  _renderBoardLayer() {
    const c = this._boardLayer.getContext('2d'), dpr = this._dpr, L = this._L;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this._boardLayer.width, this._boardLayer.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.save();
    if (L.expert) { c.beginPath(); c.rect(L.area.x, L.area.y, L.area.w, L.area.h); c.clip(); }
    this._applyView(c);
    const b = L.board, bp = L.bp;
    const s = this._boardBgScale();
    const pad = this._boardBgPad;
    c.drawImage(this._boardBg, b.x - bp - pad, b.y - bp - pad, this._boardBg.width / s, this._boardBg.height / s);
    if (this.step.ghost > 0) {
      c.save();
      c.globalAlpha = this.step.ghost;
      c.beginPath();
      roundRectPath(c, b.x, b.y, b.w, b.h, G.CORNER_RADIUS * L.pw);
      c.clip();
      c.drawImage(this._boardImg, b.x, b.y, b.w, b.h);
      c.restore();
    }
    if (this._outlinePath) {
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.75)';
      c.lineWidth = 2.6;
      c.stroke(this._outlinePath);
      c.strokeStyle = 'rgba(120,80,35,0.28)';
      c.lineWidth = 1;
      c.stroke(this._outlinePath);
      c.restore();
    }
    // placed pieces (cull to the visible world rect when zoomed)
    const v0 = this._s2w(L.area.x, L.area.y), v1 = this._s2w(L.area.x + L.area.w, L.area.y + L.area.h);
    const m = L.pw;
    for (const p of this._pieces) {
      if (!p.placed || p.anim) continue;
      const t = this._targetWorld(p);
      if (t.x < v0.x - m || t.x > v1.x + m || t.y < v0.y - m || t.y > v1.y + m) continue;
      this._blitSprite(c, p, t.x, t.y, L.pw);
    }
    c.restore();
  }

  _renderSceneLayer() {
    const c = this._sceneLayer.getContext('2d'), dpr = this._dpr, L = this._L;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.clearRect(0, 0, this._sceneLayer.width, this._sceneLayer.height);
    c.drawImage(this._boardLayer, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.save();
    if (L.expert) { c.beginPath(); c.rect(L.area.x, L.area.y, L.area.w, L.area.h); c.clip(); }
    for (const p of this._order) {
      if (p.anim || (this._drag && this._drag.p === p)) continue;
      const s = this._w2s(p.x, p.y), size = this._restSize(p);
      if (s.x < -size || s.y < -size || s.x > this._W + size || s.y > this._H + size) continue;
      this._drawPiece(c, p, s.x, s.y, size, 1);
    }
    c.restore();
    if (L.expert) this._drawTray(c);
  }

  _drawTray(c) {
    const L = this._L, t = L.tray, dpr = this._dpr;
    c.save();
    // panel
    c.shadowColor = 'rgba(58,42,92,0.18)';
    c.shadowBlur = 10 * dpr;
    const horiz = L.trayAxis === 'x';
    c.shadowOffsetY = horiz ? -2 * dpr : 0;
    c.shadowOffsetX = horiz ? 0 : -2 * dpr;
    c.beginPath();
    // the panel runs off the container edge it touches; with an inset there it is rounded all around
    const edge = horiz ? t.y + t.h >= this._H - 1 : t.x + t.w >= this._W - 1;
    if (horiz) roundRectPath(c, t.x + 4, t.y + 2, t.w - 8, t.h - 2 + (edge ? 30 : -2), 22);
    else roundRectPath(c, t.x + 2, t.y + 4, t.w - 2 + (edge ? 30 : -2), t.h - 8, 22);
    c.fillStyle = 'rgba(255,255,255,0.80)';
    c.fill();
    c.shadowColor = 'transparent';
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(120,80,35,0.18)';
    c.stroke();
    c.clip();
    // pieces
    const len = this._trayLen();
    for (const p of this._tray) {
      const u = p.trayX - this._trayScroll;
      if (u < -p.traySize * 1.5 || u > len + p.traySize * 1.5) continue;
      const s = this._trayScreen(p);
      this._drawPiece(c, p, s.x, s.y, s.size, 1);
    }
    // edge fades + scroll indicator when there is more to see
    const max = this._maxScroll();
    if (max > 0) {
      const fw = 26;
      const fade = (x0, y0, x1, y1, rx, ry, rw, rh) => {
        const g = c.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.fillRect(rx, ry, rw, rh);
      };
      const atStart = this._trayScroll <= 1, atEnd = this._trayScroll >= max - 1;
      const trackL = len * 0.5;
      const thumbL = Math.max(24, trackL * (len / (max + len)));
      const thumbP = (trackL - thumbL) * (this._trayScroll / max);
      c.fillStyle = 'rgba(58,42,92,0.10)';
      if (horiz) {
        if (!atStart) fade(t.x, 0, t.x + fw, 0, t.x, t.y, fw, t.h);
        if (!atEnd) fade(t.x + t.w, 0, t.x + t.w - fw, 0, t.x + t.w - fw, t.y, fw, t.h);
        const x0 = t.x + (t.w - trackL) / 2, y = t.y + t.h - 9;
        c.beginPath(); roundRectPath(c, x0, y, trackL, 5, 2.5); c.fillStyle = 'rgba(58,42,92,0.10)'; c.fill();
        c.beginPath(); roundRectPath(c, x0 + thumbP, y, thumbL, 5, 2.5); c.fillStyle = 'rgba(58,42,92,0.35)'; c.fill();
      } else {
        if (!atStart) fade(0, t.y, 0, t.y + fw, t.x, t.y, t.w, fw);
        if (!atEnd) fade(0, t.y + t.h, 0, t.y + t.h - fw, t.x, t.y + t.h - fw, t.w, fw);
        const y0 = t.y + (t.h - trackL) / 2, x = t.x + t.w - 9;
        c.beginPath(); roundRectPath(c, x, y0, 5, trackL, 2.5); c.fillStyle = 'rgba(58,42,92,0.10)'; c.fill();
        c.beginPath(); roundRectPath(c, x, y0 + thumbP, 5, thumbL, 2.5); c.fillStyle = 'rgba(58,42,92,0.35)'; c.fill();
      }
    }
    c.restore();
  }

  /** Draw just the sprite (no shadow); (cx, cy) is the cell center, size the cell size, in current units. */
  _blitSprite(c, p, cx, cy, size) {
    const s = p.sprite;
    const k = size / s.res;
    c.drawImage(s.cv, cx - (s.o + s.res / 2) * k, cy - (s.o + s.res / 2) * k, s.size * k, s.size * k);
  }

  /** shadow: 0 none, 1 resting (cheap pre-blurred silhouette), 2 lifted (live blur, one piece only). */
  _drawPiece(c, p, cx, cy, size, shadow) {
    const s = p.sprite;
    const k = size / s.res;
    const x = cx - (s.o + s.res / 2) * k, y = cy - (s.o + s.res / 2) * k, w = s.size * k;
    if (shadow === 1) {
      const a = c.globalAlpha;
      c.globalAlpha = a * 0.42;
      const off = Math.max(1, size * 0.025);
      c.drawImage(s.sh, x - s.shPad * k + off * 0.5, y - s.shPad * k + off, s.shSize * k, s.shSize * k);
      c.globalAlpha = a;
      c.drawImage(s.cv, x, y, w, w);
    } else if (shadow === 2) {
      // lifted: a live shadow (one piece only) cast by a slightly larger white "die-cut" rim, so the
      // held piece stands out even when small and over a busy board
      const dpr = this._dpr;
      const blur = clamp(size * 0.22, 7, 18), off = clamp(size * 0.12, 4, 11);
      c.save();
      c.translate(cx - size / 2, cy - size / 2);
      c.scale(size, size);
      c.shadowColor = 'rgba(30,15,50,0.45)';
      c.shadowBlur = blur * dpr;
      c.shadowOffsetX = off * 0.3 * dpr;
      c.shadowOffsetY = off * dpr;
      c.lineJoin = 'round';
      c.lineWidth = 3.2 / size;
      c.strokeStyle = c.fillStyle = 'rgba(255,255,255,0.92)';
      c.fill(p.path);
      c.shadowColor = 'transparent';
      c.stroke(p.path);
      c.restore();
      c.drawImage(s.cv, x, y, w, w);
    } else {
      c.drawImage(s.cv, x, y, w, w);
    }
  }

  _drawHint(ctx, hs, t) {
    const k = clamp((t - hs.t0) / HINT_MS, 0, 1);
    const env = Math.min(1, k / 0.12, (1 - k) / 0.2);
    const pulse = 0.5 + 0.5 * Math.sin(k * Math.PI * 6 - Math.PI / 2);
    const p = hs.p, dpr = this._dpr;
    const glow = (alpha) => `rgba(255,196,0,${alpha})`;
    // target outline on the board
    const ts = this._targetScreen(p);
    ctx.save();
    if (this._L.expert) { ctx.beginPath(); ctx.rect(this._L.area.x, this._L.area.y, this._L.area.w, this._L.area.h); ctx.clip(); }
    ctx.setTransform(dpr * ts.size, 0, 0, dpr * ts.size, dpr * (ts.x - ts.size / 2), dpr * (ts.y - ts.size / 2));
    ctx.lineJoin = 'round';
    ctx.shadowColor = glow(0.9 * env);
    ctx.shadowBlur = (8 + 8 * pulse) * dpr;
    ctx.fillStyle = `rgba(255,236,150,${0.28 * env * (0.6 + 0.4 * pulse)})`;
    ctx.fill(p.path);
    ctx.lineWidth = 3.5 / ts.size;
    ctx.strokeStyle = glow(env * (0.7 + 0.3 * pulse));
    ctx.stroke(p.path);
    ctx.restore();
    // the piece itself: a gentle pulse with a golden glow
    if (this._drag && this._drag.p === p) return; // the dragged piece is drawn later; outline is enough
    const d = this._displayOf(p);
    const sc = 1 + 0.08 * pulse * env;
    ctx.save();
    ctx.setTransform(dpr * d.size * sc, 0, 0, dpr * d.size * sc, dpr * (d.x - d.size * sc / 2), dpr * (d.y - d.size * sc / 2));
    ctx.shadowColor = glow(env);
    ctx.shadowBlur = (10 + 10 * pulse) * dpr;
    ctx.lineWidth = 4 / (d.size * sc);
    ctx.strokeStyle = glow(env);
    ctx.stroke(p.path);
    ctx.restore();
    ctx.save();
    this._blitSprite(ctx, p, d.x, d.y, d.size * sc);
    ctx.restore();
  }

  _drawFx(ctx, t) {
    for (const f of this._fx) {
      const k = clamp((t - f.t0) / 520, 0, 1);
      const e = easeOut(k);
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(2, f.size * 0.06) * (1 - k * 0.6);
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.size * (0.35 + 0.55 * e), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#FFD04A';
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.4;
        const r = f.size * (0.3 + 0.75 * e);
        const sx = f.x + Math.cos(a) * r, sy = f.y + Math.sin(a) * r;
        const s = Math.max(2.5, f.size * 0.07) * (1 - k * 0.7);
        ctx.beginPath();
        ctx.moveTo(sx, sy - s); ctx.lineTo(sx + s * 0.35, sy - s * 0.35); ctx.lineTo(sx + s, sy); ctx.lineTo(sx + s * 0.35, sy + s * 0.35);
        ctx.lineTo(sx, sy + s); ctx.lineTo(sx - s * 0.35, sy + s * 0.35); ctx.lineTo(sx - s, sy); ctx.lineTo(sx - s * 0.35, sy - s * 0.35);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawComplete(ctx, t) {
    const L = this._L;
    const k = clamp((t - this._completeT0) / COMPLETE_MS, 0, 1);
    const b = this._boardScreen();
    const r = G.CORNER_RADIUS * L.pw * this._view.z;
    ctx.save();
    ctx.beginPath();
    roundRectPath(ctx, b.x, b.y, b.w, b.h, r);
    ctx.clip();
    ctx.globalAlpha = easeOut(k);
    ctx.drawImage(this._boardImg, b.x, b.y, b.w, b.h);
    const ks = clamp((t - this._completeT0 - COMPLETE_MS * 0.5) / 800, 0, 1);
    if (ks > 0 && ks < 1) {
      ctx.globalAlpha = 1;
      const x = b.x - b.w * 0.5 + (b.w * 2) * ks;
      const g = ctx.createLinearGradient(x - b.w * 0.25, b.y, x + b.w * 0.25, b.y + b.h * 0.4);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
    ctx.restore();
  }
}
