// dev/tests/review1-sleep.js — this computer slept (or lost the network) for a while on a shared
// folder, and another computer used the data meanwhile. The first save after waking must not
// overwrite the other computer's work.
const fs = require('fs'); const path = require('path');
const { start, wait, wrap, firstId, reporter } = require('./review1-harness');
const t = reporter(); const h = start(); const lock = path.join(h.ud, 'hestia.lock');
const other = (beat) => fs.writeFileSync(lock, JSON.stringify({ host: 'FRONT-DESK', user: 'x', pid: 5, since: new Date().toISOString(), beat }));
let later = 0; // the other computer can only take over after 2 minutes, so its save is always minutes later
const theirs = (id) => { fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id }, { id: 'more' }]))); later += 5 * 60; const at = Date.now() / 1000 + later; fs.utimesSync(h.dataFile, at, at); };
const lost = () => h.sent.some(([c]) => c === 'hestia:lockLost');
(async () => {
  fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id: 'start' }])));
  await h.call('hestia:load');
  await h.call('hestia:save', wrap([{ id: 'mine-1' }])); await wait(150);
  t.ok(firstId(h.dataFile) === 'mine-1', 'saves normally');

  // 1. the other computer has it open right now; the 30-second check hasn't run yet
  theirs('theirs-1'); other(Date.now()); h.sent.length = 0;
  let r = await h.call('hestia:save', wrap([{ id: 'mine-old' }])); await wait(150);
  t.ok(r === false && firstId(h.dataFile) === 'theirs-1', "a save just after waking doesn't overwrite the computer that has the file now (" + firstId(h.dataFile) + ')');
  t.ok(lost(), 'the window is told it is read-only now');
  fs.unlinkSync(lock); await h.call('hestia:retryLock'); await h.call('hestia:load');

  // 2. the other computer opened it, changed it and closed again: no lock is left
  theirs('theirs-2'); fs.unlinkSync(lock); h.sent.length = 0;
  r = h.saveOnClose(wrap([{ id: 'mine-old' }]));
  t.ok(r === false && firstId(h.dataFile) === 'theirs-2', "nor work the other computer saved and closed (" + firstId(h.dataFile) + ')');
  t.ok(lost(), 'the window is told');
  t.ok((await h.call('hestia:retryLock')).readOnly === false, 'the file can be taken again');
  t.ok((await h.call('hestia:load')).data.contacts[0].id === 'theirs-2', "and the other computer's work opens");

  // 3. the same, but the other computer crashed and left an old lock
  theirs('theirs-3'); other(Date.now() - 10 * 60 * 1000);
  r = await h.call('hestia:save', wrap([{ id: 'mine-old' }])); await wait(150);
  t.ok(r === false && firstId(h.dataFile) === 'theirs-3', 'nor work left behind an old lock (' + firstId(h.dataFile) + ')');
  await h.call('hestia:retryLock'); await h.call('hestia:load');

  // 4. nobody else touched the data: a missing lock file is simply put back
  fs.unlinkSync(lock); h.sent.length = 0;
  r = await h.call('hestia:save', wrap([{ id: 'mine-2' }])); await wait(150);
  t.ok(r === true && firstId(h.dataFile) === 'mine-2' && fs.existsSync(lock) && !lost(), 'a missing lock with nothing changed is put back and saving goes on');

  // 5. quitting: the lock is gone afterwards, also when the window saves as it closes
  h.appOn['before-quit'](); r = h.saveOnClose(wrap([{ id: 'mine-3' }])); if (h.appOn['will-quit']) h.appOn['will-quit']();
  t.ok(r === true && firstId(h.dataFile) === 'mine-3' && !fs.existsSync(lock), 'the save on close is kept and no lock is left behind');

  // 6. the computer wakes and is quit from the tray at once, before any check has run
  delete require.cache[require.resolve('../../electron/main.js')];
  const h2 = start(); const lock2 = path.join(h2.ud, 'hestia.lock');
  fs.writeFileSync(h2.dataFile, JSON.stringify(wrap([{ id: 'start' }]))); await h2.call('hestia:load');
  fs.writeFileSync(h2.dataFile, JSON.stringify(wrap([{ id: 'theirs-6' }]))); fs.utimesSync(h2.dataFile, Date.now() / 1000 + 300, Date.now() / 1000 + 300); fs.unlinkSync(lock2);
  h2.appOn['before-quit'](); h2.saveOnClose(wrap([{ id: 'mine-old' }]));
  t.ok(firstId(h2.dataFile) === 'theirs-6', "quitting right after waking doesn't overwrite it either (" + firstId(h2.dataFile) + ')');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
