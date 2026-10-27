// Mailing history: what Hestia printed (or opened as email) for whom, recorded only when a
// person confirms "Mark as sent" after the batch came out right. Nothing is logged on its own.
//
// An entry: { id, date: "YYYY-MM-DD", name, kind, template, templateId, stage, appealId, giftId, ids: [contactIds] }
//   kind: "letter" | "labels" | "envelopes" | "postcards" | "email" | "ack" | "tribute" | "renewal"
//   stage: for renewal-run notices, the stage id ("n1", "n2", "n3", "lapsed")

const MAIL_KINDS = { letter: "Letter", labels: "Labels", envelopes: "Envelopes", postcards: "Postcard", email: "Email", ack: "Thank-you letter", tribute: "Tribute notice", renewal: "Renewal notice", cards: "Membership card" };

const mailId = () => "ml" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// a complete entry from a print job's mailing details (ids de-duplicated, blanks dropped)
function mailEntry(m, date) {
  const ids = Array.from(new Set((m && m.ids || []).filter(Boolean)));
  const e = { id: mailId(), date: date || "", name: String((m && m.name) || "").trim() || MAIL_KINDS[(m && m.kind)] || "Mailing", kind: (m && m.kind) || "letter", ids };
  ["template", "templateId", "stage", "appealId", "giftId"].forEach((k) => { if (m && m[k] !== undefined && m[k] !== null && m[k] !== "") e[k] = m[k]; });
  return e;
}

// every logged mailing that reached this contact, newest first
const mailingsFor = (contactId, log) => (Array.isArray(log) ? log : []).filter((e) => e && (e.ids || []).includes(contactId)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

// the most recent logged mailing for a contact that matches a test, or null
function lastMailing(contactId, log, test) {
  const list = mailingsFor(contactId, log).filter((e) => !test || test(e));
  return list[0] || null;
}

export { MAIL_KINDS, mailEntry, mailingsFor, lastMailing };
