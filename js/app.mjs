// Reversi: the page. Setup, the board, the live numbers from the engine (in a worker), results and review, levels, settings.
import * as R from "./rules.mjs";
import { STRENGTH } from "./strength-data.mjs";

const FX = window.FX, Profile = window.Profile;
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const BUILD = (document.querySelector("script[data-version]") || { dataset: {} }).dataset.version || "0";
// the same list as js/engine.mjs LEVELS (kept here so the page opens without loading the engine on the main thread)
const LEVELS = [{ id: "easy", name: "Easy" }, { id: "medium", name: "Medium" }, { id: "hard", name: "Hard" }, { id: "top", name: "Expert" }];
const LEVEL_NAME = Object.fromEntries(LEVELS.map((l) => [l.id, l.name]));
const EXACT = { 8: (STRENGTH.exact[8] || {}).n, 6: (STRENGTH.exact[6] || {}).n };
const COL = { 1: "Black", 2: "White" };
const sgn = (v) => (v > 0 ? "+" + v : v < 0 ? "−" + -v : "0");

// ------------------------------------------------------------------ storage (always try/catch)
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};
const SET_DEF = { size: 8, vs: "computer", level: "medium", colour: 1, numbers: true, speed: "normal" };
const settings = Object.assign({}, SET_DEF, store.get("reversi:settings", {}));
if (settings.size !== 6) settings.size = 8;
if (!LEVEL_NAME[settings.level]) settings.level = "medium";
if (settings.colour !== 2) settings.colour = 1;
if (settings.vs !== "friends") settings.vs = "computer";
const saveSettings = () => store.set("reversi:settings", settings);

// ------------------------------------------------------------------ the engine, in a worker (main thread only if workers are not available)
let worker = null, wseq = 0, direct = null;
const waiting = new Map();
function startWorker() {
  try {
    worker = new Worker("js/worker.mjs?v=" + BUILD, { type: "module" });
    worker.onmessage = (e) => { const m = e.data || {}, w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.ok) w.res(m.result); else w.rej(new Error(m.error)); };
    worker.onerror = () => { worker = null; const all = [...waiting.values()]; waiting.clear(); all.forEach((w) => runDirect(w.msg).then(w.res, w.rej)); };
  } catch (e) { worker = null; }
}
async function runDirect(msg) {
  if (!direct) direct = await import("./engine.mjs");
  await wait(20);
  return msg.cmd === "pick" ? direct.pick(msg.pos, msg.level) : direct.analyse(msg.pos, msg.nodes ? { nodes: msg.nodes } : {});
}
function ask(cmd, pos, extra = {}) {
  const msg = Object.assign({ id: ++wseq, cmd, pos: { size: pos.size, cells: pos.cells, turn: pos.turn } }, extra);
  if (!worker) return runDirect(msg);
  return new Promise((res, rej) => { waiting.set(msg.id, { res, rej, msg }); worker.postMessage(msg); });
}

// ------------------------------------------------------------------ game holder
// G.pos = rules position; G.hist = [{ cells, turn, move, flipped, passed }] (the position BEFORE each move); G.kind = computer | friends; G.human = the person's colour
let G = null, busy = false, gen = 0, tab = "play", ana = { key: "", a: null, wait: false }, animate = false, finishedShown = "", passNote = "";
function saveGame() { if (G) store.set("reversi:game", G); }
const isChal = () => !!(Profile && G && Profile.isChallenge("g"));
const speed = (ms) => (settings.speed === "fast" || (FX && FX.settings && FX.settings.animSpeed === "fast") ? Math.round(ms * 0.4) : ms);
const humanTurn = () => !!G && !G.pos.over && (G.kind === "friends" || G.pos.turn === G.human);
const numbersOn = () => settings.numbers && !isChal();
const variantOf = (g) => `${g.pos.size}×${g.pos.size}`;
const nameOf = (c) => (!G || G.kind === "friends" ? COL[c] : c === G.human ? "You" : LEVEL_NAME[G.level]);
const sound = (n) => { try { FX && FX.play(n); } catch (e) { /* no sound */ } };

