// Wobble Puzzles — puzzle geometry (pure, no DOM).
//
// Coordinate model
// - The puzzle is a grid of `cols × rows` square cells of size 1 (the engine crops the
//   picture to the grid's aspect, so cells are square).
// - Every internal edge between two cells has a `sign`. A horizontal edge (between row r and
//   r+1) with sign +1 has its tab sticking DOWN (out of the upper piece, into the lower one);
//   a vertical edge (between col c and c+1) with sign +1 sticks RIGHT. The neighbor therefore
//   sees the same edge with the inverse sign (a blank).
// - Both neighbors trace the very same curve (one of them reversed), so they fit exactly.
// - Outlines are returned as path commands in piece-local units (the piece's own cell spans
//   0..1 on both axes; tabs reach outside it, up to `maxProtrusion(shape)`).

/** Shape presets. `protrusion` is how far a tab reaches outside the cell (fraction of cell). */
export const SHAPES = {
  square: { tabs: false, protrusion: 0 },
  // Big, round, friendly knobs with a wide neck (easy to read for small kids).
  chunky: { tabs: true, protrusion: 0.30, radius: 0.175, gamma: 26, base: 0.150, jitter: 0.25 },
  // Classic jigsaw knob with a pinched neck and gentle random variation.
  jigsaw: { tabs: true, protrusion: 0.245, radius: 0.14, gamma: 40, base: 0.105, jitter: 1 },
};

/** Radius of the rounded outer corner on the four corner pieces (fraction of a cell). */
export const CORNER_RADIUS = 0.07;

/**
 * Deterministic 32-bit PRNG (mulberry32).
 * @param {number} seed
 * @returns {() => number} function returning floats in [0, 1)
 */
export function mulberry32(seed) {
  let a = (seed >>> 0) || 0x6d2b79f5;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Mix several integers into one 32-bit seed (for independent RNG streams).
 * @param {...number} nums
 * @returns {number}
 */
export function mixSeed(...nums) {
  let h = 0x811c9dc5;
  for (const n of nums) {
    h ^= (n >>> 0);
    h = Math.imul(h, 0x01000193) >>> 0;
    h ^= h >>> 13;
    h = Math.imul(h, 0x5bd1e995) >>> 0;
    h ^= h >>> 15;
  }
  return h >>> 0;
}

/**
 * Fisher–Yates shuffle (in place) using the given rng.
 * @template T
 * @param {T[]} arr
 * @param {() => number} rng
 * @returns {T[]}
 */
export function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
}

/**
 * Grid for a LADDER step. LADDER cols×rows are the portrait grid; landscape swaps them.
 * @param {{cols:number, rows:number}} step
 * @param {boolean} [landscape=false]
 * @returns {{cols:number, rows:number}}
 */
export function gridFor(step, landscape = false) {
  return landscape ? { cols: step.rows, rows: step.cols } : { cols: step.cols, rows: step.rows };
}

/**
 * Centered crop of an image to the grid aspect (cols/rows).
 * @param {number} imgW
 * @param {number} imgH
 * @param {number} cols
 * @param {number} rows
 * @returns {{sx:number, sy:number, sw:number, sh:number, norm:{sx:number, sy:number, sw:number, sh:number}}}
 */
export function cropRect(imgW, imgH, cols, rows) {
  const aspect = cols / rows;
  let sw = imgW, sh = imgH;
  if (imgW / imgH > aspect) sw = imgH * aspect; else sh = imgW / aspect;
  const sx = (imgW - sw) / 2, sy = (imgH - sh) / 2;
  return { sx, sy, sw, sh, norm: { sx: sx / imgW, sy: sy / imgH, sw: sw / imgW, sh: sh / imgH } };
}

/**
 * Largest distance a tab can reach outside its cell for a shape (includes jitter headroom).
 * @param {'square'|'chunky'|'jigsaw'} shape
 * @returns {number}
 */
export function maxProtrusion(shape) {
  const s = SHAPES[shape] || SHAPES.jigsaw;
  if (!s.tabs) return 0;
  // (the head arc's Bézier control points sit up to ~11% of the radius outside the circle)
  return (s.protrusion + s.radius * 0.11) * (1 + 0.07 * s.jitter) + 0.005;
}

