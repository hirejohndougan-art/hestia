// Sorting the rows of printed report tables (print preview and the Reports page preview).
//
// Every report hands its printable HTML to the print preview. These helpers find the data
// tables in that HTML (a header row of <th> cells and body rows with one cell per header) and
// re-order the body rows by a chosen column, so a report can be printed in any column's order.
//
// - Names sort by last name ("Ann Alpha" files under A for Alpha); organisation names
//   ("Rotary Club") and single words sort as written. "as written" is also offered.
// - Money, numbers and dates sort by value; blanks and "—" always go last.
// - A trailing "Total …" row stays at the bottom. Tables with merged cells (colspan) or rows that
//   don't match the header are left alone, as are tables without a header row (receipts).
// - Default order: alphabetical by the first name-type column (Member, Donor, Name, …), dated
//   ledgers included (John, 2026-10-26: "all reports in alphabetical order"; date order is one
//   pick away in the menu). A table with no name column sorts A–Z by its first label column
//   (List, Appeal, Task, Funder, Fund, …). Tables of levels, categories or months keep their order.
// - Names are looked up in NAME_KEYS (built from the contacts) so a person files under their real
//   last name and an organisation under its name; unknown names fall back to the guess below.
//
// Uses the browser's DOMParser; where there is none (node), everything returns its input.

import { NAME_KEYS, CONTACT_IDS } from "./runtime.js";

const NAME_HEADERS = /^(name|member|members|donor|donors|volunteer|volunteers|contact|contacts|person|people|who|from|given by|requester|funder|honoree|recipient|attendee|guest)$/i;
// columns of named things (not people) that read best A–Z when a table has no name column
const LABEL_HEADERS = /^(list|lists|appeal|task|funder|fund|item|product|committee|event|program|role|vendor)$/i;
const ORG_WORDS = /\b(club|inc|llc|ltd|co|corp|company|society|foundation|fund|church|association|assn|bank|museum|library|school|district|city|county|council|chamber|committee|department|dept|group|trust|center|centre|university|college|league|lodge|post|chapter|partners|services|store|shop)\b\.?/i;
const SUFFIXES = /^(jr|sr|ii|iii|iv|v|phd|md|dds|esq|cpa|ret)\.?$/i;
const EMPTY = /^(—|–|-|n\/a|\(.*\))?$/i; // "(no appeal recorded)"-style placeholders count as blank (last)
const MONTHS = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}/i;

const hasDOM = () => typeof DOMParser !== "undefined";
const cellText = (el) => String(el ? el.textContent : "").replace(/\s+/g, " ").trim();

// the sort key for a name: last name first, unless it looks like an organisation
function lastNameKey(s) {
  const t = String(s || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
  const known = NAME_KEYS && typeof NAME_KEYS.get === "function" ? NAME_KEYS.get(t.toLowerCase()) : undefined;
  if (known && typeof known.key === "string") return known.key;
  if (!t || ORG_WORDS.test(t)) return t.toLowerCase();
  if (t.includes(",")) return t.replace(/,/g, " ").replace(/\s+/g, " ").toLowerCase(); // already "Last, First"
  const words = t.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  while (words.length > 1 && SUFFIXES.test(words[words.length - 1])) words.pop();
  if (words.length < 2) return t.toLowerCase();
  const last = words.pop();
  return (last + " " + words.join(" ")).toLowerCase();
}
const moneyVal = (s) => { const m = /^([+−-])?\s*\$\s*([\d,]+(?:\.\d+)?)$/.exec(s); return m ? (m[1] && m[1] !== "+" ? -1 : 1) * Number(m[2].replace(/,/g, "")) : null; };
const numVal = (s) => { const m = /^([+−-])?([\d,]+(?:\.\d+)?)%?$/.exec(s); return m ? (m[1] && m[1] !== "+" ? -1 : 1) * Number(m[2].replace(/,/g, "")) : null; };
const dateVal = (s) => {
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s); if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[1] - 1, +m[2]).getTime(); }
  if (MONTHS.test(s)) { const t = Date.parse(s.replace(/(\d{4}).*$/, "$1")); return isNaN(t) ? null : t; }
  return null;
};
// what kind of values a column holds, judged on its non-blank cells
function columnKind(values) {
  const vals = values.filter((v) => !EMPTY.test(v));
  if (!vals.length) return "text";
  if (vals.every((v) => moneyVal(v) !== null)) return "money";
  if (vals.every((v) => numVal(v) !== null)) return "number";
  if (vals.every((v) => dateVal(v) !== null)) return "date";
  return "text";
}