function startGame() {
  gen++; busy = false; finishedShown = ""; passNote = ""; ana = { key: "", a: null, wait: false };
  G = { v: 1, gid: Date.now().toString(36), pos: R.newGame(settings.size), hist: [], kind: settings.vs, human: settings.vs === "computer" ? settings.colour : null, level: settings.level, recorded: false, fresh: true, help: false };
  saveGame(); renderPlay(); schedule();
}
function quitGame() {
  gen++; busy = false;
  if (Profile && G && !G.pos.over) { try { Profile.abandon("g"); } catch (e) { /* ignore */ } }
  G = null; store.del("reversi:game"); closeSheet(); setTab("play");
}

// ------------------------------------------------------------------ game log + challenge games (profile kit 2.0)
const LOG = { scoreName: "Discs", othersName: "Opponent", roundsName: "Moves", seatTitle: "Colour", seats: { 1: "Black (first)", 2: "White" },
  note: "Numbers and Undo are off in a challenge game. Quitting is a loss.", x: { lost: { name: "Discs given up", dp: 0 } } };
function logSync() {
  if (!Profile) return;
  try {
    if (!G) { Profile.settle(false); return; }
    if (G.pos.over || G.recorded) return;
    const comp = G.kind === "computer";
    Profile.begin({ key: String(G.gid), mode: G.kind, level: comp ? G.level : null, players: 2, seat: comp ? G.human : null, variant: variantOf(G), opp: comp ? [G.level] : [], challenge: G.fresh && comp ? undefined : false });
  } catch (e) { /* stats never break the game */ }
}

// ------------------------------------------------------------------ moves
function applyMove(idx) {
  const r = R.play(G.pos, idx);
  if (!r) return false;
  const who = G.pos.turn;
  G.hist.push({ cells: G.pos.cells, turn: who, move: idx, flipped: r.flipped, passed: r.passed });
  G.pos = r.pos; G.fresh = false;
  passNote = r.passed ? `${nameOf(3 - who)} ${nameOf(3 - who) === "You" ? "have" : "has"} no move: ${nameOf(who)} ${nameOf(who) === "You" ? "go" : "goes"} again` : "";
  saveGame(); sound("chips");
  busy = !G.pos.over && !humanTurn();
  animate = true; renderGame(); animate = false;
  if (passNote) toast(passNote);
  if (G.pos.over) { busy = false; finish(); } else schedule();
  return true;
}
function schedule() {
  if (!G || G.pos.over) return;
  if (humanTurn()) { busy = false; requestNumbers(); return; }
  const g = gen, t0 = Date.now();
  busy = true; renderStatus();
  ask("pick", G.pos, { level: G.level }).then(async (r) => {
    const left = speed(650) - (Date.now() - t0);
    if (left > 0) await wait(left);
    if (g !== gen || !G) return;
    let m = r && r.move;
    if (!(m >= 0) || !R.flips(G.pos, m).length) m = R.legalMoves(G.pos)[0];
    applyMove(m);
  }).catch(() => { if (g === gen && G) applyMove(R.legalMoves(G.pos)[0]); });
}
function tapCell(idx) {
  if (!G || busy || !humanTurn()) return;
  if (!R.flips(G.pos, idx).length) return;
  if (numbersOn() && ana.a && ana.key === posKey()) G.help = true;
  applyMove(idx);
}
function undo() {
  if (!G || !G.hist.length || isChal() || busy && !G.pos.over) return;
  if (G.recorded) return;
  gen++; busy = false;
  let h = G.hist.pop();
  if (G.kind === "computer") while (h.turn !== G.human && G.hist.length) h = G.hist.pop();
  G.pos = { size: G.pos.size, cells: h.cells, turn: h.turn, over: false };
  if (Profile) { try { Profile.used("undo"); } catch (e) { /* ignore */ } }
  passNote = ""; saveGame(); renderGame(); schedule();
}

// ------------------------------------------------------------------ the numbers
const posKey = () => (G ? G.gid + ":" + G.hist.length + ":" + G.pos.turn : "");
function requestNumbers() {
  if (!G || G.pos.over || !numbersOn() || !humanTurn()) return;
  const key = posKey();
  if (ana.key === key) return;
  ana = { key, a: null, wait: true };
  renderNumline();
  ask("analyse", G.pos).then((a) => { if (ana.key !== key || posKey() !== key) return; ana.a = a; ana.wait = false; if (tab === "play" && G) renderGame(); }).catch(() => { if (ana.key === key) { ana.wait = false; renderNumline(); } });
}
const numbersNow = () => (G && numbersOn() && humanTurn() && ana.key === posKey() ? ana.a : null);
const cls = (s) => (s > 0 ? "win" : s < 0 ? "loss" : "draw");

