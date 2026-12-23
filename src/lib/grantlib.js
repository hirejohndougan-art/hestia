// ════ Grant library, funders, and grant compliance (0.9.106) ════
//
// GRANT LIBRARY ("grantOpps"): every grant opportunity you learn about, whether or not you apply.
//   { id, funder, funderId, program, funderType, focus, eligibility, geography,
//     amountMin, amountMax, deadline, loiDeadline, cycle: "once" | "yearly" | "rolling",
//     fit: 0-5, status: "Watching" | "Planning to apply" | "Applied" | "Not a fit",
//     website, appLink, contactName, contactEmail, source, notes, lastReviewed, created, grantIds: [] }
//   A yearly opportunity's deadline rolls forward a year at a time once it has passed
//   (nextDeadline); the stored date is never changed by itself. "Start application" turns an
//   opportunity into a tracked grant (oppToGrant) and links the two.
//
// FUNDERS ("funders"): saved funder records { id, name, type, website, contactName, contactTitle,
//   contactEmail, contactPhone, address, focus, notes, contactId }. The Funders list also shows
//   every funder named in a grant or library entry that has no record yet, so nothing has to be
//   typed twice; "Save as funder" makes the record. Grants and library entries link by funderId,
//   or by name (case-insensitive) for older ones.
//
// COMPLIANCE on a grant: reports [{ id, kind, due, submitted, notes }], deliverables
//   [{ id, text, due, done }], and money received from the funder — income payments carrying
//   grantId (older awards recorded before 0.9.106 are matched by funder + "Grant: …" text).
//
// EXCEL: OPP_COLUMNS is the column list for export, the blank template and import. Import is
//   always previewed (planImport) before anything is saved.
import { dayStart, todayISO, toISODate } from "./format.js";
import { blankGrantFrom } from "./grants.js";

const OPP_STATUSES = ["Watching", "Planning to apply", "Applied", "Not a fit"];
const OPP_CYCLES = [{ value: "once", label: "One time" }, { value: "yearly", label: "Every year" }, { value: "rolling", label: "Rolling (any time)" }];
const REPORT_KINDS = ["Interim", "Final", "Financial", "Other"];

const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const norm = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().toLowerCase();

function blankOpp() {
  return { id: newId("op"), funder: "", funderId: "", program: "", funderType: "Foundation", focus: "", eligibility: "", geography: "",
    amountMin: 0, amountMax: 0, deadline: "", loiDeadline: "", cycle: "once", fit: 0, status: "Watching",
    website: "", appLink: "", contactName: "", contactEmail: "", source: "", notes: "", lastReviewed: todayISO(), created: todayISO(), grantIds: [] };
}

