// dev/tests/review1-switch.js — a window holding older data never writes it over data it hasn't
// loaded: after switching to a shared data folder, and after the read-only computer gets the file back.
const fs = require('fs'); const path = require('path'); const os = require('os');
const { start, wait, wrap, firstId, reporter } = require('./review1-harness');
const t = reporter(); const h = start();
(async () => {
  // This computer's own data, and a shared folder that already has the society's data in it.
  fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id: 'this-pc' }])));
  const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-shared-')); const sf = path.join(shared, 'hestia-data.json');
  fs.writeFileSync(sf, JSON.stringify(wrap([{ id: 'shared-original' }])));
  await h.call('hestia:load');

  const sw = await h.call('hestia:setDataFolder', shared, 'use');
  t.ok(sw.ok, 'switched to the shared folder');

  // the window reloads; its save on close still holds this computer's data (the theme was changed, say)
  const r = h.saveOnClose(wrap([{ id: 'this-pc-3' }]));
  t.ok(firstId(sf) === 'shared-original' && r === false, "the reload's save on close doesn't overwrite the shared data (" + firstId(sf) + ')');
  const l = await h.call('hestia:load');
  t.ok(l.data.contacts[0].id === 'shared-original', 'the shared data opens');
  await h.call('hestia:save', wrap([{ id: 'shared-2' }])); await wait(200);
  t.ok(firstId(sf) === 'shared-2', 'and saves normally from then on');

  // another computer takes the file; this one goes read-only, then the file is free again
  const lock = path.join(shared, 'hestia.lock');
  fs.writeFileSync(lock, JSON.stringify({ host: 'FRONT-DESK', user: 'x', pid: 5, beat: Date.now() }));
  t.ok((await h.call('hestia:retryLock')).readOnly === true, 'read-only while the other computer has it');
  fs.writeFileSync(sf, JSON.stringify(wrap([{ id: 'front-desk-work' }]))); fs.unlinkSync(lock);
  t.ok((await h.call('hestia:retryLock')).readOnly === false, 'the file is free again');
  h.saveOnClose(wrap([{ id: 'shared-2' }]));
  t.ok(firstId(sf) === 'front-desk-work', "the reload's save on close doesn't overwrite the other computer's work (" + firstId(sf) + ')');
  const l2 = await h.call('hestia:load');
  t.ok(l2.data.contacts[0].id === 'front-desk-work', "the other computer's work opens");
  await h.call('hestia:save', wrap([{ id: 'after' }])); await wait(200);
  t.ok(firstId(sf) === 'after', 'and this computer can save again');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
