// electron/docindex/suggest.js — suggestions for filing a document, from its text.
//
// Nothing here changes a document. It only proposes; the Document Center shows
// each proposal with its own Accept button ("flag over fabricate; a person
// confirms before anything is written").
//
//   date          the first sensible date written in the document
//   contacts      Hestia contacts whose full name appears in the text
//   correspondent / docType / folder / tags
//                 learned from documents already filed: a new document is
//                 compared with the words of each earlier group (tf-idf,
//                 cosine similarity to each group's centre). A value needs at
//                 least two filed documents before it is ever suggested.

"use strict";

const STOP = new Set(("the and for are but not you all any can had her was one our out day get has him his how man new now old see two way who boy did its let put say she too use that with have this will your from they know want been good much some time very when come here just like long make many more only over such take than them well were what into year also back after work first even give most these those there their which would about could other then dear yours sincerely page date amount total due may per inc llc mrs miss texas").split(" "));
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

function fold(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase(); }

function tokens(text) {
  const out = [];
  for (const m of fold(text).matchAll(/[a-z][a-z'-]{2,}/g)) {
    const w = m[0].replace(/^'+|'+$/g, "").replace(/'s$/, "");
    if (w.length >= 3 && !STOP.has(w)) out.push(w);
  }
  return out;
}

function pad(n) { return String(n).padStart(2, "0"); }
function validDate(y, m, d, maxYear) {
  if (y < 1700 || y > maxYear || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // Feb 30 etc.
  return `${y}-${pad(m)}-${pad(d)}`;
}
function year2(y) { y = +y; return y < 100 ? (y < 50 ? 2000 + y : 1900 + y) : y; }
function monthNo(s) { const f = fold(s).replace(/\.$/, "").slice(0, 3); return MONTHS.findIndex((m) => m.startsWith(f)) + 1; }

/** Dates written in the text, in the order they appear: [{ iso, index, text }]. US order (month/day) for 3/4/1921. */
function findDates(text, now = new Date()) {
  const s = String(text || ""); const maxYear = now.getFullYear() + 1; const found = [];
  const add = (iso, index, raw) => { if (iso) found.push({ iso, index, text: raw }); };
  // March 4, 1921 · Mar. 4th 1921
  for (const m of s.matchAll(new RegExp(`\\b${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) add(validDate(+m[3], monthNo(m[1]), +m[2], maxYear), m.index, m[0]);
  // 4 March 1921 · 4th of March, 1921
  for (const m of s.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON_RE},?\\s+(\\d{4})\\b`, "gi"))) add(validDate(+m[3], monthNo(m[2]), +m[1], maxYear), m.index, m[0]);
  // 1921-03-04
  for (const m of s.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) add(validDate(+m[1], +m[2], +m[3], maxYear), m.index, m[0]);
  // 3/4/1921 · 03-04-21 (month first, as written in the US)
  for (const m of s.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g)) {
    if (/\d{4}-\d{1,2}-\d{1,2}/.test(s.slice(Math.max(0, m.index - 5), m.index + m[0].length))) continue;
    add(validDate(year2(m[3]), +m[1], +m[2], maxYear), m.index, m[0]);
  }
  found.sort((a, b) => a.index - b.index);
  const seen = new Set();
  return found.filter((f) => { const k = f.index; if (seen.has(k)) return false; seen.add(k); return true; });
}

function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function nameRe(name) {
  const words = fold(name).split(/\s+/).filter(Boolean).map(escRe);
  return new RegExp(`(^|[^a-z0-9])${words.join("[\\s,.]+")}(?=$|[^a-z0-9])`);
}

/** Contacts whose name is written in the text. names: [{ id, name, alt? }] — at least two words. */
function findNames(text, names, limit = 5) {
  const t = fold(text); const hits = [];
  for (const n of names || []) {
    const forms = [n.name, ...(n.alt || [])].filter((x) => x && x.trim().split(/\s+/).length >= 2 && x.trim().length >= 5);
    let best = -1;
    for (const f of forms) { const m = nameRe(f).exec(t); if (m && (best < 0 || m.index < best)) best = m.index; }
    if (best >= 0) hits.push({ id: n.id, name: n.name, index: best });
  }
  hits.sort((a, b) => a.index - b.index);
  return hits.slice(0, limit).map(({ id, name }) => ({ id, name }));
}

// ── learning from filed documents ──
function tfVector(toks) { const tf = new Map(); for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1); return tf; }
function buildModel(docs) {
  // docs: [{ tokens, labels: { tags:[], folderId, docType, correspondent } }]
  const df = new Map(); const N = docs.length;
  for (const d of docs) for (const t of new Set(d.tokens)) df.set(t, (df.get(t) || 0) + 1);
  const idf = (t) => Math.log((N + 1) / ((df.get(t) || 0) + 1)) + 1;
  const vec = (toks) => {
    const tf = tfVector(toks); const v = new Map(); let norm = 0;
    for (const [t, c] of tf) { const w = (1 + Math.log(c)) * idf(t); v.set(t, w); norm += w * w; }
    norm = Math.sqrt(norm) || 1; for (const [t, w] of v) v.set(t, w / norm); return v;
  };
  const groups = { tags: new Map(), folderId: new Map(), docType: new Map(), correspondent: new Map() };
  for (const d of docs) {
    const v = vec(d.tokens);
    const addTo = (kind, value) => {
      if (value == null || value === "") return;
      const g = groups[kind].get(value) || { sum: new Map(), n: 0 };
      for (const [t, w] of v) g.sum.set(t, (g.sum.get(t) || 0) + w);
      g.n++; groups[kind].set(value, g);
    };
    for (const tag of d.labels.tags || []) addTo("tags", tag);
    addTo("folderId", d.labels.folderId); addTo("docType", d.labels.docType); addTo("correspondent", d.labels.correspondent);
  }
  for (const kind of Object.keys(groups)) for (const g of groups[kind].values()) {
    let norm = 0; for (const w of g.sum.values()) norm += w * w; norm = Math.sqrt(norm) || 1;
    g.centre = new Map([...g.sum].map(([t, w]) => [t, w / norm]));
  }
  return { vec, groups };
}
function cosine(a, b) { let s = 0; const [small, big] = a.size < b.size ? [a, b] : [b, a]; for (const [t, w] of small) { const o = big.get(t); if (o) s += w * o; } return s; }

const MIN_DOCS = 2;     // a value needs this many filed documents before it is suggested
const MIN_SCORE = 0.18; // and this much likeness to them

function rank(model, kind, v) {
  const out = [];
  for (const [value, g] of model.groups[kind]) { if (g.n < MIN_DOCS) continue; const score = cosine(v, g.centre); if (score >= MIN_SCORE) out.push({ value, score: Math.round(score * 100) / 100 }); }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * Suggestions for one document.
 *  text      its words
 *  filed     [{ text, tags, folderId, docType, correspondent }] — documents already filed (reviewed)
 *  names     [{ id, name, alt }] — contacts to look for
 *  current   the document's own current values (suggestions it already has are left out)
 */
function suggest({ text, filed = [], names = [], current = {}, now = new Date() }) {
  const out = { date: null, contacts: [], correspondent: null, docType: null, folderId: null, tags: [] };
  if (!text || !text.trim()) return out;
  const head = text.slice(0, 3000);
  const d = findDates(head, now)[0]; if (d && d.iso !== current.docDate) out.date = { iso: d.iso, text: d.text };
  const linked = new Set((current.contactIds || []).filter(Boolean));
  out.contacts = findNames(text, names).filter((c) => !linked.has(c.id));

  const docs = filed.filter((f) => f.text && f.text.trim()).map((f) => ({ tokens: tokens(f.text), labels: f }));
  // A correspondent named in the text wins over a guess from similar documents.
  const known = [...new Set(filed.map((f) => f.correspondent).filter(Boolean))];
  const named = known.map((c) => ({ c, m: nameRe(c).exec(fold(head)) })).filter((x) => x.m && x.c.trim().length >= 4).sort((a, b) => a.m.index - b.m.index)[0];
  if (docs.length >= MIN_DOCS) {
    const model = buildModel(docs); const v = model.vec(tokens(text));
    const pick = (kind) => { const r = rank(model, kind, v); return r.length && r[0].value !== current[kind] ? r[0] : null; };
    out.docType = pick("docType"); out.folderId = pick("folderId"); out.correspondent = pick("correspondent");
    const have = new Set(current.tags || []);
    out.tags = rank(model, "tags", v).filter((t) => !have.has(t.value)).slice(0, 4);
  }
  if (named && named.c !== current.correspondent) out.correspondent = { value: named.c, score: 1, named: true };
  return out;
}

module.exports = { suggest, findDates, findNames, tokens, fold };
