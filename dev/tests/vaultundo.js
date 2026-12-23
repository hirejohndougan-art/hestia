// dev/tests/vaultundo.js — Password Vault changes can be undone (0.9.112); passwords stay encrypted.
const path = require('path'); const fs = require('fs'); const os = require('os'); const Module = require('module');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
const origLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return { app: { getPath: () => dir }, safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('ENC:' + s), decryptString: (b) => b.toString().slice(4) } };
  return origLoad.call(this, req, ...rest);
};
const v = require(path.resolve(__dirname, '../../electron/vault/storage.js'));
const a = v.addEntry({ title: 'Bank', username: 'frontdesk', password: 'hunter2', url: 'https://bank' });
ok(a.changeId && !('secret' in a), 'add returns a change id, never the secret');
const e = v.updateEntry(a.id, { title: 'Bank portal', password: 'newpass' });
ok(v.revealPassword(a.id) === 'newpass' && e.changeId, 'edit recorded');
v.revertChange(e.changeId);
ok(v.listEntries()[0].title === 'Bank' && v.revealPassword(a.id) === 'hunter2', 'undo the edit: name and password back');
const r = v.removeEntry(a.id);
ok(v.listEntries().length === 0 && r.changeId, 'delete recorded');
const back = v.revertChange(r.changeId);
ok(v.listEntries().length === 1 && v.revealPassword(a.id) === 'hunter2' && back.entry && !('secret' in back.entry), 'undo the delete: entry and password back; nothing secret returned');
v.revertChange(back.changeId);
ok(v.listEntries().length === 0, 'the undo can itself be undone');
v.revertChange(a.changeId);
const raw = fs.readFileSync(v.changesFile(), 'utf8');
ok(!/hunter2|newpass/.test(raw), 'the undo records never hold a password in plain text');
let threw = ''; try { v.revertChange('vch-nope'); } catch (err) { threw = err.message; }
ok(/too old to undo/.test(threw), 'an unknown change is explained');
Module._load = origLoad;
console.log(`\n${pass} passed, ${fail} failed`);
