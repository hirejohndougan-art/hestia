import { LEVELS, ORG_NAME, ORG_INFO } from "./runtime.js";
import { displayName, formalName, greetName, householdName, householdSalutation, spouseOf, donationBelongsTo } from "./contacts.js";
import { pledgesOf, isOpen, pledgeStatus } from "./pledges.js";
import { duesForContact } from "./dues.js";
import { fmtDate, fmtAnyDate, money, escHtml } from "./format.js";
import { hasDuesOverride } from "./giving.js";
import { stripFieldSpans, LETTER_BODY_CSS, LETTER_PAGE_CSS, LH_CSS, extractFloatingImgs, floatingImgsHTML, letterBodyHTML, migrateFloatingImgs } from "./print.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── letter templates: the fields a user can drop into a custom letter ──
// Each maps a {placeholder} to a function that reads the value off a contact.
const levelsOf = (o) => (o && o.levels) || LEVELS;
const levelOf = (c, o) => (c && c.level ? levelsOf(o).find((x) => x.name === c.level) : null) || null;
// The IRS sentence for a member's dues (Pub. 1771): dues of $75 or less with routine privileges,
// or a level with no benefits value, are fully deductible; otherwise say what the benefits are
// worth and how much is deductible.
function duesTaxStatement(c, o) {
  const l = levelOf(c, o); if (!l) return "";
  const dues = duesForContact(c, levelsOf(o)); const v = Number(l.benefitValue) || 0;
  if (!(v > 0) || dues <= 75) return "No goods or services were provided in exchange for your membership dues other than membership privileges of insubstantial value, so the full amount is deductible as a charitable contribution to the extent allowed by law.";
  const ded = Math.max(0, dues - v);
  return ded > 0
    ? `The benefits of your ${l.name} membership have an estimated value of ${money(v)}. The amount of your dues that is deductible for federal income tax purposes is limited to the excess of your dues (${money(dues)}) over that value: ${money(ded)}.`
    : `The benefits of your ${l.name} membership have an estimated value of ${money(v)}, which equals or exceeds your dues, so no part of your dues is deductible as a charitable contribution.`;
}
// The IRS sentence for a gift (Pub. 1771): "no goods or services" only when nothing was received;
// otherwise what was received, its value, and the deductible part. Plain text (callers escape).
function giftTaxSentence(g) {
  const quid = String((g && g.quidDesc) || "").trim(); const v = Number(g && g.quidValue) || 0; const amt = Number(g && g.amount) || 0;
  if (!quid && !(v > 0)) return "No goods or services were provided in exchange for this contribution.";
  return `In exchange for this contribution you received ${quid || "goods or services"}${v > 0 ? `, with an estimated value of ${money(v)}` : ""}. The amount of your contribution that is deductible for federal income tax purposes is limited to the excess of your contribution over the value of the goods or services provided${v > 0 ? ` (${money(Math.max(0, amt - v))})` : ""}.`;
}
const giftOf = (o) => (o && o.gift) || null;
function openPledge(c, o) { const p = pledgesOf(c).find(isOpen); return p ? { p, s: pledgeStatus(p, c, (o && o.donations) || [], donationBelongsTo) } : null; }
const LETTER_FIELDS = [
  { key: "first_name", label: "First name", get: (c) => greetName(c) },
  { key: "legal_first_name", label: "First name (legal)", get: (c) => c.first || "" },
  { key: "formal_name", label: "Formal name (Dr. Hayes)", get: (c) => formalName(c) },
  { key: "spouse_name", label: "Spouse / partner", get: (c, o) => { const sp = spouseOf(c, (o && o.contacts) || []); return sp ? displayName(sp) : ""; } },
  { key: "household_name", label: "Household (John and Jane Smith)", get: (c, o) => householdName(c, (o && o.contacts) || []) },
  { key: "household_salutation", label: "Household formal (Mr. and Mrs. Smith)", get: (c, o) => householdSalutation(c, (o && o.contacts) || []) },
  { key: "last_name", label: "Last name", get: (c) => c.last || "" },
  { key: "full_name", label: "Full name", get: (c) => displayName(c) },
  { key: "organization", label: "Organization", get: (c) => c.org || "" },
  { key: "email", label: "Email", get: (c) => c.email || "" },
  { key: "phone", label: "Phone", get: (c) => c.cell || c.work || c.landline || "" },
  { key: "address", label: "Street address", get: (c) => [c.addr1, c.addr2].filter(Boolean).join(", ") },
  { key: "city", label: "City", get: (c) => c.city || "" },
  { key: "state", label: "State", get: (c) => c.state || "" },
  { key: "zip", label: "ZIP", get: (c) => c.zip || "" },
  { key: "full_address", label: "Full mailing address", get: (c) => `${[c.addr1, c.addr2].filter(Boolean).join(", ")}${c.addr1 ? "\n" : ""}${[c.city, c.state].filter(Boolean).join(", ")} ${c.zip || ""}`.trim() },
  { key: "level", label: "Membership level", get: (c) => c.level || "" },
  { key: "status", label: "Membership status", get: (c) => c.status || "" },
  { key: "renews", label: "Renewal date", get: (c) => fmtDate(c.renews) },
  { key: "joined", label: "Member since", get: (c) => fmtDate(c.joined) },
  { key: "member_no", label: "Member number", get: (c) => String(c.memberNo || "").trim() }, // 0.9.116 (75)
  { key: "renew_url", label: "Join / renew online page", get: (c, o) => { const oi = (o && o.orgInfo) || ORG_INFO || {}; return String(oi.renewUrl || oi.website || "").trim(); } },
  { key: "dues", label: "Dues for level", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return (l || hasDuesOverride(c)) && c.level ? money(duesForContact(c, L)) : ""; } },
  { key: "amount_due", label: "Amount due", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return (l && !c.deceased && (c.status === "due" || c.status === "lapsed")) ? money(duesForContact(c, L)) : money(0); } },
  { key: "benefits_value", label: "Benefits value for level", get: (c, o) => { const l = levelOf(c, o); return l && Number(l.benefitValue) > 0 ? money(Number(l.benefitValue)) : ""; } },
  { key: "deductible_amount", label: "Deductible part of dues", get: (c, o) => { const l = levelOf(c, o); if (!l || !c.level) return ""; return money(Math.max(0, duesForContact(c, levelsOf(o)) - (Number(l.benefitValue) || 0))); } },
  { key: "dues_tax_statement", label: "Dues tax statement (IRS wording)", get: (c, o) => duesTaxStatement(c, o) },
  { key: "term", label: "Membership term", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return l ? l.term : ""; } },
  // gift fields: filled in when a thank-you letter is printed for one gift ("Send ack"); blank otherwise
  { key: "gift_amount", label: "Gift amount (thank-you letters)", get: (c, o) => { const g = giftOf(o); return g ? money(Number(g.amount) || 0) : ""; } },
  { key: "gift_fund", label: "Gift fund (thank-you letters)", get: (c, o) => { const g = giftOf(o); return g ? (g.fund || "General") : ""; } },
  { key: "gift_date", label: "Gift date (thank-you letters)", get: (c, o) => { const g = giftOf(o); return g ? fmtAnyDate(g.date) : ""; } },
  { key: "receipt_no", label: "Receipt number (thank-you letters)", get: (c, o) => { const g = giftOf(o); return g && g.receiptNo ? String(g.receiptNo) : ""; } },
  { key: "gift_tax_statement", label: "Gift tax statement (thank-you letters)", get: (c, o) => { const g = giftOf(o); return g ? giftTaxSentence(g) : ""; } },
  // pledge fields: the contact's first open pledge (Pledges panel on the contact)
  { key: "pledge_amount", label: "Pledge payment amount", get: (c, o) => { const x = openPledge(c, o); return x ? money(Number(x.p.amount) || 0) : ""; } },
  { key: "pledge_balance", label: "Pledge balance", get: (c, o) => { const x = openPledge(c, o); return x && x.s.balance !== null ? money(x.s.balance) : ""; } },
  { key: "pledge_next_due", label: "Pledge next payment date", get: (c, o) => { const x = openPledge(c, o); return x && x.s.nextDue ? fmtAnyDate(x.s.nextDue) : ""; } },
  { key: "today", label: "Today's date", get: () => new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) },
  { key: "org_name", label: "Organization name", get: (c, o) => (o && o.orgInfo && o.orgInfo.name) || ORG_NAME || "" },
];
// custom contact fields (Settings → Custom Fields) as {custom_<label>} merge fields
const customKey = (label) => "custom_" + String(label || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
function customFieldValue(contact, f) {
  const v = ((contact && contact.customData) || {})[f.id];
  if (v === undefined || v === null || v === "") return "";
  return f.type === "date" ? fmtAnyDate(v) : String(v);
}
function mergeLetter(body, contact, opts) {
  if (!body) return "";
  // A value with more than one line ({full_address}) needs real line breaks in a template saved from
  // the letter editor (HTML), where a plain newline prints as a space: "1 Main St Dickinson, TX".
  const isHtml = /<[a-z][\s\S]*>/i.test(body);
  const val = (v) => { const t = escHtml(v); return isHtml ? t.replace(/\r?\n/g, "<br>") : t; };
  return stripFieldSpans(body).replace(/\{([a-z0-9_]+)\}/g, (whole, key) => {
    if (key.startsWith("custom_")) { const cf = ((opts && opts.customFields) || []).find((x) => customKey(x.label) === key); return cf ? val(customFieldValue(contact || {}, cf)) : whole; }
    const f = LETTER_FIELDS.find((x) => x.key === key);
    return f ? val(f.get(contact || {}, opts || {})) : whole;
  });
}
function letterDocHTML(rawBody, contact, mergeOpts, lh) {
  const { html, imgs } = extractFloatingImgs(rawBody);
  const merged = mergeLetter(html, contact, mergeOpts);
  return `<div class="label-sheet"><style>${LETTER_PAGE_CSS}${LH_CSS}${LETTER_BODY_CSS}</style><div class="letter-page">${lh || ""}${letterBodyHTML(merged)}${floatingImgsHTML(migrateFloatingImgs(imgs))}</div></div>`;
}

// ── exports ──
export { LETTER_FIELDS, mergeLetter, letterDocHTML, duesTaxStatement, giftTaxSentence, customKey, customFieldValue };