// ------------------------------------------------------------------ the end
function finish() {
  const key = G.gid + ":" + G.hist.length;
  if (finishedShown === key) return;
  finishedShown = key;
  const c = R.count(G.pos), w = R.winner(G.pos), comp = G.kind === "computer";
  if (!G.recorded && Profile) {
    G.recorded = true; saveGame();
    try {
      Profile.recordResult({
        mode: G.kind, level: comp ? G.level : undefined, won: comp ? w === G.human : null, draw: comp && w === 0, score: comp ? c[G.human] : undefined,
        extra: { size: G.pos.size, margin: comp ? c[G.human] - c[3 - G.human] : 0, beatTop: comp && w === G.human && G.level === "top", wipe: comp && c[3 - G.human] === 0, help: !!G.help },
        log: { slot: "g", players: 2, rounds: G.hist.length, variant: variantOf(G), seat: comp ? G.human : undefined, score: comp ? c[G.human] : undefined, others: comp ? [c[3 - G.human]] : undefined, opp: comp ? [G.level] : [], help: G.help ? "numbers" : undefined },
      });
    } catch (e) { /* stats must never break the game */ }
  }
  renderGame();
  setTimeout(() => { try { FX && FX.celebrate({ kind: !comp || w === G.human ? "win" : w === 0 ? "win" : "lose" }); } catch (e) { /* ignore */ } }, 300);
  setTimeout(() => { if (G && G.pos.over && finishedShown === key && !$(".sheet-back")) showResults(); }, speed(1300));
}
function resultLine() {
  const c = R.count(G.pos), w = R.winner(G.pos);
  if (w === 0) return "Draw";
  return G.kind === "computer" ? (w === G.human ? "You win" : LEVEL_NAME[G.level] + " wins") : COL[w] + " wins";
}
function showResults() {
  const c = R.count(G.pos);
  openSheet(`<div class="row"><h3 class="grow">${esc(resultLine())}</h3><button class="btn small" data-act="close">Close</button></div>
    <div class="result-score"><span class="di b"></span><span>${c[1]}</span><span class="muted">–</span><span>${c[2]}</span><span class="di w"></span></div>
    ${c.empty ? `<p class="small muted" style="text-align:center">${c.empty} empty: neither side could move.</p>` : ""}
    <div id="review"><button class="btn" data-act="review" style="width:100%">Review my moves <span class="q" data-pop="Expert looks at every position again and lists the moves that gave up the most discs. Near the end the numbers are exact; earlier they are its estimate." aria-label="What is this?">?</span></button></div>
    <div class="starts"><button class="btn" data-act="setup">New game</button><button class="btn warm" data-act="again">Play again</button></div>`);
}
// after a game: the moves that cost the most, by Expert's judgement
async function runReview() {
  const box = $("#review"); if (!box || !G) return;
  const g = gen, mine = G.hist.map((h, i) => ({ h, i })).filter((x) => G.kind === "friends" || x.h.turn === G.human), out = [];
  let exactN = 0;
  for (let k = 0; k < mine.length; k++) {
    if (g !== gen || !$("#review")) return;
    $("#review").innerHTML = `<div class="given"><span class="muted">Checking move ${k + 1} of ${mine.length}…</span></div>`;
    const { h, i } = mine[k];
    let a; try { a = await ask("analyse", { size: G.pos.size, cells: h.cells, turn: h.turn }, { nodes: 120000 }); } catch (e) { continue; }
    const played = a.moves.find((m) => m.move === h.move), best = a.moves.reduce((b, m) => (b == null || m.score > b.score ? m : b), null);
    if (!played || !best) continue;
    if (a.exact) exactN++;
    out.push({ n: i + 1, who: h.turn, move: h.move, best: best.move, lost: Math.max(0, best.score - played.score), exact: a.exact });
  }
  if (g !== gen || !$("#review")) return;
  const exact = out.filter((x) => x.exact), total = exact.reduce((s, x) => s + x.lost, 0), worst = out.filter((x) => x.lost > 0).sort((a, b) => b.lost - a.lost).slice(0, 5), size = G.pos.size;
  $("#review").innerHTML = `<div class="given"><span class="big">${exact.length ? `Last ${exact.length} moves: ${total} disc${total === 1 ? "" : "s"} given up (exact)` : "Costliest moves"}</span>
    ${worst.length ? worst.map((x) => `<span class="w"><span>Move ${x.n}${G.kind === "friends" ? " · " + COL[x.who] : ""}: ${R.sqName(x.move, size)}, best was ${R.sqName(x.best, size)}</span><b class="bad">−${x.lost}${x.exact ? "" : " est."}</b></span>`).join("") : `<span class="good">No move lost anything by Expert's count.</span>`}
    <span class="muted small">${exactN} of ${out.length} positions were solved exactly; the rest are Expert's estimate.</span></div>`;
}

