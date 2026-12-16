// Reversi: the computers. Bitboards as two 32-bit halves (bit = row * 8 + col; lo = rows 0-3, hi = rows 4-7).
// A 6x6 board sits in the top-left corner of the 8x8 one behind a region mask, so one code path serves both sizes.
// Pure module: no DOM, same file in node (tests, arena) and in the page's worker. All budgets are in NODES, never in
// milliseconds, so the arena measures exactly what the site plays.
//
// pos = { size: 6 | 8, cells: Array(size*size) of 0|1|2 row-major, 1 = black (moves first), 2 = white, turn: 1 | 2 }

const clz = Math.clz32, imul = Math.imul;

export const LEVELS = [
  { id: "easy", name: "Easy", blurb: "Grabs the most discs now, with some random moves." },
  { id: "medium", name: "Medium", blurb: "Looks 2 moves ahead for corners and mobility." },
  { id: "hard", name: "Hard", blurb: "Looks 4 moves ahead and plays the last 8 exactly." },
  { id: "top", name: "Expert", blurb: "Searches deep, then solves the endgame exactly." },
];
// empties at or below which 'top' and analyse() try the exact solve (measured by tests/arena.mjs --calibrate)
export const EXACT = { 8: 15, 6: 16 };
export const TOP_NODES = 400000;          // 'top' midgame budget (nodes)
export const EXACT_CAP = 8000000;         // node cap for one exact attempt; past it the answer is an estimate, never "exact"
const CFG = {
  medium: { depth: 2, nodes: Infinity, exact: 0 },
  hard: { depth: 4, nodes: Infinity, exact: 8 },
  top: { depth: 40, nodes: TOP_NODES, exact: -1 },   // exact: -1 = EXACT[size]
};
const EASY_RANDOM = 0.35;

const UNIT = 8;            // evaluation points per disc
const INF = 1000000;

// ------------------------------------------------------------------ bit helpers
const SH = [1, 7, 8, 9];
const MK = [0x7E7E7E7E, 0x7E7E7E7E, -1, 0x7E7E7E7E];
let ML = 0, MH = 0, FL = 0, FH = 0, NL = 0, NH = 0;
let SIZE = 0, RL = 0, RH = 0;
const CORN = new Int32Array(24);   // per corner: sq, x, c1, c2, step1, step2
let CNL = 0, CNH = 0;              // corner mask

function pc(x) {
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return imul((x + (x >>> 4)) & 0x0F0F0F0F, 0x01010101) >>> 24;
}
function has(l, h, sq) { return (sq < 32 ? l >>> sq : h >>> (sq - 32)) & 1; }

function setSize(n) {
  if (n === SIZE) return;
  if (n !== 6 && n !== 8) throw new Error("size must be 6 or 8");
  SIZE = n;
  RL = n === 8 ? -1 : 0x3F3F3F3F; RH = n === 8 ? -1 : 0x00003F3F;
  CNL = 0; CNH = 0;
  let k = 0;
  for (const r0 of [0, n - 1]) for (const c0 of [0, n - 1]) {
    const dr = r0 === 0 ? 1 : -1, dc = c0 === 0 ? 1 : -1, sq = r0 * 8 + c0;
    CORN[k++] = sq; CORN[k++] = (r0 + dr) * 8 + c0 + dc; CORN[k++] = r0 * 8 + c0 + dc; CORN[k++] = (r0 + dr) * 8 + c0;
    CORN[k++] = dc; CORN[k++] = dr * 8;
    if (sq < 32) CNL |= 1 << sq; else CNH |= 1 << (sq - 32);
  }
}

// legal moves of the side (pl, ph) against (ol, oh) -> ML, MH
function genMoves(pl, ph, ol, oh) {
  let ml = 0, mh = 0;
  for (let i = 0; i < 4; i++) {
    const d = SH[i], e = 32 - d, m = MK[i];
    const al = ol & m, ah = oh & m;
    // towards higher bits
    let tl = al & (pl << d), th = ah & ((ph << d) | (pl >>> e));
    if (tl | th) {
      for (let k = 0; k < 5; k++) { const nl = tl << d, nh = (th << d) | (tl >>> e); tl |= al & nl; th |= ah & nh; }
      ml |= tl << d; mh |= (th << d) | (tl >>> e);
    }
    // towards lower bits
    tl = al & ((pl >>> d) | (ph << e)); th = ah & (ph >>> d);
    if (tl | th) {
      for (let k = 0; k < 5; k++) { const nl = (tl >>> d) | (th << e), nh = th >>> d; tl |= al & nl; th |= ah & nh; }
      ml |= (tl >>> d) | (th << e); mh |= th >>> d;
    }
  }
  ML = ml & ~(pl | ol) & RL; MH = mh & ~(ph | oh) & RH;
}

