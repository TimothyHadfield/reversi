// Rules tests on real positions. node --test tests/rules.test.mjs
// RULES=<file url> points the tests at another copy of rules.mjs (tools/mutation-check.mjs uses it to see them fail).
import test from "node:test";
import assert from "node:assert/strict";
import * as E from "../js/engine.mjs";
const R = await import(process.env.RULES || "../js/rules.mjs");

const names = (p, list) => list.map((i) => R.sqName(i, p.size)).sort().join(" ");
const playLine = (size, line) => { let p = R.newGame(size), last = null; for (const m of line.split(" ")) { last = R.play(p, R.sqIndex(m, size)); assert.ok(last, "legal: " + m); p = last.pos; } return { p, last }; };
const pic = (p) => { let s = []; for (let r = 0; r < p.size; r++) s.push(p.cells.slice(r * p.size, (r + 1) * p.size).map((v) => ".XO"[v]).join("")); return s; };

test("start: four discs in the middle, black to move, four legal moves (d3 c4 f5 e6)", () => {
  const p = R.newGame(8);
  assert.deepEqual(pic(p).slice(3, 5), ["...OX...", "...XO..."]);
  assert.equal(p.turn, 1);
  assert.equal(names(p, R.legalMoves(p)), "c4 d3 e6 f5");
  assert.deepEqual(R.count(p), { 1: 2, 2: 2, empty: 60 });
});

test("after black d3, white has exactly c3 e3 c5 and the disc on d4 has flipped", () => {
  const { p, last } = playLine(8, "d3");
  assert.deepEqual(last.flipped.map((i) => R.sqName(i, 8)), ["d4"]);
  assert.equal(p.turn, 2);
  assert.equal(names(p, R.legalMoves(p)), "c3 c5 e3");
  assert.deepEqual(R.count(p), { 1: 4, 2: 1, empty: 59 });
});

test("a square that flips nothing, or is taken, is not a move", () => {
  const p = R.newGame(8);
  assert.equal(R.play(p, R.sqIndex("a1", 8)), null);
  assert.equal(R.play(p, R.sqIndex("d4", 8)), null);
  assert.equal(R.play(p, R.sqIndex("e3", 8)), null);   // next to a disc but brackets nothing
});

test("published move counts from the start (8×8 perft 1 to 7: 4, 12, 56, 244, 1396, 8200, 55092)", () => {
  const want = [4, 12, 56, 244, 1396, 8200, 55092];
  want.forEach((n, i) => assert.equal(R.perft(R.newGame(8), i + 1), n, "depth " + (i + 1)));
});

test("the known 9-move wipe-out (f5 d6 c5 f4 e7 f6 g5 e6 e3): flips in several directions, game over at 13 to 0 with 51 squares empty", () => {
  const { p, last } = playLine(8, "f5 d6 c5 f4 e7 f6 g5 e6 e3");
  assert.deepEqual(last.flipped.map((i) => R.sqName(i, 8)).sort(), ["d4", "e4", "e5", "e6", "f4"]);   // e3 flips down the e file and both diagonals
  assert.deepEqual(pic(p), ["........", "........", "....X...", "...XXX..", "..XXXXX.", "...XXX..", "....X...", "........"]);
  assert.equal(p.over, true);
  assert.equal(last.passed, false);
  assert.deepEqual(R.count(p), { 1: 13, 2: 0, empty: 51 });
  assert.equal(R.winner(p), 1);
  assert.equal(R.play(p, R.sqIndex("a1", 8)), null);
});

test("forced pass: after d3 c3 b3 b2 f5 a3 a1 c1 black has no move, so white moves again (checked by hand)", () => {
  const { p, last } = playLine(8, "d3 c3 b3 b2 f5 a3 a1 c1");
  assert.deepEqual(pic(p).slice(0, 5), ["X.O.....", ".O......", "OOXX....", "...XX...", "...XXX.."]);
  assert.equal(R.legalMoves(p, 1).length, 0);
  assert.equal(last.passed, true);
  assert.equal(p.turn, 2);
  assert.equal(p.over, false);
  assert.equal(names(p, R.legalMoves(p)), "e3 f6");
});

test("6×6 starts with the same four moves around the middle and nothing runs off the smaller board", () => {
  const p = R.newGame(6);
  assert.equal(names(p, R.legalMoves(p)), "b3 c2 d5 e4");
  assert.equal(R.perft(p, 5), 1364);   // differs from 8×8 (1396) once the edge is reached; cross-checked with the engine below
  assert.equal(E.perft(6, 5), 1364);
});

test("a full game ends with every disc counted and the larger count winning", () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  for (const size of [6, 8]) for (let g = 0; g < 30; g++) {
    let p = R.newGame(size), n = 0;
    while (!p.over) { const ms = R.legalMoves(p); assert.ok(ms.length > 0, "the side to move always has a move"); p = R.play(p, ms[Math.floor(rnd() * ms.length)]).pos; n++; }
    const c = R.count(p);
    assert.equal(c[1] + c[2] + c.empty, size * size);
    assert.equal(R.legalMoves(p, 1).length + R.legalMoves(p, 2).length, 0);
    assert.equal(R.winner(p), c[1] > c[2] ? 1 : c[2] > c[1] ? 2 : 0);
    assert.ok(n <= size * size - 4);
  }
});

test("rules.mjs and the engine's bitboards agree move for move through 200 random games (both sizes, passes included)", () => {
  let seed = 99; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  let passes = 0;
  for (const size of [6, 8]) for (let g = 0; g < 100; g++) {
    let p = R.newGame(size), e = E.startPos(size);
    assert.deepEqual(Array.from(e.cells), p.cells);
    while (!p.over) {
      const ms = R.legalMoves(p);
      assert.deepEqual(Array.from(E.legalMoves({ size, cells: p.cells, turn: p.turn })).sort((a, b) => a - b), ms);
      const m = ms[Math.floor(rnd() * ms.length)], r = R.play(p, m), e2 = E.play({ size, cells: p.cells, turn: p.turn }, m);
      if (r.passed) passes++;
      assert.deepEqual(Array.from(e2.cells), r.pos.cells);
      assert.equal(!!e2.over, r.pos.over);
      if (!r.pos.over) assert.equal(e2.turn, r.pos.turn);
      p = r.pos;
    }
  }
  assert.ok(passes > 20, "the sample includes forced passes: " + passes);
});
