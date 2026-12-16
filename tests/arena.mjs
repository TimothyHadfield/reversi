// Reversi arena: measures the computer levels against each other, headless, one process.
//   node tests/arena.mjs                 full run, writes js/strength-data.mjs
//   node tests/arena.mjs --calibrate     only times the exact solve at several empties counts (to choose EXACT in js/engine.mjs); writes nothing
//   options: --games 100 (per pair without Expert)  --topgames 20 (per pair with Expert)  --seed 1
// Every game starts from a random 4-move opening; each opening is played twice with the colours swapped.
// The levels play here exactly as on the site: all their budgets are in nodes, not in time.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { LEVELS, EXACT, TOP_NODES, EXACT_CAP, pick, analyse, startPos, legalMoves, play } from "../js/engine.mjs";

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf("--" + n); return i >= 0 && argv[i + 1] ? Number(argv[i + 1]) : d; };
const GAMES = opt("games", 100), TOPGAMES = opt("topgames", 20), SEED = opt("seed", 1);
function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rng = rngOf(SEED);
const count = (pos, v) => pos.cells.reduce((a, x) => a + (x === v ? 1 : 0), 0);
const emptiesOf = (pos) => count(pos, 0);

function opening(size, plies) {
  for (;;) {
    let pos = startPos(size);
    for (let i = 0; i < plies && !pos.over; i++) { const m = legalMoves(pos); pos = play(pos, m[Math.floor(rng() * m.length)]); }
    if (!pos.over) return pos;
  }
}
const topTimes = [];   // ms of every Expert move
let topNodes = 0, topMs = 0;
// plays one game from `pos`; levels = { 1: id, 2: id }; grab(pos) is called on every position before the move
function playGame(pos, levels, grab) {
  while (!pos.over) {
    if (grab && grab(pos) === true) return null;   // the caller has what it came for
    const lv = levels[pos.turn];
    const t = performance.now(), r = pick(pos, lv, rng), ms = performance.now() - t;
    if (lv === "top") { topTimes.push(ms); topNodes += r.nodes; topMs += ms; }
    pos = play(pos, r.move);
  }
  return count(pos, 1) - count(pos, 2);
}
// times analyse() (every legal move solved exactly) on positions with exactly n empties
function timeExact(positions, exactAt) {
  let worst = 0, sum = 0, allExact = 0, nodes = 0;
  for (const p of positions) {
    const t = performance.now(), a = analyse(p, exactAt ? { exactAt } : {}), ms = performance.now() - t;
    worst = Math.max(worst, ms); sum += ms; nodes += a.nodes; if (a.exact) allExact++;
  }
  return { positions: positions.length, worstMs: Math.round(worst), avgMs: Math.round(sum / positions.length), proven: allExact, nps: Math.round(nodes / sum * 1000) };
}
// positions with exactly n empties and a move to make, from games between two levels
function collect(size, n, want, a, b) {
  const out = [];
  while (out.length < want) {
    const op = opening(size, 4);
    let got = false;
    playGame(op, out.length % 2 ? { 1: a, 2: b } : { 1: b, 2: a }, (p) => { if (!got && emptiesOf(p) === n) { out.push({ size, cells: p.cells.slice(), turn: p.turn }); got = true; } return got; });
  }
  return out.slice(0, want);
}

if (argv.includes("--calibrate")) {
  for (const size of [8, 6]) for (let n = 10; n <= 20; n += 1) {
    const r = timeExact(collect(size, n, 24, "hard", "hard"), n);
    console.log(`size ${size}  ${n} empties: worst ${r.worstMs} ms, average ${r.avgMs} ms, all moves proven in ${r.proven}/${r.positions}, ${r.nps} nodes/s`);
    if (r.worstMs > 4000) break;
  }
  process.exit(0);
}

