// Unit tests for js/engine/geometry.js (run: node --test tests/unit)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  mulberry32, mixSeed, shuffle, gridFor, cropRect, generateEdges, pieceSides, pieceOutline,
  pieceSidesGlobal, pathBounds, maxProtrusion, pieceKind, buildPuzzle, tracePath, toSvgPath,
  internalEdgePaths, SHAPES,
} from '../../js/engine/geometry.js';

// Copy of the LADDER contract (docs/ARCHITECTURE.md → levels).
const LADDER = [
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

const EPS = 1e-9;

/** All points (end + control points) of a list of segments, in order. */
function segPoints(segs) {
  const pts = [];
  for (const s of segs) {
    pts.push([s.x0, s.y0]);
    if (!s.line) { pts.push([s.x1, s.y1]); pts.push([s.x2, s.y2]); }
    pts.push([s.x3, s.y3]);
  }
  return pts;
}
function reversePoints(segs) {
  // reversed traversal of the same curve: same point list, backwards
  return segPoints(segs).reverse();
}
function translate(segs, dx, dy) {
  return segs.map((s) => {
    const o = { ...s };
    for (const k of ['x0', 'x1', 'x2', 'x3']) if (k in o) o[k] += dx;
    for (const k of ['y0', 'y1', 'y2', 'y3']) if (k in o) o[k] += dy;
    return o;
  });
}
function assertPointsEqual(a, b, msg) {
  assert.equal(a.length, b.length, `${msg}: point count`);
  for (let i = 0; i < a.length; i++) {
    assert.ok(Math.abs(a[i][0] - b[i][0]) < EPS && Math.abs(a[i][1] - b[i][1]) < EPS,
      `${msg}: point ${i} differs ${a[i]} vs ${b[i]}`);
  }
}

test('mulberry32 is deterministic and in [0,1)', () => {
  const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
  const sa = Array.from({ length: 50 }, a), sb = Array.from({ length: 50 }, b), sc = Array.from({ length: 50 }, c);
  assert.deepEqual(sa, sb);
  assert.notDeepEqual(sa, sc);
  for (const x of sa) assert.ok(x >= 0 && x < 1);
  assert.notEqual(mixSeed(1, 2), mixSeed(2, 1));
  assert.equal(mixSeed(5, 6), mixSeed(5, 6));
});

test('shuffle is a seeded permutation', () => {
  const arr = Array.from({ length: 30 }, (_, i) => i);
  const s1 = shuffle(arr.slice(), mulberry32(9));
  const s2 = shuffle(arr.slice(), mulberry32(9));
  assert.deepEqual(s1, s2);
  assert.deepEqual(s1.slice().sort((x, y) => x - y), arr);
  assert.notDeepEqual(s1, arr);
});

test('every LADDER step yields the right piece count, in both orientations', () => {
  for (const step of LADDER) {
    for (const landscape of [false, true]) {
      const p = buildPuzzle(step, 1234, landscape);
      assert.equal(p.cols * p.rows, step.pieces, `step ${step.step}`);
      assert.equal(p.pieces.length, step.pieces, `step ${step.step} landscape=${landscape}`);
      const ids = new Set(p.pieces.map((x) => x.id));
      assert.equal(ids.size, step.pieces);
      const kinds = { corner: 0, edge: 0, inner: 0 };
      for (const pc of p.pieces) kinds[pc.kind]++;
      assert.equal(kinds.corner, 4);
      assert.equal(kinds.edge, 2 * (p.cols - 2) + 2 * (p.rows - 2));
      assert.equal(kinds.inner, (p.cols - 2) * (p.rows - 2));
    }
  }
});

test('orientation swap: landscape swaps cols and rows', () => {
  assert.deepEqual(gridFor(LADDER[8], false), { cols: 7, rows: 10 });
  assert.deepEqual(gridFor(LADDER[8], true), { cols: 10, rows: 7 });
  assert.deepEqual(gridFor(LADDER[1], true), { cols: 3, rows: 2 });
  assert.deepEqual(gridFor(LADDER[9], true), { cols: 10, rows: 10 });
  const p = buildPuzzle(LADDER[8], 5, true);
  assert.equal(p.cols, 10);
  assert.equal(p.rows, 7);
  assert.equal(p.edges.h.length, 6);      // rows-1 horizontal edge rows
  assert.equal(p.edges.h[0].length, 10);
  assert.equal(p.edges.v.length, 7);
  assert.equal(p.edges.v[0].length, 9);   // cols-1
});

test('determinism by seed', () => {
  for (const shape of ['chunky', 'jigsaw']) {
    const a = generateEdges(6, 8, shape, 77), b = generateEdges(6, 8, shape, 77), c = generateEdges(6, 8, shape, 78);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    const pa = pieceOutline(a, 2, 3).cmds, pb = pieceOutline(b, 2, 3).cmds;
    assert.deepEqual(pa, pb);
    assert.equal(toSvgPath(pa), toSvgPath(pb));
  }
  const s1 = buildPuzzle(LADDER[9], 99), s2 = buildPuzzle(LADDER[9], 99);
  assert.deepEqual(s1.pieces.map((p) => p.cmds), s2.pieces.map((p) => p.cmds));
});

test('neighbors match exactly: tab on A is a blank on B, same curve', () => {
  for (const shape of ['chunky', 'jigsaw']) {
    const cols = 5, rows = 4;
    const edges = generateEdges(cols, rows, shape, 2024);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const A = pieceOutline(edges, c, r);
        const sa = pieceSides(edges, c, r);
        if (c < cols - 1) {
          const B = pieceOutline(edges, c + 1, r);
          const sb = pieceSides(edges, c + 1, r);
          assert.ok(sa.right === 1 || sa.right === -1, 'internal edge has a sign');
          assert.equal(sa.right, -sb.left, `${shape} (${c},${r}) right vs left`);
          // back to global coordinates and compare
          const ga = translate(A.sides.right, c, r), gb = translate(B.sides.left, c + 1, r);
          assertPointsEqual(segPoints(ga), reversePoints(gb), `${shape} v-edge (${c},${r})`);
          // the curve really bulges to the tab side
          const xs = segPoints(ga).map((p) => p[0]);
          if (sa.right === 1) assert.ok(Math.max(...xs) > c + 1 + 0.15, 'tab sticks out to the right');
          else assert.ok(Math.min(...xs) < c + 1 - 0.15, 'blank goes into the piece');
        }
        if (r < rows - 1) {
          const B = pieceOutline(edges, c, r + 1);
          const sb = pieceSides(edges, c, r + 1);
          assert.equal(sa.bottom, -sb.top, `${shape} (${c},${r}) bottom vs top`);
          const ga = translate(A.sides.bottom, c, r), gb = translate(B.sides.top, c, r + 1);
          assertPointsEqual(segPoints(ga), reversePoints(gb), `${shape} h-edge (${c},${r})`);
        }
      }
    }
  }
});

