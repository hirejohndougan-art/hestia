import { LEVELS, ORG_NAME } from "./runtime.js";
import { displayName, formalName, greetName, householdName, householdSalutation, spouseOf } from "./contacts.js";
import { duesForContact } from "./dues.js";
import { fmtDate, money, escHtml } from "./format.js";
import { hasDuesOverride } from "./giving.js";
import { stripFieldSpans, LETTER_BODY_CSS, LETTER_PAGE_CSS, LH_CSS, extractFloatingImgs, floatingImgsHTML, letterBodyHTML, migrateFloatingImgs } from "./print.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── letter templates: the fields a user can drop into a custom letter ──
// Each maps a {placeholder} to a function that reads the value off a contact.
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
  { key: "dues", label: "Dues for level", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return (l || hasDuesOverride(c)) && c.level ? money(duesForContact(c, L)) : ""; } },
  { key: "amount_due", label: "Amount due", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return (l && !c.deceased && (c.status === "due" || c.status === "lapsed")) ? money(duesForContact(c, L)) : money(0); } },
  { key: "term", label: "Membership term", get: (c, o) => { const L = (o && o.levels) || LEVELS; const l = L.find((x) => x.name === c.level); return l ? l.term : ""; } },
  { key: "today", label: "Today's date", get: () => new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) },
  { key: "org_name", label: "Organization name", get: (c, o) => (o && o.orgInfo && o.orgInfo.name) || ORG_NAME || "" },
];
function mergeLetter(body, contact, opts) {
  if (!body) return "";
  return stripFieldSpans(body).replace(/\{([a-z_]+)\}/g, (whole, key) => {
    const f = LETTER_FIELDS.find((x) => x.key === key);
    return f ? escHtml(f.get(contact || {}, opts || {})) : whole;
  });
}
function letterDocHTML(rawBody, contact, mergeOpts, lh) {
  const { html, imgs } = extractFloatingImgs(rawBody);
  const merged = mergeLetter(html, contact, mergeOpts);
  return `<div class="label-sheet"><style>${LETTER_PAGE_CSS}${LH_CSS}${LETTER_BODY_CSS}</style><div class="letter-page">${lh || ""}${letterBodyHTML(merged)}${floatingImgsHTML(migrateFloatingImgs(imgs))}</div></div>`;
}

// ── exports ──
export { LETTER_FIELDS, mergeLetter, letterDocHTML };
