// dev/tests/pw.js — where the browser tests find Playwright and Chromium (0.9.114).
// On any computer: `npm install` (Playwright is a dev dependency), then `npx playwright install
// chromium` once. In Claude's sandbox the preinstalled copies under /opt are used.
// Override with HESTIA_PLAYWRIGHT (the playwright package folder) or HESTIA_CHROMIUM (a browser).
const fs = require('fs');
const path = require('path');
function load() {
  const tries = [process.env.HESTIA_PLAYWRIGHT, path.resolve(__dirname, '../../node_modules/playwright'), '/opt/npm-tools/node_modules/playwright'].filter(Boolean);
  for (const t of tries) { try { return require(t); } catch { /* next */ } }
  throw new Error('Playwright not found: run `npm install` and `npx playwright install chromium`, or set HESTIA_PLAYWRIGHT.');
}
const pw = load();
const chromiumPath = () => process.env.HESTIA_CHROMIUM || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined);
const realLaunch = pw.chromium.launch.bind(pw.chromium);
const chromium = Object.create(pw.chromium);
chromium.launch = (opts = {}) => realLaunch({ ...opts, executablePath: opts.executablePath || chromiumPath() });
// "Restart Hestia" in a browser test: a reload, with the page's localStorage standing in for the disk. On a
// busy computer the test browser itself now and then comes back with that storage empty (4 of 60 reloads of a
// blank page, no Hestia in it), and "still there after a restart" failed for nothing. When that happens, and
// only then, what was saved before the reload is put back and the page loaded again. Nothing else is touched:
// something Hestia failed to save is still missing afterwards.
async function restart(p) {
  const token = 't' + Date.now() + Math.random();
  const kept = await p.evaluate((t) => { localStorage.setItem('__restart', t); return { ...localStorage }; }, token);
  await p.reload();
  if (await p.evaluate(() => localStorage.getItem('__restart')) === token) return;
  await p.addInitScript(({ kept, token }) => { if (window.top !== window || localStorage.getItem('__restart') === token) return; for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v); }, { kept, token });
  await p.reload();
}
module.exports = { ...pw, chromium, chromiumPath, restart };
