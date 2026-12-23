// dev/tests/review1-saveretry.js — a save that didn't reach the disk (shared folder away for a
// moment) is tried again by itself, and once more when Hestia closes.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter();
const SEED = { contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', tags: [], family: [] }], orgInfo: { name: 'Test' } };
// the desktop accepts the save, then reports that writing it failed, as electron/main.js does
const flaky = () => { let disk = true; window.__disk = (on) => { disk = on; }; const put = (d) => localStorage.setItem('hx', JSON.stringify(d));
  window.hestia.save = async (d) => { window.__log.push('save'); const good = disk; setTimeout(() => { if (good) put(d); window.__fire('saveStatus', good ? { ok: true } : { ok: false, error: 'EPERM' }); }, 20); return true; };
  window.hestia.saveOnClose = (d) => { window.__log.push('saveOnClose'); if (disk) put(d); return disk; }; };
(async () => {
  const b = await chromium.launch();
  const edit = async (p, v) => { await p.nav('Settings'); await p.locator('input[aria-label="EIN / Tax ID"]').fill(v); await p.waitForTimeout(1300); };
  let p = await open(b, { seed: SEED, extra: flaky });
  await p.evaluate(() => window.__disk(false)); await edit(p, '11-1111111');
  t.ok(/aren’t being saved/.test(await p.text()), 'the failed save shows the red notice');
  t.ok((await p.data(0)).orgInfo.ein !== '11-1111111', 'and nothing reached the disk');
  await p.waitForTimeout(3500); await p.evaluate(() => window.__disk(true)); await p.waitForTimeout(11500);
  t.ok((await p.data(0)).orgInfo.ein === '11-1111111', 'the folder is back: saved again by itself, with nothing typed');
  t.ok(!/aren’t being saved/.test(await p.text()), 'and the notice goes away');
  await p.context().close();
  // closed before the retry
  p = await open(b, { seed: SEED, extra: flaky });
  await p.evaluate(() => window.__disk(false)); await edit(p, '22-2222222');
  await p.evaluate(() => window.__disk(true)); await p.evaluate(() => window.dispatchEvent(new Event('beforeunload'))); // what closing the window sends
  t.ok((await p.data(0)).orgInfo.ein === '22-2222222', 'closing Hestia before the retry saves it too');
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs));
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
