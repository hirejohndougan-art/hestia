// dev/tests/doccenter.js — Document Center: Inbox from the scan folder, search inside
// documents, reading progress, filing suggestions (nothing applied without a click),
// From / Type / Date fields, the text viewer. Desktop bridge mocked.
const { chromium } = require('./pw');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const SEED = { app: 'Hestia', version: 1, data: {
  contacts: [{ id: 'c1', first: 'Ann', last: 'Van Dyke', type: 'Individual', tags: [], family: [] }, { id: 'c2', first: '', last: '', org: 'Galveston County Clerk', type: 'Organization', tags: [], family: [] }],
  levels: [],
  docFolders: [{ id: 'f-deeds', name: 'Deeds', parent: null }, { id: 'f-min', name: 'Minutes', parent: null }],
  documents: [
    { id: 'd1', name: 'Old deed.pdf', storedName: 's1.pdf', ext: 'pdf', size: 1000, added: '2026-01-01T00:00:00Z', folderId: 'f-deeds', tags: ['deeds'], docType: 'Deed', correspondent: 'Galveston County Clerk', docDate: '1921-03-04' },
    { id: 'd2', name: 'Scan 0042.pdf', storedName: 's2.pdf', ext: 'pdf', size: 2000, added: '2026-02-01T00:00:00Z', folderId: 'f-min', tags: [] },
    { id: 'd3', name: 'Budget.xlsx', storedName: 's3.xlsx', ext: 'xlsx', size: 3000, added: '2026-03-01T00:00:00Z', folderId: null, tags: [] },
  ] } };