/**
 * 'corner' | 'edge' | 'inner' for a cell.
 * @param {number} cols @param {number} rows @param {number} col @param {number} row
 * @returns {'corner'|'edge'|'inner'}
 */
export function pieceKind(cols, rows, col, row) {
  const bx = col === 0 || col === cols - 1;
  const by = row === 0 || row === rows - 1;
  if (bx && by) return 'corner';
  if (bx || by) return 'edge';
  return 'inner';
}

function makeEdge(shape, rng) {
  const s = SHAPES[shape];
  if (!s.tabs) return { sign: 0 };
  const j = s.jitter;
  const u = (a) => (rng() * 2 - 1) * a * j;
  const sign = rng() < 0.5 ? 1 : -1;
  return {
    sign,
    center: 0.5 + u(0.04),
    tilt: u(0.018),
    radius: s.radius * (1 + u(0.07)),
    protrusion: s.protrusion * (1 + u(0.07)),
    gamma: s.gamma + u(5),
    base: s.base * (1 + u(0.08)),
    wave1: u(0.018),
    wave2: u(0.018),
  };
}

/**
 * Generate the tab pattern for a grid.
 * @param {number} cols
 * @param {number} rows
 * @param {'square'|'chunky'|'jigsaw'} shape
 * @param {number|(() => number)} seedOrRng
 * @returns {{cols:number, rows:number, shape:string, h:object[][], v:object[][]}}
 *   h[r][c]: edge between (c,r) and (c,r+1), r in 0..rows-2;  v[r][c]: edge between (c,r) and (c+1,r), c in 0..cols-2
 */
export function generateEdges(cols, rows, shape, seedOrRng) {
  if (!SHAPES[shape]) throw new Error(`unknown shape ${shape}`);
  const rng = typeof seedOrRng === 'function' ? seedOrRng : mulberry32(seedOrRng >>> 0);
  const h = [], v = [];
  for (let r = 0; r < rows - 1; r++) {
    h.push([]);
    for (let c = 0; c < cols; c++) h[r].push(makeEdge(shape, rng));
  }
  for (let r = 0; r < rows; r++) {
    v.push([]);
    for (let c = 0; c < cols - 1; c++) v[r].push(makeEdge(shape, rng));
  }
  return { cols, rows, shape, h, v };
}

/**
 * Side types of a piece from its own point of view: 0 = flat (border or square shape),
 * 1 = tab (sticks out), -1 = blank (hole).
 * @param {{cols:number, rows:number, h:object[][], v:object[][]}} edges
 * @param {number} col
 * @param {number} row
 * @returns {{top:number, right:number, bottom:number, left:number}}
 */
export function pieceSides(edges, col, row) {
  const { cols, rows, h, v } = edges;
  return {
    top: row > 0 ? -h[row - 1][col].sign || 0 : 0,
    right: col < cols - 1 ? v[row][col].sign : 0,
    bottom: row < rows - 1 ? h[row][col].sign : 0,
    left: col > 0 ? -v[row][col - 1].sign || 0 : 0,
  };
}

// ---- curve construction -------------------------------------------------------------

// A segment is a cubic Bézier { x0,y0, x1,y1, x2,y2, x3,y3 } or a line { line:true, x0,y0, x3,y3 }.

/**
 * Canonical tab curve of one edge in its own frame: u goes 0→1 along the edge, v is the
 * displacement towards the side the tab sticks out of when sign = +1. Returns cubic segments.
 */
