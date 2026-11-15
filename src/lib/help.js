// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// Sidebar is grouped into collapsible sections. Dashboard and
// Settings stand alone; everything else lives under a section heading.
const NAV_GROUPS = [
  { id: "overview", label: null, items: [{ id: "dash", label: "Dashboard", icon: "🏛️" }] },
  { id: "calendar", label: null, items: [{ id: "calendar", label: "Calendar", icon: "🗓️" }] },
  { id: "notifnav", label: null, items: [{ id: "notifications", label: "Notifications", icon: "\uD83D\uDD14", badge: "notifs" }] },
  { id: "people", label: "People", items: [
    { id: "contacts", label: "Contacts", icon: "🗂️" },
    { id: "connections", label: "Connections", icon: "🤝" },
    { id: "volunteers", label: "Volunteers", icon: "🙋", badge: "volProspects" },
    { id: "committees", label: "Committees", icon: "🏛" },
    { id: "tasks", label: "Tasks", icon: "☑️" },
  ] },
  { id: "fundraising", label: "Fundraising", items: [
    { id: "membership", label: "Membership", icon: "🎟️" },
    { id: "giving", label: "Giving", icon: "🎁" },
    { id: "events", label: "Events", icon: "📅" },
    { id: "grants", label: "Grants", icon: "📜" },
  ] },
  { id: "store", label: "Store", items: [
    { id: "pos", label: "Register", icon: "🧾" },
    { id: "catalog", label: "Shop Catalog", icon: "🏷️" },
  ] },
  { id: "reportsgroup", label: "Reports", items: [
    { id: "reports-contact", label: "Membership & contacts", icon: "\uD83C\uDF9F\uFE0F" },
    { id: "reports-financial", label: "Financial", icon: "\uD83D\uDCB0" },
    { id: "reports-pos", label: "Sales & register", icon: "\uD83E\uDDFE" },
    { id: "reports-volunteers", label: "Volunteer hours", icon: "\uD83D\uDE4B" },
    { id: "reports-tasks", label: "Tasks", icon: "\u2611\uFE0F" },
    { id: "reports-grants", label: "Grants", icon: "\uD83D\uDCDC" },
    { id: "reports-annual", label: "Annual Report", icon: "\uD83D\uDCCA" },
    { id: "reports-board", label: "Board Packet", icon: "\uD83D\uDCCB" },
  ] },
  { id: "correspondence", label: "Correspondence", items: [
    { id: "letters", label: "Letters", icon: "📝" },
    { id: "envelopes", label: "Envelopes", icon: "✉️" },
    { id: "postcards", label: "Postcards", icon: "📬" },
    { id: "mailings", label: "Labels", icon: "🏷️" },
  ] },
  { id: "museum", label: "Museum", items: [
    { id: "visitors", label: "Visitor Log", icon: "🚪" },
    { id: "research", label: "Research Requests", icon: "🔎" },
  ] },
  { id: "supplies", label: null, items: [
    { id: "inventory", label: "Supplies and Equipment", icon: "📦" },
  ] },
  { id: "docs", label: null, items: [
    { id: "documents", label: "Document Center", icon: "📄" },
  ] },
  { id: "vaultnav", label: null, items: [
    { id: "vault", label: "Password Vault", icon: "🔐" },
  ] },
  { id: "system", label: null, items: [{ id: "settings", label: "Settings", icon: "⚙️" }] },
  { id: "helpnav", label: null, items: [{ id: "help", label: "Help", icon: "❓" }] },
];
// Per-page help content. Keyed by page id; also rendered in Settings → Help.
const HELP = {
  notifications: { title: "Notifications", intro: "Everything that needs attention in one list: renewals coming up or overdue, grant deadlines, documents due for review, tasks, committee meetings, thank-you letters, and problems Hestia itself runs into (a failed backup or save).", sections: [
    { heading: "The three tabs", body: ["Needs attention: what's current. Items marked New arrived since you last looked.", "Snoozed: hidden until the time shown, then back by itself. Wake now brings one back early.", "Dismissed: things you've said you've handled. Bring back returns one to Needs attention."] },
    { heading: "When things leave the list", body: "An item goes away on its own once it no longer applies \u2014 the member renews, the task is done, the grant report date changes, a backup works again." },
    { heading: "Pop-ups and the count", body: "The list and the count in the menu always work while Hestia is open. Windows pop-ups, running in the tray, and which kinds of things are watched (and how many days ahead) are in Settings \u2192 Notifications." },
  ] },
  dash: { title: "Dashboard", intro: "Your at-a-glance summary: membership counts, giving, and what needs attention.", sections: [
    { heading: "What you're seeing", body: "The cards show active members, money raised, and members who are due or lapsed. Numbers update as you work elsewhere in Hestia." },
    { heading: "Tips", body: ["Click a stat to jump to the related list.", "If a number looks off, it usually means a contact's status or level needs updating on their page."] },
  ] },
  calendar: { title: "Calendar", intro: "One place for deadlines, society events, membership renewals, and your own events — plus open tasks by due date.", sections: [
    { heading: "Adding things", body: ["Click any day to add an event.", "Use “+ Task” to create a task with its due date set to the day you're viewing.", "Open tasks show as teal chips; click one to jump to it."] },
    { heading: "Colors", body: "The legend below the toolbar tells you what each color means — your events, tasks, society events, grant deadlines, grant reports, and renewals." },
    { heading: "Export", body: "“Export” downloads an .ics file you can import into Google Calendar, Outlook, or Apple Calendar." },
  ] },
  pos: { title: "Register", intro: "Ring up shop sales, memberships, and donations, and take payment.", sections: [
    { heading: "Starting the day", body: "Open the drawer with a starting cash amount under Start & End Day. At the end, count the drawer and Hestia shows you over/short." },
    { heading: "Tips", body: ["Scan a barcode or click an item to add it to the sale.", "You can add a membership or donation to the same sale.", "Receipts print through the same preview as everything else."] },
    { heading: "Memberships rung up here", body: "Selling a membership at the register records the payment and updates that contact\u2019s status and renewal date, the same as renewing them from their contact page." },
  ] },
  contacts: { title: "Contacts", intro: "Everyone the Society deals with \u2014 members, donors, volunteers, vendors, and anyone else \u2014 in one list.", sections: [
    { heading: "Adding someone", body: "\u201c+ New contact\u201d. A first name, last name, or organization is required; nothing else is. If the email or ZIP looks malformed you\u2019ll be warned, not blocked. If someone with the same email, or the same surname at the same address, already exists, you\u2019ll be asked whether to add a separate record anyway." },
    { heading: "Names", body: "Title (Dr., Rev.), Goes by, and Suffix (Jr., III) are optional. \u201cGoes by\u201d is what letters open with \u2014 a Robert who goes by Bob gets \u201cDear Bob\u201d. The title and suffix appear in headings and on labels, but never change how the record links to their gifts. Two optional boxes cover the exceptions: \u201cAddressee on mail\u201d replaces the name on envelopes, labels and postcards (\u201cMrs. John Smith\u201d), and \u201cGreeting in letters\u201d replaces the first name after \u201cDear\u201d (\u201cMrs. Smith\u201d, \u201cFather Tom\u201d). Leave them blank and Hestia works the names out itself." },
    { heading: "Deceased", body: "Tick this rather than deleting the record. It keeps their full giving history and removes them from every mailing, label, envelope, postcard, batch email, dues reminder, and membership count. Their page shows a banner so it\u2019s never missed." },
    { heading: "Flags that control mailings", body: "\u201cAddress is bad\u201d removes them from printed mailings until fixed. \u201cExclude from email sends\u201d keeps them out of batch email. \u201cNo contact\u201d as the contact preference does both. \u201cNo solicitations\u201d keeps someone on newsletters, receipts and thank-yous but out of any mailing marked as asking for money (renewal reminders and appeals) \u2014 Letters ticks that box for you when the template name says renewal, appeal, dues, invoice or reminder. These are how you stop a mailing to one person without losing them." },
    { heading: "Level doesn\u2019t match", body: "If a contact\u2019s membership level isn\u2019t one you\u2019ve configured \u2014 common after an import \u2014 an orange banner says so. Until it\u2019s fixed their dues read $0 and level-filtered reports miss them. Editing keeps the odd value in the list so it\u2019s never silently overwritten." },
    { heading: "Deleting", body: "Deleting shows exactly what\u2019s attached first: gifts and payments are kept under the name (they belong in your financial totals), volunteer hours and event sign-ups are removed. If you only want to stop mailing them, use Deceased or a contact-preference flag instead." },
    { heading: "Couples", body: "Link a spouse or partner from the Spouses & Family tab when editing a contact, or from either person\u2019s page \u2014 the link is mutual, so it shows on both records. Letters can then address them together with {household_name} (\u201cJohn and Jane Smith\u201d) or {household_salutation} (\u201cMr. and Mrs. Smith\u201d), and group mailings default to one letter per household so a couple doesn\u2019t get two copies at the same address. This is separate from a family membership, which is about who shares one paid membership." },
    { heading: "People and organizations", body: "An organization (a museum, business, agency) is its own contact with type \u201cOrganization\u201d. Connect a person to it from EITHER record \u2014 \u201c+ Connect\u201d on the person\u2019s page, or \u201c+ Connect a person\u201d on the organization\u2019s \u2014 with an optional role like Board Member. The connection shows on both sides, and a person can be connected to as many organizations as needed." },
    { heading: "Recent", body: "The last few people you opened this session appear above the list for a quick way back." },
  ] },
  volunteers: { title: "Volunteers", intro: "Your volunteer roster, scheduling, and hours. Volunteers are contacts tagged “Volunteer.”", sections: [
    { heading: "How volunteers work now", body: "A volunteer is simply a contact with the “Volunteer” tag. Tap “Add volunteer” here to tag an existing contact, or tag anyone from their contact page. Their roles, skills, availability, and emergency contact live on the contact's page under “Volunteer details.”" },
    { heading: "One list, everywhere", body: "Because volunteers are contacts, the same person can be assigned to tasks, committees, and events — adding someone to a committee or event tags them as a volunteer automatically." },
    { heading: "Tips", body: ["Log hours on the Hours tab to build reports for grants and recognition.", "“Remove from volunteers” clears the tag and volunteer details and takes them off upcoming shifts. Their past hours stay in your reports, and the contact record stays."] },
  ] },
  connections: { title: "Connections", intro: "People and businesses worth knowing: the electrician you trust, a plumber, the printer, someone at the county or another museum. Keep their numbers, notes and tags here so you can find them when you need them.", sections: [
    { heading: "Adding someone", body: "Choose + Add connection for someone new, or Add from Contacts to bring in someone already in Hestia. Fill in what they do (pick from the suggestions or type your own), their company, phone, email, website, address, how you know them, and notes. Only a name is required." },
    { heading: "Tags", body: "Type any tag and press Enter: Electrician, Galveston County, Recommended, Board referral, anything. Existing tags are suggested as you type, so you don't end up with two spellings. Tags are shared with Contacts, so every contact can carry them." },
    { heading: "Finding someone", body: "Search looks through names, companies, what they do, tags, notes, phone numbers and city; every word you type must match. Click tags to show only people with all of them, or pick a trade from What they do. Print list gives a call sheet grouped by trade." },
    { heading: "Same person, one record", body: "A connection is an ordinary contact, so they also appear in Contacts (use Show: Connections only there). Remove from Connections takes them off this page but keeps the contact." },
  ] },
  committees: { title: "Committees", intro: "Group your volunteers into committees and track each committee's work.", sections: [
    { heading: "Members", body: "Add members from your contacts. Anyone you add is automatically tagged as a Volunteer, so committees are part of your volunteer pool." },
    { heading: "Tasks", body: "Assign a task to a committee from the Tasks page; that committee's tasks show on its detail page." },
  ] },
  tasks: { title: "Tasks", intro: "Track work, assign it to volunteers and committees, and check it off.", sections: [
    { heading: "Assigning", body: "Tasks can go to a volunteer (a contact with the Volunteer tag) or to a committee. If someone isn't in the “Assign to person” list, give them the Volunteer tag on their contact." },
    { heading: "Priorities & filters", body: "Use the priority tabs and the person/committee filters to focus. Toggle “Show completed” to review finished work." },
    { heading: "Repeating tasks", body: "Set a task to repeat weekly, monthly, or yearly. Completing it automatically creates the next one." },
    { heading: "Reports", body: "“Print report” prints whatever the current filters show — by person, by committee, open or completed." },
  ] },
  events: { title: "Events", intro: "Lectures, tours, and fundraisers — track registration, attendance, ticket revenue, and who's running each one.", sections: [
    { heading: "Registrations vs. assignments", body: "“Register someone” is for attendees. “Assigned to this event” is for the committees and volunteers running it — those are separate." },
    { heading: "Tips", body: ["If there's a ticket price, registering someone records the payment.", "Check people off as they arrive to track attendance.", "\u201cPrint roster\u201d includes the attendee list, who's assigned, and the waitlist."] },
    { heading: "Capacity & waitlist", body: "Set a capacity and, once it\u2019s reached, new sign-ups go on a waitlist with no payment taken. When a place opens, \u201cGive a place\u201d moves someone off the waitlist, registers them, and takes payment then if there\u2019s a ticket price." },
    { heading: "Ticket value and receipts", body: "For a fundraiser, enter what each attendee receives (dinner, drinks) under Edit. Each paid registration gets a Receipt that states the deductible portion — the IRS requires that statement for payments over $75 that are partly a gift. Choose how each ticket was paid (cash, check, card) when registering, so deposits come out right." },
  ] },
  grants: { title: "Grants", intro: "Everything about grants in one place: a library of every opportunity you hear about, the applications you're working, the funders behind them, and what you owe each funder once you're awarded.", sections: [
    { heading: "Grant library", body: "Add every grant you learn about, whether or not you apply: funder, program, amount range, deadline, how often it comes around (one time, every year, rolling), eligibility, how well it fits (1–5 stars) and a status (Watching, Planning to apply, Applied, Not a fit). Yearly deadlines roll forward on their own once this year's passes. Open an entry and choose Start application to create a tracked application with the funder, links, amount and deadlines filled in. Or, on the Applications tab, choose Start from library to search the library and start from the one you pick." },
    { heading: "Excel import and export", body: "Export to Excel saves the whole library as an .xlsx workbook (with a second sheet explaining each column). Blank template gives you the same columns to fill in. Import from Excel reads an .xlsx or .csv file and shows a preview of what will be added, updated or skipped. Nothing is added until you choose Import on the preview; if you leave the page first, the preview is waiting when you come back. Keep the ID column when you re-import an exported sheet so rows update instead of duplicating; rows without an ID are matched by funder and program." },
    { heading: "Funders", body: "Every funder named in an application or the library is listed, with applications, awards, win rate and money received. Open one to save a funder record: type, website, address, what they fund, the contact person (and optionally link them to a contact), and notes." },
    { heading: "Working a grant", body: "Each application has tabs for Overview, Narrative, Budget, Checklist, Reporting & compliance, Tasks and Notes. Deadlines feed the Calendar, Notifications and the .ics export." },
    { heading: "Reporting & compliance", body: "Record each payment the funder sends (it's recorded as grant income too), and see awarded, received, still to come, spent and unspent restricted funds. List each report the funder requires with its due date and the date you submitted it, and every deliverable you promised. Overdue items are flagged, and upcoming ones show on the Calendar and in Notifications. Files linked to the grant in the Document Center are listed for quick opening." },
    { heading: "Tasks", body: "Tasks added on a grant's Tasks tab are ordinary tasks: they also appear on the Tasks page (with a link back to the grant), the Calendar and Notifications." },
    { heading: "Boilerplate", body: "Reusable text (mission, EIN, history) lives in one place so you don't retype it for every application." },
  ] },
  catalog: { title: "Shop Catalog", intro: "The items you sell in the shop, with prices and stock counts.", sections: [
    { heading: "Tips", body: ["Set a barcode/SKU so items scan at the Register.", "Stock counts go down as you sell and can be imported or adjusted here.", "Photos stay in Hestia; they're not part of CSV export."] },
  ] },
  endofday: { title: "Start & End Day", intro: "Open the cash drawer at the start of the day and reconcile it at the end.", sections: [
    { heading: "How it works", body: "Open with a starting amount. At close, count the drawer; Hestia compares it to expected cash from sales and shows over/short." },
  ] },
  inventory: { title: "Supplies and Equipment", intro: "The society's owned assets — equipment, furniture, technology — for insurance, audits, and grant reporting.", sections: [
    { heading: "Tips", body: ["Record value, location, and acquisition details for each item.", "Photos and receipts stay in Hestia; the CSV export holds the details and quantities."] },
  ] },
  mailings: { title: "Labels", intro: "Print address labels for a group of contacts on Avery, Office Depot, or custom sheets.", sections: [
    { heading: "How it works", body: ["Pick a group on the left, a template on the right, then “Print labels.”", "Contacts with no mailing address are skipped automatically.", "Arriving from a contact's page, you'll see a “Just this person” group preselected."] },
    { heading: "Partly-used sheets", body: "Already peeled some labels off the top? Set “Skip first” or click the first blank spot in the preview so printing starts there." },
  ] },
  envelopes: { title: "Envelopes", intro: "Print envelopes for a group of contacts — your return address and each contact's mailing address — in standard sizes or a custom size.", sections: [
    { heading: "How it works", body: ["Pick a group on the left, then a size on the right (No. 10 business is the common one).", "Each envelope prints on its own page with the return address top-left and the recipient centered.", "Contacts with no mailing address are skipped automatically."] },
    { heading: "Return address", body: "It's pulled from Settings → Organization (name and address). Untick “Print return address” if you use pre-printed envelopes." },
    { heading: "Printing tips", body: "Load envelopes in your printer's manual feed and set the printer's paper size to match the envelope. Print one as a test before running the whole batch." },
    { heading: "Lining it up on your printer", body: ["Every printer feeds envelopes differently, so the text may not land where you expect on the first try.", "Open “Printer alignment” under the preview, print the test page, and see where the addresses land against the inch grid.", "Nudge the return address and recipient blocks with the arrow pads until they're right — each tap moves 1/20 inch. The setting is saved, so you only do this once per printer.", "If your printer pulls envelopes short-edge first, turn on “Portrait feed.”"] },
  ] },
  letters: { title: "Letters", intro: "Write reusable letter templates with merge fields, then print them for a group or hand them to your email program.", sections: [
    { heading: "Merge fields", body: "Click a field to drop it in and it fills from each contact \u2014 {first_name}, {level}, {dues}, {amount_due}, {renews}, {full_address}, and more. {amount_due} only shows a figure for someone who actually owes; it\u2019s $0 otherwise." },
    { heading: "Generate", body: "\u201cGenerate\u201d picks who the letter goes to: one contact, a saved group like \u201cMembers with dues due\u201d, or a custom list. You\u2019ll see a count of who\u2019s included and who\u2019s being skipped before you print or email." },
    { heading: "Printing vs. emailing", body: "\u201cPrint\u201d gives you the full designed letter with letterhead and any QR code. \u201cEmail in batches\u201d hands plain-text copies to your email program instead \u2014 no letterhead or QR code, so make sure any web address is also typed out in the text." },
    { heading: "Who gets skipped", body: "Anyone with no street address, or an address flagged bad, is left out of printing automatically \u2014 the same rule Labels, Envelopes, and Postcards use. If some of those people have email, a prompt offers to email them instead." },
    { heading: "Duplicate", body: "\u201cDuplicate\u201d copies a template \u2014 body, letterhead, images and all \u2014 under a new name, so you can make a variant without retyping or risking the original." },
    { heading: "Letterheads & QR codes", body: "Letterheads are managed under Settings \u2192 Letterheads and picked per template. A QR code can be dropped onto a letter and positioned for print; it will not appear in an emailed copy." },
  ] },
  recordsreports: { title: "Reports", intro: "Every report in Hestia, grouped by what it covers. Pick a category, then a report \u2014 each is built from your current data.", sections: [
    { heading: "The categories", body: ["Membership & contacts \u2014 rosters, members due, dues paid, bad addresses, unreachable by mail, donor history, lists.", "Financial \u2014 giving, dues, sales, tax, payments, treasurer summaries.", "Sales & register \u2014 sales records, refunds, receipts.", "Volunteer hours \u2014 by period, task, volunteer, or role.", "Tasks and Grants \u2014 open or completed work, and grant portfolio detail.", "Annual Report and Board Packet \u2014 ready-made year-end and meeting-prep summaries."] },
    { heading: "Members due", body: "Counts everyone whose status is \u201cdue\u201d or \u201clapsed\u201d, with the amount owed and a total outstanding. If someone\u2019s membership level doesn\u2019t match one of your configured levels, their dues read $0 \u2014 fix the level on their contact page." },
    { heading: "Acknowledgments needed & Tribute gifts", body: "\u201cAcknowledgments needed\u201d is the week\u2019s thank-you list \u2014 every gift not yet acknowledged, by donor A\u2013Z, with receipt numbers. \u201cTribute gifts\u201d groups in-honor and in-memory gifts by honoree for the newsletter and for notifying families." },
    { heading: "Membership status review & Donors by giving level", body: "Status review finds members whose status disagrees with their renewal date so you can update them in one pass (Hestia never does it for you). Donors by giving level is your donor wall \u2014 everyone who gave in a year, grouped into the recognition tiers you set." },
    { heading: "Unreachable by mail", body: "Everyone a mailing would skip \u2014 no address, or one flagged bad \u2014 split into those you can still reach by email and those you can\u2019t reach at all. \u201cEmail these\u201d jumps straight into a batch email to the first group." },
    { heading: "Printing & exporting", body: "Reports print through the same preview as the rest of the app. Some, like Dues paid, also export to CSV for a spreadsheet." },
    { heading: "Added in 0.9.89", body: ["Financial: Bank deposits (group cash and checks, print the slip), Accounting export (CSV for QuickBooks or a bookkeeper), Year over year.", "Membership & contacts: Giving by appeal, Donor retention (LYBUNT / SYBUNT, with Add to list), Planned giving, Volunteer background checks.", "The Treasurer’s report now includes Giving-page donations and event tickets, and follows the date filters.", "This year / Last year buttons fill in the dates for your fiscal year."] },
  ] },
  email: { title: "Emailing members", intro: "Hestia never sends email itself. It writes each message for you and hands it to your computer's own email program \u2014 Outlook, Thunderbird, Mail \u2014 where you press send.", sections: [
    { heading: "From a letter", body: "Open a letter template on the Letters page, click Generate, choose who it goes to, then click \u201cEmail in batches\u201d. Each person's copy is merged with their own name, level, and dues before it opens." },
    { heading: "A one-off message", body: "Letters \u2192 Batch email lets you write a message once for a group without making a template. Use {first_name}, {full_name}, or {org_name} and each copy is personalized." },
    { heading: "How batches work", body: "Pick a batch size (5, 10, 15, or 20). One click opens that many messages in your email program at once. Send them over there, come back, and click \u201cNext batch\u201d until you reach the end. Nothing is lost if you stop partway." },
    { heading: "What it can't carry", body: "These are plain-text messages \u2014 no letterhead, no attachments, and QR codes don't come through (the web address printed beside them does). Very long letters can get cut off by some email programs; a counter warns you before that happens." },
    { heading: "Who gets left out", body: "Contacts with no email address, or marked \u201cexclude from email sends\u201d on their contact card, are skipped automatically and the count is shown before you start." },
  ] },
  vault: { title: "Password Vault", intro: "A place to keep logins for things the Society uses outside Hestia \u2014 the hosting control panel, social media, the bank's online portal, the domain registrar.", sections: [
    { heading: "Opening it", body: "The first time, you choose a vault password. After that the vault is locked every time you come back to it, and on every app restart. \u201cLock now\u201d locks it immediately and hides anything showing on screen." },
    { heading: "Is it encrypted?", body: "Yes. Every stored password is encrypted by Windows' own secure storage, tied to this computer and Windows account. The vault password is a second layer on top of that \u2014 it stops someone opening the vault just because Hestia happens to be open." },
    { heading: "Adding a login", body: "\u201c+ Add login\u201d saves a name, username, password, website, category, and notes. \u201cGenerate\u201d makes a strong random password for you. Passwords stay hidden until you press SHOW or COPY on that one entry." },
    { heading: "Editing", body: "Leaving the password field blank when editing keeps the existing password \u2014 it only changes if you type a new one." },
    { heading: "If you forget the vault password", body: "There's a reset option on the lock screen that needs you to type RESET to confirm. It clears the lock so you can set a new one; your saved logins are not deleted or altered." },
    { heading: "Backups & moving computers", body: "The vault travels with your regular backup. Because the encryption is tied to this computer and Windows account, restoring onto a different machine (or after a Windows reinstall) may mean re-entering the passwords \u2014 nothing else is affected." },
  ] },
  membership: { title: "Membership", intro: "How your membership program is doing \u2014 dues revenue, who\u2019s current, and renewals coming due. The member records themselves live under People \u2192 Contacts.", sections: [
    { heading: "Statuses", body: ["Active \u2014 paid and current.", "Due \u2014 renewal date has arrived or is close.", "Lapsed \u2014 past due and not renewed.", "Lifetime \u2014 never comes up for renewal."] },
    { heading: "Statuses never change on their own", body: "A renewal date passing might mean someone lapsed \u2014 or that they paid cash at an event and it hasn\u2019t been entered yet. So Hestia never flips a status automatically. Instead the \u201cMembership status review\u201d report shows everyone whose status disagrees with their renewal date (with a grace period you set), and you apply the changes. The Dashboard nudges you when there\u2019s something to review." },
    { heading: "Family memberships", body: "On a contact with a Family level, \u201c+ Add family member\u201d puts someone on that membership: they get the same level, status and renewal date, and stay in step whenever the primary member renews or changes. They count as members (rosters, cards) but owe no dues of their own and get no renewal reminders \u2014 the primary does. Removing someone from the family takes them off the membership." },
    { heading: "Renewal dates and prorated dues", body: "Settings \u2192 Membership Levels \u2192 Renewal dates: either each member renews one term after paying (their anniversary), or everyone renews on one shared date. With a shared date, a new member joining partway through the year is offered prorated dues for the months left \u2014 shown with a \u201cUse prorated amount\u201d button, never applied on its own. Renewing early always continues from the current renewal date, so nobody loses time." },
    { heading: "Levels", body: "Levels and their dues are set under Settings \u2192 Membership Levels. A contact whose level doesn\u2019t match one on that list shows $0 dues everywhere and slips out of level-filtered reports \u2014 their page warns you." },
    { heading: "Renewing someone", body: "\u201cRenew\u201d or \u201cMark dues paid\u201d records the payment, advances the renewal date, and sets them back to Active. The amount is prefilled from their level but you can change it; a $0 renewal is blocked so an unrecognized level can\u2019t quietly record nothing. There\u2019s a dedicated Check number field that\u2019s always available." },
    { heading: "Membership cards", body: "\u201cCard\u201d on a member\u2019s page prints a wallet-sized card (standard 3.375\u2033 \u00d7 2.125\u2033) with your name, theirs, their level, member-since date, and expiry." },
    { heading: "Membership history", body: ["Each time you record or renew a membership, Hestia adds a dated term to the member\u2019s record: joined, renewed, rejoined, upgraded or downgraded. Paying within the grace period (Settings \u2192 Membership Levels) counts as renewing; after it, rejoining. Moving to a level with higher dues is an upgrade. Editing someone\u2019s dates by hand never adds a term.", "Reports \u2192 Membership & contacts \u2192 Membership history (rebuild) fills in earlier years from past dues payments. You see every proposed term before saving; ones it can\u2019t be sure of are marked Unknown, and all rebuilt terms are labelled as rebuilt.", "Membership activity and Renewal rate (first-year members vs. everyone else, complimentary memberships left out) use this history, and the Board Packet shows this year\u2019s numbers.", "If someone renews a little late, Renew offers to continue from their old renewal date instead of the payment date \u2014 your choice, never automatic. When you mark someone lapsed in the status review you can note why."] },
    { heading: "Chasing renewals", body: ["Letters \u2192 Renewal run (or \u201cSend renewal letters\u201d here) sends the usual series of notices: a first notice from 60 days before the renewal date, a second around the renewal date, a final one 30\u201360 days after, then a lapsed appeal every 90 days for up to three years. You can change each window and pick the letter for each stage.", "Each stage lists only members who haven\u2019t renewed and haven\u2019t had that notice yet. Print, then choose Mark as sent \u2014 that\u2019s what keeps them off the list next time. Renewing moves someone\u2019s renewal date forward, so they drop off on their own.", "Covered family members, lifetime members, and anyone marked No contact, No solicitations or deceased are never included. Nothing in the run changes a status."] },
    { heading: "Families", body: "Family memberships can link two contacts to one membership, so each person keeps their own record and contact details while sharing the renewal." },
  ] },
  giving: { title: "Giving", intro: "Record donations, track what each fund has raised, and keep acknowledgements up to date.", sections: [
    { heading: "Recording a donation", body: "Log the amount, date, fund, and payment method. Donations are separate from membership dues \u2014 dues are recorded by renewing a member, not here." },
    { heading: "Receipt numbers", body: "Every donation gets a number like 2026-0041 automatically \u2014 sequential within each year, never reused even after a deletion. It shows on the Giving list, on acknowledgement letters, on year-end statements, and in reports, so a donor can quote it and you can find the gift." },
    { heading: "Acknowledging a gift", body: "\u201cSend ack\u201d prints a thank-you letter with the amount, fund, date, receipt number, and the no-goods-or-services line donors need for taxes \u2014 then asks whether it printed correctly; Mark as sent records the date, which letter was used, and a copy you can reprint, and marks the gift thanked. Pick your own wording under \u201cThank-you letter\u201d at the top of the Giving page \u2014 any Letters template, with {gift_amount}, {gift_fund}, {gift_date}, {receipt_no} and {gift_tax_statement} filled in from the gift. The \u201cAcknowledgments needed\u201d report lists everything still waiting, by donor A\u2013Z; to see the oldest first, print it and choose \u201cDate\u201d under \u201cSort rows by\u201d." },
    { heading: "Tributes", body: "A gift can be marked in honor of or in memory of someone, with a person to notify. Print the tribute notice from the Giving page or the donor\u2019s Giving panel (it never discloses the amount); Mark as sent records \u201cfamily notified\u201d with the date, and until then the Dashboard lists it under Needs attention. The \u201cTribute gifts\u201d report groups them by honoree for the newsletter." },
    { heading: "Pledges", body: ["A contact can have several pledges (Pledges panel on their page): an amount per payment, how often (or one time), an optional total, and a fund. When you record a gift from someone with an open pledge, \u201cToward a pledge?\u201d lets you count it against one.", "The panel shows what\u2019s been paid, the balance and the next payment date. Mark complete or write off the balance when it\u2019s settled. Reports \u2192 Pledges lists them all; Letters \u2192 \u201cPledge payments due\u201d (with {pledge_amount}, {pledge_balance}, {pledge_next_due}) sends reminders; the Dashboard shows payments coming due."] },
    { heading: "Recurring gifts", body: "Tick \u201cRecurring\u201d when you record a monthly, quarterly or yearly gift. The Recurring donors panel on Giving shows when each one\u2019s next gift is expected, and the Dashboard flags any that are more than two weeks late \u2014 nothing is charged or changed, it\u2019s a reminder to check in." },
    { heading: "Entering a stack of checks", body: "Giving \u2192 Enter a batch: set the date, fund, method and appeal once, then type each donor, amount and check number. Put in the deposit slip total and Hestia shows whether the batch matches before you save." },
    { heading: "Funds", body: "Giving \u2192 Funds \u2192 Edit funds: add, rename or remove funds and give each an account code. Renaming moves its gifts with it. Account codes go into the Accounting export for your bookkeeper." },
    { heading: "Importing past gifts", body: "Settings \u2192 Import & Export \u2192 Donations: pick a CSV, check which column is which, and review every row \u2014 who it matched (by email, then exact name), anything Hestia couldn\u2019t match, and possible duplicates of gifts already recorded, which are left out unless you tick them." },
    { heading: "Soft credits", body: "\u201cCredit to\u201d (pick a contact, or type a name) records who should also be recognized for a gift \u2014 the member who asked their employer, the board member who secured a cheque. The money still counts once, to the actual donor; the credited person appears separately in the giving-level report." },
    { heading: "Giving levels", body: "Recognition tiers by total given in a year \u2014 Friend, Supporter, Benefactor, and so on \u2014 set under Settings \u2192 Membership Levels. Separate from membership levels, which are about dues. The \u201cDonors by giving level\u201d report is your donor wall." },
    { heading: "Year-end statements", body: "Letters \u2192 \u201cYear-end statements\u201d builds each donor\u2019s giving summary for the year, with receipt numbers, in one run." },
    { heading: "Getting donations out of Hestia", body: "The contact CSV export doesn\u2019t include gifts. For a spreadsheet of donations, use Reports \u2192 Financial \u2192 Accounting export (CSV), which lists every gift and payment in a date range. A full backup holds everything." },
    { heading: "Donated items (in-kind)", body: "Record donation → Donated items (in-kind): describe what was given, its condition, and the donor’s own estimate of its value (optional). Print receipt gives a Receipt for Non-Cash Contribution. Tick “Also add it to Supplies and Equipment” for things the society will keep and use. In-kind gifts are totaled separately from cash everywhere." },
    { heading: "Appeals", body: "Pick an appeal (a letter, event, or campaign) when you record a gift, or add a new one right there. Manage appeals and their costs in the Appeals panel; Reports → Giving by appeal shows what each raised." },
  ] },
  postcards: { title: "Postcards", intro: "Print postcards for a group of contacts \u2014 your message on one side, their address on the other.", sections: [
    { heading: "How it works", body: "Pick who it goes to (a group or one of your contact lists), set your message, and print. The same rules as Letters, Labels, and Envelopes apply: no card for anyone with no mailing address or one flagged bad, anyone who has died, or anyone whose contact preference is \u201cNo contact\u201d; and couples get one card addressed to both unless you untick \u201cOne per household\u201d." },
    { heading: "Printing tips", body: "Set your printer\u2019s paper size to match the postcard stock and run one as a test before the whole batch. Card stock usually wants the manual feed tray." },
  ] },
  contactlists: { title: "Manage contact lists", intro: "Add, rename, and remove the lists (tags) you sort contacts into \u2014 Member, Donor, Volunteer, or anything you invent.", sections: [
    { heading: "Saved selections", body: "Letters \u2192 Saved selections makes a reusable group from a few conditions \u2014 members or not, status, level, a contact list, renewal date within a window of days, and giving (this year, last year, last year but not this year, ever, never). It appears as \u201cSaved: \u2026\u201d in every mailing picker and is worked out fresh each time, so \u201crenewing 30 to 60 days from now\u201d is always next month\u2019s batch." },
    { heading: "What lists are for", body: "A contact can be on as many lists as you like. Every list appears as \u201cList: \u2026\u201d in the group pickers on Letters, Labels, Envelopes, Postcards, and Batch Email, so a list you build anywhere (for example with \u201cAdd to list\u201d on the Donor retention report) can be mailed straight away." },
    { heading: "Renaming", body: "Renaming a list updates it on every contact that carries it \u2014 you don\u2019t have to re-tag anyone." },
  ] },
  cleanup: { title: "Contact cleanup", intro: "Find and fix duplicate or incomplete contact records.", sections: [
    { heading: "Compare & merge", body: "When two records look like the same person, compare them side by side and merge. Merging keeps one record and folds the other\u2019s details into it." },
    { heading: "Before you merge", body: "Merging can\u2019t be undone, so check you\u2019re looking at the same person and not, say, a parent and child sharing an address. Back up first if you\u2019re working through a long list." },
  ] },
  boilerplate: { title: "Grant boilerplate", intro: "The text you reuse in every grant application \u2014 mission statement, EIN, history, board list \u2014 kept in one place.", sections: [
    { heading: "Why it\u2019s here", body: "Write it once and pull it into any application instead of retyping or hunting through old files for the current wording." },
    { heading: "Keeping it current", body: "Review it when your board, budget, or programs change \u2014 stale boilerplate has a way of reaching a funder." },
  ] },
  documents: { title: "Documents", intro: "A central library for your files — grants, financials, programs, legal records, and board materials.", sections: [
    { heading: "How files are stored", body: "Files are copied into a documents folder on this computer (next to your data). The app keeps only a small record of each, so backups and autosave stay fast. Use “Open folder” to see the actual files." },
    { heading: "Adding & opening", body: "“Add document” opens a file picker — choose one or more files and they're copied in. Click a row to open the file in its normal program." },
    { heading: "Folders and tags", body: "Put each document in a folder and give it tags, then filter the list by either. Change them anytime in the document's details." },
    { heading: "Removing", body: "The ✕ on a row deletes the stored file from this computer, which can't be undone. Keep backups of important originals elsewhere." },
    { heading: "Searching inside documents", body: ["Hestia reads the words in every document you add: PDFs, Word and Excel files, text files, and scanned pages and photos (by recognizing the printed letters, called OCR). The search box then finds documents by what they say, not just their name, and shows the line it found.", "Reading happens on this computer in the background; nothing is sent anywhere. A scanned page takes a second or two. “Scanned text 92%” on a row says how sure the reader was; below 70% expect some wrong words, and handwriting mostly isn't read.", "Documents added before this feature need reading once: use “Read all” in the bar at the top. The Text button in a document's details shows the words Hestia read."] },
    { heading: "Scan folder and Inbox", body: ["Choose the folder your scanner saves to as the scan folder. Hestia looks in it every 20 seconds or so, copies each finished file in, and moves the original to an Imported folder inside it, so nothing is deleted and nothing comes in twice.", "New files wait in the Inbox. Open one with File it: Hestia suggests the date written on it, who it's from, its type, folder and tags (learned from documents you've already filed), and contacts named in it. Each suggestion has its own Accept button; nothing is filed until you click File it.", "Hestia doesn't connect to email. To bring in an attachment, save it into the scan folder."] },
    { heading: "From, Type and Date", body: "Each document can say who it's from, what kind of document it is (letter, deed, invoice…), and the date written on it, which is often much older than the day it was added. Sort by “Date on the document” to put old records in order." },
  ] },
  visitors: { title: "Visitor Log", intro: "Daily museum attendance — the numbers grant applications and annual reports ask for.", sections: [
    { heading: "Sign-in sheet", body: ["Print sign-in sheet gives the front desk a landscape sheet: name, email, phone, ZIP, adults / children / seniors, first visit, member #, and boxes for membership information, the newsletter and volunteering, plus the school or tour group, how they heard about you, staff notes, and an invitation to join with your levels and dues.", "Enter a sign-in sheet types a filled-in sheet back in, one line at a time. Each person is matched by member #, email or exact name (or added as a new contact on the Visitor list), their party is counted in the day\u2019s visitors, and the ticked boxes put them on the Membership prospect, Newsletter and Volunteer lists \u2014 send the prospects a membership letter from Letters."] },
    { heading: "Recording", body: "Enter the date and how many adults, children, and seniors came in. A school or tour group goes in the group fields with its size. Several entries on one day are fine — morning and afternoon counts, or one line per group." },
    { heading: "Member visits", body: "Type a member number (or scan their card, then press Enter) or find them by name, enter how many came, and Record visit. Hestia shows whether their membership is current, counts the visit in the day\u2019s totals, and puts it on the member\u2019s record \u2014 a quick way to see whether members are using their membership." },
    { heading: "Where the numbers show up", body: ["This year and last year totals at the top of the page (fiscal year, if you set one under Settings → Organization).", "Print summary gives a month-by-month table.", "The Annual Report and Reports → Year over year include visitor totals."] },
  ] },
  research: { title: "Research Requests", intro: "Questions from the public, genealogists, and researchers — who asked, what they need, and what you sent back.", sections: [
    { heading: "Working a request", body: "Add who asked (pick an existing contact or type a name), the topic, and details. Move the status along as you work it; set it to Answered when done and note what you found and sent." },
    { heading: "Fees", body: "“Fee paid” is a note on the request only. To count a research fee in your financial reports, also record it as a payment or gift." },
    { heading: "Reminders", body: "The Dashboard flags requests still open after two weeks. Answered requests are counted in the Annual Report." },
  ] },
  settings: { title: "Settings", intro: "Organization info, membership levels, point-of-sale options, letter templates, letterheads, notifications, import/export, backups, recently deleted, custom fields, and this help.", sections: [
    { heading: "Undo and redo", body: "↶ Undo in the menu (or Ctrl+Z) takes back your last change anywhere in Hestia \u2014 an edit, a delete, an import, a restore \u2014 one step at a time, up to 50 steps; ↷ Redo (Ctrl+Y) puts it back. After a change made with a button, a short note at the bottom says what was saved, with an Undo button, for 10 seconds. While you\u2019re typing in a box, Ctrl+Z undoes the typing instead. The history lasts until Hestia is closed. Not undone: the activity log, display settings, Document Center files, and the password vault." },
    { heading: "Recently deleted", body: "Deleted contacts, gifts, and dues payments wait in Settings → Recently deleted until you restore them or empty the list. Restoring a contact also puts back their volunteer hours, shift sign-ups, event registrations, and spouse, family, and organization links." },
    { heading: "How long automatic backups are kept", body: "A backup is made every day. Daily backups are kept for 30 days. Every 30 days one of them is also saved as a milestone, and milestones are kept for 2 years. Anything older is deleted automatically, here and in the second backup folder. Backups you save yourself with \u201cCreate backup file\u201d are never deleted." },
    { heading: "Members or supporters", body: "Settings \u2192 Organization \u2192 What to call the people who pay dues switches every screen, report, receipt, card and pop-up between \u201cmember\u201d and \u201csupporter\u201d. It changes the word only; the panel explains the legal difference (Texas nonprofit members have rights set by the bylaws; the word in Hestia doesn\u2019t change anyone\u2019s status) and that IRS treatment is the same either way." },
    { heading: "Second backup location", body: "Automatic backups are saved on this computer and, if you choose a second folder (USB drive, OneDrive, network folder), copied there too — so a failed hard drive doesn’t take the backups with it. Settings → Backup & Restore shows when the last copy succeeded." },
    { heading: "Using Hestia on two computers", body: "Backup & Restore → Where your data lives can move the data to a shared folder both computers can reach. Only one computer can make changes at a time; the other opens read-only and says who has it open. A network share works best; with OneDrive or Google Drive, close Hestia on one computer and let it finish syncing first." },
    { heading: "Password to open Hestia", body: "Optional. When it’s on, Hestia asks for the password at start-up and whenever someone clicks Lock in the menu. It screens the app on a shared computer; it is separate from the Password Vault’s own password." },
    { heading: "Fiscal year", body: "Settings → Organization → Fiscal year starts. Reports’ This/Last year buttons, Year over year, donor retention, and the Visitor Log totals all follow it." },
    { heading: "Backups", body: "Back up regularly. A backup is the complete, lossless copy of everything \u2014 contacts, donations, payments, documents, your password vault, and settings. It holds relationships and files that a CSV export can\u2019t." },
    { heading: "Backup vs. CSV export", body: "Import & Export handles plain CSV for contacts, memberships, catalog, and inventory \u2014 good for spreadsheets and mail houses. Donations, payments, and everything else only travel in a full backup. Use CSV to move lists; use Backup to protect your data." },
    { heading: "Organization info", body: "Your name and address here feed letterhead, envelope return addresses, receipts, and the {org_name} merge field \u2014 so it\u2019s worth filling in completely." },
    { heading: "Notifications", body: "Choose what raises a desktop alert and the bell badge: renewals coming due, task deadlines, document review dates, committee meetings, donations needing a thank-you." },
    { heading: "Theme", body: "Settings \u2192 Theme shows all 80 themes (40 dark, 40 light) as small pictures of Hestia in each theme\u2019s colours. Switch between Dark and Light, narrow by background style (dim and low-glare to true black; warm cream to bright daylight), and click a card to use it \u2014 the app changes at once. The side or top menu choice is on the same tab." },
    { heading: "Mailing history", body: "After any letters, labels, envelopes, postcards, thank-you or tribute notice prints, Hestia asks whether it came out right. Mark as sent puts a dated entry on each person\u2019s timeline (closing an email batch offers the same for the messages you opened). Not now records nothing, so a misprint never counts. The Renewal run uses this history to know who has already had each notice." },
    { heading: "Email", body: "There is no email setup. Hestia never sends mail itself \u2014 Email in batches (on Letters) and Batch Email hand each message to your computer\u2019s own email program, already addressed and filled in, and you press send there." },
  ] },
};
// ── Research requests ──
const RESEARCH_STATUSES = ["New", "In progress", "Waiting on requester", "Answered", "Closed"];

// ── exports ──
export { NAV_GROUPS, HELP, RESEARCH_STATUSES };
