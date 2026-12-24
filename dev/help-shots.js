// The pictures in Help (0.9.123): opens the built page with the made-up sample people, goes to each
// screen, rings what the text talks about, and saves it in the light and the dark look.
//   bash dev/build-test.sh && node dev/help-shots.js          all of them
//   node dev/help-shots.js mailing labels                     only these
// Run it again whenever a screen changes. Needs python3 with Pillow, to write WebP files.
const { chromium, go } = require('./tests/pw'); const fs = require('fs'), path = require('path'), os = require('os'); const { execFileSync } = require('child_process');
const root = path.resolve(__dirname, '..'), out = path.join(root, 'src/assets/help'); fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-'));
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, 'src/lib/demo.js'), '--bundle', '--platform=node', '--format=cjs', '--loader:.webp=dataurl', '--outfile=' + tmp + '/demo.js', '--log-level=error', '--footer:js=module.exports={buildDemoData}']);
const d = require(tmp + '/demo.js').buildDemoData();
const day = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return new Date(x - x.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const conn = (id, first, last, trade, company, cell, tags) => ({ id, first, last, org: '', type: 'Individual', email: '', cell, work: '', landline: '', family: [], addr1: '', addr2: '', city: 'Dickinson', state: 'TX', zip: '', tags, level: '', status: '', joined: '', renews: '', commPref: 'Email', notes: '', connection: { trade, company, howKnown: '', website: '' } });
d.contacts = [...d.contacts.map((c) => (c.org ? { ...c, status: '', joined: '' } : c.id === 'c-demo-11' ? { ...c, cardDue: true } : c)), conn('cx1', 'Ruth', 'Delgado', 'Electrician', 'Delgado Electric', '(409) 555-0261', ['Recommended']), conn('cx2', 'Sam', 'Pruitt', 'Printer', 'Pruitt Printing', '(281) 555-0283', ['Newsletter'])];
const doc = (id, name, ext, folderId, tags, docType, correspondent, docDate, n) => ({ id, name: name + '.' + ext, storedName: id + '.' + ext, ext, size: n * 1000, sizeLabel: n + ' KB', added: day(-n % 40) + 'T15:00:00Z', folderId, tags, docType, correspondent, docDate, version: 1, history: [], description: '', linkRef: null, expiry: '' });
const data = { ...d, catalog: d.stock, settings: { navMode: 'side', dark: true, accentTheme: 'hestia' },
  docFolders: [{ id: 'f1', name: 'Board minutes', parent: null }, { id: 'f2', name: 'Deeds and legal', parent: null }, { id: 'f3', name: 'Insurance', parent: null }],
  documents: [doc('d1', 'Minutes, November meeting', 'pdf', 'f1', ['board', '2026'], 'Minutes', 'Board of Directors', day(-40), 82), doc('d2', 'Deed for the depot lot', 'pdf', 'f2', ['deeds'], 'Deed', 'County Clerk', '1921-03-04', 640), doc('d3', 'Building policy', 'pdf', 'f3', ['insurance'], 'Policy', 'Gulf Mutual', day(-200), 310), doc('d4', 'Budget', 'xlsx', 'f1', ['2026'], 'Spreadsheet', '', day(-90), 24)] };
const mock = (seed) => { const K = 'hx'; localStorage.setItem(K, JSON.stringify(seed)); const nop = () => () => {};
  window.hestia = { isDesktop: true, load: async () => JSON.parse(localStorage.getItem(K)), save: async (x) => { localStorage.setItem(K, typeof x === 'string' ? x : JSON.stringify(x)); return true; }, saveSync: async () => true, getBuildInfo: async () => ({}), getIconDataURL: async () => null, listBackups: async () => [], autoBackupNow: async () => ({}), appLockStatus: async () => ({ enabled: false }), onDocTextStatus: nop, onIntakeReady: nop,
    getDocumentsRoot: async () => ({ ok: true, dir: 'C:\\Hestia\\documents', isDefault: true }), docTextStatus: async (n) => ({ ok: true, status: { busy: false, current: null, waiting: 0, done: 4, failed: 0 }, files: n ? Object.fromEntries(n.map((x) => [x, { state: 'read', method: 'text' }])) : undefined }), thumbGet: async () => ({ ok: true, thumbs: {} }), docTextSettings: async () => ({ ok: true }), docExport: async () => ({ ok: true }), addDocument: async () => ({ ok: true, documents: [] }) };
  window.api = { vaultList: async () => ({ ok: true, data: [] }), vaultHasMasterPassword: async () => ({ ok: true, data: false }) }; };
const B = (re) => (p) => p.locator('main button').filter({ hasText: re }).first();
const S = (css) => (p) => p.locator(css).first();
const row = (name) => (p) => p.locator('main tr').filter({ hasText: name }).first();
const tick = (name) => async (p) => { await row(name)(p).locator('input[type=checkbox]').check(); };
const click = (l) => async (p) => { await l(p).click(); };
const type = (l, v) => async (p) => { await l(p).fill(v); };
const lab = (t) => (p) => p.getByText(t, { exact: true }).first();
// name: [page, steps, what to ring, height]
const SHOTS = {
  dashboard: ['Dashboard', [], [B(/^Record gift$/), B(/^Print thank-yous$/)], 700],
  calendar: ['Calendar', [], [B(/^New event$/)], 700],
  tasks: ['Tasks', [], [B(/New task$/)], 480],
  contacts: ['Contacts', [], [B(/^New contact$/), B(/^Not members/)], 620],
  newcontact: ['Contacts', [click(B(/^New contact$/)), async (p) => { const i = p.locator('main input[type=text], main input:not([type])'); await i.nth(1).fill('Linda'); await i.nth(3).fill('Hargrove'); await p.locator('main select').filter({ hasText: 'None' }).first().scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollTo(0, 0)); }], [(p) => p.locator('main select').filter({ hasText: 'None' }).first(), B(/^Save contact$/)], 930],
  person: ['Contacts', [click((p) => p.locator('main tr.hrow').filter({ hasText: 'Eleanor' }).locator('td').nth(1))], [S('main [role=tablist], main [data-tab=overview]'), B(/^Write to them/)], 560],
  picked: ['Contacts', [tick('Eleanor'), tick('Grace'), tick('Harold')], [B(/^Send a mailing$/), S('main select[aria-label="Add to list"]')], 560],
  lists: ['Lists', [], [B(/^New selection$/), B(/^Mail them$/)], 560],
  volunteers: ['Volunteers', [], [B(/^Add volunteer$/), S('main [data-tab=hours]')], 480],
  committees: ['Committees', [], [], 460],
  connections: ['Connections', [], [B(/Add connection$/)], 460],
  membership: ['Membership', [], [B(/^Record membership$/)], 700],
  recordmembership: ['Membership', [click(B(/^Record membership$/)), type((p) => p.getByPlaceholder(/Type a name or email/).first(), 'Marcus')], [B(/^Existing contact$/)], 760],
  renewalrun: ['New mailing', [click(B(/^Renewal run$/))], [B(/^Print \d+ letters$/)], 640],
  giving: ['Giving', [], [B(/^To thank/), B(/^Print all/)], 640],
  recordgift: ['Giving', [click(B(/^Record gift$/))], [B(/^Save and print thank-you$/)], 760],
  events: ['Events', [], [B(/New event$/)], 520],
  grants: ['Grants', [], [B(/^Start an application$/)], 460],
  register: ['Register', [async (p) => { await p.locator('main input[data-plain]').fill('150'); await B(/^Open drawer/)(p).click(); await p.waitForTimeout(300); await p.locator('main button').filter({ hasText: 'Society logo mug' }).first().click(); }], [B(/^Take payment/), B(/^Start & End Day$/)], 960],
  catalog: ['Shop Catalog', [], [B(/Add item$/), B(/^Adjust$/)], 560],
  mailing: ['New mailing', [], [(p) => p.getByText(/^1\. Who$/).first(), (p) => p.getByText(/^2\. What$/).first(), B(/^Print \d+ letters$/)], 760],
  labels: ['New mailing', [click(B(/^Labels$/)), type((p) => p.locator('main input[type=number]').first(), '3')], [S('main input[type=number]'), B(/^Print \d+ labels$/)], 1000],
  email: ['New mailing', [click(B(/^Email$/)), async (p) => { const i = p.locator('main input[type=text], main input:not([type])'); await i.last().fill('Members’ evening, January 5'); await p.locator('main textarea').first().fill('Dear {first_name},\n\nPlease join us on January 5 for a talk on Dickinson Bayou.'); }], [B(/^Open \d+ emails/)], 700],
  templates: ['Letters', [], [B(/^New letter$/), B(/^Use$/)], 560],
  visitors: ['Visitor Log', [], [(p) => p.locator('main button[aria-label^="One more"]').first(), B(/Group, note or another day/)], 620],
  research: ['Research Requests', [], [B(/^New request$/)], 420],
  reports: ['Reports', [], [S('main input[placeholder="Find a report"], main input[aria-label="Find a report"]'), B(/^This year/), B(/^Print$/)], 640],
  documents: ['Document Center', [], [B(/^Add document$/), S('main input[placeholder^="Search"]')], 560],
  inventory: ['Supplies and Equipment', [], [B(/Add item$/)], 560],
  history: ['Change history', [async (p) => { await go(p, 'Tasks'); await p.locator('main button').filter({ hasText: /^Done$/ }).first().click(); await p.waitForTimeout(2500); await go(p, 'Contacts'); await row('Dwayne')(p).locator('button[aria-label^="More for"]').click(); await p.getByText('Mark address as bad').click(); await p.waitForTimeout(2500); await go(p, 'Change history'); }], [(p) => p.locator('main button').filter({ hasText: /^Undo this change$|^Undo$/ }).first()], 480],
  settings: ['Settings', [], [], 640],
  levels: ['Settings', [click(B(/^Membership Levels$/))], [B(/Add level$/)], 560],
  backup: ['Settings', [click(B(/^Backup & Restore$/)), async (p) => B(/Save a backup file/)(p).scrollIntoViewIfNeeded()], [B(/Save a backup file/)], 760],
  theme: ['Settings', [click(B(/^Theme$/))], [], 640],
};
(async () => {
  const only = process.argv.slice(2); const b = await chromium.launch(); let bad = 0;
  for (const [name, [page, steps, marks, h]] of Object.entries(SHOTS)) { if (only.length && !only.includes(name)) continue;
    for (const look of ['dark', 'light']) {
      const ctx = await b.newContext({ viewport: { width: 1366, height: h }, deviceScaleFactor: 1 });
      await ctx.addInitScript(mock, { app: 'Hestia', version: 1, data: { ...data, settings: { ...data.settings, dark: look === 'dark' } } });
      const p = await ctx.newPage(); p.setDefaultTimeout(4000); await p.goto('file://' + path.join(root, 'dev/tests/test.html')); await p.waitForTimeout(1300);
      try { await go(p, page); await p.waitForTimeout(400); for (const s of steps) { await s(p); await p.waitForTimeout(350); } } catch (e) { bad++; console.log('PROBLEM', name, look, e.message.split('\n')[0]); }
      for (const m of marks) { try { await m(p).evaluate((el) => { el.style.outline = '3px solid #f59e0b'; el.style.outlineOffset = '3px'; el.style.borderRadius = el.style.borderRadius || '8px'; }); } catch (e) { bad++; console.log('NO MARK', name, look, String(m).slice(0, 70)); } }
      await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); [...document.querySelectorAll('button')].filter((x) => x.textContent.trim() === 'Undo' && !x.closest('main') && !x.closest('nav')).forEach((x) => { let e = x; while (e && getComputedStyle(e).position !== 'fixed') e = e.parentElement; if (e) e.remove(); }); });
      await p.mouse.move(700, h - 2); await p.waitForTimeout(200);
      const x = await p.evaluate(() => Math.round(document.querySelector('main').getBoundingClientRect().left));
      await p.screenshot({ path: path.join(tmp, `${name}-${look}.png`), clip: { x, y: 0, width: 1366 - x, height: h } }); await ctx.close();
    } }
  await b.close();
  execFileSync('python3', ['-I', '-c', `import sys,glob,os
from PIL import Image
for f in glob.glob(sys.argv[1]+'/*.png'): Image.open(f).convert('RGB').save(os.path.join(sys.argv[2],os.path.basename(f)[:-4]+'.webp'),quality=82,method=6)`, tmp, out]);
  const names = [...new Set(fs.readdirSync(out).filter((f) => /-(dark|light)\.webp$/.test(f)).map((f) => f.replace(/-(dark|light)\.webp$/, '')))].sort(); const v = (n) => n.replace(/\W/g, '_');
  fs.writeFileSync(path.join(root, 'src/ui/helpshots.js'), '// Written by dev/help-shots.js: the pictures in Help.\n' + names.flatMap((n) => ['dark', 'light'].map((l) => `import ${v(n)}_${l} from "../assets/help/${n}-${l}.webp";`)).join('\n') + `\n\nexport const HELP_SHOTS = {\n${names.map((n) => `  ${JSON.stringify(n)}: { dark: ${v(n)}_dark, light: ${v(n)}_light },`).join('\n')}\n};\n`);
  const kb = fs.readdirSync(out).reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0) / 1024; console.log(`${names.length} pictures, light and dark, ${Math.round(kb)} KB; ${bad} problems`); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
})();
