// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── CSV membership import (flags duplicates, never auto-merges) ──
// ── real CSV parser: handles quoted fields, commas, and escaped quotes ──
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') { field += '"'; i++; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else {
      if (ch === '"') inQuotes = true;
      else if (ch === ",") { row.push(field); field = ""; }
      else if (ch === "\r") { /* skip */ }
      else if (ch === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
      else field += ch;
    }
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}
// A chosen CSV file's text (a File or Blob). Excel's ordinary "CSV (Comma delimited)" isn't UTF-8 but the
// Windows alphabet, and reading it as UTF-8 turned every accented letter into "\uFFFD" ("Jos\uFFFD") without a
// word. A file that isn't valid UTF-8 is read as Windows text; Excel's "Unicode text" by its mark.
async function readCSVText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
// guess which Hestia field a CSV header maps to
function guessField(header) {
  const h = header.toLowerCase().replace(/[^a-z0-9]/g, "");
  const map = {
    first: ["first", "firstname", "fname", "given"],
    last: ["last", "lastname", "lname", "surname", "family"],
    org: ["org", "organization", "organisation", "company", "business"],
    email: ["email", "emailaddress", "mail"],
    altEmail: ["altemail", "alternateemail", "email2", "secondaryemail", "otheremail"],
    cell: ["cell", "cellphone", "mobile", "mobilephone"],
    work: ["work", "workphone", "office", "officephone"],
    landline: ["landline", "home", "homephone", "phone", "telephone"],
    addr1: ["address", "address1", "addressline1", "street", "addr1"],
    addr2: ["address2", "addressline2", "addr2", "apt", "unit", "suite"],
    city: ["city", "town"],
    state: ["state", "province", "region"],
    zip: ["zip", "zipcode", "postal", "postalcode", "postcode"],
    type: ["type", "contacttype", "kind"],
    tags: ["tags", "tag", "lists", "list", "groups", "labels"],
    status: ["status", "memberstatus", "membershipstatus"],
    commPref: ["commpref", "contactpreference", "communicationpreference", "contactby", "preferredcontact"],
    emailOptOut: ["emailoptout", "optout", "donotmailmerge", "donotemail", "nomailmerge"],
    addressBad: ["addressbad", "badaddress", "undeliverable", "addressinvalid", "returnedmail"],
    duesOverride: ["duesoverride", "customdues", "duesrate", "customrate", "duesamount"],
    plannedStatus: ["plannedstatus", "plannedgift", "plannedgiving", "bequest", "legacy"],
    legacySociety: ["legacysociety", "legacymember"],
    deceased: ["deceased", "isdeceased", "passedaway", "dead"],
    prefix: ["prefix", "title", "salutation", "courtesytitle"],
    preferred: ["preferred", "preferredname", "nickname", "goesby", "knownas"],
    suffix: ["suffix", "namesuffix"],
    notes: ["notes", "note", "comments", "comment", "memo"],
    level: ["level", "membership", "membershiplevel", "tier"],
    joined: ["joined", "membersince", "since", "joindate", "startdate"],
    renews: ["renews", "renewal", "renewaldate", "expires", "expiry"],
  };
  for (const [field, aliases] of Object.entries(map)) {
    if (aliases.includes(h)) return field;
  }
  return "ignore";
}

// ── exports ──
export { parseCSV, guessField, readCSVText };
