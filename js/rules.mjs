// Reversi: the rules, on plain arrays (no shared code with the engine, so each checks the other).
// pos = { size, cells: [0 empty | 1 black | 2 white] row-major, turn: 1 | 2, over: bool }
// Black moves first. A move must flip at least one disc. No move = pass. Neither can move = the game ends.
const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];

export function newGame(size = 8) {
  const cells = new Array(size * size).fill(0), h = size / 2;
  cells[(h - 1) * size + (h - 1)] = 2; cells[h * size + h] = 2;       // white on d4 and e5 (8×8)
  cells[(h - 1) * size + h] = 1; cells[h * size + (h - 1)] = 1;       // black on e4 and d5
  return { size, cells, turn: 1, over: false };
}

// the discs that would flip if `who` played on idx ([] = not a legal move)
export function flips(pos, idx, who = pos.turn) {
  const { size, cells } = pos, out = [];
  if (cells[idx] !== 0) return out;
  const r0 = Math.floor(idx / size), c0 = idx % size, opp = 3 - who;
  for (const [dr, dc] of DIRS) {
    const run = [];
    let r = r0 + dr, c = c0 + dc;
    while (r >= 0 && r < size && c >= 0 && c < size && cells[r * size + c] === opp) { run.push(r * size + c); r += dr; c += dc; }
    if (run.length && r >= 0 && r < size && c >= 0 && c < size && cells[r * size + c] === who) out.push(...run);
  }
  return out;
}

export function legalMoves(pos, who = pos.turn) {
  const out = [];
  for (let i = 0; i < pos.cells.length; i++) if (pos.cells[i] === 0 && flips(pos, i, who).length) out.push(i);
  return out;
}

// play idx for the side to move. Returns { pos, flipped, passed } or null if the move is not legal.
// passed = the other side had no move, so the same side moves again. pos.over = neither side can move.
export function play(pos, idx) {
  if (pos.over) return null;
  const flipped = flips(pos, idx, pos.turn);
  if (!flipped.length) return null;
  const cells = pos.cells.slice(), who = pos.turn;
  cells[idx] = who;
  for (const f of flipped) cells[f] = who;
  const next = { size: pos.size, cells, turn: 3 - who, over: false };
  let passed = false;
  if (!legalMoves(next).length) {
    next.turn = who;
    if (legalMoves(next).length) passed = true; else { next.over = true; next.turn = 3 - who; }
  }
  return { pos: next, flipped, passed };
}

export function count(pos) {
  let b = 0, w = 0;
  for (const v of pos.cells) { if (v === 1) b++; else if (v === 2) w++; }
  return { 1: b, 2: w, empty: pos.cells.length - b - w };
}

// 1 = black won, 2 = white won, 0 = draw (most discs wins; empty squares count for nobody)
export function winner(pos) { const c = count(pos); return c[1] > c[2] ? 1 : c[2] > c[1] ? 2 : 0; }

export const sqName = (idx, size) => "abcdefgh"[idx % size] + (Math.floor(idx / size) + 1);
export const sqIndex = (name, size) => (Number(name.slice(1)) - 1) * size + "abcdefgh".indexOf(name[0]);

export function perft(pos, depth) {
  if (depth === 0) return 1;
  const moves = legalMoves(pos);
  if (!moves.length) {
    const other = { ...pos, turn: 3 - pos.turn };
    return legalMoves(other).length ? perft(other, depth - 1) : 1;
  }
  let n = 0;
  for (const m of moves) {
    const cells = pos.cells.slice();
    cells[m] = pos.turn; for (const f of flips(pos, m)) cells[f] = pos.turn;
    n += perft({ size: pos.size, cells, turn: 3 - pos.turn }, depth - 1);
  }
  return n;
}
