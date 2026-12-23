import { toISODate, todayISO, money } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Sequential, human-readable receipt numbers (2026-0001). Scoped per calendar
// year and derived from the highest existing number in that year, so it
// survives restores. `bin` is Recently deleted: a deleted gift keeps its number there, so
// the next donor isn't given a number that is already on someone else's receipt.
const inBin = (bin, kind) => (Array.isArray(bin) ? bin : []).filter((e) => e && e.kind === kind && e.record).map((e) => e.record);
function nextReceiptNo(isoDate, list, bin, kind = "donation") {
  const yr = (toISODate(isoDate) || todayISO()).slice(0, 4);
  const highest = (hi, d) => {
    const m = /^[A-Z]*-?(\d{4})-(\d{4,})$/.exec(d.receiptNo || "");
    return m && m[1] === yr ? Math.max(hi, Number(m[2])) : hi;
  };
  const max = inBin(bin, kind).reduce(highest, (list || []).reduce(highest, 0));
  return `${yr}-${String(max + 1).padStart(4, "0")}`;
}
// Dues payments get their own receipt series, "M-2026-0001" (0.9.115), so a member's
// thank-you letter can cite one without taking numbers from the donation series.
// New cash dues payments also start unthanked (ack: false); payments recorded before
// this version have no ack field and are never listed as waiting.
const nextDuesReceiptNo = (isoDate, payments, bin) => "M-" + nextReceiptNo(isoDate, (payments || []).filter((p) => /^M-/.test(p.receiptNo || "")), bin, "payment");
// Donated goods or services recorded as a payment. Renewals marked "In-kind" before 2026-12 have the type but not the flag.
const isNoncashPay = (p) => !!p && (!!p.noncash || p.type === "In-kind");
// dues received as money (refunds are negative and included, so totals come out net)
const isCashDues = (p) => !!p && p.src === "dues" && !isNoncashPay(p);
// A refund is a dues payment with a negative amount: it gets no receipt number and no thank-you.
const isDuesPayment = (p) => isCashDues(p) && !p.refund && !(Number(p.amt) < 0);
const withDuesReceipt = (p, payments, bin) => !isDuesPayment(p) || p.receiptNo ? p : { ...p, receiptNo: nextDuesReceiptNo(p.date, payments, bin), ack: p.ack === undefined ? false : p.ack };
const duesAwaitingThanks = (payments) => {
  const refunded = new Set((payments || []).filter((p) => p && p.refund && p.src === "dues" && p.saleId).map((p) => p.saleId + "|" + (p.forContact || p.contact || "")));
  return (payments || []).filter((p) => isDuesPayment(p) && p.ack === false && !(p.saleId && refunded.has(p.saleId + "|" + (p.forContact || p.contact || ""))));
};
// Stamp a receipt number on a donation being added, unless it already has one.
const withReceipt = (d, list, bin) => d.receiptNo ? d : { ...d, receiptNo: nextReceiptNo(d.date, list, bin) };
// One-time, idempotent backfill: gifts recorded before receipt numbering
// existed have none. Number them in chronological order within each year so
// the sequence reads sensibly (oldest gift of the year is -0001), and so a
// donor's older acknowledgment letters and year-end statements can cite a
// number. Records that already have one are never renumbered. Safe to run on
// every load; it changes nothing once everything is numbered.
function backfillReceiptNumbers(donations) {
  if (!Array.isArray(donations) || !donations.some((d) => !d.receiptNo)) return donations;
  const numbered = donations.filter((d) => d.receiptNo);
  const missing = donations.filter((d) => !d.receiptNo).slice().sort((a, b) => (toISODate(a.date) || a.date || "").localeCompare(toISODate(b.date) || b.date || ""));
  const work = numbered.slice();
  const assigned = new Map();
  missing.forEach((d) => { const r = nextReceiptNo(d.date, work); const nd = { ...d, receiptNo: r }; work.push(nd); assigned.set(d.id, r); });
  return donations.map((d) => assigned.has(d.id) ? { ...d, receiptNo: assigned.get(d.id) } : d);
}
const seedGivingTiers = [
  { name: "Friend", min: 1 },
  { name: "Supporter", min: 100 },
  { name: "Sustainer", min: 250 },
  { name: "Benefactor", min: 500 },
  { name: "Founder's Circle", min: 1000 },
];
// Highest tier whose minimum the total meets. Returns null below the lowest.
function tierFor(total, tiers) {
  const t = (tiers && tiers.length ? tiers : seedGivingTiers).slice().sort((a, b) => (Number(b.min) || 0) - (Number(a.min) || 0));
  return t.find((x) => (Number(total) || 0) >= (Number(x.min) || 0)) || null;
}
const seedLevels = [{ name: "Individual", dues: 35, term: "1 year" }, { name: "Family", dues: 60, term: "1 year" }, { name: "Patron", dues: 150, term: "1 year" }, { name: "Life", dues: 1000, term: "lifetime" }, { name: "Student", dues: 15, term: "1 year" }];
const INV_CATS = ["Equipment", "Supplies", "Furniture", "Technology", "Display", "Other"];
// tender TYPE (how money came in) — tracked separately from processor
const TENDER_TYPES = [
  { id: "cash", label: "Cash", builtin: true },
  { id: "credit", label: "Credit card", builtin: false },
  { id: "check", label: "Check", builtin: false },
];
// US cash denominations for counting a drawer (value in dollars)
const DENOMS = [
  { id: "100", label: "$100", v: 100 }, { id: "50", label: "$50", v: 50 }, { id: "20", label: "$20", v: 20 },
  { id: "10", label: "$10", v: 10 }, { id: "5", label: "$5", v: 5 }, { id: "1", label: "$1", v: 1 },
  { id: "q", label: "25¢", v: 0.25 }, { id: "d", label: "10¢", v: 0.1 }, { id: "n", label: "5¢", v: 0.05 }, { id: "p", label: "1¢", v: 0.01 },
];
// Level shown with its price, e.g. "Family — $60.00 / year".
const levelLabel = (l) => `${l.name} — ${money(l.dues)}${l.term === "lifetime" ? " (lifetime)" : l.term === "1 year" ? " / year" : l.term ? " / " + l.term : ""}`;
// Per-contact standing dues rate. Blank = use the level price.
const hasDuesOverride = (c) => !!c && c.duesOverride !== undefined && c.duesOverride !== null && String(c.duesOverride).trim() !== "" && !isNaN(Number(c.duesOverride));
// ── record a one-time donation (not membership dues) ──
// ════ GIVING PAGE ════
const DONATION_FUNDS = ["General", "Building", "Acquisitions", "Education", "Endowment", "Memorial", "Other"];
// Funds can be edited (Giving page → Funds), each with an optional accounting code for the
// treasurer's export; until then the built-in list is used. orgInfo.funds = [{ name, code }]
const fundNames = (orgInfo) => { const f = orgInfo && Array.isArray(orgInfo.funds) && orgInfo.funds.length ? orgInfo.funds.map((x) => x && x.name).filter(Boolean) : DONATION_FUNDS; return f; };
const fundCode = (name, orgInfo) => { const f = orgInfo && Array.isArray(orgInfo.funds) ? orgInfo.funds.find((x) => x && x.name === name) : null; return (f && f.code) || ""; };
const DONATION_METHODS = ["Cash", "Check", "Credit card", "Online", "Stock", "In-kind", "Other"];
// ── In-kind (non-cash) gift receipt ──
// Follows the usual IRS written-acknowledgment shape for donated property:
// the society DESCRIBES what it received; the value is the donor's own
// estimate (shown only if they gave one, and labeled as theirs). The society
// does not appraise. Not tax advice — the wording is a starting point.
const isInkind = (d) => !!d && (d.inkind || d.method === "In-kind");
// ── One income list for every money report ──
// Payments (dues, shop sales, event tickets, grants) and gifts from the Giving
// page live in two collections; before 0.9.89 the Treasurer's report read only
// payments and so left out every Giving-page gift. Rules:
//  - gifts rung up at the register (method "Register") are inside the shop-sale payment — skipped here
//  - the donation record that mirrors an in-kind dues payment is skipped (the payment already counts it)
//  - noncash = donated goods/services, never counted as cash
function incomeRows(payments, donations) {
  const rows = [];
  (payments || []).forEach((p) => {
    const what = p.what || "";
    const cat = p.src === "dues" ? "dues" : (p.src === "event" || /^Event:/.test(what)) ? "event" : (p.src === "grant" || /^Grant:/.test(what)) ? "grant"
      : (p.src === "sale" || p.who === "Walk-in" || /^Shop sale|^Refund/.test(what)) ? "sale" : p.src === "donation" ? "donation" : "other";
    rows.push({ kind: "payment", id: p.id, date: toISODate(p.date) || p.date || "", cat, who: p.who || "", desc: what, method: p.type || "", ref: p.checkNumber || p.ref || "", amount: Number(p.amt) || 0, noncash: isNoncashPay(p), fund: "", contactId: p.contact || "" });
  });
  (donations || []).forEach((d) => {
    if (d.method === "Register") return;
    if (d.duesInkind || (d.fund === "In-kind" && isInkind(d))) return; // (older in-kind dues used the fund; a money gift to a fund of that name is income)
    rows.push({ kind: "donation", id: d.id, date: toISODate(d.date) || d.date || "", cat: "donation", who: d.anonymous ? "Anonymous" : (d.contact || ""), desc: `Donation${d.fund ? " — " + d.fund : ""}${d.receiptNo ? " (#" + d.receiptNo + ")" : ""}${isInkind(d) && d.desc ? ": " + d.desc : ""}`, method: d.method || "", ref: d.checkNumber || d.note || d.ref || "", amount: Number(d.amount) || 0, noncash: isInkind(d), fund: d.fund || "General", appealId: d.appealId || "", contactId: d.contactId || "" });
  });
  return rows.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}
