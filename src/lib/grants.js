import { fmtDate, money, escHtml } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// ════ GRANTS (tracking + checklist + narrative drafting + reusable boilerplate) ════
// ── Grant framework defaults (customizable via grantConfig) ──
// stages carry a tone key so custom stages still get sensible colors
const DEFAULT_GRANT_CONFIG = {
  stages: [
    { name: "Researching", tone: "orange" },
    { name: "Drafting", tone: "orange" },
    { name: "Submitted", tone: "accent" },
    { name: "Awarded", tone: "green" },
    { name: "Declined", tone: "red" },
    { name: "Reporting", tone: "accent" },
    { name: "Closed", tone: "muted" },
  ],
  deadlines: [
    { key: "loi", label: "LOI due" },
    { key: "fullApp", label: "Full application due" },
    { key: "decision", label: "Decision date" },
    { key: "reportDue", label: "Report due" },
  ],
  narrative: [
    { key: "problem", label: "Problem statement & need", hint: "What community need does this address? Why does it matter now?" },
    { key: "project", label: "Project description", hint: "What exactly will you do with the funds? Activities, timeline, who it serves." },
    { key: "capacity", label: "Organizational capacity", hint: "Why is your society able to deliver this? History, staff/volunteers, track record." },
    { key: "evaluation", label: "Evaluation plan", hint: "How will you measure success? What outcomes and metrics will you report?" },
  ],
  checklist: [
    { section: "Eligibility", items: ["Confirm org meets funder eligibility", "Confirm project fits funder priorities", "Confirm geographic/service-area match", "Check application deadline and format"] },
    { section: "Problem & need", items: ["State the community need with evidence", "Cite local data or statistics", "Explain why now"] },
    { section: "Project", items: ["Define clear goals and objectives", "Lay out activities and timeline", "Identify who will be served and how many"] },
    { section: "Capacity", items: ["Describe organizational history", "List key staff/volunteers and roles", "Note relevant past successes"] },
    { section: "Budget", items: ["Build line-item budget", "Confirm budget matches narrative", "List other funding sources", "Describe sustainability beyond the grant"] },
    { section: "Evaluation", items: ["Define success metrics", "Describe how outcomes are measured", "Plan for reporting back to funder"] },
    { section: "Attachments", items: ["IRS 501(c)(3) determination letter", "Board list", "Most recent financial statement", "Annual budget", "Letters of support"] },
  ],
  funderTypes: ["Foundation", "Government", "Corporate", "Individual", "Other"],
  // which stages count as "won" / "lost" / "closed" for stats & income recording
  awardedStages: ["Awarded", "Reporting"],
  closedStages: ["Closed", "Declined"],
  // "waiting on the funder" — counted as Pending $
  pendingStages: ["Submitted"],
};
// Stages that count as Pending. Before 0.9.91 only a stage literally named "Submitted" counted,
// so a renamed or custom stage ("Under review", "Sent") showed $0 pending. Older saved templates
// have no pendingStages list: then any stage that sounds like it's with the funder counts.
function pendingStagesOf(s) {
  if (s && Array.isArray(s.pendingStages)) return s.pendingStages;
  const out = new Set([...((s && s.awardedStages) || []), ...((s && s.closedStages) || [])]);
  return ((s && s.stages) || []).map((x) => x.name).filter((n) => n && !out.has(n) && /submit|pending|review|consider|sent|await/i.test(n));
}
// resolve a stage's color tone from config (falls back gracefully)
const TONE_MAP = (T) => ({ orange: T.orange, green: T.green, red: T.red, accent: T.accent, muted: T.textMuted, purple: T.purple });
const stageTone = (T, cfg, name) => { const s = (cfg.stages || []).find((x) => x.name === name); return TONE_MAP(T)[s ? s.tone : "orange"] || T.orange; };
// legacy constant kept as a fallback for config-aware references
const GRANT_DEADLINES = DEFAULT_GRANT_CONFIG.deadlines;
// build a fresh checklist {section: [{label, done, custom}]} from a config
function blankGrantChecklistFrom(cfg) {
  const c = {};
  (cfg.checklist || []).forEach((s) => { c[s.section] = s.items.map((label) => ({ label, done: false, custom: false })); });
  return c;
}
// a blank grant built from config (deadlines/narrative keyed by config); snapshots the structure onto the grant
function blankGrantFrom(cfg) {
  const deadlines = {}; (cfg.deadlines || []).forEach((d) => { deadlines[d.key] = ""; });
  const narrative = {}; (cfg.narrative || []).forEach((n) => { narrative[n.key] = ""; });
  // each grant carries its own structure, seeded from the global template but independently editable
  const structure = JSON.parse(JSON.stringify({
    stages: cfg.stages, deadlines: cfg.deadlines, narrative: cfg.narrative,
    checklist: cfg.checklist, funderTypes: cfg.funderTypes,
    awardedStages: cfg.awardedStages, closedStages: cfg.closedStages, pendingStages: pendingStagesOf(cfg),
  }));
  return { id: "gr" + Date.now(), funder: "", program: "", funderType: (cfg.funderTypes || [])[0] || "Foundation", website: "", appLink: "", amount: 0, amountAwarded: 0, stage: (cfg.stages[0] || {}).name || "Researching", contact: "", deadlines, narrative, budget: { lineItems: [], otherFunding: "", sustainability: "" }, metrics: "", checklist: blankGrantChecklistFrom(cfg), notes: "", structure };
}
// resolve a grant's effective structure: its own snapshot, or the global config as fallback (legacy grants)
function grantStructure(g, cfg) { return (g && g.structure) ? g.structure : (cfg || DEFAULT_GRANT_CONFIG); }
// escape + fold ICS text per RFC 5545
function icsEscape(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n"); }
// build an .ics calendar file from a grant's filled deadlines (all-day events)
function grantToICS(g, deadlines) {
  const DL = deadlines || GRANT_DEADLINES;
  const dt = (d) => d.replace(/-/g, "");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
  let out = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hestia//Grants//EN", "CALSCALE:GREGORIAN"];
  DL.forEach((d) => {
    const val = g.deadlines && g.deadlines[d.key];
    if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return; // a malformed date used to crash the whole export
    const next = new Date(new Date(val).getTime() + 864e5).toISOString().slice(0, 10); // DTEND exclusive
    out.push("BEGIN:VEVENT", `UID:grant-${g.id}-${d.key}@hestia`, `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${dt(val)}`, `DTEND;VALUE=DATE:${dt(next)}`,
      `SUMMARY:${icsEscape(`${d.label} — ${g.funder}${g.program ? " (" + g.program + ")" : ""}`)}`,
      `DESCRIPTION:${icsEscape("Grant deadline tracked in Hestia.")}`, "END:VEVENT");
  });
  out.push("END:VCALENDAR");
  return out.join("\r\n");
}
// shared helpers for the new grant schema
function grantChecklistStats(g) {
  const cl = g.checklist || {}; const items = Object.values(cl).flat();
  return { done: items.filter((i) => i.done).length, total: items.length, pct: items.length ? Math.round((items.filter((i) => i.done).length / items.length) * 100) : 0 };
}
function grantBudgetTotal(g) { return (g.budget?.lineItems || []).reduce((a, l) => a + (Number(l.amount) || 0), 0); }
function grantBudgetSpent(g) { return (g.budget?.lineItems || []).reduce((a, l) => a + (Number(l.spent) || 0), 0); }
// single-grant printout
function grantPrintHTML(g, cfg) {
  // everything typed by a person is escaped (a funder like "Brown & Root" or a narrative with "<" printed wrong)
  const e = escHtml;
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const nar = (C.narrative || []).filter((n) => (g.narrative || {})[n.key]).map((n) => `<h2 style="margin-top:18px">${e(n.label)}</h2><p style="white-space:pre-line;font-size:14px;line-height:1.7">${e((g.narrative)[n.key])}</p>`).join("");
  const dls = (C.deadlines || []).filter((d) => (g.deadlines || {})[d.key]).map((d) => `<div class="row"><span class="k">${e(d.label)}</span><span>${fmtDate(g.deadlines[d.key])}</span></div>`).join("");
  const li = (g.budget?.lineItems || []);
  const budget = li.length ? `<h2 style="margin-top:18px">Budget</h2><table><thead><tr><th>Category</th><th>Description</th><th style="text-align:right">Amount</th></tr></thead><tbody>${li.map((l) => `<tr><td>${e(l.category || "")}</td><td>${e(l.desc || "")}</td><td style="text-align:right">${money(l.amount || 0)}</td></tr>`).join("")}</tbody></table><div class="row tot"><span>Total</span><span>${money(grantBudgetTotal(g))}</span></div>` : "";
  const cs = grantChecklistStats(g);
  return `<h1>${e(g.funder)}${g.program ? " — " + e(g.program) : ""}</h1><div class="sub">${e(g.stage)} · ${g.amount > 0 ? money(g.amount) + " requested" : "Amount TBD"}${g.amountAwarded > 0 ? " · " + money(g.amountAwarded) + " awarded" : ""}</div>
    ${g.funderType ? `<div class="row"><span class="k">Funder type</span><span>${e(g.funderType)}</span></div>` : ""}
    ${g.contact ? `<div class="row"><span class="k">Program officer</span><span>${e(g.contact)}</span></div>` : ""}
    ${dls}
    ${nar}
    ${budget}
    <div class="row tot"><span>Checklist</span><span>${cs.done} / ${cs.total} complete</span></div>
    ${g.notes ? `<h2 style="margin-top:18px">Notes</h2><p style="white-space:pre-line;font-size:14px;line-height:1.7">${e(g.notes)}</p>` : ""}`;
}

// ── exports ──
export { DEFAULT_GRANT_CONFIG, TONE_MAP, stageTone, GRANT_DEADLINES, blankGrantChecklistFrom, blankGrantFrom, grantStructure, icsEscape, grantToICS, grantChecklistStats, grantBudgetTotal, grantBudgetSpent, grantPrintHTML, pendingStagesOf };
