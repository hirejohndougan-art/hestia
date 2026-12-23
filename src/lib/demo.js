import { DEFAULT_GRANT_CONFIG, blankGrantFrom } from "./grants.js";
import { todayISO } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// ── default setup (membership levels are real configuration, not sample data) ──
// ── Demo dataset for the browser preview ────────────────────────────────────
// Realistic sample data so the standalone mockup isn't empty. Dates are computed
// relative to "today" so renewals, events, and tasks always look current. This
// runs ONLY in the browser preview (no desktop backend, no saved data); the
// packaged app never calls it.
function buildDemoData() {
  const d = new Date();
  const iso = (dt) => todayISO(dt);
  const shift = (days) => { const x = new Date(d); x.setDate(x.getDate() + days); return iso(x); };
  const monthsAgo = (m) => { const x = new Date(d); x.setMonth(x.getMonth() - m); return iso(x); };

  const contacts = [
    { id: "c-demo-1", first: "Eleanor", last: "Whitfield", org: "", type: "Individual", email: "eleanor.whitfield@example.com", cell: "(409) 555-0142", work: "", landline: "", family: [], addr1: "312 Bayou Oak Dr", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Member", "Donor", "Newsletter"], level: "Patron", status: "active", joined: monthsAgo(28), renews: shift(48), commPref: "Email", emailOptOut: false, notes: "Longtime supporter; loves the oral-history project." },
    { id: "c-demo-2", first: "Marcus", last: "Bellamy", org: "", type: "Individual", email: "mbellamy@example.com", cell: "(409) 555-0187", work: "", landline: "", family: [], addr1: "88 Heritage Ln", addr2: "", city: "League City", state: "TX", zip: "77573", tags: ["Member", "Volunteer"], level: "Family", status: "due", joined: monthsAgo(13), renews: shift(-6), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Active", roles: ["Archives assistant", "Tours / docent"], skills: ["Scanning", "Research"], days: ["Tue", "Thu"], freq: "Weekly", startDate: monthsAgo(10), bgCheck: true, emergencyName: "Dana Bellamy", emergencyPhone: "(409) 555-0188" } },
    { id: "c-demo-3", first: "Priya", last: "Nair", org: "", type: "Individual", email: "priya.nair@example.com", cell: "(281) 555-0119", work: "", landline: "", family: [], addr1: "5 Magnolia Ct", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Member", "Volunteer", "Donor"], level: "Individual", status: "active", joined: monthsAgo(19), renews: shift(120), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Active", roles: ["Front desk", "Events"], skills: ["Bookkeeping"], days: ["Mon", "Wed", "Fri"], freq: "Weekly", startDate: monthsAgo(16), bgCheck: true } },
    { id: "c-demo-4", first: "Walter", last: "Osei", org: "", type: "Individual", email: "walter.osei@example.com", cell: "(409) 555-0175", work: "", landline: "", family: [], addr1: "220 Gulf Fwy", addr2: "Apt 6", city: "Texas City", state: "TX", zip: "77590", tags: ["Member"], level: "Life", status: "lifetime", joined: monthsAgo(52), renews: "", commPref: "Mail", emailOptOut: false, notes: "Life member since 2021." },
    { id: "c-demo-5", first: "Sofia", last: "Reyes", org: "", type: "Individual", email: "sofia.reyes@example.com", cell: "(281) 555-0163", work: "", landline: "", family: [], addr1: "17 Pecan St", addr2: "", city: "League City", state: "TX", zip: "77573", tags: ["Member", "Volunteer"], level: "Student", status: "active", joined: monthsAgo(7), renews: shift(200), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Active", roles: ["Education / outreach"], skills: ["Social media", "Photography"], days: ["Sat"], freq: "Monthly", startDate: monthsAgo(5), bgCheck: false } },
    { id: "c-demo-6", first: "Harold", last: "Kestenbaum", org: "", type: "Individual", email: "hkesten@example.com", cell: "(409) 555-0198", work: "", landline: "", family: [], addr1: "901 Deats Rd", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Member", "Donor"], level: "Individual", status: "active", joined: monthsAgo(34), renews: shift(15), commPref: "Email", emailOptOut: true, notes: "Prefers not to be included in mass emails." },
    { id: "c-demo-7", first: "Grace", last: "Tanaka", org: "", type: "Individual", email: "grace.tanaka@example.com", cell: "(281) 555-0134", work: "", landline: "", family: [], addr1: "44 Cedar Bend", addr2: "", city: "Friendswood", state: "TX", zip: "77546", tags: ["Member", "Volunteer", "Newsletter"], level: "Family", status: "active", joined: monthsAgo(22), renews: shift(75), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Active", roles: ["Fundraising", "Events"], skills: ["Grant writing"], days: ["Wed"], freq: "Weekly", startDate: monthsAgo(20), bgCheck: true } },
    { id: "c-demo-8", first: "Dwayne", last: "Ferris", org: "", type: "Individual", email: "dferris@example.com", cell: "(409) 555-0211", work: "", landline: "", family: [], addr1: "76 Live Oak", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Member"], level: "Individual", status: "lapsed", joined: monthsAgo(40), renews: shift(-90), commPref: "Mail", emailOptOut: false, notes: "Lapsed last spring — send win-back letter." },
    { id: "c-demo-9", first: "Isabel", last: "Contreras", org: "", type: "Individual", email: "isabel.c@example.com", cell: "(281) 555-0155", work: "", landline: "", family: [], addr1: "3 Bay Colony", addr2: "", city: "League City", state: "TX", zip: "77573", tags: ["Member", "Volunteer", "Donor"], level: "Patron", status: "active", joined: monthsAgo(16), renews: shift(33), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Active", roles: ["Board / committee", "Fundraising"], skills: ["Public speaking"], days: ["Thu"], freq: "Weekly", startDate: monthsAgo(14), bgCheck: true } },
    { id: "c-demo-10", first: "Tom", last: "Whitaker", org: "Whitaker & Sons Hardware", type: "Organization", email: "tom@whitakerhardware.example.com", cell: "", work: "(409) 555-0240", landline: "", family: [], addr1: "1500 Main St", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Donor", "Business"], level: "", status: "active", joined: monthsAgo(9), renews: "", commPref: "Email", emailOptOut: false, notes: "Local business sponsor; donated materials for the exhibit." },
    { id: "c-demo-11", first: "Nadia", last: "Okonkwo", org: "", type: "Individual", email: "nadia.ok@example.com", cell: "(281) 555-0177", work: "", landline: "", family: [], addr1: "58 Clear Lake", addr2: "", city: "Webster", state: "TX", zip: "77598", tags: ["Member", "Volunteer"], level: "Individual", status: "active", joined: monthsAgo(11), renews: shift(90), commPref: "Email", emailOptOut: false, notes: "", vol: { status: "Prospective", roles: ["Gift shop"], skills: [], days: ["Sat", "Sun"], freq: "Monthly", startDate: shift(-20), bgCheck: false } },
    { id: "c-demo-12", first: "Raymond", last: "Faulk", org: "", type: "Individual", email: "", cell: "(409) 555-0225", work: "", landline: "(409) 555-0226", family: [], addr1: "12 Old Galveston Rd", addr2: "", city: "Dickinson", state: "TX", zip: "77539", tags: ["Member"], level: "Family", status: "active", joined: monthsAgo(25), renews: shift(5), commPref: "Phone", emailOptOut: false, notes: "No email on file — call for renewals." },
  ];

  const donations = [
    { id: "d-demo-1", contact: "Eleanor Whitfield", amount: 500, fund: "General", method: "Check", date: monthsAgo(2), ack: true, standalone: true },
    { id: "d-demo-2", contact: "Priya Nair", amount: 100, fund: "Oral History", method: "Online", date: monthsAgo(1), ack: false, standalone: true },
    { id: "d-demo-3", contact: "Harold Kestenbaum", amount: 250, fund: "Building", method: "Check", date: monthsAgo(4), ack: true, standalone: true },
    { id: "d-demo-4", contact: "Isabel Contreras", amount: 1000, fund: "Endowment", method: "Credit card", date: monthsAgo(3), ack: true, standalone: true, tribute: "memory", honoree: "Robert Contreras", notify: "" },
    { id: "d-demo-5", contact: "Whitaker & Sons Hardware", amount: 750, fund: "Exhibit", method: "In-kind", date: monthsAgo(5), ack: false, standalone: true, inkind: true, desc: "Lumber and hardware for display cases" },
    { id: "d-demo-6", contact: "Grace Tanaka", amount: 75, fund: "General", method: "Online", date: shift(-12), ack: false, standalone: true },
    { id: "d-demo-7", contact: "Eleanor Whitfield", amount: 300, fund: "Oral History", method: "Check", date: monthsAgo(8), ack: true, standalone: true },
    { id: "d-demo-8", contact: "Anonymous", amount: 50, fund: "General", method: "Cash", date: shift(-3), ack: false, standalone: true, anonymous: true },
  ];

  const payments = [
    { id: "pay-demo-1", who: "Eleanor Whitfield", contact: "c-demo-1", what: "Patron membership dues", amt: 150, type: "Check", date: monthsAgo(4), src: "dues" },
    { id: "pay-demo-2", who: "Priya Nair", contact: "c-demo-3", what: "Individual membership dues", amt: 35, type: "Online", date: monthsAgo(7), src: "dues" },
    { id: "pay-demo-3", who: "Grace Tanaka", contact: "c-demo-7", what: "Family membership dues", amt: 60, type: "Credit card", date: monthsAgo(2), src: "dues" },
    { id: "pay-demo-4", who: "Sofia Reyes", contact: "c-demo-5", what: "Student membership dues", amt: 15, type: "Cash", date: monthsAgo(1), src: "dues" },
    { id: "pay-demo-5", who: "Isabel Contreras", contact: "c-demo-9", what: "Patron membership dues", amt: 150, type: "Online", date: monthsAgo(3), src: "dues" },
    { id: "pay-demo-6", who: "Harold Kestenbaum", contact: "c-demo-6", what: "Individual membership dues", amt: 35, type: "Check", date: monthsAgo(6), src: "dues" },
  ];

  const tasks = [
    { id: "tk-demo-1", title: "Digitize the Hobbs family photo collection", description: "~340 prints; scan at 600dpi and tag.", contact: "", priority: "High", due: shift(9), reminder: "", done: false, file: "", assignedTo: "c-demo-2", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" },
    { id: "tk-demo-2", title: "Prep front-desk binder for spring tours", description: "", contact: "", priority: "Medium", due: shift(4), reminder: "", done: false, file: "", assignedTo: "c-demo-3", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" },
    { id: "tk-demo-3", title: "Draft Humanities Texas grant narrative", description: "Focus on the oral-history digitization.", contact: "", priority: "High", due: shift(21), reminder: "", done: false, file: "", assignedTo: "c-demo-7", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" },
    { id: "tk-demo-4", title: "Set up chairs and AV for the June lecture", description: "", contact: "", priority: "Medium", due: shift(2), reminder: "", done: false, file: "", assignedTo: "c-demo-9", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "" },
    { id: "tk-demo-5", title: "Transcribe the Menard interview", description: "", contact: "", priority: "Low", due: shift(-5), reminder: "", done: true, file: "", assignedTo: "c-demo-2", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "Done — 42 min, transcript filed." },
    { id: "tk-demo-6", title: "Inventory the gift-shop stock", description: "", contact: "", priority: "Low", due: shift(30), reminder: "", done: false, file: "", assignedTo: "c-demo-11", assignedToCommittee: "", recurrence: { type: "none" } },
  ];

  const volHours = [
    { id: "vh-demo-1", volId: "c-demo-2", date: shift(-2), hours: 4, role: "Archives assistant", taskId: "tk-demo-1", notes: "Scanned first two boxes." },
    { id: "vh-demo-2", volId: "c-demo-2", date: shift(-9), hours: 3.5, role: "Archives assistant", taskId: "tk-demo-1", notes: "" },
    { id: "vh-demo-3", volId: "c-demo-2", date: shift(-16), hours: 2, role: "Tours / docent", taskId: "", notes: "Led a school group." },
    { id: "vh-demo-4", volId: "c-demo-3", date: shift(-3), hours: 5, role: "Front desk", taskId: "tk-demo-2", notes: "" },
    { id: "vh-demo-5", volId: "c-demo-3", date: shift(-10), hours: 5, role: "Front desk", taskId: "", notes: "" },
    { id: "vh-demo-6", volId: "c-demo-7", date: shift(-6), hours: 6, role: "Fundraising", taskId: "tk-demo-3", notes: "Grant research + outline." },
    { id: "vh-demo-7", volId: "c-demo-7", date: shift(-20), hours: 3, role: "Events", taskId: "", notes: "" },
    { id: "vh-demo-8", volId: "c-demo-9", date: shift(-4), hours: 2.5, role: "Events", taskId: "tk-demo-4", notes: "" },
    { id: "vh-demo-9", volId: "c-demo-5", date: shift(-7), hours: 3, role: "Education / outreach", taskId: "", notes: "Social posts for the lecture." },
    { id: "vh-demo-10", volId: "c-demo-2", date: shift(-30), hours: 4, role: "Archives assistant", taskId: "tk-demo-5", notes: "Interview transcription." },
    { id: "vh-demo-11", volId: "c-demo-3", date: shift(-45), hours: 4.5, role: "Front desk", taskId: "", notes: "" },
    { id: "vh-demo-12", volId: "c-demo-7", date: shift(-60), hours: 5, role: "Fundraising", taskId: "", notes: "Prior-quarter gala prep." },
  ];

  const shifts = [
    { id: "sh-demo-1", date: shift(3), role: "Front desk", start: "10:00", end: "14:00", slots: 2, signups: ["c-demo-3"] },
    { id: "sh-demo-2", date: shift(3), role: "Tours / docent", start: "13:00", end: "16:00", slots: 1, signups: ["c-demo-2"] },
    { id: "sh-demo-3", date: shift(10), role: "Events", start: "17:00", end: "20:00", slots: 4, signups: ["c-demo-9", "c-demo-7"] },
    { id: "sh-demo-4", date: shift(17), role: "Gift shop", start: "11:00", end: "15:00", slots: 1, signups: [] },
  ];

  const events = [
    { id: "ev-demo-1", name: "Summer lecture: Bootlegging on the Bayou", date: shift(12), time: "6:30 PM", location: "Dickinson Railroad Museum", capacity: 60, ticket: 10, notes: "Guest speaker from UTMB.", regs: [{ id: "r1", contactId: "c-demo-1", name: "Eleanor Whitfield", paid: 10, attended: false }, { id: "r2", contactId: "c-demo-6", name: "Harold Kestenbaum", paid: 10, attended: false }, { id: "r3", contactId: "c-demo-9", name: "Isabel Contreras", paid: 10, attended: false }], committeeIds: [], volunteerIds: ["c-demo-9", "c-demo-7"] },
    { id: "ev-demo-2", name: "Members' spring social", date: shift(-25), time: "5:00 PM", location: "Society Hall", capacity: 80, ticket: 0, notes: "Annual mixer.", regs: [{ id: "r4", contactId: "c-demo-3", name: "Priya Nair", paid: 0, attended: true }, { id: "r5", contactId: "c-demo-7", name: "Grace Tanaka", paid: 0, attended: true }], committeeIds: [], volunteerIds: [] },
    { id: "ev-demo-3", name: "Oral history recording day", date: shift(40), time: "9:00 AM", location: "Archive Room", capacity: 12, ticket: 0, notes: "Bring recorders.", regs: [], committeeIds: [], volunteerIds: ["c-demo-2"] },
  ];

  const stock = [
    { id: "p-demo-1", code: "BK-001", name: "Dickinson: A Pictorial History", cat: "Books", price: 24.95, stock: 18 },
    { id: "p-demo-2", code: "BK-002", name: "Bayou Tales (paperback)", cat: "Books", price: 12.00, stock: 32 },
    { id: "p-demo-3", code: "MG-001", name: "Society logo mug", cat: "Merchandise", price: 9.50, stock: 44 },
    { id: "p-demo-4", code: "MG-002", name: "Canvas tote bag", cat: "Merchandise", price: 15.00, stock: 27 },
    { id: "p-demo-5", code: "NC-001", name: "Historic postcards (set of 6)", cat: "Cards", price: 6.00, stock: 60 },
    { id: "p-demo-6", code: "MP-001", name: "Reproduction 1905 town map", cat: "Prints", price: 18.00, stock: 9 },
  ];

  const inventory = [
    { id: "i-demo-1", name: "Epson EcoTank ET-3850", cat: "Technology", location: "Office", qty: 1, value: 400, acquired: monthsAgo(14), source: "Purchased", vendor: "Office Depot", receipt: true, notes: "Main office printer." },
    { id: "i-demo-2", name: "Archival document boxes", cat: "Supplies", location: "Archive Room", qty: 120, value: 480, acquired: monthsAgo(6), source: "Purchased", vendor: "Gaylord", receipt: true, notes: "" },
    { id: "i-demo-3", name: "Folding chairs", cat: "Furniture", location: "Storage", qty: 60, value: 900, acquired: monthsAgo(30), source: "Donated", vendor: "", receipt: false, notes: "For events." },
    { id: "i-demo-4", name: "Flatbed scanner (large format)", cat: "Technology", location: "Archive Room", qty: 1, value: 650, acquired: monthsAgo(11), source: "Grant", vendor: "Epson", receipt: true, notes: "Bought with the 2024 digitization grant." },
    { id: "i-demo-5", name: "Display cases (glass)", cat: "Display", location: "Exhibit Hall", qty: 5, value: 1250, acquired: monthsAgo(5), source: "Donated", vendor: "Whitaker & Sons", receipt: false, notes: "In-kind donation." },
  ];

  const committees = [
    { id: "cm-demo-1", name: "Board of Directors", description: "Governing board.", chairId: "c-demo-9", memberIds: ["c-demo-9", "c-demo-1", "c-demo-4"], meetings: [{ id: "m1", date: shift(14), time: "18:00", notes: "Monthly board meeting" }], reminders: [] },
    { id: "cm-demo-2", name: "Events Committee", description: "Plans lectures and socials.", chairId: "c-demo-7", memberIds: ["c-demo-7", "c-demo-9", "c-demo-5"], meetings: [{ id: "m2", date: shift(7), time: "17:30", notes: "Lecture planning" }], reminders: [] },
    { id: "cm-demo-3", name: "Collections Committee", description: "Oversees the archive.", chairId: "c-demo-2", memberIds: ["c-demo-2", "c-demo-3"], meetings: [], reminders: [] },
  ];

  const grants = [
    (function () { var g = blankGrantFrom(DEFAULT_GRANT_CONFIG); g.id = "gr-demo-1"; g.funder = "Humanities Texas"; g.program = "Oral History Digitization"; g.funderType = (DEFAULT_GRANT_CONFIG.funderTypes || [])[0] || "Foundation"; g.amount = 8000; g.stage = (DEFAULT_GRANT_CONFIG.stages[1] || DEFAULT_GRANT_CONFIG.stages[0] || {}).name || "Applied"; g.notes = "Second-round applicant."; if (DEFAULT_GRANT_CONFIG.deadlines && DEFAULT_GRANT_CONFIG.deadlines[0]) g.deadlines[DEFAULT_GRANT_CONFIG.deadlines[0].key] = shift(18); return g; })(),
    (function () { var g = blankGrantFrom(DEFAULT_GRANT_CONFIG); g.id = "gr-demo-2"; g.funder = "Moody Foundation"; g.program = "Exhibit Renovation"; g.amount = 15000; g.amountAwarded = 15000; g.stage = (DEFAULT_GRANT_CONFIG.awardedStages && DEFAULT_GRANT_CONFIG.awardedStages[0]) || (DEFAULT_GRANT_CONFIG.stages[DEFAULT_GRANT_CONFIG.stages.length - 1] || {}).name || "Awarded"; g.notes = "Awarded last year; report due soon."; g.reportDue = shift(25); return g; })(),
  ];

  const activityLog = [
    { id: "act-demo-1", ts: new Date(Date.now() - 2 * 864e5).toISOString(), kind: "donation_added", who: "Priya Nair", desc: "Recorded donation $100.00 to Oral History fund on " + monthsAgo(1) },
    { id: "act-demo-2", ts: new Date(Date.now() - 5 * 864e5).toISOString(), kind: "renewal", who: "Grace Tanaka", desc: "Renewed Family membership. Dues $60.00 paid by Credit card." },
    { id: "act-demo-3", ts: new Date(Date.now() - 9 * 864e5).toISOString(), kind: "status_change", who: "Dwayne Ferris", desc: "Marked lapsed — renewal date passed." },
  ];

  const orgInfo = { name: "Dickinson Historical Society", email: "office@dickinsonhistoricalsociety.org", phone: "(281) 534-0000", website: "dickinsonhistoricalsociety.org", addr1: "218 FM 517 Rd E", addr2: "", city: "Dickinson", state: "TX", zip: "77539", ein: "" };

  // 0.9.89 demo additions
  const appeals = [
    { id: "ap-demo-1", name: "Spring newsletter appeal", date: monthsAgo(6), cost: "180" },
    { id: "ap-demo-2", name: "Year-end letter", date: monthsAgo(10), cost: "240" },
  ];
  donations.forEach((d, i) => { if (!d.inkind && !d.appealId) d.appealId = i % 3 === 0 ? "ap-demo-1" : i % 3 === 1 ? "ap-demo-2" : undefined; });
  const visitorLog = [0, 1, 2, 3, 5, 6, 8, 9, 12, 15, 20, 26, 33, 40].map((back, i) => ({ id: "vis-demo-" + i, date: shift(-back), adults: 6 + (i * 7) % 11, children: (i * 3) % 7, seniors: (i * 5) % 6, groupName: i === 4 ? "Dickinson ISD 4th grade" : i === 10 ? "Bay Area Seniors tour" : "", groupSize: i === 4 ? 28 : i === 10 ? 16 : 0, notes: i === 0 ? "Saturday open house" : "" }));
  const researchRequests = [
    { id: "rr-demo-1", received: shift(-20), requester: "Linda Hargrove", contactId: "", email: "lhargrove@example.com", phone: "", topic: "Hargrove family farm on Dickinson Bayou, 1900s", details: "Looking for land records or photos of the family farm before the 1915 storm.", status: "In progress", assignedTo: "Marcus Bellamy", fee: "25", feePaid: true, answer: "", answeredOn: "" },
    { id: "rr-demo-2", received: shift(-45), requester: "Galveston County Daily News", contactId: "", email: "newsroom@example.com", phone: "", topic: "Interurban rail stop photos", details: "Photos of the Dickinson interurban stop for an anniversary article.", status: "Answered", assignedTo: "", fee: "", feePaid: false, answer: "Sent 4 scans with credit line.", answeredOn: shift(-38) },
  ];
  const c3 = contacts.find((c) => c.id === "c-demo-3"); if (c3) c3.planned = { status: "Intends to give", type: "Bequest (will)", amount: "", legacySociety: true, notes: "Mentioned at the spring social.", since: monthsAgo(4) };
  const c2 = contacts.find((c) => c.id === "c-demo-2"); if (c2 && c2.vol) { c2.vol.bgCheckDate = monthsAgo(23); c2.vol.bgCheckExpires = shift(18); }
  const ev1 = events.find((e) => e.id === "ev-demo-1"); if (ev1 && ev1.ticket > 0) { ev1.fmvPerTicket = ""; }
  return { contacts, donations, payments, tasks, volHours, shifts, events, stock, inventory, committees, grants, activityLog, orgInfo, appeals, visitorLog, researchRequests };
}

// ── exports ──
export { buildDemoData };
