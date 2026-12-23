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
    const t = libs().print.letterBodyPlainText('<p>Write to john.smith@example.org, info@example.org or a.b.c@mail.example.org. See www.example.org/join and example.org.</p>');
    ok(/to john\.smith@example\.org, info@example\.org or a\.b\.c@mail\.example\.org\./.test(t), 'emailed letter: ' + t);
    ok(/https:\/\/www\.example\.org\/join and https:\/\/example\.org\./.test(t), 'web addresses still become links');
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
  ['photos in a letter print where the editor shows them', null, async ({ ok, libs, chromium }) => {
    const svg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="red"/></svg>'); const F = libs().print.floatingImgsHTML;
    const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 816, height: 1056 } }); const top = async (h) => { await p.setContent(`<body style="margin:0">${h}</body>`); const png = (await p.screenshot()).toString('base64');
      return p.evaluate(async (src) => { const i = new Image(); i.src = 'data:image/png;base64,' + src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let a = 1e9, z = -1, l = 1e9, r = -1; for (let y = 0; y < c.height; y++) for (let q = 0; q < c.width; q++) { const o = (y * c.width + q) * 4; if (d[o] > 200 && d[o + 1] < 60) { a = Math.min(a, y); z = Math.max(z, y); l = Math.min(l, q); r = Math.max(r, q); } } return [l, a, r + 1, z + 1]; }, png); };
    const near = (g, w) => g.every((v, i) => Math.abs(v - w[i]) <= 1);
    const wide = await top(F([{ src: svg, x: 100, y: 300, w: 200, h: 200, v: 2 }])); ok(near(wide, [100, 350, 300, 450]), 'a wide photo in a square box is centered in it, as on screen: ' + wide);
    const tall = await top(F([{ src: svg.replace('width%3D%22200%22%20height%3D%22100%22%3E%3Crect', 'width%3D%22100%22%20height%3D%22200%22%3E%3Crect').replace('width%3D%22200%22%20height%3D%22100%22%20fill', 'width%3D%22100%22%20height%3D%22200%22%20fill'), x: 100, y: 300, w: 200, h: 200, v: 2 }])); ok(near(tall, [150, 300, 250, 500]), 'a tall photo stays inside its box instead of running below it: ' + tall);
    const old = await top(F([{ src: svg, x: 100, y: 300, w: 200, v: 2 }])); ok(near(old, [100, 300, 300, 400]), 'a photo saved without a height prints as before: ' + old); await b.close();
  }],
]);