// ------------------------------------------------------------------ the pairs
const ids = LEVELS.map((l) => l.id);
const pairs = {}, exactPos = [];
const t0 = Date.now();
for (let i = ids.length - 1; i > 0; i--) for (let j = i - 1; j >= 0; j--) {
  const A = ids[i], B = ids[j], n = A === "top" ? TOPGAMES : GAMES;
  let w = 0, d = 0, l = 0, discs = 0;
  for (let g = 0; g < n; g += 2) {
    const op = opening(8, 4);
    for (const aBlack of [true, false]) {
      const grab = A === "top" && B === "hard" ? ((seen) => (p) => { if (!seen.done && emptiesOf(p) === EXACT[8]) { exactPos.push({ size: 8, cells: p.cells.slice(), turn: p.turn }); seen.done = true; } })({}) : null;
      const diff = playGame(op, aBlack ? { 1: A, 2: B } : { 1: B, 2: A }, grab), mine = aBlack ? diff : -diff;
      if (mine > 0) w++; else if (mine < 0) l++; else d++;
      discs += mine;
    }
  }
  pairs[`${A}>${B}`] = { w, d, l, n, discs: Math.round(discs / n * 10) / 10 };
  console.log(`${A} v ${B}: ${w} won, ${d} drawn, ${l} lost of ${n} (average ${pairs[`${A}>${B}`].discs} discs)   [${Math.round((Date.now() - t0) / 1000)} s]`);
}

// ------------------------------------------------------------------ Elo from all pair scores (maximum likelihood, medium = 1200)
const r = Object.fromEntries(ids.map((id) => [id, 0]));
for (let it = 0; it < 4000; it++) {
  const grad = Object.fromEntries(ids.map((id) => [id, 0]));
  for (const [k, p] of Object.entries(pairs)) {
    const [a, b] = k.split(">");
    const s = Math.min(p.n - 0.5, Math.max(0.5, p.w + p.d / 2));           // a clean sweep still gets a finite gap
    const e = p.n / (1 + Math.pow(10, (r[b] - r[a]) / 400));
    grad[a] += s - e; grad[b] -= s - e;
  }
  for (const id of ids) r[id] += grad[id] * 4;
}
const ratings = Object.fromEntries(ids.map((id) => [id, Math.round(r[id] - r.medium + 1200)]));
console.log("ratings", JSON.stringify(ratings));

topTimes.sort((a, b) => a - b);
const topMoveMs = { avg: Math.round(topMs / topTimes.length), worst: Math.round(topTimes[topTimes.length - 1]), moves: topTimes.length }, nps = Math.round(topNodes / topMs * 1000);

// ------------------------------------------------------------------ exact endgame timing (every legal move solved)
const need = 24;
while (exactPos.length < need) exactPos.push(...collect(8, EXACT[8], 1, "top", "hard"));
const e8 = timeExact(exactPos);
const e6 = timeExact(collect(6, EXACT[6], need, "top", "hard"));
console.log("exact 8x8", JSON.stringify(e8)); console.log("exact 6x6", JSON.stringify(e6));
const STRENGTH = {
  measured: new Date().toLocaleDateString("sv"),   // local date, YYYY-MM-DD
  seed: SEED, opening: "random 4 moves, each opening played twice with colours swapped", board: 8,
  budgets: { topNodes: TOP_NODES, exactCap: EXACT_CAP },
  pairs, ratings,
  exact: {
    8: { n: EXACT[8], worstMs: e8.worstMs, avgMs: e8.avgMs, positions: e8.positions, proven: e8.proven, from: "Expert v Hard games" },
    6: { n: EXACT[6], worstMs: e6.worstMs, avgMs: e6.avgMs, positions: e6.positions, proven: e6.proven, from: "Expert v Hard games" },
  },
  topMoveMs, nps,
  machine: "one laptop core, node " + process.version,
  seconds: Math.round((Date.now() - t0) / 1000),
};
const file = join(dirname(fileURLToPath(import.meta.url)), "..", "js", "strength-data.mjs");
writeFileSync(file, "// Written by tests/arena.mjs. Do not edit by hand.\nexport const STRENGTH = " + JSON.stringify(STRENGTH, null, 2) + ";\n");
console.log("wrote js/strength-data.mjs in", STRENGTH.seconds, "s");