// discs turned by the side (pl, ph) moving on sq -> FL, FH (both 0 = not a legal move)
function getFlips(sq, pl, ph, ol, oh) {
  let bl = 0, bh = 0;
  if (sq < 32) bl = 1 << sq; else bh = 1 << (sq - 32);
  let fl = 0, fh = 0;
  for (let i = 0; i < 4; i++) {
    const d = SH[i], e = 32 - d, m = MK[i];
    const al = ol & m, ah = oh & m;
    let tl = al & (bl << d), th = ah & ((bh << d) | (bl >>> e));
    if (tl | th) {
      for (let k = 0; k < 5; k++) { const nl = tl << d, nh = (th << d) | (tl >>> e); tl |= al & nl; th |= ah & nh; }
      if (((tl << d) & pl) | (((th << d) | (tl >>> e)) & ph)) { fl |= tl; fh |= th; }
    }
    tl = al & ((bl >>> d) | (bh << e)); th = ah & (bh >>> d);
    if (tl | th) {
      for (let k = 0; k < 5; k++) { const nl = (tl >>> d) | (th << e), nh = th >>> d; tl |= al & nl; th |= ah & nh; }
      if ((((tl >>> d) | (th << e)) & pl) | ((th >>> d) & ph)) { fl |= tl; fh |= th; }
    }
  }
  FL = fl; FH = fh;
}

// the 8 neighbours of a set -> NL, NH
function nbrs(l, h) {
  const hl = ((l << 1) & 0xFEFEFEFE) | ((l >>> 1) & 0x7F7F7F7F), hh = ((h << 1) & 0xFEFEFEFE) | ((h >>> 1) & 0x7F7F7F7F);
  const xl = l | hl, xh = h | hh;
  NL = hl | (xl << 8) | (xl >>> 8) | (xh << 24);
  NH = hh | (xh << 8) | (xl >>> 24) | (xh >>> 8);
}

// ------------------------------------------------------------------ evaluation (points, UNIT per disc, mover's view)
function walk(l, h, sq, step) {
  let n = 0;
  for (let k = 1, s = sq + step; k < SIZE; k++, s += step) { if (!has(l, h, s)) break; n++; }
  return n;
}
function evaluate(pl, ph, ol, oh, ml, mh) {
  const my = pc(ml) + pc(mh);
  genMoves(ol, oh, pl, ph);
  const op = pc(ML) + pc(MH);
  const el = ~(pl | ol) & RL, eh = ~(ph | oh) & RH, emp = pc(el) + pc(eh);
  nbrs(ol, oh); const myPot = pc(NL & el) + pc(NH & eh);
  nbrs(pl, ph); const opPot = pc(NL & el) + pc(NH & eh);
  let s = 8 * (my - op) + 3 * (myPot - opPot);
  for (let k = 0; k < 24; k += 6) {
    const sq = CORN[k];
    if (has(pl, ph, sq)) s += 80 + 16 * (walk(pl, ph, sq, CORN[k + 4]) + walk(pl, ph, sq, CORN[k + 5]));
    else if (has(ol, oh, sq)) s -= 80 + 16 * (walk(ol, oh, sq, CORN[k + 4]) + walk(ol, oh, sq, CORN[k + 5]));
    else {
      const x = CORN[k + 1], c1 = CORN[k + 2], c2 = CORN[k + 3];
      s += 40 * (has(ol, oh, x) - has(pl, ph, x)) + 14 * (has(ol, oh, c1) - has(pl, ph, c1) + has(ol, oh, c2) - has(pl, ph, c2));
    }
  }
  const dd = pc(pl) + pc(ph) - pc(ol) - pc(oh);
  if (emp <= 8) s += 5 * dd; else if (emp <= 16) s += 2 * dd; else if (emp > SIZE * SIZE * 0.45) s -= dd;
  if (emp <= 20 && (emp & 1)) s += 6;
  return s;
}

