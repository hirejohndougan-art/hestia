// The Claude connector's tools as Claude sees them (names, descriptions, inputs).
// Used by the stdio bridge (hestia-mcp.js) for tools/list and by the app's local server.
// The tools themselves run inside Hestia's window: src/lib/claudetools.js.

const COLLECTION_NAMES = ["contacts", "gifts", "payments", "events", "tasks", "committees", "grants", "grant_opportunities", "funders", "boilerplate", "calendar_events", "volunteers", "volunteer_shifts", "volunteer_hours", "shop_items", "supplies", "appeals", "visitor_log", "research_requests", "deposits", "membership_levels", "giving_tiers", "letter_templates", "letterheads", "contact_fields", "saved_selections", "mail_log", "documents", "document_folders", "document_rules", "document_fields", "document_views", "recently_deleted", "sales", "drawer_closeouts", "activity_log"];
const SETTING_NAMES = ["organization", "register", "register_discounts", "grant_template", "envelopes", "labels", "contact_lists", "default_task_assignee", "backups"];
const PAGES = ["dash", "calendar", "notifications", "history", "contacts", "lists", "connections", "membership", "giving", "volunteers", "committees", "tasks", "events", "grants", "pos", "catalog", "inventory", "letters", "batchemail", "envelopes", "mailings", "postcards", "documents", "vault", "visitors", "research", "objects", "reports", "settings", "help"];

const collection = { type: "string", enum: COLLECTION_NAMES, description: "Which kind of record. hestia_overview describes each one." };
const request = { type: "string", description: "What the person asked for, in a few words. Shown beside this change in Hestia's Change history." };
const date = (what) => ({ type: "string", description: `${what} (YYYY-MM-DD)` });
const obj = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const DESTROY = { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false };

