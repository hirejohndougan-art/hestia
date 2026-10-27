const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// Settings → Theme: every theme as a picture card; Dark/Light switch; background-style filter;
// clicking a card applies it; the Organization tab no longer carries the theme dropdown.
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 1400, height: 950 } }); p.setDefaultTimeout(5000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1500);
  const tab = async (t) => { await p.locator('button').filter({ hasText: new RegExp('^\\s*' + t + '\\s*$') }).first().click(); await p.waitForTimeout(400); };
  await p.locator('button').filter({ hasText: /^\W*Settings\s*$/ }).first().click(); await p.waitForTimeout(500);
  ok(!(await p.locator('select optgroup[label^="Dark themes"]').count()) && !/Color theme/.test(await p.locator('body').innerText()), 'Organization tab no longer has the theme dropdown');
  await tab('Theme');
  ok(await p.locator('[data-testid=theme-grid] [data-theme^="dark:"]').count() === 40, '40 dark theme cards');
  ok(await p.locator('[aria-pressed=true]').count() === 1, 'exactly one card marked in use');
  await p.locator('button').filter({ hasText: /^Dimmed$/ }).click(); await p.waitForTimeout(200);
  ok(await p.locator('[data-testid=theme-grid] [data-theme]').count() === 8, 'background filter "Dimmed" shows its 8 themes');
  await p.locator('button').filter({ hasText: /Light themes/ }).click(); await p.waitForTimeout(200);
  ok(await p.locator('[data-testid=theme-grid] [data-theme^="light:"]').count() === 40, 'Light themes shows 40 light cards (filter reset)');
  const bgBefore = await p.evaluate(() => getComputedStyle(document.querySelector('[data-testid=theme-grid]').closest('div[style]').parentElement).backgroundColor);
  ok(await p.locator('[aria-pressed=true]').count() === 0, 'switching the view to light changes nothing yet (no light card in use)');
  await p.locator('[data-theme="light:sky"]').click(); await p.waitForTimeout(500);
  ok(await p.locator('[data-theme="light:sky"][aria-pressed=true]').count() === 1, 'clicking Sky marks it in use');
  ok(/In use: Sky — Bright Daylight \(light\)/.test(await p.locator('body').innerText()), 'the heading names the theme in use');
  const bgAfter = await p.evaluate(() => getComputedStyle(document.querySelector('[data-testid=theme-grid]').closest('div[style]').parentElement).backgroundColor);
  ok(bgBefore !== bgAfter, 'the app itself switched to the light theme: ' + bgBefore + ' → ' + bgAfter);
  ok(/Side menu/.test(await p.locator('body').innerText()), 'menu layout lives on the Theme tab');
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
