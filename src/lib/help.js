import { HELP, HOWTO } from "./helptext.js";
// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Sidebar is grouped into collapsible sections. Dashboard and
// Settings stand alone; everything else lives under a section heading.
// The menus (build list 54, after 0.9.116): grouped by the job being done. Both layouts use this list:
// the top menu shows labeled groups as dropdowns and single unlabeled items as direct buttons; the
// "utility" group becomes icons at the right of the top bar. In the sidebar every group stays open.
// An item with `prefix` is also highlighted on pages whose id starts with it (Reports → reports-*).
const NAV_GROUPS = [
  { id: "home", label: "Home", items: [
    { id: "dash", label: "Dashboard", icon: "🏛️" },
    { id: "calendar", label: "Calendar", icon: "🗓️" },
    { id: "tasks", label: "Tasks", icon: "☑️" },
  ] },
  { id: "people", label: "People", items: [
    { id: "contacts", label: "Contacts", icon: "🗂️" },
    { id: "lists", label: "Lists", icon: "📋" },
    { id: "volunteers", label: "Volunteers", icon: "🙋", badge: "volProspects" },
    { id: "committees", label: "Committees", icon: "🏛" },
    { id: "connections", label: "Connections", icon: "🤝" },
  ] },
  { id: "membershipnav", label: null, items: [{ id: "membership", label: "Membership", icon: "🎟️" }] },
  { id: "money", label: "Money in", items: [
    { id: "giving", label: "Giving", icon: "🎁" },
    { id: "events", label: "Events", icon: "📅" },
    { id: "grants", label: "Grants", icon: "📜" },
    { id: "pos", label: "Register", icon: "🧾" },
    { id: "catalog", label: "Shop Catalog", icon: "🏷️" },
  ] },
  { id: "mail", label: "Mail & print", landing: "mailing", items: [ // landing: the top menu goes straight there, and that page reaches the rest; hide: a kind of New mailing, not a menu entry of its own
    { id: "mailing", label: "New mailing", icon: "📮" },
    { id: "pastmailings", label: "Past mailings", icon: "📮" },
    { id: "letters", label: "Templates and letterheads", icon: "📝" },
    { id: "envelopes", label: "Envelopes", icon: "✉️", hide: true },
    { id: "mailings", label: "Labels", icon: "🏷️", hide: true },
    { id: "postcards", label: "Postcards", icon: "📬", hide: true },
    { id: "batchemail", label: "Batch email", icon: "📧", hide: true },
  ] },
  { id: "museum", label: "Museum", landing: "visitors", items: [
    { id: "visitors", label: "Visitors", icon: "🚪" },
    { id: "research", label: "Research requests", icon: "🔎" },
    { id: "objects", label: "Donated objects", icon: "🏺" },
  ] },
  { id: "reportsnav", label: null, items: [{ id: "reports", label: "Reports", icon: "\uD83D\uDCCA", prefix: "reports" }] },
  { id: "office", label: "Office", items: [
    { id: "documents", label: "Document Center", icon: "📄" },
    { id: "vault", label: "Password Vault", icon: "🔐" },
    { id: "inventory", label: "Supplies and Equipment", icon: "📦" },
  ] },
  { id: "system", label: null, utility: true, items: [
    { id: "notifications", label: "Notifications", icon: "\uD83D\uDD14", badge: "notifs" },
    { id: "history", label: "Change history", icon: "\uD83D\uDD58" },
    { id: "settings", label: "Settings", icon: "⚙️" },
    { id: "help", label: "Help", icon: "❓" },
  ] },
];
// What the Help says is in helptext.js.
// ── Research requests ──
const RESEARCH_STATUSES = ["New", "In progress", "Waiting on requester", "Answered", "Closed"];

// ── exports ──
export { NAV_GROUPS, HELP, HOWTO, RESEARCH_STATUSES };