function parse(html) { return new DOMParser().parseFromString("<!doctype html><html><body>" + String(html || "") + "</body></html>", "text/html"); }

// The sortable tables in a piece of report HTML: [{ index, headers, kinds, rows }]
function analyse(doc) {
  const out = [];
  Array.from(doc.querySelectorAll("table")).forEach((tbl, index) => {
    const thead = tbl.querySelector(":scope > thead"); const tbody = tbl.querySelector(":scope > tbody");
    if (!thead || !tbody) return;
    const hr = thead.querySelector("tr"); if (!hr) return;
    const headers = Array.from(hr.children).map(cellText);
    if (headers.length < 2 || Array.from(hr.children).some((c) => c.colSpan > 1)) return;
    const rows = Array.from(tbody.children).filter((r) => r.tagName === "TR");
    // trailing total rows stay put
    let end = rows.length;
    while (end > 0 && /^(grand )?(sub)?total\b/i.test(cellText(rows[end - 1].children[0]))) end--;
    const body = rows.slice(0, end);
    if (body.length < 1) return; // one row: nothing to re-order, but its names are still listed "Last, First"
    if (body.some((r) => r.children.length !== headers.length || Array.from(r.children).some((c) => c.colSpan > 1))) return;
    // a "Members"/"Contacts" column holding counts is a number column, not names
    const kinds = headers.map((_, i) => { const k = columnKind(body.map((r) => cellText(r.children[i]))); return k === "text" && NAME_HEADERS.test(headers[i]) ? "name" : k; });
    out.push({ index, headers, kinds, rows: body.length });
  });
  return out;
}

// Column choices for the sort menu: one per distinct header (name columns twice: by last name, as written).
function sortOptions(html) {
  if (!hasDOM()) return [];
  const opts = []; const seen = new Set();
  analyse(parse(html)).forEach((t) => t.headers.forEach((h, i) => {
    if (!h) return;
    const k = h.toLowerCase();
    if (t.kinds[i] === "name") {
      if (!seen.has(k + "|last")) { seen.add(k + "|last"); opts.push({ col: h, by: "last", label: `${h} (by last name)` }); }
      if (!seen.has(k + "|text")) { seen.add(k + "|text"); opts.push({ col: h, by: "text", label: `${h} (as written)` }); }
    } else if (!seen.has(k)) { seen.add(k); opts.push({ col: h, by: t.kinds[i], label: h }); }
  }));
  return opts;
}

// The default order: alphabetical by the first name column; with no name column anywhere, A–Z by
// the first label column (List, Appeal, Task, …).
function defaultSort(html) {
  if (!hasDOM()) return null;
  const tables = analyse(parse(html));
  for (const t of tables) {
    const i = t.kinds.indexOf("name");
    if (i >= 0) return { col: t.headers[i], by: "last", dir: "asc" };
  }
  for (const t of tables) {
    const i = t.headers.findIndex((h, j) => LABEL_HEADERS.test(h) && t.kinds[j] === "text");
    if (i >= 0) return { col: t.headers[i], by: "text", dir: "asc" };
  }
  return null;
}