function tabCurveUV(e) {
  const r = e.radius;
  const cu = e.center + e.tilt;            // head center (along edge)
  const cv = e.protrusion - r;             // head center (out of edge)
  const g = e.gamma * Math.PI / 180;
  const sg = Math.sin(g), cg = Math.cos(g);
  const bl = e.center - e.base, br = e.center + e.base;  // neck feet on the baseline
  const L = { u: cu - r * cg, v: cv - r * sg };          // head attach points
  const R = { u: cu + r * cg, v: cv - r * sg };
  const segs = [];
  const C = (a, b, c, d) => segs.push([a.u, a.v, b.u, b.v, c.u, c.v, d.u, d.v]);

  // left shoulder: (0,0) → neck foot, a gentle wave, arriving flat
  C({ u: 0, v: 0 }, { u: bl * 0.4, v: e.wave1 }, { u: bl * 0.75, v: e.wave1 * 0.6 - 0.012 }, { u: bl, v: 0 });
  // left neck fillet: foot → head (pinched waist)
  const a1 = (L.v + 0.02) * 0.9, a2 = Math.max(0.02, L.v * 0.9);
  {
    // tangent at the foot continues the shoulder's arrival direction
    const tdx = bl - bl * 0.75, tdy = 0 - (e.wave1 * 0.6 - 0.012);
    const tl = Math.hypot(tdx, tdy) || 1;
    C({ u: bl, v: 0 }, { u: bl + tdx / tl * a1, v: tdy / tl * a1 }, { u: L.u + sg * a2, v: L.v - cg * a2 }, L);
  }
  // head: arc from angle (π+g) clockwise over the top to (-g)
  const th0 = Math.PI + g, th1 = -g;
  const sweep = th0 - th1;
  const n = Math.max(2, Math.ceil(sweep / (Math.PI / 2)));
  const phi = sweep / n;
  const k = (4 / 3) * Math.tan(phi / 4);
  for (let i = 0; i < n; i++) {
    const ta = th0 - i * phi, tb = ta - phi;
    const pa = { u: cu + r * Math.cos(ta), v: cv + r * Math.sin(ta) };
    const pb = { u: cu + r * Math.cos(tb), v: cv + r * Math.sin(tb) };
    // travel direction for decreasing angle: (sin t, -cos t)
    C(pa, { u: pa.u + k * r * Math.sin(ta), v: pa.v - k * r * Math.cos(ta) },
      { u: pb.u - k * r * Math.sin(tb), v: pb.v + k * r * Math.cos(tb) }, pb);
  }
  // right neck fillet: head → foot
  {
    const tdx = (1 - br) * 0.25, tdy = e.wave2 * 0.6 - 0.012;  // towards the right shoulder's first control
    const tl = Math.hypot(tdx, tdy) || 1;
    C(R, { u: R.u - sg * a2, v: R.v - cg * a2 }, { u: br - tdx / tl * a1, v: -tdy / tl * a1 }, { u: br, v: 0 });
  }
  // right shoulder: foot → (1,0)
  C({ u: br, v: 0 }, { u: br + (1 - br) * 0.25, v: e.wave2 * 0.6 - 0.012 }, { u: br + (1 - br) * 0.6, v: e.wave2 }, { u: 1, v: 0 });
  return segs;
}

/**
 * Canonical segments of an edge in global grid coordinates, from (x0,y0) to (x1,y1), with
 * sign +1 displacing towards normal (nx,ny).
 */
function edgeSegments(edge, x0, y0, x1, y1, nx, ny) {
  if (!edge || !edge.sign) return [{ line: true, x0, y0, x3: x1, y3: y1 }];
  const dx = x1 - x0, dy = y1 - y0;
  const s = edge.sign;
  const map = (u, v) => [x0 + dx * u + nx * v * s, y0 + dy * u + ny * v * s];
  return tabCurveUV(edge).map(([u0, v0, u1, v1, u2, v2, u3, v3]) => {
    const [ax, ay] = map(u0, v0), [bx, by] = map(u1, v1), [cx, cy] = map(u2, v2), [ex, ey] = map(u3, v3);
    return { x0: ax, y0: ay, x1: bx, y1: by, x2: cx, y2: cy, x3: ex, y3: ey };
  });
}

function reverseSegs(segs) {
  return segs.slice().reverse().map((s) => s.line
    ? { line: true, x0: s.x3, y0: s.y3, x3: s.x0, y3: s.y0 }
    : { x0: s.x3, y0: s.y3, x1: s.x2, y1: s.y2, x2: s.x1, y2: s.y1, x3: s.x0, y3: s.y0 });
}

function translateSegs(segs, ox, oy) {
  return segs.map((s) => s.line
    ? { line: true, x0: s.x0 + ox, y0: s.y0 + oy, x3: s.x3 + ox, y3: s.y3 + oy }
    : { x0: s.x0 + ox, y0: s.y0 + oy, x1: s.x1 + ox, y1: s.y1 + oy, x2: s.x2 + ox, y2: s.y2 + oy, x3: s.x3 + ox, y3: s.y3 + oy });
}

/**
 * The four sides of a piece in GLOBAL grid coordinates, traced clockwise
 * (top: left→right, right: top→bottom, bottom: right→left, left: bottom→top).
 * @returns {{top:object[], right:object[], bottom:object[], left:object[]}}
 */
