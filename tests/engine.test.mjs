// Engine tests: node --test tests/engine.test.mjs
// The reference here is a plain array board with its own move generator and a brute-force minimax. It shares no code with js/engine.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { perft, pick, analyse, stableDiscs, startPos, legalMoves, play, LEVELS, EXACT } from "../js/engine.mjs";

// ------------------------------------------------------------------ the plain reference
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
function refFlips(n, cells, me, cell) {
  if (cells[cell]) return [];
  const r0 = Math.floor(cell / n), c0 = cell % n, out = [];
  for (const [dr, dc] of DIRS) {
    const run = []; let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && c >= 0 && r < n && c < n && cells[r * n + c] === 3 - me) { run.push(r * n + c); r += dr; c += dc; }
    if (run.length && r >= 0 && c >= 0 && r < n && c < n && cells[r * n + c] === me) out.push(...run);
  }
  return out;
}
function refMoves(n, cells, me) { const out = []; for (let i = 0; i < n * n; i++) if (refFlips(n, cells, me, i).length) out.push(i); return out; }
function refPlay(n, cells, me, cell) { const f = refFlips(n, cells, me, cell), next = cells.slice(); next[cell] = me; for (const i of f) next[i] = me; return next; }
function refDiff(cells, me) { let d = 0; for (const v of cells) if (v === me) d++; else if (v) d--; return d; }
// final disc difference (plain count) for `me` to move, best play by both
function brute(n, cells, me, passed = false) {
  const moves = refMoves(n, cells, me);
  if (!moves.length) return passed ? refDiff(cells, me) : -brute(n, cells, 3 - me, true);
  let best = -99;
  for (const m of moves) best = Math.max(best, -brute(n, refPlay(n, cells, me, m), 3 - me));
  return best + 0;
}
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// a random game from the start, stopped when `stopAt` empties are left (or the game ends); uses only the reference rules
function randomPos(n, rng, stopAt) {
  let pos = startPos(n), cells = pos.cells, me = 1;
  for (;;) {
    const emp = cells.filter((v) => !v).length;
    let moves = refMoves(n, cells, me);
    if (!moves.length) { me = 3 - me; moves = refMoves(n, cells, me); if (!moves.length) return null; }
    if (emp <= stopAt) return { size: n, cells, turn: me };
    cells = refPlay(n, cells, me, moves[Math.floor(rng() * moves.length)]); me = 3 - me;
  }
}

// ------------------------------------------------------------------ tests
test("8x8 perft matches the published counts (depth 1 to 9)", () => {
  const want = [4, 12, 56, 244, 1396, 8200, 55092, 390216, 3005288];
  for (let d = 1; d <= want.length; d++) assert.equal(perft(8, d), want[d - 1], "depth " + d);
});

test("6x6 perft matches the plain reference (depth 1 to 6)", () => {
  const refPerft = (n, cells, me, depth, passed) => {
    if (depth === 0) return 1;
    const moves = refMoves(n, cells, me);
    if (!moves.length) return passed ? 1 : refPerft(n, cells, 3 - me, depth - 1, true);
    let t = 0; for (const m of moves) t += refPerft(n, refPlay(n, cells, me, m), 3 - me, depth - 1, false);
    return t;
  };
  for (let d = 1; d <= 6; d++) assert.equal(perft(6, d), refPerft(6, startPos(6).cells, 1, d, false), "depth " + d);
});

test("legal moves and flips match the plain reference all through random games (both sizes)", () => {
  const rng = rngOf(11);
  for (const n of [8, 6]) for (let g = 0; g < 60; g++) {
    let pos = startPos(n);
    while (!pos.over) {
      const want = refMoves(n, pos.cells, pos.turn);
      assert.deepEqual(legalMoves(pos).sort((a, b) => a - b), want);
      const m = want[Math.floor(rng() * want.length)];
      const next = play(pos, m);
      assert.deepEqual(next.cells, refPlay(n, pos.cells, pos.turn, m));
      pos = next;
    }
    assert.equal(refMoves(n, pos.cells, 1).length + refMoves(n, pos.cells, 2).length, 0, "over means nobody can move");
  }
});

test("exact solver = brute force on 240 random endgames (up to 8 empties, both sizes)", () => {
  const rng = rngOf(2026);
  let done = 0, withPass = 0;
  for (const n of [8, 6]) for (let i = 0; i < 120; i++) {
    const p = randomPos(n, rng, 1 + Math.floor(rng() * 8));
    if (!p) { i--; continue; }
    const want = brute(n, p.cells, p.turn);
    const r = pick(p, "top", rng);
    assert.equal(r.exact, true);
    assert.equal(r.score, want, `size ${n} position ${p.cells.join("")} turn ${p.turn}`);
    // the move it picked really reaches that result
    const after = refPlay(n, p.cells, p.turn, r.move);
    assert.equal(0 - brute(n, after, 3 - p.turn), want, "picked move keeps the exact value");
    if (!refMoves(n, after, 3 - p.turn).length) withPass++;
    done++;
  }
  assert.equal(done, 240);
  assert.ok(withPass > 0, "the sample includes forced passes");
});

