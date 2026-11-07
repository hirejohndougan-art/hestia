// Connections (0.9.108): people and businesses worth knowing — an electrician, a plumber, a
// printer, someone at the county or another museum — kept with their contact details, notes and
// tags so you can find them when you need them.
//
// A connection is an ordinary contact with a `connection` object:
//   { trade, company, howKnown, website, lastUsed, rating }
// so it shares tags, notes, the Contacts page, letters and labels with everyone else. Taking
// someone out of Connections removes only that object; the contact stays.
import { fullName } from "./contacts.js";

const CONNECTION_KINDS = [
  "Electrician", "Plumber", "HVAC", "Roofer", "Carpenter", "General contractor", "Handyman", "Painter", "Locksmith",
  "Pest control", "Landscaper", "Cleaning", "IT / computers", "Printer", "Sign maker", "Photographer", "Videographer",
  "Graphic designer", "Web designer", "Attorney", "Accountant / CPA", "Insurance", "Banker", "Architect", "Engineer",
  "Conservator", "Appraiser", "Archivist", "Historian", "Genealogist", "Librarian", "Museum professional", "Teacher",
  "Reporter / media", "City staff", "County staff", "Elected official", "Chamber of commerce", "Nonprofit", "Church",
  "Caterer", "Event venue", "Musician / entertainment", "Rental equipment", "Moving / storage",
];

const blankConnection = () => ({ trade: "", company: "", howKnown: "", website: "", lastUsed: "", rating: 0 });
const isConnection = (c) => !!(c && c.connection && typeof c.connection === "object");

// the name to show: the person, or the business for an organization
function connectionName(c) {
  const n = fullName(c);
  return n || (c && (c.org || (c.connection && c.connection.company))) || "(unnamed)";
}
// "Ace Electric" for a person who works there; empty when it's the business itself
function connectionCompany(c) {
  if (!c) return "";
  if (c.type === "Organization") return "";
  return (c.connection && c.connection.company) || "";
}
function bestPhone(c) { return (c && (c.cell || c.work || c.landline)) || ""; }

// everything a search should look through
function connectionSearchText(c) {
  const k = (c && c.connection) || {};
  return [fullName(c), c.preferred, c.org, k.company, k.trade, k.howKnown, k.website, c.email, c.altEmail, c.cell, c.work, c.landline, c.city, c.notes, ...(c.tags || [])]
    .filter(Boolean).join(" ").toLowerCase();
}
// every word typed must appear somewhere ("plumber league city" finds a League City plumber)
function matchesQuery(c, q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = connectionSearchText(c);
  return words.every((w) => hay.includes(w));
}
// a contact must carry every chosen tag
const hasAllTags = (c, tags) => (tags || []).every((t) => (c.tags || []).includes(t));

// [trade, count] for the connections given, most common first
function tradeCounts(list) {
  const m = new Map();
  (list || []).forEach((c) => { const t = c.connection && String(c.connection.trade || "").trim(); if (t) m.set(t, (m.get(t) || 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export { CONNECTION_KINDS, blankConnection, isConnection, connectionName, connectionCompany, bestPhone, connectionSearchText, matchesQuery, hasAllTags, tradeCounts };