// ------------------------------------------------------------------ setup screen
function renderSetup() {
  const lv = STRENGTH.ratings || {}, comp = settings.vs === "computer";
  $("#v-play").innerHTML = `<div class="setup">
    <div class="hero"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a><span class="di w" style="width:30px;height:30px;border-radius:50%"></span><h1>REVERSI</h1><span class="di b" style="width:30px;height:30px;border-radius:50%"></span></div>
    <div class="lbl-row"><span class="label">Board</span></div>
    <div class="seg"><button data-size="8" aria-pressed="${settings.size === 8}">8 × 8</button><button data-size="6" aria-pressed="${settings.size === 6}">6 × 6</button></div>
    <div class="lbl-row"><span class="label">Against</span></div>
    <div class="seg"><button data-vs="computer" aria-pressed="${comp}">Computer</button><button data-vs="friends" aria-pressed="${!comp}">2 players</button></div>
    ${comp ? `<div class="lbl-row"><span class="label">Level</span><button class="q" data-pop="Measured in ${pairTotal()} games between the levels on 8×8. Ratings: ${LEVELS.map((l) => l.name + " " + lv[l.id]).join(", ")}. See the Levels tab." aria-label="How strong?">?</button></div>
    <div class="seg">${LEVELS.map((l) => `<button data-level="${l.id}" aria-pressed="${settings.level === l.id}">${l.name}</button>`).join("")}</div>
    <div class="lbl-row"><span class="label">You play</span></div>
    <div class="seg"><button data-colour="1" aria-pressed="${settings.colour === 1}">Black (first)</button><button data-colour="2" aria-pressed="${settings.colour === 2}">White</button></div>
    ${Profile ? Profile.challengeHTML() : ""}` : ""}
    <div class="starts" style="grid-template-columns:1fr"><button class="btn big warm" data-act="play">Play</button></div>
    <div class="links"><button class="btn small ghost" data-act="rules">Rules</button><button class="btn small ghost pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button></div>
  </div>`;
}
const pairTotal = () => Object.values(STRENGTH.pairs || {}).reduce((s, p) => s + p.n, 0);