export function pieceSidesGlobal(edges, col, row) {
  const { cols, rows, h, v } = edges;
  const x0 = col, y0 = row, x1 = col + 1, y1 = row + 1;
  const top = row > 0 ? edgeSegments(h[row - 1][col], x0, y0, x1, y0, 0, 1) : edgeSegments(null, x0, y0, x1, y0);
  const right = col < cols - 1 ? edgeSegments(v[row][col], x1, y0, x1, y1, 1, 0) : edgeSegments(null, x1, y0, x1, y1);
  const bottom = row < rows - 1 ? reverseSegs(edgeSegments(h[row][col], x0, y1, x1, y1, 0, 1)) : edgeSegments(null, x1, y1, x0, y1);
  const left = col > 0 ? reverseSegs(edgeSegments(v[row][col - 1], x0, y0, x0, y1, 1, 0)) : edgeSegments(null, x0, y1, x0, y0);
  return { top, right, bottom, left };
}

/**
 * Outline of one piece in piece-local units (cell = [0,1]²), clockwise.
 * @param {{cols:number, rows:number, h:object[][], v:object[][]}} edges
 * @param {number} col
 * @param {number} row
 * @param {{cornerRadius?:number}} [opts] rounded outer corner on corner pieces (default CORNER_RADIUS)
 * @returns {{cmds:Array<object>, sides:{top:object[], right:object[], bottom:object[], left:object[]}}}
 *   cmds: {type:'M',x,y} | {type:'L',x,y} | {type:'C',x1,y1,x2,y2,x,y} | {type:'Z'}
 */
export function pieceOutline(edges, col, row, opts = {}) {
  const rc = opts.cornerRadius ?? CORNER_RADIUS;
  const g = pieceSidesGlobal(edges, col, row);
  const sides = {
    top: translateSegs(g.top, -col, -row),
    right: translateSegs(g.right, -col, -row),
    bottom: translateSegs(g.bottom, -col, -row),
    left: translateSegs(g.left, -col, -row),
  };
  const { cols, rows } = edges;
  const border = { top: row === 0, right: col === cols - 1, bottom: row === rows - 1, left: col === 0 };
  const order = ['top', 'right', 'bottom', 'left'];
  // corner i sits at the END of side i (and the start of side i+1)
  const round = order.map((s, i) => rc > 0 && border[s] && border[order[(i + 1) % 4]]);
  const segsBySide = order.map((s) => sides[s].map((x) => ({ ...x })));
  // trim border lines next to rounded corners
  order.forEach((s, i) => {
    const segs = segsBySide[i];
    const prevRound = round[(i + 3) % 4], nextRound = round[i];
    if (prevRound) { const f = segs[0]; const d = dir(f); f.x0 += d[0] * rc; f.y0 += d[1] * rc; }
    if (nextRound) { const l = segs[segs.length - 1]; const d = dir(l); l.x3 -= d[0] * rc; l.y3 -= d[1] * rc; }
  });
  const cmds = [];
  const first = segsBySide[0][0];
  cmds.push({ type: 'M', x: first.x0, y: first.y0 });
  const K = 0.5523;
  order.forEach((s, i) => {
    for (const seg of segsBySide[i]) {
      if (seg.line) cmds.push({ type: 'L', x: seg.x3, y: seg.y3 });
      else cmds.push({ type: 'C', x1: seg.x1, y1: seg.y1, x2: seg.x2, y2: seg.y2, x: seg.x3, y: seg.y3 });
    }
    if (round[i]) {
      const a = segsBySide[i][segsBySide[i].length - 1];
      const b = segsBySide[(i + 1) % 4][0];
      const da = dir(a), db = dir(b);
      cmds.push({
        type: 'C',
        x1: a.x3 + da[0] * rc * K, y1: a.y3 + da[1] * rc * K,
        x2: b.x0 - db[0] * rc * K, y2: b.y0 - db[1] * rc * K,
        x: b.x0, y: b.y0,
      });
    }
  });
  cmds.push({ type: 'Z' });
  return { cmds, sides };
}

function dir(seg) {
  const dx = seg.x3 - seg.x0, dy = seg.y3 - seg.y0;
  const l = Math.hypot(dx, dy) || 1;
  return [dx / l, dy / l];
}

