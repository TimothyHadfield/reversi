// Challenge games + game log, headless: node tests/challenge-ui.mjs <url> [shotDir]   (needs a browser slot)
import { check } from '../tools/challenge-check.mjs';
const noThanks = async (p) => { const no = p.getByText('No thanks', { exact: true }); if (await no.isVisible().catch(() => false)) await no.click(); };
// one tap on screen: play the first square that can be played
const tap = (p) => p.evaluate(() => {
  const A = window.ReversiApp, G = A.G; if (!G || G.pos.over) return true; if (A.busy) return false;
  const back = document.querySelector('.sheet-back [data-act=close]'); if (back) { back.click(); return false; }
  const c = document.querySelector('.cell.can'); if (c) c.click();
  return false;
});
await check({
  game: 'reversi', url: process.argv[2], out: process.argv[3],
  init: () => { try { if (!localStorage.getItem('reversi:settings')) localStorage.setItem('reversi:settings', JSON.stringify({ size: 6, vs: 'computer', level: 'easy', colour: 1, numbers: true, speed: 'fast' })); } catch (e) {} },
  ready: async (p) => { await p.waitForTimeout(400); await noThanks(p); },
  start: async (p) => { await p.waitForTimeout(300); await noThanks(p); await p.click('[data-act="play"]'); await p.waitForTimeout(300); },
  off: (p) => p.evaluate(() => !document.querySelector('.mv') && !!document.querySelector('[data-act=undo]:disabled') && /numbers off/.test((document.querySelector('.numline') || {}).textContent || '')),
  move: async (p) => { for (let i = 0; i < 6; i++) { await tap(p); await p.waitForTimeout(350); } },
  resume: async () => {},
  leave: async (p) => { await p.click('#tabs [data-tab="settings"]'); await p.click('#v-settings [data-act="quit"]'); },
  home: async (p) => { await p.click('#tabs [data-tab="play"]'); await p.waitForTimeout(300); },
  lost: () => localStorage.removeItem('reversi:game'),
  finish: async (p) => { await p.click('#tabs [data-tab="play"]'); for (let i = 0; i < 600; i++) { if (await tap(p)) return; await p.waitForTimeout(120); } },
  finishMs: 8000, need: ['n', 'k', 'l', 'v', 'o', 'sc', 'os'], x: [],
  verify: (g, p) => p.evaluate((g) => { const A = ReversiApp, c = A.R.count(A.G.pos), me = A.G.human; return g.sc === c[me] && g.n === 2 && g.os[0] === c[3 - me] ? true : JSON.stringify([c, g]); }, g),
});
