# Reversi: progress

## START HERE
Built 2026-12-15 in the new-games wave by one builder (plus one helper for the engine). **Live, build 1** (Settings shows "Build 1"); code commit `fa801a7`.

- **2027-01-01, build 8:** kits only, files swapped: profile 2.5.2, fx 1.0.4. Nothing in the game changed.
- **2026-12-30, build 5:** profile kit 2.4.2, files swapped only (games between friends aren't wired here, so that part stays off).
- **2026-12-30, build 3 (new-user test):** New game / Quit asks first once a move has been played (the profile kit's `confirmQuit("g", { always })`, same box as a challenge game: "Quit this game?" Keep playing / Quit); not before the first move. The phone's Back closes Rules, the result and My stats (profile kit 2.3.0, `Profile.backStep` in `openSheet`/`closeSheet`). A message still on screen goes away when a sheet opens. Test: `node tests/back-ui.mjs` (WebKit phone + Chrome laptop).
- Live: https://timothyhadfield.github.io/reversi/ (repo TimothyHadfield/reversi, Pages from main / root)
- Tim's intent: `direction.md`. Computers (what perfect means, method, sources, results): `docs/ai-strength.md`.
- The point of the site: play computers whose strength is measured, and see the number for every legal move, exact near the end.

## What is built
- **Rules** on 8×8 and 6×6 (`js/rules.mjs`, plain arrays): legal moves shown as dots, flips animated, forced pass (the same side goes again, with a note), game ends when neither side can move, disc counts always on screen.
- **Play**: 2 players on one screen, or against a computer as Black or White. Undo (not in a challenge game). Autosave.
- **Computers** (`js/engine.mjs`, in a worker): Easy, Medium, Hard, Expert. Bitboards as two 32-bit halves, alpha-beta with a table and move ordering, mobility / corner / edge-stability evaluation, exact endgame solver. All budgets are in nodes, so the arena measures what the site plays.
- **Live numbers** (Settings switch, off in challenge games): on every square you can play, Expert's number for that move. Exact = solid green / yellow / red (win / draw / lose) with the proven final disc difference; estimate = outlined. Moves and "safe" (stable, a sound lower bound) counts per side. On a laptop a list of every move sits beside the board.
- **Review** after a game: the five costliest moves by Expert's judgement, and the exact discs given up in the solved part.
- **Levels tab**: the measured table, the exact-endgame limits, "Is it perfect?" (no).
- **2026-12-30: game-pwa kit 1.5.0** (build 2): the "New version" check no longer fires on a deploy that didn't happen. A newer server date is only a hint now; the live files must really differ (`js/pwa.js`, `sw.js`, `tools/pwa-check.mjs` copied unchanged).
- **Game log + challenge games** via the `_profile` kit (game id `reversi`). PWA kit, sound and motion kit, house look.

## Numbers (2026-12-15, `node tests/arena.mjs --games 100 --topgames 20`, 8×8, random 4-move openings played with both colours)
| Pair | Won | Drawn | Lost | Games | Avg discs |
|---|---|---|---|---|---|
| Expert v Hard | 20 | 0 | 0 | 20 | +39.0 |
| Expert v Medium | 20 | 0 | 0 | 20 | +51.1 |
| Expert v Easy | 20 | 0 | 0 | 20 | +61.5 |
| Hard v Medium | 98 | 0 | 2 | 100 | +33.6 |
| Hard v Easy | 100 | 0 | 0 | 100 | +51.4 |
| Medium v Easy | 99 | 0 | 1 | 100 | +43.0 |

- Ratings (Medium fixed at 1200): Easy 518, Hard 1783, Expert 2226. Clean sweeps make the outer ones floors, not measurements.
- Expert: 400,000 nodes a move (295 ms average, 3.1 s worst on this laptop while it was busy), then exact.
- **Exact endgame, every legal move proven:** 8×8 from 15 empty (421 ms average, 1.2 s worst over 24 positions); 6×6 from 16 empty (524 ms average, 1.8 s worst over 24). One exact attempt is capped at 8,000,000 nodes; past that the number is shown as an estimate. The cap was never hit.
- 8×8 was reported weakly solved as a draw in 2023 (Takizawa, arXiv:2310.19387). **This site does not reproduce that.** 6×6 is solved (Feinstein 1993: second player wins 16–20); this site proves only positions with 16 or fewer empty.

## Checks run (all 2026-12-15)
- `npm test`: 19 pass, 0 fail (rules 9, engine 9, exact 1; about 15 s).
- `node tools/mutation-check.mjs`: 9 breaks of the rules, 9 caught. Engine: five breaks caught by the helper in a scratch copy; `tests/exact.test.mjs` seen failing on two more (last-square count off by one; empty squares given to the winner).
- `node tests/challenge-ui.mjs http://127.0.0.1:<port>/`: all ok (WebKit 393 px full run, Chromium 1280 px short run), local server.
- phone-view (WebKit 393×659 and 1440×900), local and live: no console errors, no failed requests, no sideways or page scroll. Screens looked at: setup, 8×8 game with estimates, exact endgame, result with review, 6×6 two-player game, Levels, Settings, laptop game.

## NOT verified
- A real iPhone (only Safari's engine headless): the module worker, home-screen install, sound, haptics, and how long the exact solve takes on a phone (timed on a laptop only).
- `node tools/pwa-check.mjs` was not run (no `tests/pwa-check.json` yet), so offline play and the update prompt are untested.
- The 6×6 levels were not arena-measured; the ratings shown are from 8×8. Expert pairings have only 20 games each. Expert was never compared with an outside program. Evaluation weights are hand-set.
- The estimate scale is not calibrated (an estimate of +28 was seen with 29 empty on 6×6). Estimates are labelled as estimates everywhere.
- Not looked at in a browser: the flip animation in motion, the pass note, a drawn game's result screen, phone on its side. (Undo was checked: 4 moves back to 2, your turn again.)
- The two cited papers were confirmed by web search, not read in full.

## Decisions waiting for Tim (defaults are in place)
1. Level names Easy / Medium / Hard / Expert.
2. The third tab is called "Levels" (the measured numbers).
3. Numbers are on by default (off in challenge games). Stable discs are called "safe".
4. Green board with a wood frame; icon colours.
5. Most discs wins; empty squares count for nobody (the other common rule gives them to the winner).
6. A new game starts on Medium, playing Black.

## Cut
- Online friend rooms (`_online`), a daily game, a coach/tutorial, an opening book. Nothing of these is started.

## Next step for the computers
- A trained pattern evaluation and an opening book would lift Expert in the middle game; more arena games for Expert (run in GitHub Actions); measure 6×6; time the exact solve on a real phone and move the limits if needed.

## Standing instructions
- Only the name "Reversi". No commercial product's name, board art, wording or look, anywhere (site, docs, commit messages; a cited paper's title is the one exception).
- Shared kit files are unchanged copies (list in `CLAUDE.md`).
- "Exact" is said only where the solver proved it.
- After any engine or level change: `npm test`, then `node tests/arena.mjs` (about 11 minutes, one process), then bump `data-version` and the `?v=` tags.

## Traps
- The parent folder is not a repo: run git only inside `Reversi` (or its worktree).
- `js/strength-data.mjs` is written by the arena; never edit by hand. `js/app.mjs` keeps its own copy of the level names so the page opens without loading the engine on the main thread: keep it in step with `LEVELS` in `js/engine.mjs`.
- The page's start layout and the engine's must match (white on d4 and e5); `tests/rules.test.mjs` checks them against each other.
- Node's test runner prints the "spec" format by default: anything that parses test output must pass `--test-reporter=tap`.
- A mutant that changes dead code proves nothing: the solver never reaches `emp === 0` in practice (the last square is a special case).

## Rejected
- (none yet)
