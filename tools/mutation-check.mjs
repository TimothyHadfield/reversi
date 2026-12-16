// Confirms the rules tests can fail: breaks js/rules.mjs one way at a time (in a temp copy) and expects `node --test tests/rules.test.mjs` to fail.
//   node tools/mutation-check.mjs
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(join(root, "js/rules.mjs"), "utf8");
const BREAKS = [
  ["a diagonal is ignored", "[-1, 1], ", ""],
  ["a run need not end on your own disc", "cells[r * size + c] === who) out.push", "cells[r * size + c] !== opp) out.push"],
  ["a move need not flip anything", "if (!flipped.length) return null;", ""],
  ["no forced pass (the game just ends)", "if (legalMoves(next).length) passed = true; else {", "{"],
  ["never passes or ends", "if (!legalMoves(next).length) {", "if (false) {"],
  ["start position mirrored", "cells[(h - 1) * size + (h - 1)] = 2; cells[h * size + h] = 2;", "cells[(h - 1) * size + (h - 1)] = 1; cells[h * size + h] = 1;"],
  ["flipped discs keep their colour", "for (const f of flipped) cells[f] = who;", ""],
  ["runs stop one short of the left edge", "c >= 0 && c < size && cells[r * size + c] === opp", "c > 0 && c < size && cells[r * size + c] === opp"],
  ["draws go to black", "c[1] > c[2] ? 1 : c[2] > c[1] ? 2 : 0; }", "c[1] >= c[2] ? 1 : 2; }"],
];
const dir = mkdtempSync(join(tmpdir(), "reversi-mut-"));
let caught = 0;
for (const [name, from, to] of BREAKS) {
  if (!src.includes(from)) { console.log("NOT APPLIED  " + name); continue; }
  const f = join(dir, "rules-" + caught + "-" + Math.random().toString(36).slice(2) + ".mjs");
  writeFileSync(f, src.replace(from, to));
  const r = spawnSync(process.execPath, ["--test", "tests/rules.test.mjs"], { cwd: root, env: { ...process.env, RULES: pathToFileURL(f).href }, encoding: "utf8", timeout: 120000 });
  const failed = r.status !== 0;
  if (failed) caught++;
  console.log((failed ? "caught       " : "MISSED       ") + name);
}
rmSync(dir, { recursive: true, force: true });
console.log(`${caught} of ${BREAKS.length} breaks caught`);
process.exit(caught === BREAKS.length ? 0 : 1);
