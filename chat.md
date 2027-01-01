# Reversi: chat log (one entry per session, newest first)

## 2027-01-01: kit rollout, build 8 (builder): profile 2.5.2 and fx 1.0.4 swapped in; 19 unit tests pass, page and My stats open without errors at 393 and 1440 (headless).

## 2026-12-30: new-user test fixes, build 3 (builder, manager brief)
- Found by the tester: one tap on New game threw away a running game; Back with Rules or My stats open left the site; "Medium has no move" once stayed on the result.
- Fixed as in `progress.md`; `tests/back-ui.mjs` failed on the old code and passes now.

## 2026-12-15: first build (new-games wave)
- Brief: a new catalog site, Reversi, in the house look; computers measured; live numbers; exact endgame. Tim's ask: "expanding our game catelog".
- Built and pushed in one evening: rules (8×8 and 6×6), 2 players or vs computer, four measured levels, live numbers with exact endgame (15 empty on 8×8, 16 on 6×6), review, Levels tab, game log and challenge games. Live as build 1, commit `fa801a7`.
- A helper wrote the engine, its tests, the arena and `docs/ai-strength.md` while the page was written; `tests/rules.test.mjs` and `tests/exact.test.mjs` check the two halves against each other with no shared code.
- Checks: `npm test` 19 pass; rules mutation check 9 of 9; challenge check all ok; phone and laptop screenshots, local and live.
- Cut: online rooms. Not verified and decisions for Tim: see `progress.md`.
