// dev/tests/review1-inflight.js — an autosave still being written when the data folder is switched
// lands in the file it was meant for, never in the other folder's.
const fs = require('fs'); const path = require('path'); const os = require('os');
const { start, wait, wrap, firstId, reporter } = require('./review1-harness');
const t = reporter(); const h = start();
(async () => {
  fs.writeFileSync(h.dataFile, JSON.stringify(wrap([{ id: 'this-pc' }])));
  const shared = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-shared-')); const sf = path.join(shared, 'hestia-data.json');
  fs.writeFileSync(sf, JSON.stringify(wrap([{ id: 'shared-original' }])));
  await h.call('hestia:load');
  h.call('hestia:save', wrap([{ id: 'this-pc-2' }], { pad: 'x'.repeat(3e6) })); // being written
  h.call('hestia:save', wrap([{ id: 'this-pc-3' }]));                            // waiting its turn
  const sw = await h.call('hestia:setDataFolder', shared, 'use');
  await wait(400);
  t.ok(sw.ok && firstId(sf) === 'shared-original', "the shared data isn't overwritten (" + firstId(sf) + ')');
  t.ok(firstId(h.dataFile) === 'this-pc-3', "this computer's own file got its last save (" + firstId(h.dataFile) + ')');
  // copying to an empty folder takes the last save along
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'r1-empty-'));
  await h.call('hestia:setDataFolder', null, 'use'); await h.call('hestia:load');
  h.call('hestia:save', wrap([{ id: 'this-pc-4' }], { pad: 'x'.repeat(3e6) }));
  h.call('hestia:save', wrap([{ id: 'this-pc-5' }]));
  await h.call('hestia:setDataFolder', empty, 'copy'); await wait(400);
  t.ok(firstId(path.join(empty, 'hestia-data.json')) === 'this-pc-5', 'moving the data to an empty folder takes the last save along (' + firstId(path.join(empty, 'hestia-data.json')) + ')');
  t.end();
})().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
