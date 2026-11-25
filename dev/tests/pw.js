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
module.exports = { ...pw, chromium, chromiumPath };
