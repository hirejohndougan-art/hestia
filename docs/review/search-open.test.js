// Search everything opens the exact event, document or shop item. Goes with search-open.patch: the
// combining chat applies the patch, then moves this file to dev/tests/review1-searchopen.js.
const { chromium, open } = require(require('path').resolve(process.cwd(), 'dev/tests/review1-browser')); const { reporter } = require(require('path').resolve(process.cwd(), 'dev/tests/review1-harness'));
const t = reporter();
(async () => { const b = await chromium.launch(); const p = await open(b, { seed: { contacts: [], events: [{ id: 'e1', name: 'Spring Gala', date: '2027-04-01', location: 'Depot Hall', regs: [] }, { id: 'e2', name: 'Fall Talk', date: '2027-10-01', regs: [] }], documents: [{ id: 'd1', name: 'Lease 1931.pdf', storedName: 's1.pdf', ext: 'pdf', added: '2026-01-01T00:00:00Z', tags: [], history: [] }], catalog: [{ id: 'p1', name: 'Depot Mug', code: 'MUG-1', price: 9, stock: 3, cat: 'Misc' }] } });
  const find = async (q) => { const s = p.locator('input[aria-label="Search everything"]'); await s.fill(q); await p.waitForTimeout(250); await s.press('Enter'); await p.waitForTimeout(500); };
  await find('spring gala'); t.ok(/Spring Gala/.test(await p.locator('h1').first().innerText()), 'an event opens itself');
  await p.nav('Dashboard'); await p.nav('Events'); t.ok(/^Events/.test(await p.locator('h1').first().innerText()) || /Fall Talk/.test(await p.text()), 'and the menu still opens the list afterwards');
  await find('lease 1931'); t.ok(await p.locator('.modal-card, .modal-wrap').count() >= 1 && await p.evaluate(() => [...document.querySelectorAll('.modal-wrap input')].some((x) => /Lease 1931/.test(x.value))), 'a document opens its details');
  await p.btn(/^(Done|Later)$/).first().click(); await find('depot mug'); t.ok(await p.evaluate(() => [...document.querySelectorAll('main input')].some((x) => x.value === 'Depot Mug') && [...document.querySelectorAll('main input')].some((x) => x.value === 'MUG-1')), 'a shop item opens its editor');
  t.ok(p.errs.length === 0, 'no page errors ' + JSON.stringify(p.errs)); await b.close(); t.end(); })().catch((e) => { console.log('CRASH ' + e.stack.slice(0, 500)); process.exit(1); });