test('global sides agree with local sides', () => {
  const edges = generateEdges(4, 4, 'jigsaw', 3);
  const g = pieceSidesGlobal(edges, 1, 2);
  const l = pieceOutline(edges, 1, 2).sides;
  for (const k of ['top', 'right', 'bottom', 'left']) assertPointsEqual(segPoints(translate(l[k], 1, 2)), segPoints(g[k]), k);
});

test('border edges are flat and corner pieces stay inside the board', () => {
  for (const shape of ['square', 'chunky', 'jigsaw']) {
    const cols = 4, rows = 5;
    const edges = generateEdges(cols, rows, shape, 11);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const { sides, cmds } = pieceOutline(edges, c, r);
        const ps = pieceSides(edges, c, r);
        const b = pathBounds(cmds);
        if (r === 0) { assert.equal(ps.top, 0); for (const [, y] of segPoints(sides.top)) assert.equal(y, 0); assert.ok(b.minY >= -EPS); }
        if (r === rows - 1) { assert.equal(ps.bottom, 0); for (const [, y] of segPoints(sides.bottom)) assert.equal(y, 1); assert.ok(b.maxY <= 1 + EPS); }
        if (c === 0) { assert.equal(ps.left, 0); for (const [x] of segPoints(sides.left)) assert.equal(x, 0); assert.ok(b.minX >= -EPS); }
        if (c === cols - 1) { assert.equal(ps.right, 0); for (const [x] of segPoints(sides.right)) assert.equal(x, 1); assert.ok(b.maxX <= 1 + EPS); }
        // border sides are a single straight line
        if (r === 0) assert.ok(sides.top.length === 1 && sides.top[0].line);
      }
    }
  }
});