// NAME_KEYS for a contact list: every way a contact's name is printed -> { key: its alphabetical key,
// listed: how a report lists it ("Van Dyke, Ann"; "Adams Jr., Bob"; organisations as written) }.
function nameKeyIndex(contacts) {
  const m = new Map();
  (Array.isArray(contacts) ? contacts : []).forEach((c) => {
    if (!c || typeof c !== "object") return;
    const org = String(c.org || "").trim();
    const first = String(c.first || "").trim(), last = String(c.last || "").trim(), pref = String(c.preferred || "").trim();
    const key = (org || `${last} ${first}`).replace(/\s+/g, " ").trim().toLowerCase();
    if (!key) return;
    const listed = org || (last ? `${[last, c.suffix].filter((x) => String(x || "").trim()).join(" ")}${first ? ", " + first : ""}` : first);
    const add = (shown) => { const k = String(shown || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toLowerCase(); if (k && !m.has(k)) m.set(k, { key, listed }); };
    if (org) add(org);
    else {
      add(listed);
      add(`${first} ${last}`); if (pref) add(`${pref} ${last}`);
      add([c.prefix, first, last, c.suffix].filter((x) => String(x || "").trim()).join(" "));
      add([first, last, c.suffix].filter((x) => String(x || "").trim()).join(" "));
    }
  });
  return m;
}

// How a report lists a name: "Last, First" for a known person (from the contacts), organisations and
// anything unknown ("Walk-in", "Anonymous") as written. Takes a contact or the displayed name.
function listName(x) {
  if (x && typeof x === "object") {
    const org = String(x.org || "").trim(); if (org) return org;
    const first = String(x.first || "").trim(), last = [x.last, x.suffix].filter((v) => String(v || "").trim()).join(" ").trim();
    return last && first ? `${last}, ${first}` : last || first;
  }
  const t = String(x == null ? "" : x).replace(/\s+/g, " ").trim();
  const known = NAME_KEYS && typeof NAME_KEYS.get === "function" ? NAME_KEYS.get(t.toLowerCase()) : undefined;
  return known && typeof known.listed === "string" && known.listed ? known.listed : t;
}

// Compare two displayed names for on-screen report lists: by last name (orgs by name);
// blanks and "(none)"/"No task"-style placeholders last.
function compareNames(a, b) {
  const blank = (s) => { const t = String(s == null ? "" : s).trim(); return EMPTY.test(t) || /^no (task|role|appeal|name)$/i.test(t) || /^unassigned$/i.test(t); };
  const ba = blank(a), bb = blank(b);
  if (ba || bb) return ba === bb ? 0 : ba ? 1 : -1;
  return lastNameKey(a).localeCompare(lastNameKey(b), undefined, { numeric: true, sensitivity: "base" });
}

// Re-order the rows of every table that has the chosen column. sort = { col, by, dir } or null (as built).
function sortReportHTML(html, sort) {
  if (!sort || !sort.col || !hasDOM()) return html;
  const doc = parse(html);
  const tables = Array.from(doc.querySelectorAll("table"));
  let changed = false;
  analyse(doc).forEach((t) => {
    const ci = t.headers.findIndex((h) => h.toLowerCase() === String(sort.col).toLowerCase());
    if (ci < 0) return;
    const tbody = tables[t.index].querySelector(":scope > tbody");
    const rows = Array.from(tbody.children).filter((r) => r.tagName === "TR");
    const body = rows.slice(0, t.rows); const tail = rows.slice(t.rows);
    const kind = sort.by === "last" || sort.by === "text" ? sort.by : t.kinds[ci] === "name" ? "text" : t.kinds[ci];
    const keyOf = (r) => {
      const s = cellText(r.children[ci]);
      if (EMPTY.test(s)) return null;
      if (kind === "money") return moneyVal(s);
      if (kind === "number") return numVal(s);
      if (kind === "date") return dateVal(s);
      if (kind === "last") return lastNameKey(s);
      return s.toLowerCase();
    };
    const dir = sort.dir === "desc" ? -1 : 1;
    const keyed = body.map((r, i) => ({ r, i, k: keyOf(r) }));
    keyed.sort((a, b) => {
      if (a.k === null || b.k === null) return a.k === null && b.k === null ? a.i - b.i : a.k === null ? 1 : -1; // blanks last
      const c = typeof a.k === "number" && typeof b.k === "number" ? a.k - b.k : String(a.k).localeCompare(String(b.k), undefined, { numeric: true, sensitivity: "base" });
      return c ? c * dir : a.i - b.i;
    });
    if (keyed.some((x, i) => x.i !== i)) changed = true;
    // list known people "Last, First" in every name column (cells holding only text), unless this very
    // column was asked for "as written"
    t.kinds.forEach((k, j) => { if (k !== "name" || (j === ci && kind === "text")) return;
      body.forEach((r) => { const cell = r.children[j]; if (!cell || cell.children.length) return;
        const shown = cellText(cell), listed = listName(shown); if (listed && listed !== shown) { cell.textContent = listed; changed = true; } }); });
    keyed.forEach((x) => tbody.appendChild(x.r));
    tail.forEach((r) => tbody.appendChild(r));
  });
  return changed ? doc.body.innerHTML : html;
}

// Every table in a piece of report HTML as CSV text, in the order shown (so a re-sorted print
// preview exports in that order). A report with several tables gets each one under its heading,
// separated by a blank line. "" when there is no table. Spreadsheet formula characters at the
// start of a cell are neutralised (a leading ', as Excel does) so a name like "=SUM" can't run.
function reportTablesCSV(html) {
  if (!hasDOM()) return "";
  const doc = parse(html);
  const cell = (v) => { let t = String(v == null ? "" : v).replace(/\s+/g, " ").trim(); if (/^[=+\-@]/.test(t) && !/^-?\$?[\d,.]+%?$/.test(t)) t = "'" + t; return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const blocks = [];
  Array.from(doc.querySelectorAll("table")).forEach((tbl) => {
    if (tbl.parentElement && tbl.parentElement.closest("table")) return; // nested layout tables
    const rows = Array.from(tbl.querySelectorAll("tr")).filter((r) => r.closest("table") === tbl);
    const lines = rows.map((r) => Array.from(r.children).filter((c) => /^(TD|TH)$/.test(c.tagName)).map((c) => cell(cellText(c))).join(",")).filter((l) => l.replace(/,/g, "") !== "");
    if (!lines.length) return;
    // the nearest heading before the table names the block when there are several
    let h = tbl.previousElementSibling; let title = "";
    for (let k = 0; h && k < 4; k++, h = h.previousElementSibling) { if (/^H[1-4]$/.test(h.tagName)) { title = cellText(h); break; } }
    blocks.push({ title, lines });
  });
  if (!blocks.length) return "";
  if (blocks.length === 1) return blocks[0].lines.join("\r\n") + "\r\n";
  return blocks.map((b) => (b.title ? cell(b.title) + "\r\n" : "") + b.lines.join("\r\n")).join("\r\n\r\n") + "\r\n";
}

// ── on-screen sorting (0.9.102) ──
// For live tables built in React (SortTable in ui/sorttable.jsx): what kind of column this is,
// judged like the printed tables (names by last name, money/numbers/dates by value, else text).
function columnSortKind(header, values) {
  const k = columnKind(values.map((v) => String(v == null ? "" : v).replace(/\s+/g, " ").trim()));
  return k === "text" && NAME_HEADERS.test(String(header || "").trim()) ? "last" : k;
}
// Compare two cell texts of a column of that kind; blanks ("—", "(none)") always last.
function compareCells(a, b, kind, dir) {
  const ta = String(a == null ? "" : a).replace(/\s+/g, " ").trim(), tb = String(b == null ? "" : b).replace(/\s+/g, " ").trim();
  const ea = EMPTY.test(ta), eb = EMPTY.test(tb);
  if (ea || eb) return ea === eb ? 0 : ea ? 1 : -1;
  const key = (t) => kind === "money" ? moneyVal(t) : kind === "number" ? numVal(t) : kind === "date" ? dateVal(t) : kind === "last" ? lastNameKey(t) : t.toLowerCase();
  const ka = key(ta), kb = key(tb);
  if (ka === null || kb === null) return ka === kb ? 0 : ka === null ? 1 : -1;
  const c = typeof ka === "number" && typeof kb === "number" ? ka - kb : String(ka).localeCompare(String(kb), undefined, { numeric: true, sensitivity: "base" });
  return dir === "desc" ? -c : c;
}
// The printed/preview tables' headings marked for clicking: data-sortcol on each heading of a
// sortable table, with ▲/▼ on the one the rows are in order by.
function markSortHeaders(html, sort) {
  if (!hasDOM()) return html;
  const doc = parse(html);
  const tables = Array.from(doc.querySelectorAll("table"));
  const found = analyse(doc);
  if (!found.length) return html;
  found.forEach((t) => {
    const ths = Array.from(tables[t.index].querySelector(":scope > thead > tr").children);
    ths.forEach((th, i) => {
      const h = t.headers[i]; if (!h) return;
      th.setAttribute("data-sortcol", h);
      th.setAttribute("title", "Sort by " + h);
      th.style.cursor = "pointer"; th.style.userSelect = "none";
      const on = sort && String(sort.col).toLowerCase() === h.toLowerCase();
      th.setAttribute("data-sortdir", on ? (sort.dir === "desc" ? "desc" : "asc") : "none"); // the arrow is drawn by CSS (HestiaApp), so the heading text stays as built
    });
  });
  return doc.body.innerHTML;
}
// How a click on a heading sorts: names by last name, other columns by their kind.
function sortForColumn(html, col) {
  const o = sortOptions(html).find((x) => x.col.toLowerCase() === String(col).toLowerCase());
  return o ? { col: o.col, by: o.by } : { col, by: "text" };
}

// ── opening a person from a report (0.9.104) ──
// Every way a report prints a contact's name -> the contact's id. Names two contacts share map to
// null, so a click never opens the wrong person.
function contactIdIndex(contacts) {
  const m = new Map();
  const put = (shown, id) => { const k = String(shown || "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toLowerCase(); if (!k) return; if (!m.has(k)) m.set(k, id); else if (m.get(k) !== id) m.set(k, null); };
  (Array.isArray(contacts) ? contacts : []).forEach((c) => {
    if (!c || typeof c !== "object" || !c.id) return;
    const org = String(c.org || "").trim();
    const first = String(c.first || "").trim(), last = String(c.last || "").trim(), pref = String(c.preferred || "").trim();
    if (org) put(org, c.id);
    if (first || last) {
      put(`${first} ${last}`, c.id); put(`${last}, ${first}`, c.id);
      const lastSfx = [last, c.suffix].filter((x) => String(x || "").trim()).join(" ");
      put(`${lastSfx}, ${first}`, c.id); put([first, last, c.suffix].filter((x) => String(x || "").trim()).join(" "), c.id);
      put([c.prefix, first, last, c.suffix].filter((x) => String(x || "").trim()).join(" "), c.id);
      if (pref) { put(`${pref} ${last}`, c.id); put(`${last}, ${pref}`, c.id); }
    }
  });
  return m;
}
// Is this a column of people (Member, Donor, Name, Who, …)? Only those open a person when clicked,
// so a task row doesn't open whoever it's assigned to.
function isPersonColumn(header) { return NAME_HEADERS.test(String(header || "").replace(/\s+/g, " ").trim()); }
// The contact a printed name belongs to, or null.
function contactIdForName(text) {
  const k = String(text == null ? "" : text).replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!k || !CONTACT_IDS || typeof CONTACT_IDS.get !== "function") return null;
  return CONTACT_IDS.get(k) || null;
}
// Mark each table row that names a known contact (data-open="contact:<id>") so a click opens them.
function markRecordLinks(html) {
  if (!hasDOM() || !CONTACT_IDS || !CONTACT_IDS.size) return html;
  const doc = parse(html); let changed = false;
  Array.from(doc.querySelectorAll("table")).forEach((tbl) => {
    const hr = tbl.querySelector(":scope > thead > tr"); if (!hr) return;
    const cols = Array.from(hr.children).map((h, i) => (isPersonColumn(cellText(h)) ? i : -1)).filter((i) => i >= 0);
    if (!cols.length) return;
    Array.from(tbl.querySelectorAll(":scope > tbody > tr")).forEach((tr) => {
      for (const i of cols) {
        const td = tr.children[i]; const id = td ? contactIdForName(cellText(td)) : null;
        if (id) { tr.setAttribute("data-open", "contact:" + id); tr.setAttribute("title", "Open " + cellText(td)); changed = true; break; }
      }
    });
  });
  return changed ? doc.body.innerHTML : html;
}

export { reportTablesCSV, lastNameKey, sortOptions, defaultSort, sortReportHTML, nameKeyIndex, compareNames, listName, columnSortKind, compareCells, markSortHeaders, sortForColumn, contactIdIndex, contactIdForName, markRecordLinks, isPersonColumn };
