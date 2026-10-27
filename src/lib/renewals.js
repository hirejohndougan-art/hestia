// Renewal run: a series of renewal notices, each stage sent once per renewal cycle.
//
// Practice (AAM forum / Membership Consultants): about three mailed notices from ~60 days before
// the renewal date to ~60 days after, then lapsed appeals for a few years. A stage lists the
// members whose renewal date falls in its window and who have not yet been sent that stage's
// notice for this renewal cycle (from the mailing history, lib/maillog.js). Someone who renews
// moves their renewal date forward and drops out of every window on their own.
// Nothing here changes a status or sends anything: it only chooses recipients.
import { dayStart, todayISO } from "./format.js";

const DEFAULT_STAGES = [
  { id: "n1", label: "First notice", from: -60, to: -1 },
  { id: "n2", label: "Second notice", from: 0, to: 29 },
  { id: "n3", label: "Final notice", from: 30, to: 60 },
  { id: "lapsed", label: "Lapsed appeal", from: 61, to: 1095, repeatDays: 90 },
];

// the stages with any saved changes (window, template, on/off) from orgInfo.renewalStages
function renewalStages(orgInfo) {
  const saved = (orgInfo && Array.isArray(orgInfo.renewalStages)) ? orgInfo.renewalStages : [];
  return DEFAULT_STAGES.map((d) => {
    const s = saved.find((x) => x && x.id === d.id) || {};
    const num = (v, fb) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? fb : Math.round(Number(v)));
    return { ...d, label: s.label || d.label, from: num(s.from, d.from), to: num(s.to, d.to), templateId: s.templateId || "", enabled: s.enabled !== false, ...(d.repeatDays ? { repeatDays: num(s.repeatDays, d.repeatDays) } : {}) };
  });
}

const DAY = 864e5;
// whole days from the renewal date to today (negative = renewal date still ahead); null if no date
function daysPast(renews, today) {
  const r = dayStart(renews); const t = dayStart(today || todayISO());
  if (!r || !t) return null;
  return Math.round((t - r) / DAY);
}
const isoPlus = (iso, days) => { const d = dayStart(iso); if (!d) return ""; d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

// who a renewal notice can go to at all: the member who pays (not a covered family member),
// not lifetime, not deceased, not "No contact", not "No solicitations", with a renewal date
function renewable(c) {
  if (!c || !c.level || c.familyOf || c.deceased) return false;
  if (c.status === "lifetime" || /^life$/i.test(String(c.level))) return false;
  if (c.commPref === "No contact" || c.noSolicit) return false;
  return !!dayStart(c.renews);
}

// the renewal notices of one stage a member has already been sent: this renewal cycle for the
// notices before/around expiry; within the last repeatDays for a repeating stage (lapsed appeals)
function sentForStage(c, stage, mailLog, stages, today) {
  const log = (Array.isArray(mailLog) ? mailLog : []).filter((e) => e && e.kind === "renewal" && e.stage === stage.id && (e.ids || []).includes(c.id));
  if (stage.repeatDays) { const since = isoPlus(today || todayISO(), -stage.repeatDays); return log.filter((e) => String(e.date || "") > since); }
  const first = Math.min(...(stages || [stage]).map((s) => s.from));
  const cycleStart = isoPlus(c.renews, Math.min(first, stage.from) - 1);
  return log.filter((e) => String(e.date || "") >= cycleStart);
}

// the members due a stage's notice today: [{ c, d (days past renewal), last (last notice of any stage) }]
function stageMembers(stage, contacts, mailLog, stages, today) {
  const t = today || todayISO();
  return (contacts || []).filter(renewable).map((c) => ({ c, d: daysPast(c.renews, t) }))
    .filter(({ c, d }) => d !== null && d >= stage.from && d <= stage.to && sentForStage(c, stage, mailLog, stages, t).length === 0)
    .map((x) => ({ ...x, last: lastRenewalNotice(x.c, mailLog) }));
}
function lastRenewalNotice(c, mailLog) {
  const l = (Array.isArray(mailLog) ? mailLog : []).filter((e) => e && e.kind === "renewal" && (e.ids || []).includes(c.id)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return l[0] || null;
}

// a sensible template for a stage, by name, when none has been picked
function guessStageTemplate(stage, templates) {
  const ts = (templates || []).filter((t) => t && t.kind !== "email");
  const by = (re) => ts.find((t) => re.test(t.name || "") && !/thank/i.test(t.name || ""));
  if (stage.id === "lapsed") return by(/laps|miss|come back|rejoin/i) || by(/renew/i) || null;
  if (stage.id === "n3") return by(/final|last/i) || by(/renew/i) || null;
  if (stage.id === "n2") return by(/second|reminder/i) || by(/renew/i) || null;
  return by(/renew/i) || null;
}

export { DEFAULT_STAGES, renewalStages, daysPast, renewable, sentForStage, stageMembers, lastRenewalNotice, guessStageTemplate };