// ------------------------------------------------------------------ transposition table (full key kept: no false hits)
const TT_BITS = 18, TT_MASK = (1 << TT_BITS) - 1;
const TT = new Int32Array((1 << TT_BITS) * 6);   // pl, ph, ol, oh, meta (depth << 8 | flag << 6 | move), value
const SOLVED_DEPTH = 63;
function hashOf(pl, ph, ol, oh) {
  let h = imul(pl, 0x9E3779B1) ^ imul(ph, 0x85EBCA6B) ^ imul(ol, 0xC2B2AE35) ^ imul(oh, 0x27D4EB2F);
  h ^= h >>> 15; h = imul(h, 0x2C1B3C6D); h ^= h >>> 13;
  return (h & TT_MASK) * 6;
}

let nodes = 0, nodeCap = Infinity, aborted = false;
const PLY = 72, W = 40;
const S_SQ = new Int32Array(PLY * W), S_FL = new Int32Array(PLY * W), S_FH = new Int32Array(PLY * W), S_KEY = new Int32Array(PLY * W);

// fills this ply's move list (ordered lazily by the caller); returns the count
function listMoves(pl, ph, ol, oh, ml, mh, ply, ttMove, deep) {
  const base = ply * W; let n = 0;
  while (ml | mh) {
    let sq;
    if (ml) { const b = ml & -ml; sq = 31 - clz(b); ml ^= b; } else { const b = mh & -mh; sq = 63 - clz(b); mh ^= b; }
    getFlips(sq, pl, ph, ol, oh);
    const fl = FL, fh = FH;
    let key;
    if (sq === ttMove) key = -1000;
    else {
      const corner = sq < 32 ? (CNL >>> sq) & 1 : (CNH >>> (sq - 32)) & 1;
      if (deep) {
        let nl = pl | fl, nh = ph | fh;
        if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
        genMoves(ol & ~fl, oh & ~fh, nl, nh);
        key = (pc(ML) + pc(MH)) * 8 - corner * 24;
      } else key = -corner * 24;
    }
    S_SQ[base + n] = sq; S_FL[base + n] = fl; S_FH[base + n] = fh; S_KEY[base + n] = key; n++;
  }
  return n;
}
// brings the lowest key of [i, n) to slot i
function bringBest(base, i, n) {
  let b = i, bk = S_KEY[base + i];
  for (let j = i + 1; j < n; j++) if (S_KEY[base + j] < bk) { bk = S_KEY[base + j]; b = j; }
  if (b !== i) {
    const a = base + i, c = base + b; let t;
    t = S_SQ[a]; S_SQ[a] = S_SQ[c]; S_SQ[c] = t; t = S_FL[a]; S_FL[a] = S_FL[c]; S_FL[c] = t;
    t = S_FH[a]; S_FH[a] = S_FH[c]; S_FH[c] = t; t = S_KEY[a]; S_KEY[a] = S_KEY[c]; S_KEY[c] = t;
  }
}