test('square shape is all straight; tabs stay within the padding', () => {
  const sq = generateEdges(3, 3, 'square', 1);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const ps = pieceSides(sq, c, r);
    assert.deepEqual([ps.top, ps.right, ps.bottom, ps.left].map(Math.abs), [0, 0, 0, 0]);
    const b = pathBounds(pieceOutline(sq, c, r).cmds);
    assert.ok(b.minX >= -EPS && b.minY >= -EPS && b.maxX <= 1 + EPS && b.maxY <= 1 + EPS);
  }
  assert.equal(maxProtrusion('square'), 0);
  for (const shape of ['chunky', 'jigsaw']) {
    const pad = maxProtrusion(shape);
    let reach = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const e = generateEdges(4, 4, shape, seed);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        const b = pathBounds(pieceOutline(e, c, r).cmds);
        reach = Math.max(reach, -b.minX, -b.minY, b.maxX - 1, b.maxY - 1);
        assert.ok(b.minX >= -pad && b.minY >= -pad && b.maxX <= 1 + pad && b.maxY <= 1 + pad, `${shape} within pad`);
      }
    }
    assert.ok(reach > SHAPES[shape].protrusion * 0.85, `${shape} tabs really protrude (${reach})`);
  }
  // chunky tabs are bigger than classic ones (~0.30 vs ~0.20–0.25 of a piece)
  assert.ok(SHAPES.chunky.protrusion > SHAPES.jigsaw.protrusion);
  assert.ok(SHAPES.chunky.protrusion >= 0.28 && SHAPES.chunky.protrusion <= 0.32);
  assert.ok(SHAPES.jigsaw.protrusion >= 0.18 && SHAPES.jigsaw.protrusion <= 0.26);
});

test('outlines are closed paths that start and end at the same point', () => {
  const edges = generateEdges(3, 3, 'jigsaw', 8);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const { cmds } = pieceOutline(edges, c, r);
    assert.equal(cmds[0].type, 'M');
    assert.equal(cmds[cmds.length - 1].type, 'Z');
    const last = cmds[cmds.length - 2];
    assert.ok(Math.abs(last.x - cmds[0].x) < EPS && Math.abs(last.y - cmds[0].y) < EPS, `piece (${c},${r}) closes`);
    // replays onto a recorder
    const calls = [];
    const rec = { moveTo: () => calls.push('M'), lineTo: () => calls.push('L'), bezierCurveTo: () => calls.push('C'), closePath: () => calls.push('Z') };
    tracePath(rec, cmds, 100, 5, 5);
    assert.equal(calls.length, cmds.length);
  }
});

test('tabs and blanks are balanced and jigsaw tabs vary gently', () => {
  const e = generateEdges(10, 10, 'jigsaw', 31337);
  const signs = [...e.h.flat(), ...e.v.flat()].map((x) => x.sign);
  const tabs = signs.filter((s) => s === 1).length;
  assert.ok(tabs / signs.length > 0.35 && tabs / signs.length < 0.65);
  const centers = [...e.h.flat(), ...e.v.flat()].map((x) => x.center);
  const spread = Math.max(...centers) - Math.min(...centers);
  assert.ok(spread > 0.02 && spread < 0.1, `center jitter ${spread}`);
  assert.equal(internalEdgePaths(e).length, 9 * 10 * 2);
});

test('cropRect centers the crop on the grid aspect', () => {
  const p = cropRect(1200, 1200, 7, 10);
  assert.ok(Math.abs(p.sw - 840) < 1e-9 && p.sh === 1200 && Math.abs(p.sx - 180) < 1e-9 && p.sy === 0);
  assert.ok(Math.abs(p.norm.sw - 0.7) < 1e-9 && Math.abs(p.norm.sx - 0.15) < 1e-9);
  const l = cropRect(1200, 1200, 10, 7);
  assert.ok(Math.abs(l.sh - 840) < 1e-9 && l.sw === 1200 && Math.abs(l.sy - 180) < 1e-9);
  const w = cropRect(1600, 900, 2, 2);
  assert.equal(w.sw, 900); assert.equal(w.sx, 350);
  assert.equal(pieceKind(3, 3, 1, 1), 'inner');
  assert.equal(pieceKind(3, 3, 0, 1), 'edge');
  assert.equal(pieceKind(3, 3, 2, 2), 'corner');
});