test("analyse(): every move's exact score = brute force after that move", () => {
  const rng = rngOf(77);
  let moves = 0;
  for (const n of [8, 6]) for (let i = 0; i < 40; i++) {
    const p = randomPos(n, rng, 2 + Math.floor(rng() * 6));
    if (!p) { i--; continue; }
    const a = analyse(p);
    assert.equal(a.exact, true);
    assert.equal(a.empties, p.cells.filter((v) => !v).length);
    assert.deepEqual(a.moves.map((m) => m.move).sort((x, y) => x - y), refMoves(n, p.cells, p.turn));
    for (const m of a.moves) { assert.equal(m.exact, true); assert.equal(m.score, 0 - brute(n, refPlay(n, p.cells, p.turn, m.move), 3 - p.turn)); moves++; }
    assert.equal(a.best, a.moves[0].move);
    assert.equal(a.moves[0].score, Math.max(...a.moves.map((m) => m.score)));
    assert.deepEqual(a.mobility, [refMoves(n, p.cells, 1).length, refMoves(n, p.cells, 2).length]);
  }
  assert.ok(moves > 200);
});

test("deeper solves agree with themselves one move on (12 empties, both sizes) and with brute force at 9 empties", () => {
  const rng = rngOf(404);
  let checked = 0;
  for (const n of [8, 6]) for (let i = 0; i < 8; i++) {
    const p = randomPos(n, rng, 12);
    if (!p) { i--; continue; }
    const a = analyse(p);
    assert.equal(a.exact, true);
    for (const m of a.moves) {
      const child = play(p, m.move);
      let want;
      if (child.over) want = refDiff(child.cells, p.turn);
      else { const r = pick(child, "top", rng); assert.equal(r.exact, true); want = child.turn === p.turn ? r.score : 0 - r.score; }
      assert.equal(m.score, want, `size ${n} ${p.cells.join("")} turn ${p.turn} move ${m.move}`);
      checked++;
    }
  }
  assert.ok(checked > 60);
  for (const n of [8, 6]) for (let i = 0; i < 3; i++) {
    const p = randomPos(n, rng, 9);
    if (!p) { i--; continue; }
    assert.equal(pick(p, "top", rng).score, brute(n, p.cells, p.turn));
  }
});

test("analyse() never says exact above the exact limit, and a tiny node cap gives an estimate, not a claim", () => {
  const rng = rngOf(5);
  for (const n of [8, 6]) {
    const p = randomPos(n, rng, EXACT[n] + 6);
    const a = analyse(p, { nodes: 3000 });
    assert.equal(a.exact, false);
    assert.ok(a.moves.length > 0 && a.moves.every((m) => m.exact === false && Number.isInteger(m.score) && Math.abs(m.score) <= n * n));
    const q = randomPos(n, rng, EXACT[n]);
    const b = analyse(q, { nodes: 3000, exactCap: 50 });   // far too few nodes to prove anything at this depth
    assert.equal(b.exact, false);
    assert.ok(b.moves.some((m) => !m.exact));
  }
});

test("stable discs are a sound lower bound: a disc counted stable never changes colour later", () => {
  const rng = rngOf(99);
  let seen = 0;
  for (const n of [8, 6]) for (let g = 0; g < 150; g++) {
    let pos = startPos(n); const locked = new Map();
    while (!pos.over) {
      const s = stableDiscs(pos);
      assert.equal(s.count[0] + s.count[1], s.cells.length);
      for (const c of s.cells) { if (!locked.has(c)) { locked.set(c, pos.cells[c]); seen++; } }
      for (const [c, col] of locked) assert.equal(pos.cells[c], col, `stable disc at ${c} flipped`);
      const moves = legalMoves(pos);
      pos = play(pos, moves[Math.floor(rng() * moves.length)]);
    }
    for (const [c, col] of locked) assert.equal(pos.cells[c], col);
    // a full board is all stable
    if (pos.cells.every((v) => v)) assert.equal(stableDiscs(pos).cells.length, n * n);
  }
  assert.ok(seen > 1000, "the playouts did reach stable discs");
});

test("every level returns a legal move, and -1 only when the mover must pass", () => {
  const rng = rngOf(3);
  assert.deepEqual(LEVELS.map((l) => l.id), ["easy", "medium", "hard", "top"]);
  for (const n of [8, 6]) for (const lv of ["easy", "medium", "hard"]) {
    let pos = startPos(n);
    while (!pos.over) {
      const r = pick(pos, lv, rng);
      assert.ok(refMoves(n, pos.cells, pos.turn).includes(r.move), lv + " played an illegal move");
      pos = play(pos, r.move);
    }
  }
  // black to move has no move, white has: pick says pass
  const cells = new Array(64).fill(0); cells[0] = 2; cells[1] = 1;   // white a1, black b1: only white can move (c1)
  assert.equal(pick({ size: 8, cells, turn: 1 }, "top").move, -1);
  assert.deepEqual(analyse({ size: 8, cells, turn: 1 }).moves, []);
  assert.equal(pick({ size: 8, cells, turn: 2 }, "top").move, 2);
});