const INCOME_CATS = [["dues", "Membership dues"], ["donation", "Donations"], ["event", "Event tickets"], ["sale", "Shop sales"], ["grant", "Grants"], ["other", "Other"]];
const INKIND_CONDITIONS = ["", "New", "Like new", "Good", "Fair", "Poor", "Mixed / varies"];
const isCashOrCheck = (m) => /^(cash|check)/i.test(m || "");
// ── Planned giving / legacy society ──
const PLANNED_STATUSES = ["Interested", "Intends to give", "Confirmed (documented)", "Realized"];
const PLANNED_TYPES = ["Bequest (will)", "Beneficiary designation", "Charitable trust", "Gift annuity", "Life insurance", "Other"];
// ── Visitor log ──
const visitorTotal = (v) => (Number(v.adults) || 0) + (Number(v.children) || 0) + (Number(v.seniors) || 0) + (Number(v.groupSize) || 0);

// ── exports ──
export { isNoncashPay, isCashDues, fundNames, fundCode, nextReceiptNo, withReceipt, nextDuesReceiptNo, isDuesPayment, withDuesReceipt, duesAwaitingThanks, backfillReceiptNumbers, seedGivingTiers, tierFor, seedLevels, levelLabel, hasDuesOverride, DONATION_FUNDS, DONATION_METHODS, isInkind, incomeRows, INCOME_CATS, INKIND_CONDITIONS, TENDER_TYPES, DENOMS, isCashOrCheck, PLANNED_STATUSES, PLANNED_TYPES, INV_CATS, visitorTotal };
