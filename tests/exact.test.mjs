// The "exact" numbers the page shows, checked against a plain search written on rules.mjs (no code shared with the engine).
// node --test tests/exact.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../js/rules.mjs";
const E = await import(process.env.ENGINE || "../js/engine.mjs");   // ENGINE=<file url> points at a broken copy, to see this fail

// final disc difference (who's discs minus the other's) with best play by both sides
function solve(pos, who) {
  if (pos.over) { const c = R.count(pos); return c[who] - c[3 - who]; }
  const mine = pos.turn === who;
  let best = mine ? -99 : 99;
  for (const m of R.legalMoves(pos)) { const v = solve(R.play(pos, m).pos, who); if (mine ? v > best : v < best) best = v; }
  return best;
}

test("every number marked exact equals the plain search, for every legal move (60 positions with 7 to 9 empty, both sizes, passes included)", () => {
  let seed = 31; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
  let checked = 0, passes = 0, signs = new Set();
  for (const size of [6, 8]) for (let g = 0; g < 30; g++) {
    let p = R.newGame(size); const want = 7 + (g % 3);
    while (!p.over && R.count(p).empty > want) { const ms = R.legalMoves(p); p = R.play(p, ms[Math.floor(rnd() * ms.length)]).pos; }
    if (p.over) continue;
    const a = E.analyse({ size, cells: p.cells, turn: p.turn });
    assert.equal(a.exact, true);
    assert.deepEqual(a.moves.map((m) => m.move).sort((x, y) => x - y), R.legalMoves(p));
    let top = -99;
    for (const m of a.moves) {
      const r = R.play(p, m.move); if (r.passed) passes++;
      const v = solve(r.pos, p.turn);
      assert.equal(m.exact, true);
      assert.equal(m.score, v, `size ${size} game ${g} move ${R.sqName(m.move, size)}`);
      top = Math.max(top, v); signs.add(Math.sign(v)); checked++;
    }
    assert.equal(a.moves.find((m) => m.move === a.best).score, top, "best is a top-scoring move");
    assert.deepEqual(a.mobility, [R.legalMoves(p, 1).length, R.legalMoves(p, 2).length]);
  }
  assert.ok(checked > 150 && passes > 0 && signs.size === 3, `moves ${checked}, passes ${passes}, signs ${[...signs]}`);
});