const TOOLS = [
  { name: "hestia_overview", title: "Overview of Hestia", annotations: READ,
    description: "Start here. The organization, today's date, how many records of each kind there are, membership and giving at a glance, upcoming events, and what every collection and setting holds. Hestia is the Dickinson Historical Society's membership, fundraising, events, volunteers, grants, shop and document app.",
    inputSchema: obj({}) },
  { name: "describe_collection", title: "Describe a collection", annotations: READ,
    description: "The fields records in a collection actually use, how many records have each, and an example value. Use before creating or updating records you haven't seen.",
    inputSchema: obj({ collection }, ["collection"]) },
  { name: "list_records", title: "Find records", annotations: READ,
    description: "Search and list records in any collection. search matches words anywhere in a record (names, notes, addresses…). where filters by field: {\"level\": \"Family\"}, {\"amount\": {\"gte\": 100}}, {\"date\": {\"gte\": \"2026-01-01\", \"lte\": \"2026-06-30\"}}, {\"tags\": \"Board\"} (lists match any item), {\"email\": {\"exists\": false}}, {\"notes\": {\"contains\": \"photo\"}}, {\"status\": {\"not\": \"lapsed\"}}. Contacts carry a computed name. Up to 200 per call; use offset for more.",
    inputSchema: obj({ collection, search: { type: "string" }, where: { type: "object", description: "Field filters (see description)." }, sort: { type: "string", description: "Field to sort by." }, descending: { type: "boolean" }, limit: { type: "integer", minimum: 1, maximum: 200 }, offset: { type: "integer", minimum: 0 }, fields: { type: "array", items: { type: "string" }, description: "Only return these fields (plus id)." } }, ["collection"]) },
  { name: "get_record", title: "Get one record", annotations: READ,
    description: "One record in full. For a contact, also their gifts, payments, membership status and dues, family, tasks, events, linked documents, volunteer hours and mailings.",
    inputSchema: obj({ collection, id: { type: "string" } }, ["collection", "id"]) },
  { name: "get_settings", title: "Read settings", annotations: READ,
    description: "Hestia's settings: organization details, register, discounts, grant template, envelope and label alignment, contact lists, default task assignee, backups. Omit name for all of them.",
    inputSchema: obj({ name: { type: "string", enum: SETTING_NAMES } }) },
  { name: "membership_renewals", title: "Membership renewals", annotations: READ,
    description: "Members whose renewal date is within the next N days (default 30), and those already past it who aren't marked lapsed, with what their dues are.",
    inputSchema: obj({ within_days: { type: "integer", minimum: 1, maximum: 730 }, include_past: { type: "boolean", description: "Include members already past their renewal date (default true)." } }) },
  { name: "giving_summary", title: "Giving summary", annotations: READ,
    description: "Total gifts between two dates, grouped by month, donor, appeal, fund or method. Defaults to this year so far by month.",
    inputSchema: obj({ from: date("Start"), to: date("End"), group_by: { type: "string", enum: ["month", "donor", "appeal", "fund", "method"] } }) },
  { name: "get_calendar", title: "Calendar", annotations: READ,
    description: "Everything on Hestia's calendar between two dates (default the next 30 days): calendar entries, events, tasks due, grant deadlines and reports, membership renewals.",
    inputSchema: obj({ from: date("Start"), to: date("End") }) },
  { name: "fill_letter", title: "Fill in a letter", annotations: READ,
    description: "A letter template filled in for one contact (merge fields replaced), as plain text, to review or quote. Printing and mailing are done by a person in Hestia (show_in_hestia page letters).",
    inputSchema: obj({ template: { type: "string", description: "Template name or id." }, contactId: { type: "string" } }, ["template", "contactId"]) },
  { name: "search_documents_text", title: "Search inside documents", annotations: READ,
    description: "Search the words inside every Document Center file (typed text and scans read by OCR). Returns matching documents with a snippet.",
    inputSchema: obj({ query: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 50 } }, ["query"]) },
  { name: "read_document_text", title: "Read a document", annotations: READ,
    description: "The words in one Document Center file (all of it, or one page of a multi-page scan).",
    inputSchema: obj({ id: { type: "string", description: "The document's id (from list_records documents or search_documents_text)." }, page: { type: "integer", minimum: 1 } }, ["id"]) },
  { name: "list_vault_logins", title: "Password Vault names", annotations: READ,
    description: "Which logins are saved in the Password Vault: name, username, website, category. Passwords and notes are never available.",
    inputSchema: obj({}) },
  { name: "list_changes", title: "Change history", annotations: READ,
    description: "Recent entries in Hestia's Change history (every change, by people or by Claude), newest first, with what each touched and whether it can be undone.",
    inputSchema: obj({ by: { type: "string", enum: ["claude", "people"] }, search: { type: "string" }, limit: { type: "integer", minimum: 1, maximum: 100 } }) },

  { name: "create_record", title: "Add a record", annotations: WRITE,
    description: "Add a record to a collection. Contacts need first + last (or org). Gifts need amount (and usually date, contactId, method); a receipt number is assigned. Payments need amt. Dates as YYYY-MM-DD. Documents are added with add_document. The change is saved at once and can be undone.",
    inputSchema: obj({ collection, record: { type: "object", description: "The new record's fields." }, request }, ["collection", "record"]) },
  { name: "update_record", title: "Change a record", annotations: WRITE,
    description: "Change fields on one record. Only the fields given change; null removes a field. For the same change on several records use update_many. Renaming a contact also updates the name shown on their gifts; editing a family's primary member updates the family. Saved at once; can be undone.",
    inputSchema: obj({ collection, id: { type: "string" }, changes: { type: "object" }, request }, ["collection", "id", "changes"]) },
  { name: "update_many", title: "Change many records", annotations: WRITE,
    description: "Make the same change on many records at once (up to 500), as one step that one undo_change puts back. Choose them with ids, or with where (the same filters as list_records). dry_run: true shows what would change without changing it; use it and tell the person the count before a large change.",
    inputSchema: obj({ collection, ids: { type: "array", items: { type: "string" } }, where: { type: "object", description: "Field filters, as in list_records." }, changes: { type: "object", description: "Fields to set on every one (null removes a field)." }, dry_run: { type: "boolean" }, request }, ["collection", "changes"]) },
  { name: "create_many", title: "Add many records", annotations: WRITE,
    description: "Add up to 500 records to one collection as one step. Every record is checked first; if one is wrong, none are added. Same rules as create_record. Look for people already in Hestia first.",
    inputSchema: obj({ collection, records: { type: "array", items: { type: "object" }, minItems: 1, maxItems: 500 }, request }, ["collection", "records"]) },
  { name: "merge_contacts", title: "Merge two contacts", annotations: DESTROY,
    description: "Merge two records for the same person or organization, as Clean up contacts does. keepId stays; removeId's gifts, payments, volunteer hours, sign-ups, tasks, lists and links move to it, blanks are filled from it, and it goes. fields picks a value where they differ (e.g. {\"email\": \"new@example.org\"}). The answer lists any values not kept. Ask the person before merging.",
    inputSchema: obj({ keepId: { type: "string" }, removeId: { type: "string" }, fields: { type: "object" }, request }, ["keepId", "removeId"]) },
  { name: "change_list", title: "Rename or remove a list or fund", annotations: DESTROY,
    description: "Rename a contact list or a fund everywhere it is used (contacts, saved selections, gifts), or remove it with remove: true. Removing a contact list takes everyone off it; no contacts are deleted. Ask the person before removing.",
    inputSchema: obj({ kind: { type: "string", enum: ["contact_list", "fund"] }, from: { type: "string", description: "The name it has now." }, to: { type: "string", description: "The new name." }, remove: { type: "boolean" }, request }, ["kind", "from"]) },
  { name: "delete_record", title: "Delete a record", annotations: DESTROY,
    description: "Delete one record. Contacts, gifts, payments, events and documents go to Recently deleted (restore_deleted brings them back); a deleted contact's links, event registrations and volunteer hours are removed with them, as on the Contacts page. Anything can also be undone with undo_change. Ask the person before deleting.",
    inputSchema: obj({ collection, id: { type: "string" }, request }, ["collection", "id"]) },
  { name: "restore_deleted", title: "Restore from Recently deleted", annotations: WRITE,
    description: "Put back a contact, gift, payment, event or document from Recently deleted (list_records recently_deleted for the id).",
    inputSchema: obj({ id: { type: "string" }, request }, ["id"]) },
  { name: "update_setting", title: "Change a setting", annotations: WRITE,
    description: "Change one of Hestia's settings. For settings that are a set of fields (organization, register, backups…) give changes; for lists (contact_lists, register_discounts) give the whole new value.",
    inputSchema: obj({ name: { type: "string", enum: SETTING_NAMES }, changes: { type: "object" }, value: {}, request }, ["name"]) },
  { name: "record_membership_payment", title: "Renew a membership", annotations: WRITE,
    description: "Record membership dues paid, the way the Renew button does: the contact becomes active, their renewal date moves on by the level's term (from the current renewal date if renewing early), the term is added to their history, a member card is marked to print, and the payment is recorded. amount defaults to their dues.",
    inputSchema: obj({ contactId: { type: "string" }, amount: { type: "number" }, date: date("Date paid (default today)"), method: { type: "string", description: "Cash, Check, Card…" }, checkNumber: { type: "string" }, level: { type: "string", description: "Change their level too." }, renews: date("Override the new renewal date"), note: { type: "string" }, request }, ["contactId"]) },
  { name: "register_for_event", title: "Register for an event", annotations: WRITE,
    description: "Add a registration to an event, for a contact (contactId) or someone not in Contacts (name). count is the size of the party: each person gets an entry (Guest of ...). paid: true records one ticket per person at the event's price as payments. Anyone past the event's capacity goes on the waitlist and no payment is recorded for them.",
    inputSchema: obj({ eventId: { type: "string" }, contactId: { type: "string" }, name: { type: "string" }, count: { type: "integer", minimum: 1 }, paid: { type: "boolean" }, method: { type: "string", description: "How the ticket was paid: Cash, Check, Card… (default Cash)" }, checkNumber: { type: "string" }, request }, ["eventId"]) },
  { name: "log_volunteer_hours", title: "Log volunteer hours", annotations: WRITE,
    description: "Record hours a volunteer worked.",
    inputSchema: obj({ contactId: { type: "string" }, hours: { type: "number" }, date: date("Date worked (default today)"), task: { type: "string" }, note: { type: "string" }, request }, ["contactId", "hours"]) },
  { name: "add_document", title: "Add a file to the Document Center", annotations: WRITE,
    description: "Copy a file from this computer into the Document Center, with its details. Its words are read (OCR for scans) in the background.",
    inputSchema: obj({ path: { type: "string", description: "Full path of the file on this computer." }, name: { type: "string" }, folderId: { type: "string" }, tags: { type: "array", items: { type: "string" } }, description: { type: "string" }, correspondent: { type: "string", description: "Who it's from." }, docType: { type: "string" }, docDate: date("Date on the document"), asn: { type: "integer", description: "Archive number." }, linkContactId: { type: "string" }, request }, ["path"]) },
  { name: "undo_change", title: "Undo a change", annotations: WRITE,
    description: "Undo one change from Hestia's Change history (default: the most recent change by Claude). If a record it touched was changed again since, nothing is undone unless force is true.",
    inputSchema: obj({ changeId: { type: "string" }, force: { type: "boolean" } }) },
  { name: "backup_now", title: "Back up now", annotations: WRITE,
    description: "Make a backup of all Hestia data now (to the backup folders set in Settings).",
    inputSchema: obj({}) },
  { name: "show_in_hestia", title: "Show in Hestia", annotations: READ,
    description: "Bring Hestia to the front on this computer, open at a page (and a record), so the person can see, print or finish something there.",
    inputSchema: obj({ page: { type: "string", enum: PAGES }, recordId: { type: "string" } }, ["page"]) },
];

module.exports = { TOOLS, COLLECTION_NAMES, SETTING_NAMES, PAGES };
