import { decodeEntities, escHtml } from "./format.js";
import DOMPurify from "dompurify";
import { PRINT_FONT_CSS } from "./printfonts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Document Center categories (key + label + badge tone). Keys are stored on each
// document's `category` field; labels/tones drive display.
const DOC_CATEGORIES = [
  { key: "grant", label: "Grant Materials", tone: "purple" },
  { key: "financial", label: "Financials", tone: "green" },
  { key: "program", label: "Programs", tone: "amber" },
  { key: "legal", label: "Legal / Compliance", tone: "red" },
  { key: "board", label: "Board Materials", tone: "accent" },
];
const docCat = (key) => DOC_CATEGORIES.find((c) => c.key === key) || { key, label: key || "Uncategorized", tone: "accent" };
const docIcon = (ext) => {
  const e = (ext || "").toLowerCase();
  if (e === "pdf") return "📕";
  if (["doc", "docx", "rtf", "odt", "txt"].includes(e)) return "📘";
  if (["xls", "xlsx", "csv", "ods"].includes(e)) return "📗";
  if (["png", "jpg", "jpeg", "gif", "tif", "tiff", "webp"].includes(e)) return "🖼️";
  return "📄";
};
// Avery / Office Depot / custom label templates. dims in inches.
const LABEL_TEMPLATES = [
  { id: "5160", brand: "Avery", name: "5160 Address", cols: 3, rows: 10, w: 2.625, h: 1.0, pageW: 8.5, pageH: 11, mL: 0.21975, mT: 0.5, gx: 0.125, gy: 0 },
  { id: "5161", brand: "Avery", name: "5161 Address", cols: 2, rows: 10, w: 4.0, h: 1.0, pageW: 8.5, pageH: 11, mL: 0.16, mT: 0.5, gx: 0.19, gy: 0 },
  { id: "5163", brand: "Avery", name: "5163 Shipping", cols: 2, rows: 5, w: 4.0, h: 2.0, pageW: 8.5, pageH: 11, mL: 0.16, mT: 0.5, gx: 0.19, gy: 0 },
  { id: "8160", brand: "Avery", name: "8160 Inkjet Address", cols: 3, rows: 10, w: 2.625, h: 1.0, pageW: 8.5, pageH: 11, mL: 0.21975, mT: 0.5, gx: 0.125, gy: 0 },
  { id: "8610", brand: "Avery", name: "8610 Address (30-up)", cols: 3, rows: 10, w: 2.625, h: 1.0, pageW: 8.5, pageH: 11, mL: 0.21975, mT: 0.5, gx: 0.125, gy: 0 },
  { id: "5167", brand: "Avery", name: "5167 Return Address", cols: 4, rows: 20, w: 1.75, h: 0.5, pageW: 8.5, pageH: 11, mL: 0.3, mT: 0.5, gx: 0.3, gy: 0 },
  { id: "od612", brand: "Office Depot", name: "OD-612 Address", cols: 3, rows: 10, w: 2.625, h: 1.0, pageW: 8.5, pageH: 11, mL: 0.21975, mT: 0.5, gx: 0.125, gy: 0 },
  { id: "od613", brand: "Office Depot", name: "OD-613 Shipping", cols: 2, rows: 5, w: 4.0, h: 2.0, pageW: 8.5, pageH: 11, mL: 0.16, mT: 0.5, gx: 0.19, gy: 0 },
];
// Common US envelope sizes (landscape, width × height in inches). Recipient address centered, return address top-left.
const ENVELOPE_SIZES = [
  { id: "no10", name: "No. 10 (business)", w: 9.5, h: 4.125 },
  { id: "no9", name: "No. 9", w: 8.875, h: 3.875 },
  { id: "no634", name: "No. 6¾ (personal)", w: 6.5, h: 3.625 },
  { id: "no7", name: "No. 7 / Monarch", w: 7.5, h: 3.875 },
  { id: "a2", name: "A2 (note card)", w: 5.75, h: 4.375 },
  { id: "a6", name: "A6", w: 6.5, h: 4.75 },
  { id: "a7", name: "A7 (invitation)", w: 7.25, h: 5.25 },
  { id: "a9", name: "A9", w: 8.75, h: 5.75 },
  { id: "c5", name: "C5", w: 9.02, h: 6.38 },
  { id: "c6", name: "C6", w: 6.38, h: 4.49 },
  { id: "dl", name: "DL", w: 8.66, h: 4.33 },
  { id: "sq55", name: 'Square 5½"', w: 5.5, h: 5.5 },
  { id: "cat6x9", name: "Catalog 6 × 9", w: 9.0, h: 6.0 },
  { id: "cat9x12", name: "Catalog 9 × 12", w: 12.0, h: 9.0 },
];
// Per-printer envelope alignment. Offsets are in inches; positive X = right, positive Y = down.
// Set once per printer via the alignment test, then it sticks. portrait = feed short-edge first.
const DEFAULT_ENV_SETTINGS = { retX: 0, retY: 0, toX: 0, toY: 0, portrait: false };
// Per-template label alignment, remembered across sessions. Shape:
//   { [templateId]: { nudgeX, nudgeY, cols: { [colIndex]: { dx, dy, on } } } }
// nudge* shifts the whole sheet; cols[i] adds a per-column offset and can turn a
// column off entirely (skip printing it). Read defensively everywhere so a
// template with no saved entry behaves exactly as before.
const DEFAULT_LABEL_SETTINGS = {};
// Resolve one template's saved alignment (safe defaults for anything missing).
function labelAlignFor(labelSettings, tplId, cols) {
  const s = (labelSettings && labelSettings[tplId]) || {};
  const out = { nudgeX: Number(s.nudgeX) || 0, nudgeY: Number(s.nudgeY) || 0, cols: {} };
  for (let c = 0; c < (cols || 0); c++) {
    const cc = (s.cols && s.cols[c]) || {};
    out.cols[c] = { dx: Number(cc.dx) || 0, dy: Number(cc.dy) || 0, on: cc.on !== false };
  }
  return out;
}
// Replace every {placeholder} in the template body with the contact's value.
// Unknown placeholders are left as-is so a typo is visible rather than silently dropped.
// opts carries live data the standalone fields can't reach: { orgInfo, levels }.
// The WYSIWYG editor wraps each inserted merge tag in a highlighted <span> so
// staff can see fields while writing. That span's blue color/background must NOT
// survive into the merged letter, or the substituted values (name, dues amount,
// etc.) print blue. stripFieldSpans() unwraps those spans to their inner text
// before substitution — for spans marked data-field (current) and for legacy
// saved templates that used the inline highlight style without the attribute.
function stripFieldSpans(html) {
  if (!html || html.indexOf("<span") === -1) return html || "";
  let out = html;
  // current markup: <span data-field="key" ...>{key}</span> → {key}
  out = out.replace(/<span[^>]*\bdata-field=[^>]*>([\s\S]*?)<\/span>/gi, "$1");
  // legacy markup: the exact highlight style we used to emit (color:#1d4ed8)
  out = out.replace(/<span[^>]*color:\s*#1d4ed8[^>]*>(\{[a-z_]+\})<\/span>/gi, "$1");
  return out;
}
// Wrap a merged body for display/print. HTML bodies (new WYSIWYG editor) render
// as-is; legacy plain-text bodies keep their line breaks via white-space:pre-line.
// Letter templates are rich text that people write, import, restore from a backup, or that
// Claude can change, so any of them could carry markup that runs. Everything that puts letter or
// letterhead HTML on screen in Hestia's own window goes through this first (0.9.114): formatting,
// pictures, tables, <style> and Hestia's data-* markers are kept; scripts, event handlers
// (onerror=…), javascript: links, frames and forms are removed. Printing already did the same.
const SAFE_HTML_OPTS = { FORCE_BODY: true, ADD_TAGS: ["style"], ADD_ATTR: ["align", "valign", "border", "cellpadding", "cellspacing", "colspan", "rowspan", "contenteditable", "target"] };
function safeHTML(html) { return DOMPurify.sanitize(String(html == null ? "" : html), SAFE_HTML_OPTS); }
function letterBodyHTML(merged) {
  const isHtml = /<[a-z][\s\S]*>/i.test(merged || "");
  return isHtml
    ? `<div class="lbody" style="font-size:14px;line-height:1.7">${merged}</div>`
    : `<div class="lbody" style="font-size:14px;line-height:1.7"><p style="white-space:pre-line;margin:0">${merged || ""}</p></div>`;
}
// A mailto: link is plain text only — no letterhead, no HTML. Templates authored
// in the WYSIWYG editor are HTML; this strips tags down to readable plain text
// so an "Email one at a time" run still produces a sensible message instead of
// literal <p> tags in someone's inbox.
// Most email clients (Thunderbird included) only turn plain text into a
// clickable link when it has an explicit http:// or https:// in front of it —
// a bare domain like "example.org/page" just sits there as text. Letter
// templates are usually written for PRINT, where that never mattered, so this
// adds the scheme automatically wherever a bare domain shows up, without
// touching already-schemed URLs or email addresses. (john.smith@example.org is an address,
// not a web page called john.smith: anything with an @ in it is left alone.)
function autoSchemeBareUrls(text) {
  return String(text).replace(
    /(^|[\s(])(?!(?:https?:\/\/|mailto:))(?![^\s()@]*@)((?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z]{2,}(?:\/[^\s)]*)?)/g,
    (whole, pre, url) => {
      // Trim trailing sentence punctuation off the URL (a period ending a
      // sentence shouldn't become part of the link) — but keep it in the text.
      const m = url.match(/^(.*?)([.,;:!?'")\]]*)$/s);
      const clean = m ? m[1] : url;
      const trailing = m ? m[2] : "";
      if (!clean) return whole;
      return pre + "https://" + clean + trailing;
    }
  );
}
function letterBodyPlainText(merged) {
  const isHtml = /<[a-z][\s\S]*>/i.test(merged || "");
  // Plain-text bodies still carry escaped merge VALUES (see mergeLetter), so
  // decode those too — "Smith &amp; Sons" must email as "Smith & Sons".
  if (!isHtml) return autoSchemeBareUrls(decodeEntities(merged));
  return autoSchemeBareUrls(String(merged)
    // Safety net: strip the floating-images data container (QR codes, embedded
    // photos) INCLUDING its content — this holds base64 image data as raw
    // text, not a tag, so the generic tag-stripper below would leave it behind.
    // Callers should already remove this via extractFloatingImgs() before
    // merging; this catches it either way so a plain-text email can never end
    // up with an unreadable image blob pasted into the body.
    .replace(/<div data-floating-imgs[^>]*>[^<]*<\/div>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    // lists, headings and table rows each keep their own line (they used to run together: "TourLecture")
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => { let n = 0; return "\n" + inner.replace(/<li\b[^>]*>/gi, () => `${++n}. `) + "\n"; })
    .replace(/<li\b[^>]*>/gi, "- ").replace(/<\/li>|<ul\b[^>]*>|<\/ul>|<\/tr>/gi, "\n").replace(/<\/t[dh]>/gi, " ")
    .replace(/<\/p>|<\/div>|<\/h[1-6]>|<\/blockquote>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&amp;/gi, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim());
}
// ── Floating images: stored in the body as a hidden data div. These helpers
// split them back out (for the editor and for print). Editor canvas is 680px
// wide, so positions/sizes are stored in canvas px and rendered as % on print.
const FLT_RE = /<div data-floating-imgs[^>]*>([^<]*)<\/div>/;
function extractFloatingImgs(body) {
  const m = FLT_RE.exec(body || "");
  if (!m) return { html: body || "", imgs: [] };
  let imgs = [];
  try { imgs = JSON.parse(decodeURIComponent(m[1])) || []; } catch {}
  return { html: (body || "").replace(FLT_RE, ""), imgs: Array.isArray(imgs) ? imgs : [] };
}
// Editor canvas is TRUE 96dpi US-Letter: 816×1056px ≙ 8.5×11in. Print maps every
// canvas px to exactly 1/96in, so what you place on screen is where it prints.
const FLT_CANVAS_W = 816;
const LEGACY_CANVAS_W = 680; // pre-v0.9.23 canvas width — old coords are rescaled
function migrateFloatingImgs(imgs) {
  return (imgs || []).map((f) => f && f.v === 2 ? f : { ...f, x: (f.x || 0) * FLT_CANVAS_W / LEGACY_CANVAS_W, y: (f.y || 0) * FLT_CANVAS_W / LEGACY_CANVAS_W, w: (f.w || 0) * FLT_CANVAS_W / LEGACY_CANVAS_W, h: (f.h || 0) * FLT_CANVAS_W / LEGACY_CANVAS_W, v: 2 });
}
function floatingImgsHTML(imgs) {
  if (!imgs || !imgs.length) return "";
  return imgs.map((f) => {
    const l = (f.x / 96).toFixed(3), t = (f.y / 96).toFixed(3), w = (f.w / 96).toFixed(3);
    // the whole photo, centered in its box, as in the editor (it used to start at the top of the box, and a tall one ran below it)
    const h = f.h > 0 ? `${(f.h / 96).toFixed(3)}in;object-fit:contain` : "auto";
    return `<img src="${f.src}" alt="" style="position:absolute;left:${l}in;top:${t}in;width:${w}in;height:${h};" />`;
  }).join("");
}
// Exact-print letter page: a self-contained 8.5×11in sheet with zero @page
// margins and the SAME padding/fonts as the editor canvas (0.5in/0.75in,
// Georgia 14px/1.75). class="label-sheet" opts printNow into raw mode (no
// PRINT_CSS body padding/max-width) — envelopes already use the same trick.
// A letter longer than one sheet runs on to the next, with the same margins on every sheet
// (box-decoration-break). The page used to be a fixed 11in box that hid whatever didn't fit, so
// the end of a two-page letter was never printed.
const LETTER_PAGE_CSS = `@page{size:8.5in 11in;margin:0}html,body{margin:0;padding:0}
.label-sheet{break-after:page;page-break-after:always;}
.label-sheet:last-of-type{break-after:auto;page-break-after:auto;}
.letter-page{width:8.5in;min-height:calc(11in - 0.04in);box-sizing:border-box;padding:0.5in 0.75in;-webkit-box-decoration-break:clone;box-decoration-break:clone;position:relative;overflow:hidden;font-family:Georgia,serif;font-size:14px;line-height:1.75;color:#1e293b;background:#fff}`;
// The starter templates a fresh install ships with (users can edit or delete them).
const DEFAULT_LETTER_TEMPLATES = [
  { id: "lt-renew", name: "Renewal reminder", kind: "letter", body: "Dear {first_name},\n\nYour {level} membership with {org_name} is up for renewal on {renews}. We'd love to have you continue with us, your support keeps our work going.\n\nWith gratitude,\n{org_name}" },
  { id: "lt-thanks", name: "Year-end thank-you", kind: "letter", body: "Dear {first_name},\n\nAs the year closes, thank you for being part of {org_name}. Members like you make it possible to preserve and share our community's history.\n\nWarm regards,\n{org_name}" },
  { id: "lt-welcome", name: "Welcome new member", kind: "letter", body: "Dear {first_name},\n\nWelcome to {org_name}! We're delighted to have you as a {level} member as of {joined}.\n\nWarmly,\n{org_name}" },
  { id: "lt-thankdonate", name: "Thank you for donating", kind: "letter", body: "Dear {first_name},\n\nThank you so much for your generous donation to {org_name}. Gifts like yours directly support our mission and make our work in the community possible.\n\nYour contribution is deeply appreciated, and we are grateful to have your support.\n\nWith sincere thanks,\n{org_name}" },
  { id: "lt-thankrenew", name: "Thank you for renewing your membership", kind: "letter", body: "Dear {first_name},\n\nThank you for renewing your {level} membership with {org_name}! Your continued support means a great deal to us, and we're delighted to have you with us for another year.\n\nYour membership helps us preserve and share our community's history. We look forward to seeing you at our upcoming programs and events.\n\n{dues_tax_statement}\n\nWith gratitude,\n{org_name}" },
  { id: "lt-invoice", name: "Membership dues invoice", kind: "invoice", body: "MEMBERSHIP DUES INVOICE\n\nDate: {today}\n\nBill to:\n{full_name}\n{full_address}\n\nMembership level: {level}\nStatus: {status}\nRenewal date: {renews}\n\nAmount due: {amount_due}\n\nPlease remit payment to {org_name}. Thank you for your continued support.\n\n{org_name}" },
];
// ── Code 128B barcode generator → array of bar widths, then SVG ──
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];
function code128(data) {
  // Code Set B covers printable ASCII 32–126. Replace anything outside that range
  // (accents, control chars) with '?' so we never index C128 out of bounds and
  // emit a silently-corrupt barcode.
  const clean = String(data || "").replace(/[^\x20-\x7e]/g, "?");
  let sum = 104, codes = [104];
  for (let i = 0; i < clean.length; i++) { const v = clean.charCodeAt(i) - 32; codes.push(v); sum += v * (i + 1); }
  codes.push(sum % 103); codes.push(106);
  return codes.map((c) => C128[c]).join("");
}
// barcode as standalone SVG string (for print windows)
function barcodeSVG(value, height = 40, scale = 1.3) {
  const pattern = code128(value); let x = 0; let rects = "";
  for (let i = 0; i < pattern.length; i++) { const w = parseInt(pattern[i], 10) * scale; if (i % 2 === 0) rects += `<rect x="${x}" y="0" width="${w}" height="${height}" fill="#000"/>`; x += w; }
  return `<svg width="${x}" height="${height + 13}" viewBox="0 0 ${x} ${height + 13}"><rect width="${x}" height="${height}" fill="#fff"/>${rects}<text x="${x / 2}" y="${height + 11}" text-anchor="middle" font-size="11" font-family="monospace">${value}</text></svg>`;
}
// builds the printable document HTML (shared by preview + print)
// Letter body spacing. Normalises <p>, <div> and <br> so every line breaks the
// same amount regardless of whether it came from a template, a paste, or the
// Enter key. One paragraph gap, no compounding margins.
const LETTER_BODY_CSS = `
  .lbody p, .lbody div{margin:0 0 10px;}
  .lbody p:last-child, .lbody div:last-child{margin-bottom:0;}
  .lbody p:empty, .lbody div:empty{margin:0;min-height:1em;}
  .lbody br + br{line-height:0;}
  .lbody ul, .lbody ol{margin:0 0 10px;padding-left:22px;}
  .lbody li{margin:0 0 2px;}
`;
const PRINT_CSS = `
  ${PRINT_FONT_CSS}
  body{font-family:Inter,sans-serif;color:#0f172a;padding:40px;max-width:760px;margin:0 auto;background:#fff;}
  h1{font-size:22px;margin:0 0 4px;} .sub{color:#64748b;font-size:13px;margin:0 0 24px;}
  table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0 20px;}
  th{text-align:left;border-bottom:2px solid #e2e8f0;padding:7px 8px;font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;}
  td{padding:7px 8px;border-bottom:1px solid #f1f5f9;}
  .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;}
  .k{color:#64748b;} .tot{font-weight:700;font-size:15px;border-top:2px solid #e2e8f0;padding-top:8px;margin-top:4px;}
  .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0f172a;padding-bottom:10px;margin-bottom:20px;}
  .brand{font-size:13px;color:#64748b;}
  .lh{margin-bottom:22px;padding-bottom:14px;border-bottom:2px solid #0f172a;}
  .lh .lh-name{font-size:20px;font-weight:800;margin:0;}
  .lh .lh-line{font-size:12px;color:#475569;margin:2px 0 0;}
  .lh img{max-height:80px;max-width:300px;object-fit:contain;display:block;}
${LETTER_BODY_CSS}
`;
// Build a print document. headerHTML (a letterhead) is optional and rendered at the very top.
// No app-branded header or footer is added — the page prints exactly what's provided.
function buildDoc(title, bodyHTML, headerHTML) {
  return `${headerHTML || ""}${bodyHTML}`;
}
// Print directly: render the document into an off-screen iframe and open the
// print dialog immediately.
function printNow(title, bodyHTML, headerHTML) {
  const isLabels = /class="label-sheet"/.test(bodyHTML || "");
  const css = isLabels
    ? `${PRINT_FONT_CSS}body{margin:0;padding:0;}`
    : `${PRINT_CSS}@media print{body{padding:0;}}`;
  // Hoist every <style> block out of the body BEFORE sanitizing. When a body
  // fragment begins with <style>, the HTML parser can hoist it into <head>,
  // and the sanitizer (body-only) then drops it — the print loses ALL its
  // positioning CSS and absolutely-placed content collapses into a stacked
  // flow across many pages (John hit this on the label alignment test). The
  // stylesheets are app-generated, so they belong in <head> with the base CSS,
  // outside the sanitizer, where no parser quirk can eat them.
  let hoisted = "";
  const bodyDoc = buildDoc(title, bodyHTML, headerHTML).replace(/<style>([\s\S]*?)<\/style>/g, (_m, s) => { hoisted += s + "\n"; return ""; });
  const safeTitle = String(title || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const html = `<html><head><title>${safeTitle}</title><style>${css}\n${hoisted}</style></head><body>${DOMPurify.sanitize(bodyDoc, { WHOLE_DOCUMENT: false, ADD_TAGS: ["style"], ADD_ATTR: ["align", "valign", "border", "cellpadding", "cellspacing", "colspan", "rowspan"] })}</body></html>`;
  const frame = document.createElement("iframe");
  frame.style.position = "fixed";
  frame.style.right = "0";
  frame.style.bottom = "0";
  frame.style.width = "0";
  frame.style.height = "0";
  frame.style.border = "0";
  frame.setAttribute("aria-hidden", "true");
  document.body.appendChild(frame);
  const cleanup = () => { setTimeout(() => { try { document.body.removeChild(frame); } catch {} }, 1000); };
  frame.onload = () => {
    try {
      const win = frame.contentWindow;
      win.focus();
      win.onafterprint = cleanup;
      win.print();
      setTimeout(cleanup, 60000);
    } catch {
      cleanup();
    }
  };
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
}
// CSS used to render the on-screen preview "paper" — mirrors PRINT_CSS so what you see matches what prints.
const PREVIEW_PAGE_CSS = PRINT_CSS;
// ── organization info (Settings) — used to auto-fill letterheads ──
const DEFAULT_ORG_INFO = {
  name: "",
  addr1: "", addr2: "", city: "", state: "TX", zip: "",
  phone: "", email: "", website: "",
  facebook: "", instagram: "", other: "",
  tagline: "", ein: "",
};
// a letterhead definition: which org lines to show, the logo, and logo alignment
function defaultLetterheads() {
  return [{ id: "lh-default", name: "Standard letterhead", isDefault: true, logoAlign: "center", showName: true, showAddress: true, showContact: true, showSocial: false, showTagline: false, rule: true }];
}
// build the address line from org info
// "218 FM 517 W, Suite 2, Dickinson, TX 77539" — ZIP follows the state with a space, not a comma.
const orgAddressLine = (o) => [o.addr1, o.addr2, [[o.city, o.state].filter(Boolean).join(", "), o.zip].filter(Boolean).join(" ")].filter((x) => (x || "").trim()).join(", ");
const orgContactLine = (o) => [o.phone, o.email, o.website].filter(Boolean).join("  ·  ");
const orgSocialLine = (o) => [o.facebook && ("FB: " + o.facebook), o.instagram && ("IG: " + o.instagram), o.other].filter(Boolean).join("  ·  ");
// render a letterhead to print HTML using org info + logo data-URL
// Letterhead presentation CSS. renderLetterhead() emits .lh/.lh-name/.lh-line
// markup; without these rules the classes are unstyled and the block renders at
// the host element's font size with default <p> margins (the "header is huge"
// bug). Injected anywhere the letterhead is shown outside the print stylesheet.
const LH_CSS = `.lh{margin:0 0 6px;padding-bottom:8px;border-bottom:2px solid #0f172a;font-family:Inter,Arial,Helvetica,sans-serif;}
.lh .lh-name{font-size:17px;font-weight:800;margin:0;color:#0f172a;line-height:1.25;}
.lh .lh-line{font-size:11px;color:#475569;margin:1px 0 0;line-height:1.4;}
.lh img{max-height:56px;max-width:220px;object-fit:contain;display:inline-block;margin-bottom:6px;}`;
function renderLetterhead(lh, org, logo) {
  if (!lh) return "";
  const o = org || DEFAULT_ORG_INFO;
  // Every organization field is plain text, so it is escaped (0.9.114): an "&" in the name now
  // prints as "&", and markup typed or written into a field can't run inside Hestia.
  const align = ["left", "center", "right"].includes(lh.logoAlign) ? lh.logoAlign : "center";
  const e = escHtml;
  const logoImg = logo ? `<div style="text-align:${align};margin-bottom:8px"><img src="${e(logo)}" alt="logo" style="max-height:80px;max-width:300px;object-fit:contain;display:inline-block" /></div>` : "";
  const lines = [];
  if (lh.showName !== false && o.name) lines.push(`<p class="lh-name">${e(o.name)}</p>`);
  if (lh.showTagline && o.tagline) lines.push(`<p class="lh-line" style="font-style:italic">${e(o.tagline)}</p>`);
  if (lh.showAddress) { const a = orgAddressLine(o); if (a) lines.push(`<p class="lh-line">${e(a)}</p>`); }
  if (lh.showContact) { const c = orgContactLine(o); if (c) lines.push(`<p class="lh-line">${e(c)}</p>`); }
  if (lh.showSocial) { const s = orgSocialLine(o); if (s) lines.push(`<p class="lh-line">${e(s)}</p>`); }
  const ruleStyle = lh.rule === false ? "border-bottom:none;" : "";
  // text alignment of the org lines follows the logo alignment for a cohesive look
  return `<div class="lh" style="text-align:${align};${ruleStyle}">${logoImg}${lines.join("")}</div>`;
}
// A cell that starts with = + - @ (or a tab / return) is read by Excel as a formula, so a name
// or note like =HYPERLINK(…) could run when the file is opened. Such cells get a leading '
// (as Excel itself does), unless they're plainly a number or a phone number (0.9.114; the
// report export in tablesort.js already did this, these exports didn't).
const csvSafe = (t) => (/^[=+\-@\t\r]/.test(t) && !/^[+-]?[\d\s().\-/,$%]+$/.test(t) ? "'" + t : t);
const csvCell = (v) => { const t = csvSafe(v === null || v === undefined ? "" : String(v)); return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
// CSV helpers
function toCSV(rows, cols) {
  const esc = (v) => { v = csvSafe(v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v)); return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}
function downloadText(filename, text, mime = "text/csv") {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ── exports ──
export { safeHTML, stripFieldSpans, letterBodyHTML, autoSchemeBareUrls, letterBodyPlainText, FLT_RE, extractFloatingImgs, FLT_CANVAS_W, LEGACY_CANVAS_W, migrateFloatingImgs, floatingImgsHTML, LETTER_PAGE_CSS, DEFAULT_LETTER_TEMPLATES, C128, code128, barcodeSVG, LETTER_BODY_CSS, PRINT_CSS, buildDoc, printNow, PREVIEW_PAGE_CSS, DEFAULT_ORG_INFO, defaultLetterheads, orgAddressLine, orgContactLine, orgSocialLine, LH_CSS, renderLetterhead, LABEL_TEMPLATES, ENVELOPE_SIZES, DEFAULT_ENV_SETTINGS, DEFAULT_LABEL_SETTINGS, labelAlignFor, DOC_CATEGORIES, docCat, docIcon, toCSV, downloadText, csvCell };