// The next deadline to plan for: the stored date, or for a yearly opportunity whose date has
// passed, the same day in the next year that hasn't. "" for rolling or no date.
function nextDeadline(opp, todayIso) {
  const iso = toISODate(opp && opp.deadline) || "";
  if (!iso || (opp && opp.cycle === "rolling")) return iso && opp.cycle !== "rolling" ? iso : "";
  const today = todayIso || todayISO();
  if (opp.cycle !== "yearly" || iso >= today) return iso;
  let [y, m, d] = iso.split("-").map(Number);
  const ty = Number(today.slice(0, 4));
  y = Math.max(y, ty - 1);
  for (let i = 0; i < 3; i++) {
    const dim = new Date(y, m, 0).getDate(); // Feb 29 → Feb 28 in other years
    const cand = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(d, dim)).padStart(2, "0")}`;
    if (cand >= today) return cand;
    y++;
  }
  return iso;
}
// The letter-of-inquiry date that goes with nextDeadline: a yearly one moves by the same number of
// years as its application deadline (LOI November 1, application February 1 stays that way).
function nextLoi(opp, todayIso) {
  const iso = toISODate(opp && opp.loiDeadline) || "";
  if (!iso || opp.cycle !== "yearly") return iso;
  const due = toISODate(opp.deadline) || "", next = nextDeadline(opp, todayIso);
  if (!due || !next) return nextDeadline({ ...opp, deadline: iso }, todayIso);
  const [y0, m, d] = iso.split("-").map(Number); const y = y0 + Number(next.slice(0, 4)) - Number(due.slice(0, 4));
  return `${y}-${String(m).padStart(2, "0")}-${String(Math.min(d, new Date(y, m, 0).getDate())).padStart(2, "0")}`;
}
function daysUntil(iso, todayIso) {
  const a = dayStart(iso), b = dayStart(todayIso || todayISO());
  return a && b ? Math.round((a - b) / 864e5) : null;
}
const amountText = (o, money) => {
  const lo = Number(o.amountMin) || 0, hi = Number(o.amountMax) || 0;
  if (lo && hi && lo !== hi) return `${money(lo)}–${money(hi)}`;
  if (hi || lo) return (lo && !hi ? "from " : "up to ") + money(hi || lo);
  return "";
};

// A tracked grant started from a library entry: funder, program, links, amount and deadlines
// carried over; the two are linked both ways (grant.oppId, opp.grantIds).
function oppToGrant(opp, cfg, funderId) {
  const g = blankGrantFrom(cfg);
  const due = nextDeadline(opp);
  const deadlines = { ...(g.deadlines || {}) };
  if ("fullApp" in deadlines && due) deadlines.fullApp = due;
  if ("loi" in deadlines && opp.loiDeadline) deadlines.loi = nextLoi(opp);
  return { ...g, funder: opp.funder || "", funderId: funderId || opp.funderId || "", program: opp.program || "", funderType: opp.funderType || g.funderType,
    website: opp.website || "", appLink: opp.appLink || "", contact: [opp.contactName, opp.contactEmail].filter(Boolean).join(" · "),
    amount: Number(opp.amountMax) || Number(opp.amountMin) || 0, deadlines, oppId: opp.id,
    notes: [opp.focus ? "Focus: " + opp.focus : "", opp.eligibility ? "Eligibility: " + opp.eligibility : ""].filter(Boolean).join("\n") };
}

// ── funders ──
// Every funder Hestia knows about: saved records plus names used in grants and the library.
// [{ key, name, record (or null), grants: [], opps: [] }], A–Z.
function funderIndex(funders, grants, opps) {
  const byKey = new Map();
  const get = (name, rec) => {
    const k = rec ? "id:" + rec.id : "name:" + norm(name);
    if (!byKey.has(k)) byKey.set(k, { key: k, name: rec ? rec.name : String(name || "").trim(), record: rec || null, grants: [], opps: [] });
    return byKey.get(k);
  };
  const recs = (funders || []).filter((f) => f && f.id);
  const recById = new Map(recs.map((f) => [f.id, f]));
  const recByName = new Map(recs.map((f) => [norm(f.name), f]));
  recs.forEach((f) => get(f.name, f));
  const place = (item, list) => {
    const rec = (item.funderId && recById.get(item.funderId)) || recByName.get(norm(item.funder));
    if (!rec && !norm(item.funder)) return;
    get(item.funder, rec)[list].push(item);
  };
  (grants || []).forEach((g) => place(g, "grants"));
  (opps || []).forEach((o) => place(o, "opps"));
  return Array.from(byKey.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true }));
}
// Applications, awards and money for one funder's grants.
function funderStats(entry, cfgOf, payments) {
  const gs = entry.grants || [];
  const decided = gs.filter((g) => { const s = cfgOf(g); return (s.awardedStages || []).includes(g.stage) || (s.closedStages || []).includes(g.stage) && g.stage !== "Closed"; });
  const won = gs.filter((g) => (cfgOf(g).awardedStages || []).includes(g.stage) || (g.stage === "Closed" && (g.amountAwarded > 0 || g.recorded)));
  const received = gs.reduce((a, g) => a + grantReceived(g, payments), 0);
  const awardedTotal = won.reduce((a, g) => a + (Number(g.amountAwarded) || Number(g.amount) || 0), 0);
  const decidedN = new Set([...decided, ...won]).size;
  return { applications: gs.length, awarded: won.length, decided: decidedN, winRate: decidedN ? Math.round((won.length / decidedN) * 100) : null, awardedTotal, received };
}

// ── money received on a grant ──
function grantPayments(g, payments) {
  return (payments || []).filter((p) => p && (p.grantId === g.id || (!p.grantId && p.src === "grant" && norm(p.who) === norm(g.funder) && norm(p.what) === norm(`Grant: ${g.program || g.funder}`))));
}
function grantReceived(g, payments) { return grantPayments(g, payments).reduce((a, p) => a + (Number(p.amt) || 0), 0); }

// ── Excel / CSV columns for the library ──
// type: text | money | date | fit | cycle | status. "ID" lets a re-import update the same rows.
const OPP_COLUMNS = [
  { key: "funder", header: "Funder", type: "text", width: 30, help: "Required. The foundation, agency or company." },
  { key: "program", header: "Program", type: "text", width: 28, help: "The grant program or opportunity name." },
  { key: "funderType", header: "Funder type", type: "text", width: 14, help: "Foundation, Government, Corporate, Individual or Other." },
  { key: "focus", header: "Focus areas", type: "text", width: 30, help: "What they fund (history, preservation, education…)." },
  { key: "eligibility", header: "Eligibility", type: "text", width: 34, help: "Who can apply; anything that rules you in or out." },
  { key: "geography", header: "Geography", type: "text", width: 18, help: "Where they fund (Texas, Galveston County…)." },
  { key: "amountMin", header: "Amount min", type: "money", width: 12, help: "Smallest typical award, in dollars." },
  { key: "amountMax", header: "Amount max", type: "money", width: 12, help: "Largest typical award, in dollars." },
  { key: "deadline", header: "Deadline", type: "date", width: 13, help: "Application deadline (a date)." },
  { key: "loiDeadline", header: "LOI deadline", type: "date", width: 13, help: "Letter of inquiry deadline, if any." },
  { key: "cycle", header: "Cycle", type: "cycle", width: 12, help: "One time, Every year, or Rolling." },
  { key: "fit", header: "Fit (1-5)", type: "fit", width: 9, help: "How well it fits the Society, 1 (poor) to 5 (great)." },
  { key: "status", header: "Status", type: "status", width: 16, help: "Watching, Planning to apply, Applied, or Not a fit." },
  { key: "website", header: "Website", type: "text", width: 30, help: "Funder or program page." },
  { key: "appLink", header: "Application link", type: "text", width: 30, help: "Where to apply." },
  { key: "contactName", header: "Contact name", type: "text", width: 20, help: "Program officer." },
  { key: "contactEmail", header: "Contact email", type: "text", width: 24, help: "" },
  { key: "source", header: "Where we heard", type: "text", width: 20, help: "Newsletter, a colleague, a database…" },
  { key: "notes", header: "Notes", type: "text", width: 40, help: "" },
  { key: "lastReviewed", header: "Last reviewed", type: "date", width: 13, help: "When someone last checked the details." },
  { key: "id", header: "ID", type: "text", width: 16, help: "Hestia's own ID. Leave it as exported (or blank for new rows) so re-importing updates the right entry." },
];
const HEADER_ALIASES = { "funder name": "funder", foundation: "funder", "grant program": "program", "program name": "program", opportunity: "program",
  type: "funderType", "focus": "focus", "focus area": "focus", "priorities": "focus", min: "amountMin", "minimum": "amountMin", max: "amountMax", "maximum": "amountMax",
  amount: "amountMax", "award amount": "amountMax", "due date": "deadline", "application deadline": "deadline", "deadline date": "deadline", loi: "loiDeadline",
  fit: "fit", rating: "fit", url: "website", link: "appLink", "apply link": "appLink", "program officer": "contactName", email: "contactEmail", source: "source", "notes": "notes" };

function cycleFrom(v) { const t = norm(v); if (!t) return "once"; if (/year|annual|annually/.test(t)) return "yearly"; if (/roll|any ?time|open/.test(t)) return "rolling"; return "once"; }
function statusFrom(v) { const t = norm(v); if (!t) return "Watching"; const hit = OPP_STATUSES.find((s) => norm(s) === t); if (hit) return hit; if (/\bnot (yet|started|applied)\b/.test(t)) return "Watching"; if (/\bnot\b|no fit|won.?t|skip|declin|\bpass/.test(t)) return "Not a fit"; /* before "apply": "Not applying" came in as "Planning to apply" */ if (/plan|apply|applying|prepar/.test(t)) return "Planning to apply"; if (/applied|submitted/.test(t)) return "Applied"; return "Watching"; }
function moneyFrom(v) { if (v === "" || v == null) return { v: 0 }; if (typeof v === "number") return { v }; const t = String(v).replace(/[$,\s]/g, ""); if (!t) return { v: 0 }; const n = Number(t); return isNaN(n) ? { v: 0, bad: true } : { v: n }; }
function dateFrom(v) {
  if (v === "" || v == null) return { v: "" };
  if (v instanceof Date && !isNaN(v)) return { v: `${v.getUTCFullYear()}-${String(v.getUTCMonth() + 1).padStart(2, "0")}-${String(v.getUTCDate()).padStart(2, "0")}` };
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return dateFrom(d); } // an Excel serial date
  const iso = toISODate(String(v).trim());
  const ok = iso && (() => { const [y, m, d] = iso.split("-").map(Number); const dt = new Date(y, m - 1, d); return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d; })();
  return ok ? { v: iso } : { v: "", bad: true };
}
function fitFrom(v) { if (v === "" || v == null) return { v: 0 }; const n = Math.round(Number(String(v).replace(/[^0-9.]/g, ""))); return isNaN(n) || n < 0 || n > 5 ? { v: 0, bad: true } : { v: n }; }

// Rows (arrays; first row = headers) → library entries with any problems found per row.
function rowsToOpps(rows) {
  const out = { items: [], unknownHeaders: [], missingFunder: false };
  if (!rows || !rows.length) return out;
  const headers = rows[0].map((h) => String(h == null ? "" : h).trim());
  const keyOf = headers.map((h) => {
    const n = norm(h); if (!n) return null;
    const col = OPP_COLUMNS.find((c) => norm(c.header) === n || norm(c.key) === n);
    return col ? col.key : (HEADER_ALIASES[n] || null);
  });
  headers.forEach((h, i) => { if (h && !keyOf[i]) out.unknownHeaders.push(h); });
  if (!keyOf.includes("funder")) { out.missingFunder = true; return out; }
  rows.slice(1).forEach((r, ri) => {
    if (!r || r.every((c) => c === "" || c == null)) return;
    const o = {}; const problems = [];
    keyOf.forEach((k, i) => {
      if (!k) return; const raw = r[i]; const col = OPP_COLUMNS.find((c) => c.key === k);
      if (col.type === "money") { const x = moneyFrom(raw); o[k] = x.v; if (x.bad) problems.push(`${col.header} “${raw}” isn’t a number`); }
      else if (col.type === "date") { const x = dateFrom(raw); o[k] = x.v; if (x.bad) problems.push(`${col.header} “${raw}” isn’t a date`); }
      else if (col.type === "fit") { const x = fitFrom(raw); o[k] = x.v; if (x.bad) problems.push(`Fit “${raw}” should be 1 to 5`); }
      else if (col.type === "cycle") o[k] = cycleFrom(raw);
      else if (col.type === "status") o[k] = statusFrom(raw);
      else o[k] = raw == null ? "" : String(raw instanceof Date ? dateFrom(raw).v : raw).trim();
    });
    if (!String(o.funder || "").trim()) problems.push("no funder");
    out.items.push({ row: ri + 2, opp: o, problems });
  });
  return out;
}

// What an import would do: [{ row, kind: "new" | "update" | "same" | "skip", opp, match, changes: [field labels] }]
function planImport(existing, parsed) {
  const ex = existing || [];
  const byId = new Map(ex.map((o) => [o.id, o]));
  const byName = new Map(ex.map((o) => [norm(o.funder) + "|" + norm(o.program), o]));
  return (parsed.items || []).map(({ row, opp, problems }) => {
    if (problems.includes("no funder")) return { row, kind: "skip", opp, problems };
    const match = (opp.id && byId.get(opp.id)) || byName.get(norm(opp.funder) + "|" + norm(opp.program)) || null;
    if (!match) return { row, kind: "new", opp, problems };
    const changes = OPP_COLUMNS.filter((c) => c.key !== "id" && c.key in opp && String(opp[c.key] == null ? "" : opp[c.key]) !== String(match[c.key] == null ? "" : match[c.key])).map((c) => c.header);
    return { row, kind: changes.length ? "update" : "same", opp, match, changes, problems };
  });
}
// Apply a reviewed plan to the library. Imported cells replace the entry's values; columns the
// file didn't have are left as they were.
function applyImport(existing, plan) {
  const list = (existing || []).slice();
  plan.forEach((p) => {
    if (p.kind === "new") { const { id, ...rest } = p.opp; list.push({ ...blankOpp(), ...rest, ...(id ? { id } : {}) }); }
    else if (p.kind === "update") { const i = list.findIndex((o) => o.id === p.match.id); if (i >= 0) { const { id, ...rest } = p.opp; list[i] = { ...list[i], ...rest }; } }
  });
  return list;
}
// A library entry as a row of plain cells, in OPP_COLUMNS order (dates as real dates for Excel).
function oppToRow(o) {
  return OPP_COLUMNS.map((c) => {
    const v = o[c.key];
    if (c.type === "date") { const iso = toISODate(v); if (!iso) return ""; const [y, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d)); }
    if (c.type === "money") return Number(v) || 0;
    if (c.type === "fit") return Number(v) || "";
    if (c.type === "cycle") return (OPP_CYCLES.find((x) => x.value === v) || OPP_CYCLES[0]).label;
    return v == null ? "" : String(v);
  });
}

export { OPP_STATUSES, OPP_CYCLES, REPORT_KINDS, OPP_COLUMNS, newId, blankOpp, nextDeadline, nextLoi, daysUntil, amountText, oppToGrant, funderIndex, funderStats, grantPayments, grantReceived, rowsToOpps, planImport, applyImport, oppToRow };
