// Mailing groups shared by Letters, Labels, Envelopes, Postcards and Batch Email.
//
// Each screen has its own fixed groups (Members with dues due, Active members, …). These helpers
// add the user's own contact lists ("tags", Settings → Contact lists) so a list built anywhere —
// for example "Add to list" on the Donor retention report — can be mailed from every screen.
// Groups are { id, label, filter(contact) }.

const LIST_PREFIX = "list:";

// one group per contact list, in A–Z order; empty lists are kept (the count shows 0)
function listGroups(tags) {
  const seen = new Set();
  return (Array.isArray(tags) ? tags : [])
    .map((t) => String(t || "").trim())
    .filter((t) => t && !seen.has(t.toLowerCase()) && seen.add(t.toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }))
    .map((t) => ({ id: LIST_PREFIX + t, label: `List: ${t}`, list: t, filter: (c) => !!c && (c.tags || []).includes(t) }));
}

const isListGroup = (id) => String(id || "").startsWith(LIST_PREFIX);

// "No solicitations": the contact still gets newsletters, receipts and thank-yous, but not
// appeals or renewal requests. A mailing that asks for money leaves them out.
const solicitOk = (on) => (c) => !on || !(c && c.noSolicit);
// Letters guesses from the template name whether it asks for money; the user can change it.
const looksLikeAsk = (t) => !!t && (t.solicit === true || (t.solicit !== false && /renew|appeal|dues|invoice|lapse|reminder|pledge|campaign/i.test(t.name || "") && !/thank|receipt|statement|welcome/i.test(t.name || "")));

export { listGroups, isListGroup, LIST_PREFIX, solicitOk, looksLikeAsk };
