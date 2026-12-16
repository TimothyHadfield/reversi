# The computers: method, sources, results

Measured 2026-12-15 on Tim's laptop (one core, node). Everything here can be re-run:
`node --test tests/engine.test.mjs` (the engine tests), `node tests/arena.mjs` (the levels against each other; writes `js/strength-data.mjs`), `node tests/arena.mjs --calibrate` (how many empty squares the exact solver can afford).

## 1. What "perfect" means here, and what this site does not claim

Perfect play means: from the position on the board, a move after which the best final result is still reachable whatever the opponent answers.

- **8×8 is not solved by this site.** It was reported weakly solved in 2023, with a **draw** as the result of best play by both sides (Hiroki Takizawa, "Othello is Solved", arXiv:2310.19387). That was a very large computation and, as far as a search on 2026-12-15 shows, still a preprint. **This site does not reproduce that result and does not use its data.** On 8×8 the Expert computer is a search with a hand-made evaluation until **15 empty squares** are left. Only from there on are its moves proven best.
- **6×6 is solved, but not by this site either.** Joel Feinstein reported in 1993 that with best play the **second player wins 16–20** (about two weeks of computer time then; confirmed by Takeshita and others in 2016). This site proves 6×6 positions only once **16 or fewer squares are empty**. A new 6×6 game starts with 32 empty squares, so the opening and middle of a 6×6 game are estimates here too, and the 16–20 result is not re-derived.
- **"Exact" on the site** is said per number, and only when the solver finished the proof for that move in that position. If the solver runs out of its budget, the number is shown as an estimate.
- **Which final score.** Exact numbers are the plain disc count on the final board, mover's discs minus opponent's. Empty squares left when neither side can move are not given to the winner (tournament play does give them to the winner). Who wins is the same under both ways of counting.

## 2. Method (`js/engine.mjs`, run in the page by `js/worker.mjs`)