// ------------------------------------------------------------------ midgame search (negascout, points)
function search(pl, ph, ol, oh, depth, alpha, beta, passed, ply) {
  if (++nodes > nodeCap) { aborted = true; return 0; }
  genMoves(pl, ph, ol, oh);
  const ml = ML, mh = MH;
  if ((ml | mh) === 0) {
    if (passed) return (pc(pl) + pc(ph) - pc(ol) - pc(oh)) * UNIT;   // game over: the real disc difference
    return -search(ol, oh, pl, ph, depth, -beta, -alpha, true, ply + 1);
  }
  if (depth <= 0) return evaluate(pl, ph, ol, oh, ml, mh);
  const hi = hashOf(pl, ph, ol, oh);
  let ttMove = -1;
  if (TT[hi] === pl && TT[hi + 1] === ph && TT[hi + 2] === ol && TT[hi + 3] === oh) {
    const meta = TT[hi + 4], d = meta >> 8;
    ttMove = meta & 63;
    if (d !== SOLVED_DEPTH && d >= depth) {
      const v = TT[hi + 5], f = (meta >> 6) & 3;
      if (f === 1 || (f === 2 && v >= beta) || (f === 3 && v <= alpha)) return v;
    }
  }
  const base = ply * W, n = listMoves(pl, ph, ol, oh, ml, mh, ply, ttMove, depth >= 2);
  const a0 = alpha;
  let best = -INF, bestSq = S_SQ[base];
  for (let i = 0; i < n; i++) {
    bringBest(base, i, n);
    const sq = S_SQ[base + i], fl = S_FL[base + i], fh = S_FH[base + i];
    let nl = pl | fl, nh = ph | fh;
    if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
    const cl = ol & ~fl, ch = oh & ~fh;
    let v;
    if (i === 0) v = -search(cl, ch, nl, nh, depth - 1, -beta, -alpha, false, ply + 1);
    else {
      v = -search(cl, ch, nl, nh, depth - 1, -alpha - 1, -alpha, false, ply + 1);
      if (v > alpha && v < beta && !aborted) v = -search(cl, ch, nl, nh, depth - 1, -beta, -alpha, false, ply + 1);
    }
    if (aborted) return 0;
    if (v > best) { best = v; bestSq = sq; if (v > alpha) { alpha = v; if (v >= beta) break; } }
  }
  TT[hi] = pl; TT[hi + 1] = ph; TT[hi + 2] = ol; TT[hi + 3] = oh;
  TT[hi + 4] = (depth << 8) | ((best <= a0 ? 3 : best >= beta ? 2 : 1) << 6) | bestSq; TT[hi + 5] = best;
  return best;
}

// ------------------------------------------------------------------ exact endgame (plain final disc difference, mover's view)
function solve(pl, ph, ol, oh, alpha, beta, emp, passed, ply) {
  if (++nodes > nodeCap) { aborted = true; return 0; }
  if (emp === 0) return pc(pl) + pc(ph) - pc(ol) - pc(oh);
  if (emp === 1) {
    const el = ~(pl | ol) & RL, eh = ~(ph | oh) & RH, sq = el ? 31 - clz(el) : 63 - clz(eh);
    const d = pc(pl) + pc(ph) - pc(ol) - pc(oh);
    getFlips(sq, pl, ph, ol, oh);
    if (FL | FH) return d + 2 * (pc(FL) + pc(FH)) + 1;
    getFlips(sq, ol, oh, pl, ph);
    if (FL | FH) return d - 2 * (pc(FL) + pc(FH)) - 1;
    return d;
  }
  genMoves(pl, ph, ol, oh);
  let ml = ML, mh = MH;
  if ((ml | mh) === 0) {
    if (passed) return pc(pl) + pc(ph) - pc(ol) - pc(oh);
    return -solve(ol, oh, pl, ph, -beta, -alpha, emp, true, ply + 1);
  }
  if (emp <= 4) {
    let best = -99;
    while (ml | mh) {
      let sq;
      if (ml) { const b = ml & -ml; sq = 31 - clz(b); ml ^= b; } else { const b = mh & -mh; sq = 63 - clz(b); mh ^= b; }
      getFlips(sq, pl, ph, ol, oh);
      const fl = FL, fh = FH;
      let nl = pl | fl, nh = ph | fh;
      if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
      const v = -solve(ol & ~fl, oh & ~fh, nl, nh, -beta, -alpha, emp - 1, false, ply + 1);
      if (v > best) { best = v; if (v > alpha) { alpha = v; if (v >= beta) break; } }
    }
    return best;
  }
  const useTT = emp >= 7;
  let hi = 0, ttMove = -1;
  if (useTT) {
    hi = hashOf(pl, ph, ol, oh);
    if (TT[hi] === pl && TT[hi + 1] === ph && TT[hi + 2] === ol && TT[hi + 3] === oh) {
      const meta = TT[hi + 4];
      ttMove = meta & 63;
      if (meta >> 8 === SOLVED_DEPTH) {
        const v = TT[hi + 5], f = (meta >> 6) & 3;
        if (f === 1 || (f === 2 && v >= beta) || (f === 3 && v <= alpha)) return v;
      }
    }
  }
  const base = ply * W, n = listMoves(pl, ph, ol, oh, ml, mh, ply, ttMove, true);
  const a0 = alpha;
  let best = -99, bestSq = S_SQ[base];
  for (let i = 0; i < n; i++) {
    bringBest(base, i, n);
    const sq = S_SQ[base + i], fl = S_FL[base + i], fh = S_FH[base + i];
    let nl = pl | fl, nh = ph | fh;
    if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
    const v = -solve(ol & ~fl, oh & ~fh, nl, nh, -beta, -alpha, emp - 1, false, ply + 1);
    if (aborted) return 0;
    if (v > best) { best = v; bestSq = sq; if (v > alpha) { alpha = v; if (v >= beta) break; } }
  }
  if (useTT) {
    TT[hi] = pl; TT[hi + 1] = ph; TT[hi + 2] = ol; TT[hi + 3] = oh;
    TT[hi + 4] = (SOLVED_DEPTH << 8) | ((best <= a0 ? 3 : best >= beta ? 2 : 1) << 6) | bestSq; TT[hi + 5] = best;
  }
  return best;
}