// ------------------------------------------------------------------ the table
function sidesHTML() {
  const p = G.pos, c = R.count(p), a = numbersNow(), show = numbersOn() && !p.over;
  const mob = { 1: R.legalMoves(p, 1).length, 2: R.legalMoves(p, 2).length };
  const stab = a && a.stable ? { 1: a.stable[0], 2: a.stable[1] } : null;
  return [1, 2].map((k) => `<div class="side${!p.over && p.turn === k ? " cur" : ""}"><span class="di ${k === 1 ? "b" : "w"}"></span><b>${c[k]}</b><span class="who">${esc(nameOf(k))}</span>
    <span class="mini">${show ? `${mob[k]} move${mob[k] === 1 ? "" : "s"} · ${stab ? stab[k] : "…"} safe` : ""}</span></div>`).join("");
}
function statusText() {
  if (!G) return "";
  const p = G.pos;
  if (p.over) { const c = R.count(p); return `${resultLine()} ${Math.max(c[1], c[2])}–${Math.min(c[1], c[2])}`; }
  if (G.kind === "computer") return p.turn === G.human ? (passNote ? "No move for " + LEVEL_NAME[G.level] + ": your move again" : "Your move") : (passNote ? "You have no move: " : "") + LEVEL_NAME[G.level] + " is thinking";
  return (passNote ? COL[3 - p.turn] + " has no move: " : "") + COL[p.turn] + " to move";
}
function numlineHTML() {
  if (!G || G.pos.over) return "";
  if (isChal()) return `Challenge game: numbers off`;
  if (!settings.numbers) return "";
  if (!humanTurn()) return "";
  const a = numbersNow();
  if (!a) return ana.wait ? "Working out the numbers…" : "";
  const help = `<button class="q" data-pop="${a.exact ? "Solved to the end: the final disc difference for the side to move if both play perfectly after that move. Green wins, yellow draws, red loses." : `Expert's estimate of the final disc difference (search depth ${a.depth}). Not proven. With ${EXACT[G.pos.size]} or fewer squares empty the numbers become exact.`}" aria-label="What are the numbers?">?</button>`;
  return a.exact ? `<b>Exact</b> final disc difference ${help}` : `<b>Estimate</b> by Expert · ${a.empties} empty, exact from ${EXACT[G.pos.size]} ${help}`;
}
function boardHTML() {
  const p = G.pos, n = p.size, last = G.hist[G.hist.length - 1], a = numbersNow();
  const legal = humanTurn() && !busy ? R.legalMoves(p) : [], score = new Map();
  if (a) a.moves.forEach((m) => score.set(m.move, m));
  let h = "";
  for (let i = 0; i < n * n; i++) {
    const v = p.cells[i], can = legal.includes(i);
    let inner = "";
    if (v) inner = `<span class="disc ${v === 1 ? "b" : "w"}${last && last.move === i ? " last" + (animate ? " pop" : "") : ""}${animate && last && last.flipped.includes(i) ? " flip" : ""}"></span>`;
    else if (can) { const m = score.get(i); inner = m ? `<span class="mv ${cls(m.score)}${m.exact ? "" : " est"}${a.best === i ? " best" : ""}">${sgn(m.score)}</span>` : `<span class="hint${p.turn === 1 ? " b" : ""}"></span>`; }
    h += `<button class="cell${can ? " can" : ""}" data-cell="${i}" aria-label="${R.sqName(i, n)}${v ? " " + COL[v] : ""}">${inner}</button>`;
  }
  return `<div class="board" style="--n:${n}">${h}</div>`;
}
function movesHTML() {
  const a = numbersNow(); if (!a || !a.moves.length) return "";
  const n = G.pos.size, list = a.moves.slice().sort((x, y) => y.score - x.score);
  return `<span class="label">${a.exact ? "Exact" : "Estimate"} · every move</span><div class="klist">${list.map((m) => `<button class="mrow" data-cell="${m.move}"><span>${R.sqName(m.move, n)}</span><span class="muted">${m.exact ? (m.score > 0 ? "wins" : m.score < 0 ? "loses" : "draws") : ""}</span><span class="s ${cls(m.score)}">${sgn(m.score)}</span></button>`).join("")}</div>`;
}
function renderStatus() { const s = $(".status"); if (s) s.innerHTML = esc(statusText()) + (isChal() ? " " + Profile.markHTML("g") : ""); }
function renderNumline() { const s = $(".numline"); if (s) s.innerHTML = numlineHTML(); }
function renderGame() {
  logSync();
  const over = G.pos.over, chal = isChal();
  $("#v-play").innerHTML = `<div class="game">
    <div class="sides"><a class="hub" href="../" aria-label="All games"><img src="icon.svg" alt=""></a>${sidesHTML()}</div>
    <div class="status"></div>
    <div class="boardwrap">${boardHTML()}</div>
    <div class="numline"></div>
    <div class="moves">${movesHTML()}</div>
    <div class="actions">${over ? `<button class="btn" data-act="results">Result</button><button class="btn warm" data-act="again">Play again</button>`
      : `<button class="btn" data-act="undo" ${chal || !G.hist.length ? "disabled" : ""}>Undo</button><button class="btn" data-act="rules">Rules</button><button class="btn" data-act="quit">New game</button>`}</div>
  </div>`;
  renderStatus(); renderNumline();
}
function renderPlay() { if (G) { renderGame(); if (G.pos.over) finish(); } else { logSync(); renderSetup(); } if (Profile && Profile.refreshChallenge) Profile.refreshChallenge(); }

