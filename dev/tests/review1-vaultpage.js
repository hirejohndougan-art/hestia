// dev/tests/review1-vaultpage.js — "Lock now" locks the desktop side too; a website saved without
// https:// is still shown.
const { chromium, open } = require('./review1-browser'); const { reporter } = require('./review1-harness');
const t = reporter();
(async () => {
  const b = await chromium.launch();
  const p = await open(b, { extra: () => {
    window.api.vaultHasMasterPassword = async () => ({ ok: true, data: true }); window.api.vaultVerifyMasterPassword = async () => ({ ok: true, data: true });
    window.api.vaultList = async () => ({ ok: true, data: [{ id: 'v1', title: 'Hosting', username: 'dhs', url: 'siteground.com/login' }, { id: 'v2', title: 'Odd', url: 'javascript:alert(1)' }, { id: 'v3', title: 'Bank', url: 'https://bank.example' }] }); } });
  await p.nav('Password Vault'); await p.locator('input[type=password]').fill('orchid'); await p.btn(/^Unlock$/).click(); await p.waitForTimeout(400);
  t.ok(/siteground\.com\/login/.test(await p.text()), 'a website typed without https:// is shown');
  t.ok(await p.locator('a[href^="javascript"]').count() === 0 && await p.locator('a[href="https://bank.example"]').count() === 1, 'only web addresses are links');
  await p.evaluate(() => { window.__log = []; });
  await p.btn(/Lock now/).click(); await p.waitForTimeout(300);
  t.ok((await p.evaluate(() => window.__log)).includes('vaultLock'), 'Lock now locks the vault on the desktop side (Claude can no longer list its logins)');
  t.ok(/Vault locked/.test(await p.text()), 'and shows the lock screen');
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