const mock = (opts) => {
  const KEY = 'hx'; if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(opts.seed));
  window.__calls = { read: [], suggest: [], intakeTake: 0 };
  let intakeWaiting = [{ id: 'dN', name: 'Scan 0099.pdf', storedName: 's9.pdf', ext: 'pdf', size: 5000, sizeLabel: '5 KB', added: '2026-11-15T10:00:00Z', version: 1, history: [], tags: [], description: '', folderId: null, linkRef: null, expiry: '', inbox: true, source: 'scan folder' }];
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(KEY)), save: async (d) => { localStorage.setItem(KEY, typeof d === 'string' ? d : JSON.stringify(d)); return true; }, saveSync: async (d) => { localStorage.setItem(KEY, JSON.stringify(d)); return true; }, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), notifGetSettings: async () => ({}), notifSaveSettings: async () => ({}), notifSetSnapshot: async () => ({}), notifList: async () => [], onNotifUpdate: () => () => {}, onNotifJump: () => () => {},
    addDocument: async () => ({ ok: true, documents: [{ id: 'dA', name: 'Old deed copy.pdf', storedName: 'sA.pdf', ext: 'pdf', size: 1000, sizeLabel: '1 KB', added: '2026-11-15T12:00:00Z', version: 1, history: [], tags: [], checksum: 'abc', duplicateOf: 's1.pdf' }] }),
    deleteDocument: async (names) => { (window.__calls.del = window.__calls.del || []).push(names); return { ok: true }; }, getDocumentsRoot: async () => ({ ok: true, dir: 'C:/docs', isDefault: true }), openDocument: async () => ({ ok: true }),
    docTextStatus: async (names) => ({ ok: true, status: { busy: false, current: null, waiting: 0, done: 2, failed: 0 }, files: names ? Object.fromEntries(names.map((n) => [n, n === 's2.pdf' ? { state: 'read', method: 'ocr', confidence: 62 } : n === 's3.xlsx' ? { state: 'unread' } : { state: 'read', method: 'text' }])) : undefined }),
    docTextRead: async (docs, force) => { window.__calls.read.push({ docs, force }); return { ok: true, queued: docs.length, status: { busy: true, current: { name: docs[0].name, page: 1, pages: 3 }, waiting: docs.length - 1, done: 2, failed: 0 } }; },
    docTextSearch: async (q) => ({ ok: true, hits: /railroad/i.test(q) ? [{ storedName: 's2.pdf', score: 3, snippet: '…minutes: the Santa Fe Railroad depot will be moved…' }] : [] }),
    docText: async (sn) => ({ ok: true, text: sn === 's9.pdf' ? 'WARRANTY DEED\nGalveston County Clerk\nMarch 4, 1921\nAnn Van Dyke' : 'text', method: 'ocr', confidence: 91, ocrPages: 1 }),
    docSuggest: async (p) => { window.__calls.suggest.push(p); return { ok: true, suggestions: { date: { iso: '1921-03-04', text: 'March 4, 1921' }, contacts: [{ id: 'c1', name: 'Ann Van Dyke' }], correspondent: { value: 'Galveston County Clerk', score: 1, named: true }, docType: { value: 'Deed', score: 0.5, rule: (p.rules && p.rules[0]) ? p.rules[0].name : undefined }, folderId: { value: 'f-deeds', score: 0.4 }, tags: [{ value: 'deeds', score: 0.4 }] } }; },
    onDocTextStatus: (cb) => { window.__statusCb = cb; return () => {}; },
    intakeInfo: async () => ({ ok: true, dir: 'C:/Scans', enabled: true, exists: true, pending: 0, waitingInFolder: 0, lastError: '', skipped: [{ name: 'Scan 0007.pdf', duplicateOf: 's1.pdf' }] }),
    intakeTake: async () => { window.__calls.intakeTake++; const d = intakeWaiting; intakeWaiting = []; return { ok: true, documents: d }; },
    intakeCheckNow: async () => ({ ok: true, taken: 0, dir: 'C:/Scans', enabled: true, exists: true, pending: 0 }),
    intakeSet: async (en) => ({ ok: true, dir: 'C:/Scans', enabled: en, exists: true }), intakeChoose: async () => ({ ok: false, canceled: true }), intakeOpenFolder: async () => ({ ok: true }),
    onIntakeReady: () => () => {},
    docBytes: async (sn) => { window.__calls.bytes = (window.__calls.bytes || 0) + 1; const b = atob(opts.pdf); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return { ok: true, bytes: u }; },
    thumbGet: async () => ({ ok: true, thumbs: {} }),
    thumbSave: async (sn, url) => { (window.__calls.thumbs = window.__calls.thumbs || []).push(sn); return { ok: url.startsWith('data:image/jpeg') }; },
    docPageInfo: async (sn) => ({ ok: true, pages: 3, separators: sn === 's2.pdf' ? [1] : [], groups: sn === 's2.pdf' ? [[0], [2]] : [] }),
    docEditPages: async (a) => { (window.__calls.edit = window.__calls.edit || []).push(a); return { ok: true, pages: 3, file: { name: a.name, storedName: 'e1.pdf', ext: 'pdf', size: 9, sizeLabel: '9 B', added: '2026-11-15T11:00:00Z', checksum: 'x' } }; },
    docSplit: async (a) => { (window.__calls.split = window.__calls.split || []).push(a); return { ok: true, files: a.groups.map((g, k) => ({ name: a.name.replace(/\.pdf$/, '') + ` (part ${k + 1} of ${a.groups.length}).pdf`, storedName: 'p' + k + '.pdf', ext: 'pdf', size: 5, sizeLabel: '5 B', added: '2026-11-15T11:00:00Z', checksum: 'c' + k })) }; },
    docMerge: async (a) => { (window.__calls.merge = window.__calls.merge || []).push(a); return { ok: true, file: { name: a.name, storedName: 'm.pdf', ext: 'pdf', size: 7, sizeLabel: '7 B', added: '2026-11-15T11:00:00Z' } }; },
    separatorSheet: async () => ({ ok: true }),
    docTextSettings: async () => ({ ok: true, langs: window.__langs || ['eng'], available: { eng: 'English', spa: 'Spanish', deu: 'German' } }),
    docTextSetLanguages: async (l) => { window.__langs = ['eng', ...l.filter((x) => x !== 'eng')]; return { ok: true, langs: window.__langs }; },
    docRuleTest: async (rule, within) => { (window.__calls.ruleTest = window.__calls.ruleTest || []).push(rule); return { ok: true, matches: /clerk/i.test(rule.words) ? (within || []).slice(0, 1) : [] }; },
    docExport: async (pl) => { window.__calls.exp = pl; return { ok: true, dir: 'C:/Out/Hestia documents', copied: pl.files.length, failed: [] }; },
  };
  window.api = { openInClient: async () => ({}) };
};
(async () => {
  const { PDFDocument, StandardFonts } = require(require('path').resolve(__dirname, '../../node_modules/pdf-lib'));
  const pd = await PDFDocument.create(); const font = await pd.embedFont(StandardFonts.HelveticaBold);
  for (const t of ['First page', 'HESTIA SEPARATOR', 'Third page']) { const pg = pd.addPage([612, 792]); pg.drawText(t, { x: 80, y: 600, size: 40, font }); }
  const pdfB64 = Buffer.from(await pd.save()).toString('base64');
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1400, height: 950 } }); await ctx.addInitScript(mock, { seed: SEED, pdf: pdfB64 });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000); const errs = []; p.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await p.goto('file://' + require('path').resolve(__dirname, 'test.html')); await p.waitForTimeout(1300);
  const btnT = (re) => p.locator('button').filter({ hasText: re });
  const body = async () => p.locator('body').innerText();
  const saved = async () => { await p.waitForTimeout(1600); return p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data.documents); };
  await btnT(/^\W*Document Center\s*\d*$/).first().click(); await p.waitForTimeout(800);
  await btnT(/^\W*Dashboard\s*\d*$/).first().click(); await p.waitForTimeout(600);
  ok(/1\s*Document waiting in the Document Center Inbox/.test(await body()), 'the Dashboard says a document is waiting in the Inbox');
  await btnT(/^\W*Document Center\s*\d*$/).first().click(); await p.waitForTimeout(800);
  ok(/Not added again \(already in the Document Center\): Scan 0007\.pdf/.test(await body()), 'the scan folder reports files it skipped as duplicates');

  // scan folder + Inbox
  let t = await body();
  ok(/Scan folder:\s*C:\/Scans/.test(t) && /\bOn\b/.test(t), 'scan folder shown, on');
  ok(await p.evaluate(() => window.__calls.intakeTake) >= 1 && /Inbox\s*1\b/.test(t), 'a file picked up from the scan folder is taken in on opening: Inbox count 1');
  ok(/Scan 0099\.pdf/.test(t) && /In the Inbox/.test(t), 'it is listed, marked In the Inbox');
  let docs = await saved();
  ok(docs.length === 4 && docs.find((d) => d.id === 'dN').inbox === true, 'and saved with the data');
  await p.locator('div').filter({ hasText: /^\s*Inbox1$/ }).first().click(); await p.waitForTimeout(300);
  t = await body(); ok(/1 document in the Inbox/.test(t) && !/Old deed\.pdf/.test(t), 'the Inbox view shows only waiting documents');

  // filing: suggestions are offered, nothing applied until accepted
  await btnT(/^File it$/).first().click(); await p.waitForTimeout(500);
  t = await body();
  ok(/Date: Mar 4, 1921/.test(t) || /Date: 03\/04\/1921/.test(t) || /Date:.*1921/.test(t), 'date suggestion shown');
  ok(/From: Galveston County Clerk · named in it/.test(t) && /Type: Deed/.test(t) && /Folder: Deeds/.test(t) && /Tag: deeds/.test(t) && /Link to Ann Van Dyke/.test(t), 'from, type, folder, tag and contact suggestions shown with reasons');
  const sp = (await p.evaluate(() => window.__calls.suggest))[0];
  ok(sp && sp.storedName === 's9.pdf' && sp.filed.length === 3 && sp.filed.every((f) => f.storedName !== 's9.pdf') && sp.names.some((n) => n.name === 'Ann Van Dyke'), 'suggestions learn from the filed documents and look for contacts');
  docs = await saved(); ok(!docs.find((d) => d.id === 'dN').docType, 'nothing is applied before a click');
  await p.locator('div').filter({ hasText: /^Type: Deed/ }).locator('button', { hasText: 'Accept' }).click(); await p.waitForTimeout(300);
  ok(await p.locator('input[list="hestia-doc-type"]').inputValue() === 'Deed', 'accepting one suggestion fills that field');
  await btnT(/^Accept all$/).click(); await p.waitForTimeout(300);
  ok(await p.locator('input[list="hestia-doc-from"]').inputValue() === 'Galveston County Clerk' && await p.locator('input[type="date"]').first().inputValue() === '1921-03-04', 'Accept all fills From and the date');
  // text viewer
  await btnT(/^Text$/).click(); await p.waitForTimeout(400);
  ok(/Text in this document/.test(await body()) && (await p.locator('textarea[readonly]').inputValue()).includes('WARRANTY DEED'), 'the Text button shows the words Hestia read');
  await btnT(/^Read again$/).click(); await p.waitForTimeout(300);
  const rd = await p.evaluate(() => window.__calls.read);
  ok(rd.length === 1 && rd[0].force === true && rd[0].docs[0].storedName === 's9.pdf', 'Read again asks for a fresh reading');
  ok(/Reading text: Scan 0099\.pdf/.test(await body()), 'progress bar shows the reading');
  await p.evaluate(() => window.__statusCb({ busy: false, current: null, waiting: 0, done: 3, failed: 0 })); await p.waitForTimeout(300);
  ok(!/Reading text:/.test(await body()), 'and goes away when the desktop side reports it is done');
  await p.locator('.modal-wrap button').filter({ hasText: /^File it$/ }).click(); await p.waitForTimeout(300);
  docs = await saved(); const dn = docs.find((d) => d.id === 'dN');
  ok(dn.inbox === false && dn.docType === 'Deed' && dn.correspondent === 'Galveston County Clerk' && dn.docDate === '1921-03-04' && dn.folderId === 'f-deeds' && dn.tags.includes('deeds') && dn.linkRef && dn.linkRef.id === 'c1', 'File it saves the accepted values and leaves the Inbox: ' + JSON.stringify(dn));
  ok(/Nothing waiting/.test(await body()), 'the Inbox is empty afterwards');

  // all documents: badges, unread bar, search inside documents
  await p.locator('div').filter({ hasText: /^\s*All documents\s*\d+$/ }).first().click(); await p.waitForTimeout(400);
  t = await body();
  ok(/scanned text 62%/.test(t), 'OCR documents carry a badge with how sure the reader was');
  ok(/From Galveston County Clerk\s*·\s*Deed\s*·\s*dated/.test(t), 'rows show From, Type and the date on the document');
  ok(/1 document hasn't been read yet/.test(t), 'documents not yet read are counted');
  await btnT(/^Read it$/).click(); await p.waitForTimeout(400);
  const rd2 = await p.evaluate(() => window.__calls.read);
  ok(rd2.length === 2 && rd2[1].docs.map((d) => d.storedName).join() === 's3.xlsx' && !rd2[1].force, 'Read it reads only the unread one');
  ok(/Reading text: Budget\.xlsx \(page 1 of 3\)/.test(await body()), 'reading progress is shown');
  await p.evaluate(() => window.__statusCb({ busy: false, current: null, waiting: 0, done: 4, failed: 0 })); await p.waitForTimeout(300);
  await p.locator('input[placeholder^="Search names"]').fill('railroad'); await p.waitForTimeout(800);
  t = await body();
  ok(/Scan 0042\.pdf/.test(t) && !/Budget\.xlsx/.test(t) && /Santa Fe Railroad depot/.test(t), 'search finds a document by the words inside it and shows the line');
  ok(await p.locator('mark').filter({ hasText: /Railroad/ }).count() === 1, 'the searched word is highlighted');
  ok(/words found inside 1/.test(t), 'the count says how many were found by their contents');
  await p.locator('input[placeholder^="Search names"]').fill('clerk'); await p.waitForTimeout(800);
  t = await body(); ok(/Old deed\.pdf/.test(t) && /Scan 0099\.pdf/.test(t) && !/Scan 0042/.test(t), 'search also matches From and Type');
  await p.locator('input[placeholder^="Search names"]').fill(''); await p.waitForTimeout(400);
  await p.locator('select').filter({ has: p.locator('option[value="docDate"]') }).selectOption('docDate'); await p.waitForTimeout(300);
  const order = await p.locator('div[title="Open"], span[title="Open"]').count();
  const names = (await body()).match(/(Old deed\.pdf|Scan 0099\.pdf|Scan 0042\.pdf|Budget\.xlsx)/g);
  ok(names && names.indexOf('Old deed.pdf') < names.indexOf('Budget.xlsx') && order >= 0, 'sort by the date on the document puts dated records first');
  await p.locator('select').filter({ has: p.locator('option[value="docDate"]') }).selectOption('added'); await p.waitForTimeout(200);

  // thumbnails are made for PDFs and kept
  await p.waitForTimeout(2500);
  const th = await p.evaluate(() => window.__calls.thumbs || []);
  ok(th.includes('s1.pdf') && th.includes('s2.pdf') && !th.includes('s3.xlsx'), 'thumbnails are made for PDFs (not for a spreadsheet): ' + JSON.stringify(th));
  ok(await p.locator('img[src^="data:image/jpeg"]').count() >= 2, 'and shown on the rows');

  // preview + page tools
  const previewOf = (name) => p.locator(`xpath=//div[@title="Preview"][following-sibling::div[1][starts-with(normalize-space(.), "${name}")]]`).first();
  await previewOf('Old deed.pdf').click(); await p.waitForTimeout(1500);
  t = await body();
  ok(/3 pages/.test(t) && /Page 1 of 3/.test(t) && await p.locator('.modal-wrap canvas').count() >= 4, 'the preview draws the pages (big page + page strip)');
  await btnT(/Turn right$/).click(); await p.waitForTimeout(500);
  ok(/1 page turned/.test(await body()), 'turning a page is only marked, not saved');
  await btnT(/^Save as a new version$/).click(); await p.waitForTimeout(500);
  let ed = await p.evaluate(() => window.__calls.edit);
  ok(ed && ed.length === 1 && JSON.stringify(ed[0].rotate) === '{"0":90}' && ed[0].remove.length === 0, 'Save sends the turn: ' + JSON.stringify(ed));
  docs = await saved(); let first = docs.find((d) => d.storedName === 'e1.pdf');
  ok(first && first.id === 'd1' && first.version === 2 && first.history[0].storedName && /before: 1 page turned/.test(first.history[0].note), 'it becomes a new version; the old file is kept in its history');
  // separators in the scan → split
  await previewOf('Scan 0042.pdf').click(); await p.waitForTimeout(1500);
  t = await body();
  ok(/Found 1 separator sheet in this scan\. Split it into 2 documents there\?/.test(t), 'separator sheets found in a scan are pointed out');
  await btnT(/^Mark the splits$/).click(); await p.waitForTimeout(400);
  t = await body(); ok(/Split into 2 documents \(1 \+ 1 pages\), leaving out 1 page/.test(t), 'marking the splits leaves the separator page out');
  await btnT(/^Split into 2$/).click(); await p.waitForTimeout(600);
  const spl = await p.evaluate(() => window.__calls.split);
  ok(spl && JSON.stringify(spl[0].groups) === '[[0],[2]]', 'Split sends the page groups: ' + JSON.stringify(spl && spl[0].groups));
  docs = await saved();
  const partsSaved = docs.filter((d) => /\(part \d of 2\)/.test(d.name));
  ok(partsSaved.length === 2 && partsSaved.every((d) => d.folderId === 'f-min') && docs.some((d) => d.id === 'd2'), 'the parts are added in the same folder, and the original stays (not ticked to remove)');
  // combine
  await p.locator('input[type="checkbox"]').nth(1).check(); await p.locator('input[type="checkbox"]').nth(2).check(); await p.waitForTimeout(200);
  await btnT(/^Combine PDFs$/).click(); await p.waitForTimeout(200);
  await p.locator('input[placeholder="Combined.pdf"]').fill('All minutes.pdf'); await btnT(/^Combine$/).click(); await p.waitForTimeout(500);
  const mg = await p.evaluate(() => window.__calls.merge);
  ok(mg && mg[0].storedNames.length === 2 && mg[0].name === 'All minutes.pdf', 'Combine PDFs makes one PDF from the selected ones');
  docs = await saved(); ok(docs.some((d) => d.name === 'All minutes.pdf' && /Combined from/.test(d.description)), 'and adds it, saying what it was combined from');
  // duplicates on add
  await btnT(/Add document/).first().click(); await p.waitForTimeout(500);
  t = await body(); ok(/Old deed copy\.pdf is the same file as Old deed\.pdf/.test(t), 'adding a file that is already here is pointed out');
  await btnT(/^Remove the new copy$/).click(); await p.waitForTimeout(400);
  docs = await saved(); const del = await p.evaluate(() => window.__calls.del || []);
  ok(!docs.some((d) => d.id === 'dA') && JSON.stringify(del[del.length - 1]) === '["sA.pdf"]', 'Remove the new copy deletes only the new file');
  // filters + saved views
  await btnT(/^More filters$/).click(); await p.waitForTimeout(200);
  await p.locator('select[aria-label="From"]').selectOption('Galveston County Clerk'); await p.waitForTimeout(300);
  t = await body(); ok(/3 documents/.test(t) && /Scan 0099\.pdf/.test(t) && /All minutes\.pdf/.test(t) && !/Budget\.xlsx/.test(t), 'filter by From (the combined PDF kept From too)');
  await p.locator('input[aria-label="Dated to"]').fill('1920-12-31'); await p.waitForTimeout(300);
  ok(/0 documents|Try another folder/.test(await body()), 'a date range that excludes them leaves nothing');
  await p.locator('input[aria-label="Dated to"]').fill('1930-12-31'); await p.waitForTimeout(300);
  await btnT(/^Save view$/).click(); await p.locator('input[placeholder="e.g. Deeds before 1930"]').fill('Clerk records to 1930'); await btnT(/^Save$/).click(); await p.waitForTimeout(300);
  ok(/Clerk records to 1930/.test(await body()), 'the view is listed in the sidebar');
  await btnT(/^Clear$/).click(); await p.waitForTimeout(300);
  ok(/Budget\.xlsx/.test(await body()), 'clearing the filters shows everything again');
  await p.locator('span', { hasText: 'Clerk records to 1930' }).click(); await p.waitForTimeout(300);
  t = await body(); ok(!/Budget\.xlsx/.test(t) && /Scan 0099\.pdf/.test(t), 'clicking the saved view brings its filters back');
  const views = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data.docViews);
  ok(views && views[0].filters.from === 'Galveston County Clerk' && views[0].filters.dateB === '1930-12-31', 'saved views are kept with the data');

  // ── 0.9.111 ──
  await btnT(/^Clear$/).click(); await p.waitForTimeout(300);
  const modal = () => p.locator('.modal-wrap').last();
  // matching rules
  await require('./pw').more(p, /^Matching rules$/, 'Setup'); await btnT(/^\+ New rule$/).click();
  await modal().locator('input[aria-label="Words"]').fill('County Clerk');
  ok(/Choose at least one thing to suggest/.test(await body()), 'a rule needs something to suggest');
  await modal().locator('input[aria-label="Type"]').fill('Deed'); await modal().locator('input[aria-label="Tags"]').fill('deeds, recorded');
  await modal().locator('input').first().fill('Clerk deeds');
  await btnT(/^Test on my documents$/).click(); await p.waitForTimeout(300);
  ok(/Matches 1 document you have: /.test(await body()), 'Test on my documents lists the matches');
  await btnT(/^Save rule$/).click(); await p.waitForTimeout(200);
  ok(/Clerk deeds/.test(await body()) && /“County Clerk” → Type Deed · Tags deeds, recorded/.test(await body()), 'the rule is listed in words');
  await modal().locator('button', { hasText: 'Close' }).click(); await p.waitForTimeout(1600);
  let dd = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  ok(dd.docRules && dd.docRules[0].name === 'Clerk deeds' && dd.docRules[0].how === 'phrase' && dd.docRules[0].set.tags.join() === 'deeds,recorded', 'rules are kept with the data');
  await btnT(/^Setup/).click(); ok(/Matching rules \(1\)/.test(await body()), 'the menu counts the rules'); await p.keyboard.press('Escape');
  // the rules go to the suggestion maker, and the reason names the rule
  const detailsOf = (name) => p.locator('div', { has: p.locator(`text=${name}`) }).filter({ has: p.locator('button', { hasText: /^Details$/ }) }).last().locator('button', { hasText: /^Details$/ });
  await btnT(/^Details$/).first().click(); await p.waitForTimeout(600);
  const lastSug = (await p.evaluate(() => window.__calls.suggest)).slice(-1)[0];
  ok(lastSug && lastSug.rules && lastSug.rules[0].name === 'Clerk deeds', 'rules are passed to the suggestions');
  ok(/rule: Clerk deeds/.test(await body()), 'a suggestion from a rule says which rule');
  // archive number
  await btnT(/^Give it the next number \(#00001\)$/).click(); await p.waitForTimeout(300);
  ok(/Write #00001 on the paper original/.test(await body()), 'next archive number given: #00001');
  await btnT(/^Done$|^Later$/).first().click(); await p.waitForTimeout(1600);
  dd = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const numbered = dd.documents.find((d) => d.asn === 1); ok(!!numbered, 'archive number saved');
  ok((await body()).includes('#00001'), 'the list shows the archive number');
  await p.locator('input[placeholder*="Search"]:not([aria-label="Search everything"])').first().fill('#1'); await p.waitForTimeout(400);
  ok(new RegExp(numbered.name.replace(/[.()]/g, '\\$&')).test(await body()) && !/Budget\.xlsx/.test(await body()), 'searching #1 finds it by number');
  await p.locator('input[placeholder*="Search"]:not([aria-label="Search everything"])').first().fill(''); await p.waitForTimeout(300);
  // custom fields
  await require('./pw').more(p, /^Custom fields/, 'Setup');
  await modal().locator('input[aria-label="Field name"]').fill('Shelf'); await btnT(/^Add field$/).click();
  await modal().locator('input[aria-label="Field name"]').fill('Condition'); await modal().locator('select[aria-label="Field type"]').selectOption('choice');
  await modal().locator('input[aria-label="Choices"]').fill('Good, Fair, Poor'); await btnT(/^Add field$/).click(); await p.waitForTimeout(200);
  ok(/Shelf · Text/.test(await body()) && /Condition · Choice from a list: Good, Fair, Poor/.test(await body()), 'custom fields listed with their kinds');
  await modal().locator('button', { hasText: 'Close' }).click(); await p.waitForTimeout(300);
  await detailsOf('Budget.xlsx').click(); await p.waitForTimeout(400);
  const shelf = p.locator('label', { hasText: /^Shelf$/ }).locator('xpath=following-sibling::input');
  await shelf.fill('Cabinet B-4'); await p.locator('label', { hasText: /^Condition$/ }).locator('xpath=following-sibling::select').selectOption('Fair'); await p.waitForTimeout(1600);
  dd = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  const bud = dd.documents.find((d) => d.name === 'Budget.xlsx'); const F = Object.fromEntries(dd.docFields.map((f) => [f.name, f.id]));
  ok(bud.fields && bud.fields[F.Shelf] === 'Cabinet B-4' && bud.fields[F.Condition] === 'Fair', 'custom field values saved on the document');
  await btnT(/^Done$|^Later$/).first().click(); await p.waitForTimeout(300);
  await p.locator('input[placeholder*="Search"]:not([aria-label="Search everything"])').first().fill('cabinet b-4'); await p.waitForTimeout(400);
  ok(/Budget\.xlsx/.test(await body()) && !/Old deed\.pdf/.test(await body()), 'search finds documents by custom field values');
  await p.locator('input[placeholder*="Search"]:not([aria-label="Search everything"])').first().fill(''); await p.waitForTimeout(300);
  // export
  await require('./pw').more(p, /^Export…$/, 'Setup'); await btnT(/^Export \d+…$/).click(); await p.waitForTimeout(400);
  const exp = await p.evaluate(() => window.__calls.exp);
  const lines = exp.csv.split('\r\n'); const head = lines[0].split(',');
  ok(head.includes('Archive number') && head.includes('Shelf') && head.includes('Condition') && lines.length === exp.files.length + 1, 'export CSV has a column per detail and a row per document');
  const budLine = lines.find((l) => l.includes('Budget.xlsx'));
  ok(budLine.includes('{{file:s3.xlsx}}') && budLine.includes('Cabinet B-4') && budLine.includes('Fair'), 'custom values in the CSV');
  ok(exp.files.some((f) => f.relPath === 'Deeds/Old deed.pdf') && exp.files.some((f) => f.relPath === 'Budget.xlsx'), 'copies go in folders like the Document Center\'s');
  ok(/Exported \d+ files? to C:\/Out/.test(await body()), 'says where it went');
  await modal().locator('button', { hasText: 'Close' }).first().click(); await p.waitForTimeout(200);
  // languages
  await require('./pw').more(p, /^Text reader languages$/, 'Setup'); await p.waitForTimeout(300);
  await modal().locator('label', { hasText: 'Spanish' }).locator('input').check(); await p.waitForTimeout(300);
  ok((await p.evaluate(() => window.__langs)).join() === 'eng,spa' && /read all scanned documents again/.test(await body()), 'choosing Spanish is saved, with an offer to read again');
  const readsBefore = (await p.evaluate(() => window.__calls.read)).length;
  await btnT(/^read all scanned documents again$/).click(); await p.waitForTimeout(300);
  const lastRead = (await p.evaluate(() => window.__calls.read)).slice(-1)[0];
  ok((await p.evaluate(() => window.__calls.read)).length === readsBefore + 1 && lastRead.force === true && lastRead.docs.some((d) => d.storedName === 's2.pdf'), 'reading again uses the new languages on the scans');
  // delete → Recently deleted → restore → delete for good
  const delBefore = ((await p.evaluate(() => window.__calls.del)) || []).length;
  const oldRow = p.locator('div', { has: p.locator('text=Old deed.pdf') }).filter({ has: p.locator('button[title="Remove"]') }).last();
  await oldRow.locator('button[title="Remove"]').click(); await p.waitForTimeout(300);
  ok(/Move "Old deed\.pdf" to Recently deleted\?/.test(await body()), 'deleting asks, and says it can be put back');
  await btnT(/^OK$/).first().click(); await p.waitForTimeout(1600);
  dd = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  ok(!dd.documents.some((d) => d.id === 'd1') && dd.deletedBin.some((e) => e.kind === 'document' && e.record.id === 'd1') && ((await p.evaluate(() => window.__calls.del)) || []).length === delBefore, 'the document goes to Recently deleted; its file is kept');
  await require('./pw').more(p, /Recently deleted \(1\)$/, 'Setup'); await p.waitForTimeout(300);
  await modal().locator('button', { hasText: /^Restore$/ }).click(); await p.waitForTimeout(1600);
  dd = await p.evaluate(() => JSON.parse(localStorage.getItem('hx')).data);
  ok(dd.documents.some((d) => d.id === 'd1' && d.asn === numbered.asn || d.id === 'd1') && !dd.deletedBin.some((e) => e.kind === 'document'), 'Restore puts it back');
  await modal().locator('button', { hasText: 'Close' }).click().catch(() => {}); await p.waitForTimeout(200);
  await oldRow.locator('button[title="Remove"]').click(); await btnT(/^OK$/).first().click(); await p.waitForTimeout(400);
  await require('./pw').more(p, /Recently deleted \(1\)$/, 'Setup'); await p.waitForTimeout(300);
  await modal().locator('button', { hasText: /^Delete for good$/ }).click(); await p.waitForTimeout(300);
  await btnT(/^OK$/).last().click(); await p.waitForTimeout(1600);
  const dels = await p.evaluate(() => window.__calls.del);
  ok(dels.length === delBefore + 1 && dels[dels.length - 1].length >= 1, 'Delete for good removes the file: ' + JSON.stringify(dels.slice(-1)));
  ok(errs.length === 0, 'no errors ' + JSON.stringify(errs));
  console.log(`\n${pass} passed, ${fail} failed`); await b.close();
})().catch((e) => { console.log('CRASH', e.message.slice(0, 300)); process.exit(1); });
