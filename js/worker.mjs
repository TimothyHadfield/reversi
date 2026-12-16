// Reversi: runs the engine off the main thread. new Worker("js/worker.mjs", { type: "module" })
// in:  { id, cmd: "pick" | "analyse", pos, level, nodes }
// out: { id, ok: true, result } or { id, ok: false, error }
import { pick, analyse } from "./engine.mjs";

self.onmessage = (e) => {
  const m = e.data || {};
  try {
    let result;
    if (m.cmd === "pick") result = pick(m.pos, m.level);
    else if (m.cmd === "analyse") result = analyse(m.pos, m.nodes ? { nodes: m.nodes } : {});
    else throw new Error("unknown cmd " + m.cmd);
    self.postMessage({ id: m.id, ok: true, result });
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
  }
};