// ------------------------------------------------------------------ levels (the measured numbers)
function renderLevels() {
  const P = STRENGTH.pairs || {}, r = STRENGTH.ratings || {}, ex = STRENGTH.exact || {};
  const row = (k) => { const p = P[k]; if (!p) return ""; const [a, b] = k.split(">"); return `<tr><td>${LEVEL_NAME[a]} v ${LEVEL_NAME[b]}</td><td><b>${p.w}</b></td><td>${p.d}</td><td>${p.l}</td><td>${p.n}</td><td>${sgn(p.discs)}</td></tr>`; };
  $("#v-levels").innerHTML = `<div class="page">
    <div class="odds-grid">
    <div class="panel"><div class="row"><h2 class="grow">The computers, measured</h2><button class="q" data-pop="Whole games between the levels on 8×8, ${esc(STRENGTH.opening || "")}. Rating: Medium is fixed at 1200; a level that never lost a pairing is only known to be at least this strong. 6×6 was not measured." aria-label="How measured?">?</button></div>
      <table class="nums"><thead><tr><th>Level</th><th>Rating</th><th>What it does</th></tr></thead><tbody>
      ${LEVELS.map((l) => `<tr><td>${l.name}</td><td><b>${r[l.id] ?? ""}</b></td><td class="muted" style="white-space:normal">${WHAT[l.id]}</td></tr>`).join("")}</tbody></table>
      <table class="nums"><thead><tr><th>Games</th><th>Won</th><th>Drawn</th><th>Lost</th><th>Played</th><th>Avg discs</th></tr></thead><tbody>
      ${Object.keys(P).map(row).join("")}</tbody></table>
      <span class="muted small">Measured ${esc(STRENGTH.measured || "")}. Expert's games are few (20 a pairing): it won them all, so its rating is a floor.</span></div>
    <div class="panel"><div class="row"><h2 class="grow">Exact endgame</h2><button class="q" data-pop="With this many squares empty or fewer, every legal move is searched to the end of the game, so its number is the proven final disc difference. If a search ever runs past its limit the number is shown as an estimate instead." aria-label="What is exact?">?</button></div>
      <table class="nums"><thead><tr><th>Board</th><th>Exact from</th><th>Slowest</th><th>Positions</th></tr></thead><tbody>
      ${[8, 6].map((s) => (ex[s] ? `<tr><td>${s} × ${s}</td><td><b>${ex[s].n} empty</b></td><td>${(ex[s].worstMs / 1000).toFixed(1)} s</td><td>${ex[s].proven} of ${ex[s].positions}</td></tr>` : "")).join("")}</tbody></table>
      <span class="muted small">Timed on a laptop (${esc(STRENGTH.machine || "")}); a phone can be about three times slower. Expert's other moves took ${STRENGTH.topMoveMs ? (STRENGTH.topMoveMs.avg / 1000).toFixed(1) : "?"} s on average.</span>
      <h2>Is it perfect?</h2>
      <p class="small">No. 8×8 was reported solved as a draw in 2023 (Takizawa, arXiv 2310.19387) on a supercomputer; this site does not reproduce that. 6×6 was solved in 1993: the second player wins 16–20. Here only the last ${ex[8] ? ex[8].n : "?"} squares (8×8) or ${ex[6] ? ex[6].n : "?"} (6×6) are played perfectly; before that Expert is strong, not proven.</p>
      <a class="btn small" href="https://github.com/TimothyHadfield/reversi/blob/main/docs/ai-strength.md" target="_blank" rel="noopener">Method and sources</a></div>
    </div>
  </div>`;
}
const WHAT = { easy: "Often random, else most flips", medium: "Looks 2 moves ahead", hard: "4 moves ahead, last 8 exact", top: `Deep search, last ${EXACT[8]} exact` };

