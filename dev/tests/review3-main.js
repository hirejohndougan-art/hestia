// dev/tests/review3-main.js — the real electron/main.js: scanning a deleted document again, and
// notifications for repeating committee meetings (lane 3 of the 2026-12-22 code review).
// Fails until docs/review/lane-3-main.patch is applied. Uses the electron stand-in from mainproc.js.
const tests = async () => {
  const D = 864e5, iso = (t) => new Date(t).toLocaleDateString('en-CA'); const now = Date.now();
  const store = path.join(ud, 'documents'); const scans = path.join(ud, 'scans'); fs.mkdirSync(store, { recursive: true }); fs.mkdirSync(scans);
  fs.writeFileSync(path.join(store, 'gone.pdf'), 'old deed'); fs.writeFileSync(path.join(store, 'kept.pdf'), 'minutes');
  fs.writeFileSync(dataFile, JSON.stringify({ app: 'Hestia', version: 1, data: { documents: [{ id: 'k', storedName: 'kept.pdf' }], deletedBin: [{ kind: 'document', record: { id: 'g', storedName: 'gone.pdf' } }] } })); await call('hestia:load');
  fs.writeFileSync(path.join(ud, 'doc-intake.json'), JSON.stringify({ dir: scans, enabled: true }));
  for (const [n, w] of [['Deed.pdf', 'old deed'], ['Minutes.pdf', 'minutes']]) { fs.writeFileSync(path.join(scans, n), w); const t = new Date(now - 6e4); fs.utimesSync(path.join(scans, n), t, t); }
  await call('hestia:intakeCheckNow'); await call('hestia:intakeCheckNow'); const i = await call('hestia:intakeInfo');
  ok(i.pending === 1 && i.skipped.map((x) => x.name).join() === 'Minutes.pdf', 'a scan of a deleted document is taken in, one still on file is skipped: ' + i.pending + ' waiting, skipped ' + i.skipped.map((x) => x.name));
  const rem = (id, frequency, days, more) => ({ id, title: id, frequency, nextDate: iso(now + days * D), time: '18:00', enabled: true, ...more });
  await call('notif:setSnapshot', { contacts: [], committees: [{ id: 'c1', name: 'Finance', reminders: [rem('weekly-past', 'weekly', -12), rem('biweekly-past', 'biweekly', -13), rem('weekly-far', 'weekly', -10), rem('once-past', 'once', -7), rem('paused', 'weekly', -7, { enabled: false }), rem('soon', 'monthly', 2)] }] });
  await wait(1500); const l = (await call('notif:list')).filter((x) => x.kind === 'committeeReminder'); 
  const t = l.map((x) => x.title); ok(t.includes('weekly-past') && t.includes('biweekly-past') && t.includes('soon') && !t.includes('once-past') && !t.includes('paused'), 'a repeating meeting is notified on its next date; one-time and paused ones are not: ' + t);
  console.log(`review3-main: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
};
const src = require('fs').readFileSync(require('path').join(__dirname, 'mainproc.js'), 'utf8');
eval(src.slice(0, src.indexOf('(async () => {')) + `(${tests})();`); // same scope as the stand-in: ok, call, ud, dataFile…