/**
 * Every internal edge of the grid once, in global grid units (for drawing board outlines).
 * @returns {Array<{x:number, y:number, segs:object[]}>}
 */
export function internalEdgePaths(edges) {
  const { cols, rows, h, v } = edges;
  const out = [];
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) out.push(edgeSegments(h[r][c], c, r + 1, c + 1, r + 1, 0, 1));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols - 1; c++) out.push(edgeSegments(v[r][c], c + 1, r, c + 1, r + 1, 1, 0));
  return out;
}

/**
 * Replay path commands onto a CanvasRenderingContext2D or Path2D.
 * @param {{moveTo:Function, lineTo:Function, bezierCurveTo:Function, closePath:Function}} target
 * @param {Array<object>} cmds
 * @param {number} [scale=1]
 * @param {number} [ox=0]
 * @param {number} [oy=0]
 * @returns {typeof target}
 */
export function tracePath(target, cmds, scale = 1, ox = 0, oy = 0) {
  for (const c of cmds) {
    switch (c.type) {
      case 'M': target.moveTo(ox + c.x * scale, oy + c.y * scale); break;
      case 'L': target.lineTo(ox + c.x * scale, oy + c.y * scale); break;
      case 'C': target.bezierCurveTo(ox + c.x1 * scale, oy + c.y1 * scale, ox + c.x2 * scale, oy + c.y2 * scale, ox + c.x * scale, oy + c.y * scale); break;
      case 'Z': target.closePath(); break;
      default: break;
    }
  }
  return target;
}

/**
 * Replay a list of segments (e.g. from internalEdgePaths) as an open sub-path.
 */
export function traceSegs(target, segs, scale = 1, ox = 0, oy = 0) {
  if (!segs.length) return target;
  target.moveTo(ox + segs[0].x0 * scale, oy + segs[0].y0 * scale);
  for (const s of segs) {
    if (s.line) target.lineTo(ox + s.x3 * scale, oy + s.y3 * scale);
    else target.bezierCurveTo(ox + s.x1 * scale, oy + s.y1 * scale, ox + s.x2 * scale, oy + s.y2 * scale, ox + s.x3 * scale, oy + s.y3 * scale);
  }
  return target;
}

/**
 * Conservative bounds (control-point hull) of path commands.
 * @returns {{minX:number, minY:number, maxX:number, maxY:number}}
 */
export function pathBounds(cmds) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const add = (x, y) => { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; };
  for (const c of cmds) {
    if (c.type === 'M' || c.type === 'L') add(c.x, c.y);
    else if (c.type === 'C') { add(c.x1, c.y1); add(c.x2, c.y2); add(c.x, c.y); }
  }
  return { minX, minY, maxX, maxY };
}

/**
 * SVG path data string for commands (debugging / tests).
 * @param {Array<object>} cmds
 * @param {number} [scale=1]
 * @returns {string}
 */
export function toSvgPath(cmds, scale = 1) {
  const f = (n) => +(n * scale).toFixed(3);
  return cmds.map((c) => {
    if (c.type === 'M') return `M${f(c.x)} ${f(c.y)}`;
    if (c.type === 'L') return `L${f(c.x)} ${f(c.y)}`;
    if (c.type === 'C') return `C${f(c.x1)} ${f(c.y1)} ${f(c.x2)} ${f(c.y2)} ${f(c.x)} ${f(c.y)}`;
    return 'Z';
  }).join(' ');
}

/**
 * Convenience: build everything for a LADDER step.
 * @param {{cols:number, rows:number, shape:string}} step
 * @param {number} seed
 * @param {boolean} [landscape=false]
 * @returns {{cols:number, rows:number, edges:object, pieces:Array<{id:number, col:number, row:number, kind:string, sides:object, cmds:object[]}>}}
 */
export function buildPuzzle(step, seed, landscape = false) {
  const { cols, rows } = gridFor(step, landscape);
  const edges = generateEdges(cols, rows, step.shape, mixSeed(seed, 0xed6e));
  const pieces = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const { cmds } = pieceOutline(edges, col, row);
      pieces.push({ id: row * cols + col, col, row, kind: pieceKind(cols, rows, col, row), sides: pieceSides(edges, col, row), cmds });
    }
  }
  return { cols, rows, edges, pieces };
}
