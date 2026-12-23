// dev/tests/review1-closelog.js — a change made just before Hestia is closed is in Change history too.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter(); const SEED = { contacts: [{ id: 'c1', first: 'Ann', last: 'Alpha', tags: [], family: [] }], orgInfo: { name: 'Test' }, changeLog: [] };
const close = (p) => p.evaluate(() => { window.dispatchEvent(new Event('beforeunload')); return JSON.parse(localStorage.getItem('hx')).data; });
(async () => {
  const b = await chromium.launch();
  let p = await open(b, { seed: SEED }); await p.waitForTimeout(3500);
  await p.nav('Settings'); await p.waitForTimeout(300); await p.locator('input[aria-label="EIN / Tax ID"]').fill('33-3333333');
  let d = await close(p);
  t.ok(d.orgInfo.ein === '33-3333333', 'closed right after an edit: the edit is saved');
  t.ok((d.changeLog || []).some((e) => JSON.stringify(e.changes).includes('33-3333333')), 'and is in Change history (' + (d.changeLog || []).length + ' entries)');
  await p.context().close();
  // a Password Vault change only touches the history
  p = await open(b, { seed: SEED, extra: () => { window.api.vaultHasMasterPassword = async () => ({ ok: true, data: true }); window.api.vaultVerifyMasterPassword = async () => ({ ok: true, data: true }); window.api.vaultList = async () => ({ ok: true, data: [{ id: 'v1', title: 'Bank' }] }); window.api.vaultRemove = async () => ({ ok: true, data: { changeId: 'vch-1' } }); } }); await p.waitForTimeout(3500);
  await p.nav('Password Vault'); await p.locator('input[type=password]').fill('x'); await p.btn(/^Unlock$/).click(); await p.waitForTimeout(400);
  await p.btn(/^Delete$/).click(); await p.btn(/^OK$/).click(); await p.waitForTimeout(500);
  d = await close(p); t.ok((d.changeLog || []).some((e) => /Bank/.test(e.label)), 'a deleted login can still be undone after closing right away');
  // nothing changed: closing writes nothing
  await p.waitForTimeout(3500); await p.evaluate(() => { window.__log = []; }); await close(p);
  t.ok(!(await p.evaluate(() => window.__log)).includes('saveOnClose'), 'with nothing new, closing writes nothing');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 700)); process.exit(1); });
