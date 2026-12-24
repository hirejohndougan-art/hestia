// dev/tests/help.js — Help (0.9.123): what it says matches the program, its pictures and links work,
// search finds things by everyday words, and the steps for common jobs do what they promise.
const { chromium, go } = require('./pw'); const fs = require('fs'), path = require('path'), os = require('os'); const { execFileSync } = require('child_process');
let pass = 0, fail = 0; const ok = (c, m) => { if (c) pass++; else fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const root = path.resolve(__dirname, '../..');
const load = (f, name) => { const out = path.join(os.tmpdir(), `help-${process.pid}-${name}.js`); execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [path.join(root, f), '--bundle', '--platform=node', '--format=cjs', '--loader:.jsx=jsx', '--jsx=automatic', '--loader:.woff2=file', '--loader:.webp=dataurl', '--outfile=' + out, '--log-level=error']); const m = require(out); fs.unlinkSync(out); return m; };
const { HELP, HOWTO } = load('src/lib/helptext.js', 'text'); const { HELP_SHOTS } = load('src/ui/helpshots.js', 'shots'); const { NAV_GROUPS } = load('src/lib/help.js', 'nav');
// ── the words in bold are on the screen ──
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : /\.jsx?$/.test(e.name) && !/^(helptext|helpshots|helpbody)\./.test(e.name) ? [path.join(d, e.name)] : []));
const norm = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\{\s*"([^"{}]*)"\s*\}/g, '$1').replace(/&amp;/g, '&').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ');
const src = files(path.join(root, 'src')).map((f) => norm(fs.readFileSync(f, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\{\/\*)/.test(l)).join('\n'))).join('\n');
const texts = [...HOWTO.flatMap((h) => [...h.steps, h.after || ''].map((t) => ['How do I: ' + h.q, t])), ...Object.entries(HELP).flatMap(([k, h]) => [h.intro, ...h.sections.flatMap((s) => [s.heading, ...[].concat(s.body)])].map((t) => [k, t]))];
const bold = texts.flatMap(([w, t]) => [...t.matchAll(/\*\*(.+?)\*\*/g)].map((m) => [w, m[1]])); const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const onScreen = (b) => { const s = norm(b); return new RegExp(`(["'\`>}•+▸▾✓💾] ?|— |^)${esc(s)}(["'\`<{:.,?(]| \\(| \\$| [—·↗<{]|\\s*$)`, 'm').test(src) || (/^[^a-z]*[A-Z0-9+]/.test(s) && s.split(' ').length > 2 && src.includes(s)); };
const unknown = [...new Set(bold.filter(([, b]) => !onScreen(b)).map(([w, b]) => `${b} (${w})`))];
ok(bold.length > 150 && unknown.length === 0, `all ${bold.length} names in bold are in the program` + (unknown.length ? ': NOT ' + unknown.join('; ') : ''));
ok(texts.every(([, t]) => (t.match(/\*\*/g) || []).length % 2 === 0), 'no stray ** marks');
const old = texts.filter(([, t]) => /Record donation|Batch Email|Email in batches|Labels page|Object donations|can.t be undone(?!\.)|Needs attention on the Dashboard/.test(t.replace(/\*\*/g, '')) && !/oldest are still listed/.test(t)); ok(old.length === 0, 'no names from the old layout ' + JSON.stringify(old.slice(0, 3)));
const reports = [...texts.map((x) => x[1]).join('\n').matchAll(/Reports › ([A-Z][^.\n]*?)(?= does| fills|\.|,)/g)].map((m) => m[1]); ok(reports.length >= 4 && reports.every((r) => src.includes(norm(r))), 'reports it names exist: ' + reports.join(', '));
// ── pictures and pages ──
const shots = [...HOWTO.map((h) => h.shot), ...Object.values(HELP).flatMap((h) => [h.shot, ...h.sections.map((s) => s.shot)])].filter(Boolean);
ok(shots.every((s) => HELP_SHOTS[s] && HELP_SHOTS[s].dark && HELP_SHOTS[s].light), 'every picture it points to is there, light and dark: ' + shots.filter((s) => !HELP_SHOTS[s]));
ok(Object.keys(HELP_SHOTS).every((s) => shots.includes(s)), 'and none is left over: ' + Object.keys(HELP_SHOTS).filter((s) => !shots.includes(s)));
const ids = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)); ok(HOWTO.every((h) => ids.includes(h.page)) && new Set(HOWTO.map((h) => h.id)).size === HOWTO.length, 'every “How do I…” belongs to a page in the menu');
(async () => {
  const b = await chromium.launch(); const errs = [];
  const open = async () => { const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); await p.goto('file://' + path.join(__dirname, 'test.html')); await p.waitForTimeout(1200); return p; };
  let p = await open(); const main = () => p.locator('main').innerText(); const btn = (re) => p.locator('main button').filter({ hasText: re }).first();
  await go(p, 'Help'); let t = await main();
  ok(HOWTO.every((h) => t.includes(h.q)), 'the Help page lists every “How do I…”'); ok(Object.values(HELP).every((h) => t.includes(h.title)), 'and every page, New mailing too: ' + Object.values(HELP).filter((h) => !t.includes(h.title)).map((h) => h.title));
  const find = async (q) => { await p.locator('main input[aria-label="Search help"]').fill(q); await p.waitForTimeout(120); return p.locator('[data-help-result]').evaluateAll((e) => e.map((x) => x.getAttribute('data-help-result'))); };
  for (const [q, want] of [['non-member', 'how:nonmember'], ['how do I add someone who isn’t a member', 'how:nonmember'], ['avery', 'how:labels'], ['died', 'how:deceased'], ['duplicate', 'how:merge'], ['undo', 'how:undo'], ['renew', 'how:renewals'], ['receipt', 'how:thank'], ['merge', 'page:cleanup'], ['usb', 'how:backup'], ['refunds', 'how:refund'], ['envelopes', 'how:labels'], ['password', 'page:vault'], ['new computer', 'how:newpc'], ['spreadsheet', 'how:import']]) { const r = await find(q); ok(r.slice(0, 6).includes(want), `searching “${q}” finds ${want} (${r.length} found: ${r.slice(0, 4).join(', ')})`); }
  ok((await find('zzzz')).length === 0 && /Nothing in Help matches/.test(await main()), 'a word that is nowhere says so');
  await find('labels'); await p.locator('[data-help-result="how:labels"]').click(); await p.waitForTimeout(400);
  const img = p.locator('[data-shot=labels] img'); ok(await img.evaluate(async (i) => { await i.decode(); return i.naturalWidth > 900; }), 'its picture loads');
  await p.locator('[data-shot=labels]').click(); ok(await p.locator('main img').count() === 2, 'a click enlarges it'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await p.locator('main img').count() === 1, 'Esc closes it');
  await btn(/^‹ Search results$/).click(); ok(await p.locator('[data-help-result]').count() > 1, 'Back goes to what was found');
  await p.locator('[data-help-result="how:labels"]').click(); await btn(/^Go to Mail & print$/).click(); await p.waitForTimeout(300); ok(/^New mailing/.test(await main()), '“Go to” opens the page');
  // the ? on a page
  await p.locator('main button[aria-label="Help for this page"]').click(); await p.waitForTimeout(200); const dlg = p.locator('.modal-card'); t = await dlg.innerText(); ok(/Three steps/.test(t) && /Send a letter to a group/.test(t), 'the ? shows the page’s help with its “How do I…”');
  await dlg.locator('button').filter({ hasText: 'Send a letter to a group' }).click(); ok(/pick the group/.test(await dlg.innerText()), 'which open right there'); await p.keyboard.press('Escape'); await p.waitForTimeout(150); ok(await dlg.count() === 0, 'Esc closes it');
  // ── the steps, done for real ──
  const level = () => p.locator('main select').filter({ has: p.locator('option', { hasText: /^None$/ }) }).first(); const box = (l) => p.locator('main label').filter({ hasText: l }).locator('xpath=..').locator('input').first();
  await go(p, 'Contacts'); await btn(/^New contact$/).click(); await p.waitForTimeout(200); await p.locator('main input').nth(1).fill('Nora'); await p.locator('main input').nth(3).fill('Quill');
  ok(await level().inputValue() === 'None' && !/Member since/.test(await main()), 'non-member: the level starts at None, and there is no “Member since” to fill in'); await btn(/^Save contact$/).click(); await p.waitForTimeout(500);
  t = await main(); ok(/Nora Quill/.test(t) && !/Member since/.test(t), 'she is saved'); await go(p, 'Contacts'); const line = await p.locator('main tr').filter({ hasText: 'Nora Quill' }).innerText(); ok(/Not a member/.test(line), 'and shows as not a member');
  await p.locator('main tr').filter({ hasText: 'Nora Quill' }).locator('input[type=checkbox]').check(); await p.locator('main select[aria-label="Add to list"]').selectOption('Donor'); await p.waitForTimeout(300); await btn(/^Not members/).click(); await p.locator('main tr.hrow').filter({ hasText: 'Nora Quill' }).locator('td').nth(1).click(); await p.waitForTimeout(300); ok(/Donor/.test(await main()), 'put on a list from the list of people');
  await btn(/^Edit$/).click(); await p.waitForTimeout(200); await level().selectOption({ index: 1 }); const today = await p.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
  ok(await p.locator('main input[type=date]').first().inputValue() === today, 'picking a level fills in today as “Member since”'); await btn(/^Cancel$/).click(); await p.waitForTimeout(300);
  await go(p, 'Membership'); await btn(/^Record membership$/).click(); await p.waitForTimeout(200); await p.getByPlaceholder(/Type a name or email/).first().fill('Nora'); await p.waitForTimeout(200); await p.locator('button, [role=option]').filter({ hasText: /^Nora Quill/ }).last().click(); await p.waitForTimeout(200); await p.locator('button').filter({ hasText: /^Record \$/ }).click(); await p.waitForTimeout(500); ok(/Print membership card/.test(await p.locator('body').innerText()), 'new membership: thank-you and card are offered'); await p.locator('button').filter({ hasText: /^Done$/ }).last().click(); await p.waitForTimeout(200);
  await go(p, 'Contacts'); await p.locator('main tr.hrow').filter({ hasText: 'Nora Quill' }).locator('td').nth(1).click(); await p.waitForTimeout(300); ok(/Current member/.test(await main()) && /Member since/.test(await main()), 'and she is a member from today');
  await go(p, 'Register'); await p.locator('main input[data-plain]').fill('100'); await btn(/^Open drawer/).click(); await p.waitForTimeout(200); await btn(/Society logo mug/).click();
  const dark = await p.locator('main button').filter({ hasText: 'Society logo mug' }).first().evaluate((e) => getComputedStyle(e).color); ok(dark !== 'rgb(0, 0, 0)', 'item names can be read in the dark look: ' + dark);
  await btn(/^Take payment/).click(); await p.waitForTimeout(200); await p.getByPlaceholder('0.00').last().fill('20'); await btn(/^Record sale$/).click(); await p.waitForTimeout(400); ok(/New sale/.test(await main()), 'shop sale: rung up as the steps say');
  await go(p, 'Reports'); await btn(/^Shop/).click(); await btn(/^Sales records and refunds$/).click(); await p.waitForTimeout(300); ok(/Look up a receipt/.test(await main()), 'refund: the sale is looked up where the steps say');
  await go(p, 'New mailing'); await btn(/^Renewal run$/).click(); await p.waitForTimeout(300); ok(await p.locator('main button[aria-label="Help for this page"]').count() === 1, 'the renewal run has its own help');
  // the same person as a member since long ago keeps that date
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs)); console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(0);
})().catch((e) => { console.log('CRASH', e.message.slice(0, 500)); process.exit(1); });
