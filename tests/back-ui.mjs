// The phone's Back with Rules / My stats / the result open, New game asks first, no message left on the result:
// node tests/back-ui.mjs [shotDir]   (needs a browser slot; ROOT=<folder> tests another copy)
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../tools/back-check.mjs';
const noThanks = async p => { const no = p.getByText('No thanks', { exact: true }); if (await no.isVisible().catch(() => false)) await no.click(); };
const pick = (p, sel) => p.locator(sel).first().click();
const start = async p => { await pick(p, '#v-play [data-size="6"]'); await pick(p, '#v-play [data-vs="friends"]'); await pick(p, '[data-act="play"]'); await p.waitForTimeout(300); };
const quit = p => p.locator('#v-play [data-act="quit"]').click();
const st = p => p.evaluate(() => { const G = ReversiApp.G, d = document.querySelector('.pf-dlg'); return { game: !!G, moves: G ? G.hist.length : -1, ask: d ? d.innerText.replace(/\s+/g, ' ') : '' }; });

await check({
  dir: process.env.ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'), shots: process.argv[2], ready: noThanks,
  layers: {
    'My stats': { open: p => pick(p, '#v-play [data-act="stats"]'), shown: '.pf-panel', close: '.pf-x' },
    Rules: { open: p => pick(p, '#v-play [data-act="rules"]'), shown: '.bsheet', close: '.bsheet [data-act="close"]' },
  },
  more: async (p, ok, name, { back }) => {
    await start(p); await quit(p); await p.waitForTimeout(200); let s = await st(p); ok('New game before the first move: no question', !s.game && !s.ask, s);
    if (s.ask) return;
    await start(p); await pick(p, '.cell.can'); await p.waitForTimeout(700); await quit(p); await p.waitForTimeout(250); s = await st(p);
    ok('New game in the middle of a game asks first', s.game && s.moves === 1 && /^Quit this game\? Keep playing Quit$/.test(s.ask), s);
    if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/ask-${name}.png` });
    if (s.ask) {
      await p.click('.pf-dlg [data-a="0"]'); s = await st(p); ok('Keep playing keeps it', s.game && s.moves === 1 && !s.ask, s);
      await quit(p); await p.click('.pf-dlg [data-a="1"]'); await p.waitForTimeout(200); s = await st(p); ok('Quit quits', !s.game && !s.ask, s);
    }
    // a whole 6x6 game for two, a message on screen when it ends
    if (!(await st(p)).game) await start(p);
    for (let i = 0; i < 400 && !(await p.evaluate(() => { const G = ReversiApp.G; if (G.pos.over) return true; if (!document.querySelector('.toast')) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = 'Medium has no move: You go again'; document.body.appendChild(t); } const c = document.querySelector('.cell.can'); if (c && !ReversiApp.busy) c.click(); return false; })); i++) await p.waitForTimeout(60);
    await p.waitForSelector('.bsheet'); await p.waitForTimeout(300);
    ok('no message lies on the result', await p.locator('.toast').count() === 0);
    if (process.argv[2]) await p.screenshot({ path: `${process.argv[2]}/result-${name}.png` });
    await back(); ok('Back closes the result and stays', new URL(p.url()).pathname === '/game/' && await p.locator('.bsheet').count() === 0, p.url());
  },
});