// ------------------------------------------------------------------ positions in and out
const sqOf = (cell) => ((cell / SIZE) | 0) * 8 + (cell % SIZE);
const cellOf = (sq) => (sq >> 3) * SIZE + (sq & 7);
function load(pos) {
  const n = pos.size; setSize(n);
  let bl = 0, bh = 0, wl = 0, wh = 0;
  for (let i = 0; i < n * n; i++) {
    const v = pos.cells[i]; if (!v) continue;
    const sq = sqOf(i);
    if (v === 1) { if (sq < 32) bl |= 1 << sq; else bh |= 1 << (sq - 32); }
    else if (sq < 32) wl |= 1 << sq; else wh |= 1 << (sq - 32);
  }
  return pos.turn === 1 ? [bl, bh, wl, wh] : [wl, wh, bl, bh];
}
function rootList(pl, ph, ol, oh) {
  genMoves(pl, ph, ol, oh);
  let ml = ML, mh = MH; const out = [];
  while (ml | mh) {
    let sq;
    if (ml) { const b = ml & -ml; sq = 31 - clz(b); ml ^= b; } else { const b = mh & -mh; sq = 63 - clz(b); mh ^= b; }
    getFlips(sq, pl, ph, ol, oh);
    const fl = FL, fh = FH;
    let nl = pl | fl, nh = ph | fh;
    if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
    const cl = ol & ~fl, ch = oh & ~fh;
    genMoves(cl, ch, nl, nh);
    out.push({ sq, flips: pc(fl) + pc(fh), cl, ch, nl, nh, mob: pc(ML) + pc(MH), score: 0, tmp: 0, val: 0, done: false });
  }
  return out;
}
function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
}
const toDiscs = (pts) => { const lim = SIZE * SIZE; return Math.max(-lim, Math.min(lim, Math.round(pts / UNIT))) + 0; };

// iterative deepening over the root moves. all = true gives every move its own full-window score.
function rootSearch(moves, maxDepth, budget, all, emp) {
  const start = nodes; let done = 0;
  aborted = false;
  for (let d = 1; d <= maxDepth; d++) {
    nodeCap = d === 1 ? Infinity : start + budget;
    let alpha = -INF;
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i]; let v;
      if (all || i === 0) v = -search(m.cl, m.ch, m.nl, m.nh, d - 1, -INF, all ? INF : -alpha, false, 1);
      else {
        v = -search(m.cl, m.ch, m.nl, m.nh, d - 1, -alpha - 1, -alpha, false, 1);
        if (!aborted && v > alpha) v = -search(m.cl, m.ch, m.nl, m.nh, d - 1, -INF, -alpha, false, 1);
      }
      if (aborted) break;
      m.tmp = v; if (v > alpha) alpha = v;
    }
    if (aborted) break;
    for (const m of moves) m.score = m.tmp;
    moves.sort((a, b) => b.score - a.score);
    done = d;
    if (d >= emp) break;
    if ((nodes - start) * 4 > budget) break;
  }
  aborted = false; nodeCap = Infinity;
  return done;
}
// exact values at the root. all = true: every move proven with a full window (m.val, m.done). Returns false if the cap was hit.
function exactRoot(moves, all, emp, cap) {
  const start = nodes;
  aborted = false; nodeCap = start + cap;
  moves.sort((a, b) => a.mob - b.mob);
  let alpha = -65, bestI = -1;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const v = -solve(m.cl, m.ch, m.nl, m.nh, -65, all ? 65 : -alpha, emp - 1, false, 1);
    if (aborted) break;
    m.val = v + 0; m.done = all || v > alpha;   // + 0: never hand out a minus zero
    if (v > alpha) { alpha = v; bestI = i; }
  }
  const ok = !aborted;
  aborted = false; nodeCap = Infinity;
  if (ok && !all) { const b = moves[bestI]; moves.splice(bestI, 1); moves.unshift(b); }
  return ok;
}
function empties(pl, ph, ol, oh) { return pc(~(pl | ol) & RL) + pc(~(ph | oh) & RH); }

