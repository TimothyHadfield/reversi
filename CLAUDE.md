# Reversi (8×8 and 6×6, measured computers, exact endgame)

Live: https://timothyhadfield.github.io/reversi/ (repo TimothyHadfield/reversi, Pages from main / root).
Read progress.md first. Tim's global rules and Code Projects/CLAUDE.md apply.

- Plain static site, no build step. `npm test` runs the rules, engine and exact-number tests (node --test, about 15 s). `node tools/mutation-check.mjs` confirms the rules tests can fail. `node tests/arena.mjs --games 100 --topgames 20` measures the computer levels against each other and writes `js/strength-data.mjs` (about 11 minutes). `node tests/challenge-ui.mjs <url>` is the headless challenge-game check (needs a browser slot).
- Only the name "Reversi", the traditional public-domain game. No commercial product's name, board art, wording or look, anywhere (site, docs, commit messages).
- `js/rules.mjs` the rules (plain arrays, pure, any board size). `js/engine.mjs` the computers (bitboards, search, exact endgame solver; shared by node and the page). `js/worker.mjs` runs the engine off the main thread. `js/app.mjs` the page.
- `js/strength-data.mjs` is written only by `node tests/arena.mjs`. Never edit by hand. Re-run it after any change to the engine or the level settings.
- Shared kit copies are UNCHANGED copies: js/fx.js, profile.js, pwa.js, sw.js, css/profile.css, tools/make-icons.mjs, tools/pwa-check.mjs, tools/challenge-check.mjs. Don't edit them here; update from the kit.
- A number is called "exact" on the site only when the solver proved it in that position. Everything else is labelled an estimate.
- Bump `data-version` on the pwa.js script tag in index.html (and the ?v= on css/js) on every deploy that changes files.
