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
// Open a page from the top menu (0.9.122). item is the page; the menu it sits in is found here, so a test
// names only where it wants to be. Pages that moved together still go by their old names.
const MENU = { Home: ['Dashboard', 'Calendar', 'Tasks'], People: ['Contacts', 'Lists', 'Volunteers', 'Committees', 'Connections'], 'Money in': ['Giving', 'Events', 'Grants', 'Register', 'Shop Catalog'], Office: ['Document Center', 'Password Vault', 'Supplies and Equipment'] };
const VIA = { 'New mailing': ['Mail & print'], Letters: ['Mail & print', 'Templates and letterheads'], 'Past mailings': ['Mail & print', 'Past mailings'], Labels: ['Mail & print', 'Labels'], Envelopes: ['Mail & print', 'Envelopes'], Postcards: ['Mail & print', 'Postcards'], 'Batch email': ['Mail & print', 'Email'],
  'Visitor Log': ['Museum', 'Visitors'], 'Research Requests': ['Museum', 'Research requests'], 'Object donations': ['Museum', 'Donated objects'] };
const words = (t) => new RegExp('^\\s*' + t.replace(/[&()]/g, '\\$&') + '\\s*\\d*\\s*$');
async function go(p, item) {
  if (!(await p.locator('[data-topnav]').count())) { // the side menu shows everything at once
    const side = { Letters: 'Templates and letterheads', 'Visitor Log': 'Visitors', 'Research Requests': 'Research requests', 'Object donations': 'Donated objects' }; const chip = { Labels: 'Labels', Envelopes: 'Envelopes', Postcards: 'Postcards', 'Batch email': 'Email' }[item];
    await p.locator('nav').first().locator('button').filter({ hasText: words(chip ? 'New mailing' : side[item] || item) }).first().click(); await p.waitForTimeout(300);
    if (chip) { await p.locator('main button').filter({ hasText: words(chip) }).first().click(); await p.waitForTimeout(300); }
    return;
  }
  const top = p.locator('[data-topnav]'); const wait = () => p.waitForTimeout(300);
  if (['Notifications', 'Change history', 'Settings', 'Help'].includes(item)) await top.locator(`button[aria-label^="${item}"]`).click();
  else if (VIA[item]) { const [g, then] = VIA[item]; await top.locator('button').filter({ hasText: words(g) }).first().click(); await wait(); if (then) await p.locator('main button').filter({ hasText: words(then) }).first().click(); }
  else {
    const g = Object.keys(MENU).find((k) => MENU[k].includes(item));
    if (g) { const b = top.locator('button').filter({ hasText: words(g) }).first(); if ((await b.getAttribute('aria-expanded')) !== 'true') await b.click(); await wait(); }
    await top.locator('button').filter({ hasText: words(item) }).last().click();
  }
  await p.mouse.move(700, 940).catch(() => {}); await wait();
}
// Reports: open one kind. Its reports are all in one folding list now; this unfolds them and folds "Used most"
// away, so a report is on the page once.
async function reportCat(p, cat) {
  const head = p.locator('[data-report-group] > button[aria-expanded]');
  for (let i = 0, n = await head.count(); i < n; i++) { const h = head.nth(i); const want = !/Used most/.test(await h.innerText()) || cat === 'board' || cat === 'annual' ? 'true' : 'false'; if ((await h.getAttribute('aria-expanded')) !== want) await h.click(); }
  await p.locator(cat === 'contact' ? '[data-report="memroster"]' : cat === 'financial' ? '[data-report="treasurer"]' : `[data-report-cat="${cat}"]`).first().click();
}
// An item in a page's More / Setup / Write to them menu, or a row's "…" menu (row: a locator for the row).
async function more(p, item, menu = 'More') { await p.locator('main button[aria-haspopup="menu"]').filter({ hasText: menu }).first().click(); await p.locator('[role=menuitem]').filter({ hasText: item }).first().click(); await p.waitForTimeout(300); }
async function rowMenu(p, row, item) { await row.locator('button[aria-haspopup="menu"]').first().click(); await p.locator('[role=menuitem]').filter({ hasText: item }).first().click(); await p.waitForTimeout(300); }
// A tab on the page (a contact's Dues & gifts, Giving's Funds and appeals…)
async function tab(p, name) { await p.locator('main [role=tab]').filter({ hasText: words(name) }).first().click(); await p.waitForTimeout(300); }
// New mailing, step 1: a group by its label, a list ("list:Gala guests"), or people by name (["Ann Able"])
async function who(p, w) {
  if (Array.isArray(w)) { await p.locator('main label').filter({ hasText: 'People I name' }).locator('input').check(); for (const n of w) { await p.locator('main input[placeholder="Type a name or email…"]').first().fill(n.split(' ')[0]); await p.waitForTimeout(250); await p.locator(`button:has-text("${n}")`).first().click(); await p.waitForTimeout(250); } }
  else if (/^(list|sel):/.test(w)) await p.getByLabel('A list or saved selection').selectOption(w);
  else await p.locator('[role=radiogroup] label').filter({ hasText: w }).first().locator('input').check();
  await p.waitForTimeout(300);
}
// Templates and letterheads: open a new mailing with this letter
async function useLetter(p, name) { await go(p, 'Letters'); await p.locator('main button').filter({ hasText: /^Use$/ }).first().waitFor(); const row = p.locator('main div').filter({ has: p.locator('button', { hasText: /^Use$/ }) }).filter({ hasText: name }).last(); await row.locator('button', { hasText: /^Use$/ }).click(); await p.waitForTimeout(400); }
module.exports = { who, useLetter, more, rowMenu, tab, go, reportCat, ...pw, chromium, chromiumPath, restart };