// ------------------------------------------------------------------ public: choose a move
export function pick(pos, levelId, rng = Math.random) {
  const [pl, ph, ol, oh] = load(pos);
  const moves = rootList(pl, ph, ol, oh);
  nodes = 0;
  if (!moves.length) return { move: -1, score: 0, exact: false, nodes: 0 };
  shuffle(moves, rng);
  if (levelId === "easy") {
    let m = moves[0];
    if (rng() >= EASY_RANDOM) for (const x of moves) if (x.flips > m.flips) m = x;
    return { move: cellOf(m.sq), score: 0, exact: false, nodes: moves.length };
  }
  const L = CFG[levelId]; if (!L) throw new Error("unknown level " + levelId);
  const emp = empties(pl, ph, ol, oh), ex = L.exact < 0 ? EXACT[SIZE] : L.exact;
  TT.fill(0);
  if (emp <= ex && exactRoot(moves, false, emp, EXACT_CAP)) return { move: cellOf(moves[0].sq), score: moves[0].val, exact: true, nodes, depth: emp };
  if (emp <= ex) TT.fill(0);
  const depth = rootSearch(moves, L.depth, L.nodes, false, emp);
  return { move: cellOf(moves[0].sq), score: toDiscs(moves[0].score), exact: false, nodes, depth };
}

// ------------------------------------------------------------------ public: every legal move's number
export function analyse(pos, opts = {}) {
  const [pl, ph, ol, oh] = load(pos);
  const moves = rootList(pl, ph, ol, oh), emp = empties(pl, ph, ol, oh);
  genMoves(pl, ph, ol, oh); const mine = pc(ML) + pc(MH);
  genMoves(ol, oh, pl, ph); const theirs = pc(ML) + pc(MH);
  const mobility = pos.turn === 1 ? [mine, theirs] : [theirs, mine];
  const stable = stableDiscs(pos).count;
  nodes = 0;
  if (!moves.length) return { moves: [], best: -1, exact: false, depth: 0, nodes: 0, empties: emp, mobility, stable };
  TT.fill(0);
  let depth = 0, allExact = false, total = 0;
  if (emp <= (opts.exactAt || EXACT[SIZE])) {
    allExact = exactRoot(moves, true, emp, opts.exactCap || EXACT_CAP);
    depth = emp; total = nodes;
  }
  if (!allExact) {
    TT.fill(0); nodes = 0;
    depth = rootSearch(moves, 40, opts.nodes || TOP_NODES, true, emp);
    total += nodes;
  }
  const out = moves.map((m) => (m.done ? { move: cellOf(m.sq), score: m.val, exact: true } : { move: cellOf(m.sq), score: toDiscs(m.score), exact: false }));
  out.sort((a, b) => b.score - a.score || (b.exact ? 1 : 0) - (a.exact ? 1 : 0));
  return { moves: out, best: out[0].move, exact: allExact, depth, nodes: total, empties: emp, mobility, stable };
}

