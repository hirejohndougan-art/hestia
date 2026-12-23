// dev/tests/review3-print.js — what the printed or emailed letter really contains (no app window).
// Lane 3 of the 2026-12-22 code review: each check fails on 0.9.118 before its fix. Shared parts: review3-lib.js.
const { suite } = require('./review3-lib');
suite('review3-print', [
  ['a letter longer than one page prints all of it', null, async ({ ok, libs, root, chromium }) => {
    const { letters } = libs(); const long = '<p>START</p>' + Array.from({ length: 75 }, (_, i) => `<p>Paragraph ${i + 1} of a long letter.</p>`).join('') + '<p>THE END</p>';
    const html = [long, '<p>Short one</p>'].map((b) => letters.letterDocHTML(b, { first: 'Ann' }, {}, '<div class="lh">HEAD</div>')).join('');
    let css = ''; const body = html.replace(/<style>([\s\S]*?)<\/style>/g, (_, s) => { css += s; return ''; }); // as printNow puts it together
    const b = await chromium.launch(); const p = await b.newPage(); await p.setContent(`<html><head><style>body{margin:0;padding:0}${css}</style></head><body>${body}</body></html>`);
    const pdf = await p.pdf({ preferCSSPageSize: true }); await b.close();
    const lib = await import(require('url').pathToFileURL(require('path').join(root, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs')).href); const d = await lib.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
    const pages = []; for (let i = 1; i <= d.numPages; i++) { const items = (await (await d.getPage(i)).getTextContent()).items.filter((x) => x.str.trim()); pages.push({ t: items.map((x) => x.str).join(' '), top: 792 - Math.max(...items.map((x) => x.transform[5])) }); }
    const all = pages.map((x) => x.t).join(' ');
    ok(/THE END/.test(all) && Array.from({ length: 75 }, (_, i) => all.includes(`Paragraph ${i + 1} of`)).every(Boolean), 'every paragraph is on paper, to the last line');
    ok(pages.length === 4 && /Short one/.test(pages[3].t) && /HEAD/.test(pages[3].t), 'the next letter starts on its own page, with no blank pages: ' + pages.length);
    ok(pages[1].top > 40, 'page 2 has a top margin: ' + Math.round(pages[1].top) + 'pt');
  }],
  ['email addresses with a dot in the name stay as written', null, async ({ ok, libs }) => {
    const t = libs().print.letterBodyPlainText('<p>Write to john.smith@example.org, info@dhs.org or a.b.c@mail.example.org. See www.dhs.org/join and dhs.org.</p>');
    ok(/to john\.smith@example\.org, info@dhs\.org or a\.b\.c@mail\.example\.org\./.test(t), 'emailed letter: ' + t);
    ok(/https:\/\/www\.dhs\.org\/join and https:\/\/dhs\.org\./.test(t), 'web addresses still become links');
  }],
  ['a list in a letter keeps its lines when emailed', null, async ({ ok, libs }) => {
    const t = libs().print.letterBodyPlainText('<h2>Coming up</h2><p>Three things:</p><ul><li>Tour</li><li>Lecture</li></ul><p>Thanks</p>');
    ok(/Coming up\n+Three things:\n+- Tour\n- Lecture\n+Thanks/.test(t), JSON.stringify(t));
  }],
  ['{full_address} keeps street and city on separate lines', null, async ({ ok, libs }) => {
    const c = { addr1: '1 Main St', city: 'Dickinson', state: 'TX', zip: '77539' }; const { letters, print } = libs();
    ok(letters.mergeLetter('<p>Bill to:<br><span data-field="full_address">{full_address}</span></p>', c, {}) === '<p>Bill to:<br>1 Main St<br>Dickinson, TX 77539</p>', 'in a template edited in the letter editor: ' + letters.mergeLetter('<p>{full_address}</p>', c, {}));
    ok(letters.mergeLetter('Bill to:\n{full_address}', c, {}) === 'Bill to:\n1 Main St\nDickinson, TX 77539', 'plain templates are unchanged');
    ok(/1 Main St\nDickinson/.test(print.letterBodyPlainText(letters.mergeLetter('<p>{full_address}</p>', c, {}))), 'and in the emailed version');
  }],
]);