// ------------------------------------------------------------------ settings
function renderSettings() {
  $("#v-settings").innerHTML = `<div class="page settings">
    <span class="label">Play</span>
    <div class="set-row"><span class="grow">Show numbers <button class="q" data-pop="On every square you can play: Expert's number for that move, exact near the end. Also how many moves each side has and how many discs can never be flipped again. Always off in a challenge game." aria-label="What is this?">?</button></span><label class="switch"><input type="checkbox" id="setNumbers" ${settings.numbers ? "checked" : ""}><span></span></label></div>
    <div class="set-row"><span class="grow">Computer speed</span><div class="seg" style="width:190px"><button data-speed="normal" aria-pressed="${settings.speed !== "fast"}">Normal</button><button data-speed="fast" aria-pressed="${settings.speed === "fast"}">Fast</button></div></div>
    <span class="label">Sound and motion</span><div id="fxset"></div>
    <span class="label">More</span>
    <div class="row wrap"><button class="btn small" data-act="rules">Rules</button><button class="btn small pf-open" data-act="stats">${Profile ? Profile.avatarSVG(Profile.avatar, 22) : ""}My stats</button><a class="btn small" href="../">All games</a></div>
    ${G && !G.pos.over ? `<button class="btn danger" data-act="quit">Quit this game</button>` : ""}
    <span class="muted small">Build ${esc(BUILD)}</span>
  </div>`;
  if (FX && FX.renderSettings) { try { FX.renderSettings($("#fxset")); } catch (e) { /* ignore */ } }
}

// ------------------------------------------------------------------ sheets, pop-ups, toast
let sheetDone = null;   // the phone's Back closes the sheet (profile kit's backStep)
function openSheet(html) {
  closeSheet();
  const t = $(".toast"); if (t) t.remove();   // a message about the last move would sit on the sheet's buttons
  const b = document.createElement("div"); b.className = "sheet-back"; b.innerHTML = `<div class="bsheet" role="dialog" aria-modal="true">${html}</div>`;
  b.addEventListener("click", (e) => { if (e.target === b) closeSheet(); });
  document.body.appendChild(b);
  if (Profile && Profile.backStep) sheetDone = Profile.backStep(closeSheet);
}
function closeSheet() { const b = $(".sheet-back"); if (b) b.remove(); if (sheetDone) { const d = sheetDone; sheetDone = null; d(); } }
let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; } }
function openPop(btn, text) {
  closePop();
  popEl = document.createElement("div"); popEl.className = "pop"; popEl.textContent = text; document.body.appendChild(popEl);
  const r = btn.getBoundingClientRect(), w = popEl.offsetWidth, hh = popEl.offsetHeight;
  popEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
  popEl.style.top = (r.bottom + hh + 12 > innerHeight ? Math.max(8, r.top - hh - 8) : r.bottom + 8) + "px";
}
let toastT = null;
function toast(msg) { let t = $(".toast"); if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); } t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => t.remove(), 3200); }
function openRules() {
  openSheet(`<div class="row"><h3 class="grow">How to play Reversi</h3><button class="btn small" data-act="close">Close</button></div>
    <p>Black moves first. Place a disc so that one or more straight lines of the other colour sit between it and another of your discs. Every disc in those lines flips to your colour.</p>
    <ul><li>A move must flip at least one disc. The dots show where you can play.</li><li>No move? You pass and the other side goes again.</li><li>The game ends when neither side can move. Most discs wins; empty squares count for nobody.</li></ul>
    <h4>The numbers</h4><p>With numbers on, each square you can play shows Expert's number for that move: the disc difference it expects at the end. Solid green, yellow and red are exact (win, draw, lose). Outlined numbers are estimates. "Safe" discs can never be flipped again (a count that may be low, never high).</p>
    <h4>Source</h4><p class="small muted">The traditional rules as in the Wikipedia article <a href="https://en.wikipedia.org/wiki/Reversi" target="_blank" rel="noopener">Reversi</a>, with the modern fixed start (four discs crossed in the middle).</p>`);
}