// ------------------------------------------------------------------ public: stable discs (a sound lower bound)
// A disc counts only if, on each of the 4 lines through it, the line is full or one neighbour on that line is off the board
// or an already-stable disc of the same colour. Repeated until nothing changes.
export function stableDiscs(pos) {
  const n = pos.size, c = pos.cells, st = new Uint8Array(n * n);
  const rowFull = [], colFull = [], d1Full = [], d2Full = [];
  for (let i = 0; i < n; i++) { rowFull[i] = true; colFull[i] = true; }
  for (let i = 0; i < 2 * n - 1; i++) { d1Full[i] = true; d2Full[i] = true; }
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (!c[r * n + k]) { rowFull[r] = false; colFull[k] = false; d1Full[r - k + n - 1] = false; d2Full[r + k] = false; }
  const safe = (r, k, col) => r < 0 || k < 0 || r >= n || k >= n || (st[r * n + k] === 1 && c[r * n + k] === col);
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
      const i = r * n + k, col = c[i];
      if (!col || st[i]) continue;
      if ((rowFull[r] || safe(r, k - 1, col) || safe(r, k + 1, col)) &&
          (colFull[k] || safe(r - 1, k, col) || safe(r + 1, k, col)) &&
          (d1Full[r - k + n - 1] || safe(r - 1, k - 1, col) || safe(r + 1, k + 1, col)) &&
          (d2Full[r + k] || safe(r - 1, k + 1, col) || safe(r + 1, k - 1, col))) { st[i] = 1; changed = true; }
    }
  }
  const count = [0, 0], cells = [];
  for (let i = 0; i < n * n; i++) if (st[i]) { count[c[i] - 1]++; cells.push(i); }
  return { count, cells };
}

// ------------------------------------------------------------------ public: small helpers (tests, arena)
export function startPos(size = 8) {
  const cells = new Array(size * size).fill(0), h = size / 2;
  cells[(h - 1) * size + h - 1] = 2; cells[h * size + h] = 2; cells[(h - 1) * size + h] = 1; cells[h * size + h - 1] = 1;
  return { size, cells, turn: 1 };
}
export function legalMoves(pos) {
  const [pl, ph, ol, oh] = load(pos);
  genMoves(pl, ph, ol, oh);
  let ml = ML, mh = MH; const out = [];
  while (ml) { const b = ml & -ml; out.push(cellOf(31 - clz(b))); ml ^= b; }
  while (mh) { const b = mh & -mh; out.push(cellOf(63 - clz(b))); mh ^= b; }
  return out;
}
// plays a move (-1 = pass). The returned position has `over: true` when neither side can move; otherwise `turn` is the side
// that moves next (the turn comes straight back when the opponent has to pass).
export function play(pos, move) {
  const cells = pos.cells.slice(), me = pos.turn, you = 3 - me;
  if (move >= 0) {
    const [pl, ph, ol, oh] = load(pos);
    getFlips(sqOf(move), pl, ph, ol, oh);
    let fl = FL, fh = FH;
    if (cells[move] || !(fl | fh)) throw new Error("illegal move " + move);
    cells[move] = me;
    while (fl) { const b = fl & -fl; cells[cellOf(31 - clz(b))] = me; fl ^= b; }
    while (fh) { const b = fh & -fh; cells[cellOf(63 - clz(b))] = me; fh ^= b; }
  }
  const next = { size: pos.size, cells, turn: you };
  if (legalMoves(next).length) return next;
  next.turn = me;
  if (legalMoves(next).length) return next;
  next.over = true;
  return next;
}
export function perft(size, depth) {
  const [pl, ph, ol, oh] = load(startPos(size));
  return perftRec(pl, ph, ol, oh, depth, false);
}
function perftRec(pl, ph, ol, oh, depth, passed) {
  if (depth === 0) return 1;
  genMoves(pl, ph, ol, oh);
  let ml = ML, mh = MH;
  if ((ml | mh) === 0) return passed ? 1 : perftRec(ol, oh, pl, ph, depth - 1, true);
  let n = 0;
  while (ml | mh) {
    let sq;
    if (ml) { const b = ml & -ml; sq = 31 - clz(b); ml ^= b; } else { const b = mh & -mh; sq = 63 - clz(b); mh ^= b; }
    getFlips(sq, pl, ph, ol, oh);
    const fl = FL, fh = FH;
    let nl = pl | fl, nh = ph | fh;
    if (sq < 32) nl |= 1 << sq; else nh |= 1 << (sq - 32);
    n += perftRec(ol & ~fl, oh & ~fh, nl, nh, depth - 1, false);
  }
  return n;
}
