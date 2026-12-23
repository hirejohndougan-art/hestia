// dev/tests/review1-vaultundo.js — a Password Vault change can be undone from Change history while
// the vault is locked (it always is there: leaving the vault page locks it), with the vault password.
const { chromium, open } = require('./review1-browser'); const { start, reporter } = require('./review1-harness');
const t = reporter();
(async () => {
  // the desktop side
  const h = start(); const v = async (ch, p) => h.call('vault:' + ch, p);
  await v('setMasterPassword', { newPassword: 'orchid' });
  const a = (await v('add', { title: 'Bank', username: 'frontdesk', password: 'hunter2' })).data;
  const del = (await v('remove', { id: a.id })).data; await v('lock');
  let r = await v('revert', { changeId: del.changeId });
  t.ok(!r.ok && /locked/i.test(r.error), 'locked: no undo without the vault password');
  r = await v('revert', { changeId: del.changeId, password: 'wrong' });
  t.ok(!r.ok && /isn.t right/i.test(r.error), 'a wrong password is refused, and says so (' + r.error + ')');
  r = await v('revert', { changeId: del.changeId, password: 'orchid' });
  t.ok(r.ok && r.data.entry.title === 'Bank' && !JSON.stringify(r).includes('hunter2') && !('secret' in r.data.entry), 'with the vault password the deleted login is back; its password is not sent to the window');
  t.ok(!(await v('list')).ok, 'and the vault is still locked afterwards');
  await v('verifyMasterPassword', { password: 'orchid' });
  t.ok((await v('reveal', { id: a.id })).data === 'hunter2', 'the restored login still has its password');
  const port = JSON.parse(require('fs').readFileSync(require('path').join(h.ud, 'Vault', 'portable.json'), 'utf8'));
  t.ok(!!port.entries[a.id], 'and backups carry it again');

  // the window: Change history asks for it
  const b = await chromium.launch();
  const p = await open(b, { seed: { contacts: [], changeLog: [{ id: 'g1', at: new Date().toISOString(), by: 'you', label: 'deleting password entry Bank', changes: [{ key: 'vault', id: 'v1', name: 'Bank', kind: 'deleted', outside: true, revert: 'vch-1' }] }] },
    extra: () => { window.api.vaultRevert = async (p) => { window.__log.push('revert:' + JSON.stringify(p)); return p.password === 'orchid' ? { ok: true, data: { changeId: 'x' } } : { ok: false, error: p.password ? "The vault password isn't right." : 'The Password Vault is locked. Open it in Hestia and enter the vault password first.' }; }; } });
  await p.nav('Change history');
  await p.btn(/^Undo this change$/).first().click(); await p.waitForTimeout(300);
  const box = p.locator('input[aria-label="Vault password"]');
  t.ok(await box.count() === 1 && !/enter the vault password first/.test(await p.text()), 'Change history asks for the vault password instead of only refusing');
  if (await box.count()) {
    await box.fill('nope'); await box.press('Enter'); await p.waitForTimeout(300);
    t.ok(/password isn.t right/.test(await p.text()) && await box.count() === 1, 'a wrong one can be tried again');
    await box.fill('orchid'); await p.btn(/^Undo$/).last().click(); await p.waitForTimeout(400);
    t.ok(/Undone\./.test(await p.text()) && await box.count() === 0, 'with the right one the change is undone');
    t.ok(!/orchid/.test(JSON.stringify(await p.data())), 'the vault password is not kept in the data');
  }
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs));
  await b.close(); t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