// ------------------------------------------------------------------ tabs + events
function setTab(t) {
  tab = t; closePop();
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("on", v.id === "v-" + t));
  if (t === "play") { renderPlay(); if (G && !G.pos.over && !busy) schedule(); } else if (t === "levels") renderLevels(); else renderSettings();
}
const reSetup = () => { saveSettings(); renderSetup(); if (Profile && Profile.refreshChallenge) Profile.refreshChallenge(); };
document.addEventListener("click", (e) => {
  const q = e.target.closest("[data-pop]");
  if (q) { e.stopPropagation(); if (popEl && popEl._for === q) { closePop(); return; } openPop(q, q.dataset.pop); popEl._for = q; return; }
  closePop();
  const tb = e.target.closest("#tabs [data-tab]"); if (tb) { setTab(tb.dataset.tab); return; }
  const cell = e.target.closest("[data-cell]"); if (cell) { tapCell(+cell.dataset.cell); return; }
  const sz = e.target.closest("[data-size]"); if (sz) { settings.size = +sz.dataset.size === 6 ? 6 : 8; reSetup(); return; }
  const vs = e.target.closest("[data-vs]"); if (vs) { settings.vs = vs.dataset.vs; reSetup(); return; }
  const lv = e.target.closest("[data-level]"); if (lv) { settings.level = lv.dataset.level; reSetup(); return; }
  const co = e.target.closest("[data-colour]"); if (co) { settings.colour = +co.dataset.colour === 2 ? 2 : 1; reSetup(); return; }
  const sp = e.target.closest("[data-speed]"); if (sp) { settings.speed = sp.dataset.speed; saveSettings(); renderSettings(); return; }
  const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
  const a = b.dataset.act;
  if (a === "rules") openRules();
  else if (a === "close") closeSheet();
  else if (a === "stats") Profile && Profile.openPanel();
  else if (a === "play" || a === "again") { closeSheet(); if (a === "again" && G) { settings.size = G.pos.size; settings.vs = G.kind; if (G.kind === "computer") { settings.level = G.level; settings.colour = G.human; } } startGame(); }
  else if (a === "setup") { closeSheet(); gen++; G = null; store.del("reversi:game"); setTab("play"); }
  else if (a === "results") showResults();
  else if (a === "review") runReview();
  else if (a === "undo") undo();
  else if (a === "quit") { const g = G; if (Profile && G) Profile.confirmQuit("g", { always: G.hist.length > 0 }).then((y) => { if (y && G === g) quitGame(); }); else quitGame(); }
});
document.addEventListener("change", (e) => { if (e.target.id === "setNumbers") { settings.numbers = e.target.checked; saveSettings(); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePop(); closeSheet(); } });

// ------------------------------------------------------------------ boot
function boot() {
  try { if (FX) FX.init({ game: "reversi", accent: "#f0b354" }); } catch (e) { /* ignore */ }
  if (Profile) {
    const r = STRENGTH.ratings || {};
    try {
      Profile.init({
        game: "reversi", log: LOG, draws: true,
        levels: LEVELS.map((l) => ({ id: l.id, name: l.name, rating: r[l.id] || 1200 })),
        modes: { computer: { name: "Vs computer" }, friends: { name: "2 players" } },
        achievements: [
          { id: "first", title: "First game", desc: "Finish a game", test: (c) => c.stats.games >= 1 },
          { id: "win", title: "First win", desc: "Beat a computer", test: (c) => c.stats.wins >= 1 },
          { id: "big", title: "Landslide", desc: "Win by 20 discs or more", test: (c) => !!c.last && c.last.won && c.last.extra.margin >= 20 },
          { id: "wipe", title: "Clean sweep", desc: "Leave the computer with no discs", test: (c) => !!c.last && c.last.won && !!c.last.extra.wipe },
          { id: "beat-top", title: "Beat Expert", desc: "Win against Expert", test: (c) => !!c.last && !!c.last.extra.beatTop },
        ],
      });
    } catch (e) { /* stats never break the game */ }
  }
  startWorker();
  const saved = store.get("reversi:game", null);
  if (saved && saved.v === 1 && saved.pos && Array.isArray(saved.pos.cells) && Array.isArray(saved.hist) && saved.pos.cells.length === saved.pos.size * saved.pos.size) { G = saved; if (G.pos.over) finishedShown = G.gid + ":" + G.hist.length; }
  else store.del("reversi:game");
  setTab("play");
  if (window.PWA) PWA.safeToReload = () => !busy && !$(".sheet-back") && (!G || G.pos.over);
  window.ReversiApp = { get G() { return G; }, get busy() { return busy; }, get ana() { return ana; }, settings, R };
}
boot();