- **Board**: two bitboards (one per colour), each kept as two 32-bit halves so nothing in the search uses big integers. The 6×6 board sits in a corner of the 8×8 one behind a mask, so both sizes run the same code.
- **Middle game**: negascout (alpha-beta with a narrow window after the first move), deepened one move at a time, with a table of positions already searched and move ordering (the table's move, then corners, then the moves that leave the opponent the fewest replies).
- **Evaluation** (hand-set weights, not trained): number of moves each side has, empty squares next to each side's discs, corners, the squares next to an empty corner, discs along an edge that are anchored to an owned corner, the disc count late in the game, and who gets the last move.
- **Endgame**: an exact search to the end of the game, fewest-opponent-replies first, with its own entries in the table and a short cut for the last empty square.
- **Budgets are in positions searched ("nodes"), never in seconds.** So a level plays the same moves on a slow phone as in the arena; the phone only takes longer.
- **Stable discs** shown on the site are a safe lower bound: a disc is counted only if, on each of the four lines through it, the line is full or it sits next to the board's edge or next to an already-counted disc of its own colour.

| Level | What it does |
|---|---|
| Easy | 35% of moves random; otherwise takes the most discs it can right now |
| Medium | searches 2 moves deep with the evaluation |
| Hard | searches 4 moves deep; plays the last 8 empty squares exactly |
| Expert | searches up to 400,000 positions a move (about 9 to 10 moves deep on 8×8); from 15 empties (8×8) or 16 (6×6) plays exactly |

## 3. How it was checked (`tests/engine.test.mjs`, 9 tests)

1. **Move generation against published counts**: the number of move sequences from the 8×8 start at depth 1 to 9 is 4, 12, 56, 244, 1,396, 8,200, 55,092, 390,216, 3,005,288 (the standard "perft" figures for this game). The engine matches all nine.
2. **Against a separate plain program** written inside the test file (an ordinary array board, no shared code): legal moves and flips all through 120 random games on both sizes, and 6×6 move counts to depth 6.
3. **Exact solver against brute force**: 240 random endgames with up to 8 empty squares (120 per size, forced passes included), plus 6 at 9 empties. The solver's value equals a plain exhaustive search every time, and the move it picks really reaches that value.
4. **Per-move numbers**: on 80 more positions every move's exact number equals brute force after that move.
5. **Deeper solves agree with themselves**: at 12 empties, each move's number equals a fresh solve of the position after it (16 positions, both sizes). This is the test that covers the solver's table of earlier results.
6. **No false "exact"**: above the limit, or with a budget far too small, the answer comes back marked as an estimate.
7. **Stable discs**: in 300 random games no disc counted as stable ever changed colour afterwards.
8. **The tests can fail**: five deliberate breaks in a temporary copy of the engine were each caught by at least one test (edge wrap-around guard removed; last-square count off by one; solver's table trusting a bound as a value; stability ignoring a diagonal; a pass ending the game in the solver).

## 4. Results

All from one run of `node tests/arena.mjs --games 100 --topgames 20` (seed 1, 648 s, stored in `js/strength-data.mjs`). 8×8 board. Every game starts from a random 4-move opening, and each opening is played twice with the colours swapped. The levels are deterministic apart from Easy, so the random openings are what makes the games differ.

| Pair | Won | Drawn | Lost | Games | Average final margin |
|---|---|---|---|---|---|
| Expert v Hard | 20 | 0 | 0 | 20 | +39.0 discs |
| Expert v Medium | 20 | 0 | 0 | 20 | +51.1 discs |
| Expert v Easy | 20 | 0 | 0 | 20 | +61.5 discs |
| Hard v Medium | 98 | 0 | 2 | 100 | +33.6 discs |
| Hard v Easy | 100 | 0 | 0 | 100 | +51.4 discs |
| Medium v Easy | 99 | 0 | 1 | 100 | +43.0 discs |

**Ratings** (fitted to all six pairs, Medium fixed at 1200): Easy 518, Medium 1200, Hard 1783, Expert 2226. These are on this site's own scale and say nothing about human ratings. Where one side won every game the fit treats it as half a game short of a sweep, so the gaps above Hard and below Medium are "at least this big", not measured sizes. Twenty games per Expert pair is a small sample: it shows Expert is clearly stronger than Hard, not by how much.

**Expert's thinking time** (1,820 moves in the arena, laptop, other programs running): average 295 ms, worst 3,090 ms. About 512,000 positions a second in the middle game. In a separate short run (4 games per size, Expert v Hard) its middle-game search reached an average depth of 9.6 moves on 8×8 (8 to 13) and 11.9 on 6×6 (11 to 16).

**The exact endgame: how the limits were chosen.** The limit is the largest number of empty squares at which solving *every* legal move exactly stayed under about 2 seconds in the worst case. `node tests/arena.mjs --calibrate` (24 positions per count, from Hard v Hard games) gave these worst cases: 8×8: 14 empties 538 ms, **15 empties 646 ms**, 16 empties 4,357 ms. 6×6: 15 empties 550 ms, **16 empties 1,199 ms**, 17 empties 2,891 ms. So the limits are **15 on 8×8 and 16 on 6×6**.

Measured again at those limits inside the arena run, on 24 positions per size taken from Expert v Hard games (the laptop was busier then):

| Board | Empty squares | Positions | Every move proven | Average | Worst |
|---|---|---|---|---|---|
| 8×8 | 15 | 24 | 24 of 24 | 421 ms | 1,165 ms |
| 6×6 | 16 | 24 | 24 of 24 | 524 ms | 1,837 ms |

One exact attempt may search at most 8,000,000 positions. Past that it gives up and the numbers are shown as estimates. That cap was not reached in any measured position. Choosing only the best move (what Expert does when it plays) is quicker than proving every move (what the on-screen numbers need).

Per-move estimates before the exact limit (what the site shows for each legal move) come from the same search with a full window on every move: average depth 8.4 moves on 8×8 and 10.5 on 6×6, 339 ms and 314 ms on average, 639 ms worst, in that same short run.

## 5. Not verified

- **No phone was timed.** All times are from the laptop in node. A phone is expected to be about as fast or up to 3 times slower; that factor is an expectation, not a measurement.
- The Expert computer was not played against any outside program or rated human, so nothing here says how it compares with them. Strong free programs are far stronger than this one in the middle game.
- The evaluation weights are hand-set and were not tuned.
- The 8×8 draw and the 6×6 16–20 result are cited, not reproduced.
- Ratings from a clean sweep are only a lower bound on the gap.

## 6. Next step

1. A faster endgame solver (ordering by the parity of empty regions, hand-written code for the last 2 to 4 squares, stability cut-offs) to raise the exact limit by several squares in the same time.
2. Win / draw / loss proofs a few squares earlier than the exact count.
3. An evaluation learned from the engine's own solved endgames instead of hand-set weights.
4. 6×6 only: a full solve off-line (GitHub Actions is free for a public repo) stored as a table, which is the one way this site could honestly call a 6×6 computer perfect from the first move.

## Sources

- Hiroki Takizawa, "Othello is Solved", arXiv:2310.19387 (first version 30 October 2023): https://arxiv.org/abs/2310.19387
- Joel Feinstein, "Amenor Wins World 6x6 Championships!", British Othello Federation newsletter, July 1993: https://www.maths.nottingham.ac.uk/plp/pmzjff/Othello/Amenor.html and his page on perfect play on 6×6: https://www.maths.nottingham.ac.uk/plp/pmzjff/Othello/6x6sol.html
- Takeshita and others, "Perfect Play in Miniature Othello" (2016), which confirms the 16–20 result: https://www.springerprofessional.de/perfect-play-in-miniature-othello/2526860
- Both citations were checked by web search on 2026-12-15 (titles, authors, results). The papers themselves were not read in full.
