# Hestia — Handoff Document

_Last updated: 2026-06-27 (session 4: full email client merge + Correspondence nav + menu layout toggle). Read this top-to-bottom before touching anything._

> **2026-06-27 — branches were reconciled.** The work had split across two zips:
> one had the volunteer→contacts merge + envelope alignment; the other had the
> contacts O(n) perf fix + async/saveSync autosave. Neither had both. They were
> merged into one correct base (this one) and verified by build + render smoke
> tests of Contacts, Volunteers, Envelopes, and the new Documents page together.
> **Still missing / to rebuild: the autodetecting email setup wizard**
> (`detectEmail`) — it existed only in a workspace that was lost and is in NO
> surviving zip; email setup here is the older provider-picker version.
> After any packaging, sanity-check feature markers are all present:
> `migrateVolunteers`, `DEFAULT_ENV_SETTINGS`, `nameGroups`, `saveSync`, `Documents`.
>
> **Document Center (new, 2026-06-27).** Real file library. Files are copied to
> `userData/documents/` on disk; only metadata lives in the `documents[]` JSON
> array (id, name, storedName, ext, size, sizeLabel, added, category,
> description) — keeps autosave fast. Main-process IPC: `addDocument` (native
> multi-file picker → copies files in → returns metadata), `openDocument`
> (`shell.openPath`), `deleteDocument` (unlinks the file), `openDocumentsFolder`.
> All exposed in preload. Renderer: `Documents` component (nav: Office →
> Documents) with stat strip, search + category filter, per-row category select,
> open-on-click, delete. Categories are a fixed set (`DOC_CATEGORIES`: grant /
> financial / program / legal / board). No record linking (deliberate). Wired
> into load/snapshot/autosave-deps/applyFullRestore like other persisted keys.

This document carries the full working context for **Hestia** across Claude chat
sessions. If you are a fresh Claude picking this up: read this, then run the
verification pipeline (bottom of this doc) before making any change.

---

## 1. What Hestia is

Hestia is a standalone **Electron + React** desktop app for a small historical
society (the Dickinson Historical Society, displayed in-app as "Galveston County
H.S." historically — now blank by default, see §6). It handles membership/CRM,
fundraising, donors, point-of-sale, inventory, events, grants, committees,
tasks, labels, envelopes, letters, and reports.

It is the **community companion to Polybius** (a separate archival catalog app).
Key boundary: **Hestia is read-only over Polybius data and never writes to it.**
Hestia owns its own data (contacts, memberships, donations, payments, sales,
events, etc.).

The whole app is **one large file**: `src/HestiaApp.jsx` (~7,230 lines). This is
intentional — do not split it without a very good reason. Components are plain
functions; shared primitives live near the top.

## 2. Who you're working with

- **John Dougan**, archivist. Terminal novice on Windows 11 — give exact,
  copy-paste-ready PowerShell, one step at a time.
- Communicates tersely; expects you to infer intent and act. Pushes back
  immediately and clearly when output is wrong.
- Uploads screenshots for layout problems.
- **Values honesty over reassurance.** If you cannot reproduce or verify
  something, say so plainly. Do not claim a fix works when you've only verified
  it compiles. Distinguish "I verified the logic" from "confirmed on your
  machine."

## 3. The stack & architecture

- Vite + React 18, electron-builder + NSIS installer.
- Persists to `%APPDATA%\Hestia\hestia-data.json` via an IPC bridge
  (`window.hestia` exposed by `electron/preload.js`).
- SMTP email config in `%APPDATA%\Hestia\hestia-email.json`; sending via
  **nodemailer** (Electron main process only — `electron/main.js`).
- appId `org.dickinsonhistoricalsociety.hestia`.
- Shared UI primitives (top of HestiaApp.jsx): `Page, Panel, btn, Badge, Stat,
  Field, Select, Th, Td, KV, lblS(T), tiny(T), two, money(), fmtDate(),
  fmtPhone(), fullName(), printHTML()`. Plus the help system: `HelpModal`,
  `Tip`, `HELP` dictionary, `HelpOverview`.

### Hard-won platform rules (these WILL bite you)
- **`window.prompt` does NOT work in Electron.** Silently does nothing. Use an
  in-app modal instead. (All instances fixed — see §5.)
- **`window.open` does NOT work in Electron.** Use the in-app `printHTML(...)`
  pipeline for printing, or an in-app modal/overlay for viewing. (All instances
  fixed — see §5.)
- Disk write in `writeData` (main.js) is **synchronous** (atomic temp-then-
  rename). Safe, but don't call it on every keystroke — see the debounced
  autosave in §5.
- Email/SMTP, PDF, real print preview, and `window.hestia` persistence ONLY work
  in the installed desktop app, NOT the browser mockup.

### Data model / persistence
Each persisted key needs BOTH a loader AND a line in the top-level
`applyFullRestore`. Keys: contacts, catalog(=stock), inventory, levels,
donations, payments, drawerHistory, letterTemplates, contactTags, letterLogo,
orgInfo, letterheads, volunteers, shifts, volHours, salesHistory, events,
grants, grantBoiler, grantConfig, calEvents, posSettings, discounts, tasks,
committees, mainTeamUser, envSettings, documents, mailSettings,
settings:{dark,backupCfg,openGroup,navCollapsed,navMode}.
- `documents` = Document Center metadata only (real files live on disk in
  userData/documents/; see §5).
- `mailSettings` = email-client options (sync, archiving, notifications,
  signature, spam threshold/rules, backup retention). The email client's
  ACCOUNTS + cached MESSAGES live in their OWN storage (userData settings.json +
  accounts/), NOT in hestia-data.json — so they're outside this list by design.
- `navMode` = "side" | "top" (main menu layout).

### Volunteers — UNIFIED into contacts (done 2026-06-26)
A volunteer is now simply a **contact tagged "Volunteer"** carrying a `.vol`
detail object (roles, skills, days, freq, startDate, bgCheck, buddy, causes, joy,
emergency contact, notes, status). Contacts are the single source of truth.
- Assignment to tasks/committees/events still auto-applies the Volunteer tag
  (`ensureVolunteerTag`).
- The Volunteers page is a contact-backed view (roster/schedule/hours); the rich
  fields are edited on the contact page ("Volunteer details" panel). `volHours`
  and `shifts` key on contact ids.
- Old separate `volunteers[]` profiles are migrated once on load by
  `migrateVolunteers()` (match by email→name, else new contact; idempotent; runs
  in both load and applyFullRestore). The `volunteers[]` array is retired (kept
  empty in the snapshot for back-compat). See §5 for details.

### Merge fields (letters)
`mergeLetter(body, contact)` replaces `{placeholder}` tokens. Fields are in
`LETTER_FIELDS`. Non-React helpers read app state via module-level mirrors:
`let LEVELS` and `let ORG_NAME`, both kept in sync in the main component
(search `LEVELS = levels`). `{org_name}` resolves from `ORG_NAME`.

## 4. Navigation structure

`NAV_GROUPS` near top of file drives BOTH layouts. **Two layouts**, chosen in
Settings → Organization → Appearance → "Menu layout" (persisted as `navMode`):
- **Side menu** (default): collapsible accordion sections (one open at a time;
  auto-opens the section for the current page). Collapsible to an icon rail.
- **Top menu** (`TopNav` component): horizontal bar; standalone items are direct
  buttons, grouped sections are click-to-open dropdowns. Root container flips to
  `flexDirection: column` when active; `<main>` height becomes
  `calc(100vh - 52px)`. On narrow/mobile widths the menu is ALWAYS the slide-out
  drawer regardless of `navMode`.

Current groups/items:
- Dashboard (standalone)
- Calendar (standalone)
- **People**: Contacts, Volunteers, Committees, Tasks
- **Fundraising**: Events, Grants
- **Store**: Register, Shop Catalog  *(Start & End Day removed from menu
  2026-06-27 — still reachable via a button on the Register/POS page)*
- **Correspondence**: Email, Letters, Envelopes, Labels  *(new group 2026-06-27)*
- **Office**: Non-Store Inventory, Documents, Records & Reports
- Settings (standalone)
- Help (standalone, ❓)

A nav item may carry `badge: "<key>"`; the side nav and `TopNav` both look the
key up in a badges map (e.g. `unreadMail`, volunteer prospects).

## 5. What was done in the most recent sessions (newest work)

### Session 4 (2026-06-27): full email client merged into Hestia

John uploaded a standalone SiteGround IMAP/SMTP email client
(`email-project-1.zip`) and asked for FULL feature parity INSIDE Hestia (one app,
one window). Done in vertical slices (backend + bridge + UI per capability). See
**EMAIL-APP-NOTES.md** in this package for the deep architecture/how-it-works
writeup and the CommonJS↔ESM trap.

**Backend (ported, verified):** 5 service modules in `electron/mail/`
(storage, imapService, smtpService, archiveService, backupService) + 14 pure-
logic modules in `src/mailcore/` (mailconfig, mailbox, addresses, archive,
signatures, templates, search, spam, contacts, backup, unsubscribe, drafts,
images, richtext, maintenance). New deps: `imapflow`, `mailparser`, `adm-zip`
(nodemailer already present). **64 IPC channels** total: 12 registered directly
in `electron/main.js` (Phase-1: accounts/folders/sync/getMessages/setSeen/
detect/test/dataFolder) + 52 in `electron/mail/handlers.js`
(`registerMailHandlers({ipcMain,dialog,shell,BrowserWindow,Notification,app})`,
extracted from the email app's `registerIpc()` with Phase-1 dupes stripped and
bareword `mainWindow`→`mainWindow()` accessor). All exposed in preload as
**`window.api.*`** (separate from `window.hestia.*`), `{ok,data|error}` contract.
Verified: 13 ported core test suites pass (141 assertions); handlers.js loads +
registers all 52 under mocked electron; builds from scratch.

**UI (in `HestiaApp.jsx`, Hestia's `T.*` idiom):** `Email` page (3-pane:
folders | list | reader) with real account load, `MailSetupModal` (detect/test/
add/remove accounts), per-folder sync, read + markRead, star. `RichComposeModal`
(contentEditable + execCommand toolbar; To/Cc/Bcc, attachments, send, send-later/
schedule, save-as-template, signature auto-insert via `sigHtml()`/`openCompose`).
Full reader toolbar (reply / reply-all [context-aware on toList/ccList] / forward
/ archive / move / spam / PDF / print / delete→trash / delete-forever). Remote-
image blocking bar. Attachment save buttons. Bulk select (checkboxes, select-all,
bulk trash/move/spam) + empty trash/spam. Advanced search panel
(from/to/subject/body/has-attachment/unread). Drafts folder expands into clickable
"Draft - {subject}" sub-items. Account switcher (folder column, when >1). New-mail
desktop notifications. `MailToolsModal` (📇 Tools button) tabs: Address book
(CRUD + vCard/CSV), Templates, Unsubscribe (scan + bulk open), Spam filter (model
status + training; reader ⊘Spam/✓Not-spam call `spamTrain`). Settings cog (top-
right of Email) jumps to Settings → Email via `goSettings("email")`.

**Settings → Email** is now sub-tabbed: "Mail client" (`MailClientSettings`,
persists `mailSettings`) + "Letter sending (SMTP)" (the older `EmailSettings`,
used by mail-merge letters — kept separate, different purpose).

**Nav:** new **Correspondence** group (Email, Letters, Envelopes, Labels);
Register moved under Store; Start & End Day removed from the menu. **Menu layout
toggle** (side vs top) added — see §4.

**NOT verifiable in the sandbox / still open:** every LIVE mail operation
(login, IMAP sync, SMTP send, archive/move/delete/empty against the server) is
UNVERIFIED — only confirmable on John's Windows machine vs the real SiteGround
account. #1 likely snag: server folder names must map to Sent/Drafts/Trash/Spam
(SiteGround may use `INBOX.Sent`); see EMAIL-APP-NOTES.md §7. The old
provider-picker email setup (NOT the lost `detectEmail` autodetect wizard) is
what's present for letter SMTP.


**Data operations on John's roster (2026-06-27)** — performed on a backup JSON
(`hestia-backup-2026-06-27.json`, 377 contacts), NOT in-app; John restores the
result. Verified each time that only the intended field changed (diffed
original vs modified):
- Set **228** blank-`level` contacts to "Individual." All 228 were tagged
  Member / type Individual / status due / had a join date — real members missing
  a level, not vendors. → `hestia-backup-2026-06-27-updated.json`.
- Then set **all 377** Member contacts to status **"lapsed"** (was all "due").
  Deliberate roster reset to a clean baseline; John re-activates as people pay.
  No lifetime members existed to protect. → `hestia-backup-2026-06-27-lapsed.json`
  (this file also carries the level change above — it's the cumulative dataset).
- Status meanings confirmed from code for John: **due** = current member, payment
  owed, orange, button "Mark dues paid", counted in dashboard "members due";
  **lapsed** = expired/dropped, red, button "Renew now", own report filter. Both
  count as owing dues and both appear in the "members with dues due" mail-merge.

All of the following is **built, verified, and packaged**:

**Navigation reorg** — grouped People / Fundraising / Store / Office into
collapsible sections with standout headers; moved Committees up to top-level
within People.

**Calendar — add task** — "+ Task" button in the Calendar header opens
`CalTaskModal` (title, description, priority, due prefilled to the cursor day,
assign to volunteer/committee). Writes into the shared `tasks` list, so it shows
on both the Calendar (teal chip) and the Tasks page.

**Events — committee/volunteer assignment** — `EventAssignments` component on the
event detail page. Assign committees (toggle chips) and volunteers (search-to-
add, auto Volunteer-tag). Distinct from attendee registrations. Assignments
print on the roster. Event data model gained `committeeIds` / `volunteerIds`.

**Page header layout fix** — the shared `Page` header bunched the description
into a skinny column when a page had many action buttons (e.g. Calendar has 7).
Fixed: text block `flex: 1 1 300px, minWidth: 0`; action group wraps and
right-aligns; header wraps. Also hardened `Panel` header similarly.

**Help system (1+2+3)** — three layers:
1. Per-page "?" button in the `Page` header → `HelpModal` with that page's help.
2. Targeted inline `Tip` tooltips (added where genuinely needed, e.g. Tasks
   "Assign to person"; most spots already had inline explanations).
3. **Help** as a standalone sidebar item + a tab in Settings. Both render
   `HelpOverview`, which has: a search box, a **dropdown** to pick a page, and a
   default **Overview landing page** ("start here" + "How Hestia fits
   together"). Search narrows the dropdown / jumps to first match.
   All help text is in one central `HELP` dictionary keyed by page id.

**Org name genericized everywhere** — the hardcoded "Galveston County Historical
Society" was removed app-wide. `DEFAULT_ORG_INFO.name` is now `""`. The sidebar
header/footer show the org name only when set (blank otherwise). Letter/invoice
templates use the `{org_name}` merge field. Gift-acknowledgment, tribute, and
receipt text pull from `ORG_NAME` with neutral fallbacks. Settings org-name
field shows placeholder "Enter organization name here"; tagline example is
generic.

**Envelopes feature (NEW, under Office)** — modeled on Labels. Pick a group of
contacts, pick an envelope size or custom size, and print one envelope per page
with the org **return address** (top-left) and each contact's **mailing
address** (centered). Components: `Envelopes` + `EnvelopePicker`. Sizes in
`ENVELOPE_SIZES` (No. 10, No. 9, No. 6¾, Monarch, A2/A6/A7/A9, C5/C6, DL,
square, catalog 6×9 and 9×12) + custom W×H. Live preview, return-address toggle,
skips contacts with no address. Has its own HELP entry and is in the Help guide.

**Input-lag fix (app-wide)** — root cause: the autosave `useEffect` wrote the
ENTIRE dataset to disk synchronously on EVERY state change (every keystroke that
touched top-level state). With 158+ contacts + sales history this blocked the
UI. Fix: **debounced autosave to 800ms** (rapid changes coalesce to one write —
verified 10→1) + a `beforeunload` flush (via `snapshotRef`/`pendingRef`) so
closing the app within 800ms still saves. Disk write left synchronous (atomic
rename is safer; only runs occasionally now).

**Email error translation** — `smtpError()` in main.js now translates the
OpenSSL `WRONG_VERSION_NUMBER` / SSL-version errors into plain language telling
the user to switch the port/security pairing (465↔SSL-on, 587↔SSL-off) instead
of dumping raw OpenSSL text.

**Codebase audit / bug fixes** — went through the whole file for real bugs:
- Replaced BOTH remaining `window.prompt` calls with in-app modals: list/tag
  rename (`ManageContactLists` → rename modal) and sale refund (`SalesRecords`
  → refund modal).
- Replaced BOTH `window.open` calls: contact attachment viewer (now an in-app
  overlay with image/PDF/download) and barcode-label printing (now routes
  through `printHTML` + `label-sheet`).
- Added undefined-guards that prevent white-screen crashes: `c.tags` in the
  membership-record path, committee `memberIds` add/remove, receipt `s.lines`.
- Removed a stale misplaced comment; cleaned an idiomatic lint nit.
- Did NOT rewrite/restructure the file (that would risk new bugs). Left the 5
  known lint items (2 `requestAnimationFrame` false-positives + 3 intentional-
  but-unused eslint-disable directives) — they are non-bugs.

## 6. KNOWN ISSUES / OPEN ITEMS

**Letter editor freeze fix (2026-07-04, v0.6.2).** User report: clicking in the
letter editor did nothing for a long time. Root cause (v0.6.0 regression): the
WYSIWYG editor re-ran its whole preview pipeline — serialize entire editor DOM
(getHtml ×3/render), mergeLetter regex, DOMPurify.sanitize, re-render preview via
dangerouslySetInnerHTML — on EVERY render, and rendered on every input event,
toolbar click, and Name-field keystroke. Inserted photos were embedded as
full-size data URLs (a phone photo ≈ 5MB+ base64), so each pass processed
megabytes → multi-second freezes.
Fixes:
1. LetterEditor: force() per event → schedulePreview() (350ms debounce → rev
   counter); previewHtml + hasContent computed once per settled change in a
   useMemo([rev]); save-disabled no longer serializes per render.
2. insertImage now downscales: >1400px or >400KB → canvas resize, white-filled,
   JPEG q0.85 (~150-300KB). Small images embed untouched (transparent logos keep
   alpha). Fixes editor weight AND autosave/email/PDF bloat.
3. LetterTplEditor (Letters-page editor): previewSrc debounced 350ms off t.body.
Verified via Playwright with a 2.5MB embedded image: per-input handler cost now
≤1.1ms (worst of 8), preview refreshes once after the pause and includes the image.
NOTE: templates SAVED before this fix keep their full-size photos (editing them is
now responsive, but the stored file stays huge) — delete + re-insert the photo in
the editor to shrink them. Data-URL loadURL for print/PDF of multi-MB letters is a
known Chromium size risk; downscaling makes typical letters small again.
**Full code + performance + security audit (2026-07-04, v0.6.1).**
Whole-codebase sweep: full-rule ESLint (incl. react-hooks rules-of-hooks) over the
renderer + all 17 main-process files (0 errors), manual review of handlers.js,
imapService, smtpService, storage.js, archiveService, main.js bootstrap/save/
restore/document handlers, and the renderer's date/money/POS/save logic.
FIXED (verified):
1. **Renewal date off-by-one (correctness, the money feature):** new Date("YYYY-MM-DD")
   parses UTC midnight = 6-7pm the PREVIOUS day in US Central, so a member whose
   renewal date is TODAY was excluded from "lapsing within 30 days" (Dashboard stat,
   Membership renewingSoon + renew filter, LetterGenerate lapsing group, Contact
   Reports memSoon) on their actual renewal day. Added dayStart() (local-midnight
   parser next to fmtDate) and fixed all 5 sites. Unit-tested under TZ=America/Chicago:
   old comparison false, new true.
2. **mail:bulk perf:** was one full IMAP connect/login per uid — bulk-deleting 100
   emails = 100 logins (minutes). Added imapService.bulkMove/bulkDelete (single
   connection, uid-set string) and rewired mail:bulk. Unsubscribe "Delete their
   mail" and inbox bulk actions now do one round trip.
3. **Document Center perf:** (a) descendants(activeFolder) was recomputed per
   document inside the filter (O(docs×folders) per keystroke) — hoisted to a Set;
   (b) folder counts re-scanned all docs per folder row per render — replaced with
   memoized folderCounts (one doc pass + one tree walk); (c) FolderRow was a
   component defined inside Documents (new identity every render → whole tree
   remounted per keystroke) — converted to renderFolderRows() plain function;
   (d) removed dead `dir` var in sort.
4. **Unsubscribe view perf:** uidsForSender re-filtered the whole inbox per sender
   row per render — memoized uidsBySender Map.
5. **storage.js hardening (security):** messagesFile() joined IPC-supplied
   accountId/folderRole into paths unsanitized (only handler lacking basename-class
   guard). Added safeSegment() charset filter; traversal unit-tested.
6. **money()/giving NaN-proofing:** money() now (Number(n)||0); Dashboard giving
   reduce guards non-numeric legacy amounts (string amounts from old backups would
   have string-concatenated).
VERIFIED CLEAN (no change needed): Electron isolation (4/4 windows contextIsolation
+ nodeIntegration:false; print/PDF/popout also javascript:false + sandbox), DOMPurify
at all 4 render boundaries incl. printNow, zip restore basename-guarded (no zip-slip),
openDocument/deleteDocument basename-guarded, archive safeName strips reserved chars,
POS math cents-safe (integer-cent change calc), autosave debounced 800ms + coalesced
async atomic tmp+rename write + sync flush on close, execFile arg-arrays (no shell
injection), unsub:open scheme allowlist, npm audit 0 vulnerabilities, no
rejectUnauthorized anywhere, contact-id generation collision-safe.
KNOWN LIMITS: contentEditable letter editor DOMPurify preview only testable in
browser (verified v0.6.0); live IMAP bulk ops verified by code + API shape, not
against a live server — test one bulk delete on the real mailbox.

**WYSIWYG letter editor (2026-06-30, v0.6.0).** LetterEditor rebuilt from a plain
textarea into a full contentEditable rich editor (the editor IS the preview).
Toolbar: style/font/size, bold/italic/underline/strike, text color + highlight,
align, lists, link, insert photo (file→data URL inline), insert QR (offline gen →
data URL), clear formatting. Merge-field buttons insert {tags} at the caret.
- Bodies now stored as **HTML**. Legacy plain-text templates are converted to
  paragraphs on load (toHtml) — backward compatible.
- New helper `letterBodyHTML(merged)`: HTML bodies render as-is; plain-text bodies
  keep white-space:pre-line. Applied to ALL letter render paths — ContactLetter
  print + preview, LetterTplEditor preview, LetterGenerate docFor + email-batch inner.
- QR: bundled qrcode-generator 1.4.4 (MIT, Kazuhiko Arase) as src/vendor/qrcode.mjs
  (UMD footer stripped, `export default qrcode` appended). createDataURL for insert.
  MUST be included in the zip (it is — under src/).
- ContactLetter (per-contact one-off) still uses a textarea for the body but its
  preview is now HTML-aware. Its editor could be upgraded to WYSIWYG later if wanted.
Note: contentEditable + execCommand is deprecated-but-universally-supported; fine
for a desktop Electron app. Verified: vite build clean, 0 no-undef, QR bundles,
component renders, backward-compat (HTML vs plain) logic tested.

**Four workflow features (2026-06-30, v0.5.0).**
1. **Actionable Dashboard:** upgraded the "Needs attention" panel to pull from ALL
   time-sensitive data — renewals due/overdue, lapsed members, grant deadlines +
   report-due + incomplete checklist items, documents expiring, tasks due this week,
   donations needing acks. Color-coded (red overdue / amber upcoming / blue info),
   each row jumps to the right page. Dashboard now takes grants/tasks/documents props.
   (Replaced the older simpler attention panel; removed the duplicate lower one.)
2. **Renewal reminder batch:** Membership "Send renewal letters" + a Dashboard alert
   now set a lettersIntent ({group:"lapsing"}) and jump to Letters, which auto-opens
   LetterGenerate in group scope with the lapsing group pre-selected and a renewal-ish
   template picked. Reuses the existing mail-merge print/email-batch. (The recipient
   groups "lapsing"/"members_due" already existed in LetterGenerate.)
3. **Year-end giving statements:** yearEndStatements already existed but was hardcoded
   to the current year; now prompts for the year (defaults to last year in Jan–Mar,
   lists years that have donations).
4. **Global search:** search box in TopNav searches contacts/grants/documents/events/
   catalog, grouped results with type labels, click jumps + selects. TopNav takes
   search={{...}} + onJump props.
No new nav items, no hosted services, no AI — all built on existing data/patterns.

**Document Center → full document management (2026-06-28, v0.4.0).**
Reshaped from a flat tagged list into folders + rich metadata. Folders REPLACE
categories (tags are the cross-cutting layer).
- **Folders/sub-folders:** new docFolders state ([{id,name,parent}] tree), persisted
  in snapshot/load/restore. Sidebar with All/Unfiled + recursive folder tree, create/
  rename/delete (delete moves files to Unfiled, never deletes files). Files carry
  folderId. One-time migration seeds folders from old categories and maps each file's
  category→folderId on first load.
- **Per-file metadata:** rename (display name only; disk file keeps opaque storedName),
  notes/description, multiple tags, link to a grant/contact/event (linkRef {type,id}),
  expiry/review date (surfaced as ⏰ in-row + an "Expiring ≤30d" stat; red if overdue).
  All edited via a Details modal.
- **Sort & filter:** sort by newest/name/size/type/expiry; filter by folder, tag, search.
- Multi-select bulk move-to-folder / delete retained.
- Backup unaffected structurally: folders/tags/etc. are metadata in hestia-data.json,
  which the zip backup already bundles; document files on disk stay flat by storedName.
docFolders + new doc fields (tags/description/folderId/linkRef/expiry) added to
addDocument stamp in main.js. Migration is safe + idempotent (runs once when folders
empty and docs have categories).

**Grants extended per spec (Option B — extend, not replace; 2026-06-28, v0.3.0).**
Kept all existing grant features (configurable stages, award→income recording,
narratives, boilerplate, checklists, PDF export). Added the spec's missing value:
- **Approved-vs-spent budgets:** GrantBudget table now has Approved (the existing
  `amount` field, backward compatible), Spent (new, defaults 0), and computed
  Remaining per line + totals. Over-spend shows an inline alert with the overage.
  grantBudgetSpent() helper added alongside grantBudgetTotal().
- **Cross-grant Budget overview:** a "Budget overview" view toggle on the Grants
  page — total approved/spent/remaining + over-budget count, and a per-grant
  spending bar (olive <85% / amber 85–100% / rust >100%), click-through to the grant.
- **Due Next strip:** up to 5 nearest incomplete checklist items across active
  grants, status dot (green/amber≤7d/red overdue), click opens that grant.
NOT done from spec (by the extend decision): separate Application/Award entities,
kanban board, document log per award (Hestia uses one grant record + stages +
the Document Center). No REST API — implemented against local JSON, per spec §9.
Existing grants keep working; their line-item `amount` reads as approved, spent
starts at 0.

**Document Center overhaul + zip backups (2026-06-28, v0.2.9).**
- POS Reports moved to Store nav group; Office now = Inventory + Document Center.
- Documents page renamed "Document Center".
- **User-chosen storage folder:** hestia:chooseDocumentsRoot lets the user pick a
  real folder (saved in documents-root.json); existing files are moved there. All
  doc handlers resolve docsRoot() dynamically.
- **Custom categories:** docCategories is now persisted app state (defaults to the
  built-in 5). A "Categories" modal adds/removes user categories; built-ins are
  protected. Documents component takes categories/setCategories props.
- **Version control:** hestia:addDocumentVersion stores a new file; the renderer
  pushes the prior version into doc.history[] and bumps doc.version. History modal
  lists/opens every version.
- **Multi-select + bulk:** select files → bulk re-categorize or delete.
- **Zip backups (#5/#6):** runAutoBackup + manual hestia:backup now write a plain
  .zip containing hestia-data.json + every document file under documents/ + a
  manifest. restoreAutoBackup/hestia:restore handle .zip (extract data + restore
  doc files into docsRoot) AND legacy .json (backward compatible). Uses adm-zip
  (already a dep). Round-trip verified: data + files survive intact.
NOTE: all file ops (folder choice, versioning, zip) only run in the installed app;
the browser preview can't store real files.

**Unified email sending (2026-06-28, v0.2.5).** Letters no longer need a
separate SMTP setup. main.js `resolveSendCfg()` prefers the connected email-client
account (mailStorage.readAccounts → decrypt secret → smtpHost/port) and falls back
to the legacy hestia-email.json only if that's all that exists. getEmailConfig,
sendBatch, and sendTestEmail all route through it. Settings → Email dropped the
"Letter sending (SMTP)" sub-tab; it now shows a note that letters use the connected
mailbox. EmailSettings component is retained but unreferenced (dead code; the
autodetect wizard logic is preserved there if ever needed). Net effect: one mail
setup, the Letters mail-merge sends through the same account as the email client.

**Renderer + mailcore audit, 8 more fixes (2026-06-28).** Completed the
line-by-line pass over the full renderer (~6.5k lines previously only scanned)
and the mailcore modules. Fixed:
- **#18 setState-during-render (×5):** Contacts/Grants/Events/Volunteers/Inventory
  detail views called setSel(null) during render when the selected record was
  deleted (React "update during render" warning). Now deferred via
  queueMicrotask(() => setSel(null)).
- **#20 monthly recurrence overflow:** expandEvent used setMonth(+1), which on
  Jan 31 overflowed to early March (skipped Feb, drifted). New addMonthsClamped()
  clamps to the month's last valid day (Jan 31 +1mo → Feb 28/29).
- **#22 richtext outgoing sanitizer hardened:** strips whitespace-obfuscated on*
  handlers and javascript:/vbscript: schemes (e.g. "ja\tvascript:"); URL check
  now validates every href/src, not just literal javascript:. (Outgoing mail is
  your own content, so this is defense-in-depth; incoming mail still uses
  DOMPurify in the renderer.)
- **#23 print iframe:** printNow now runs bodyHTML through DOMPurify before
  doc.write, so a contact note containing markup can't execute in the print frame.
- **#16** migrateVolunteers ids use a batch counter (no same-ms collision).
- **#17** code128 replaces out-of-range chars with '?' (no silently-broken
  barcode / out-of-bounds index).
- **#19** duplicate-merge donation reassignment only rewrites when names differ.
Verified: build clean, richtext evasion tests pass, recurrence clamp tested,
mailcore tests pass, affected components render. NOTE: code reviewed in full now —
~11.9k lines. POS/money math, CSV parser, and label/envelope geometry were read
and confirmed correct (no bugs).

**Full bug audit + 15 fixes (2026-06-28).** Line-by-line review of the whole
codebase (~11.9k lines). Fixed, by impact:
- **#10 (critical) IMAP folder names.** Trash/delete/move/archive/spam/setSeen/
  saveAttachment no longer hardcode "INBOX"/"Trash"/"Spam" (English, top-level).
  Backend now resolves the server's REAL folder paths via listFolders() and a
  cached role→path map (resolveFolders/destPath/srcPath in handlers.js;
  mailResolveFolders/mailSrcPath in main.js). Maps INBOX.Trash (SiteGround),
  [Gmail]/Trash, etc. Normalizes the "junk" role → "spam". Renderer stopped
  sending hardcoded mailboxPath; backend derives source from folderRole. THIS is
  the fix for live delete/move/archive on John's real mailbox.
- **#12 autosave clobber.** load() no longer sets loaded=true if it threw, so a
  partial-load can't be written back over the good file (loadFailed guard).
- **#4 SMTP 587.** smtpService secure flag now derives from port (465=implicit
  TLS, 587/25=STARTTLS+requireTLS) instead of hardcoded secure:true.
- **#6 maint:check** detects packaged app (no npm) and returns a clear status
  instead of erroring.
- **#3/#8 branding:** default mail folder "Email Project 1"→"Hestia Mail";
  notification title →"Hestia".
- **#2** fetchMessages uses the locked mailbox's exists count, not status() on the
  selected mailbox. **#9** print window hardened (javascript:false+isolation).
  **#7** archive dest resolved not hardcoded. **#1** pruneAutoBackups respects
  keep:0. **#11** scheduled-send filters drafts by accountId. **#15** POS sale id
  is max-based not length-based. **#5/#14** stale comment + formatting.
Verified: parse clean, 52 handlers register, renderer builds, resolver unit-
tested against SiteGround + Gmail folder layouts. Still needs live-server
confirmation (the resolver depends on the server returning a sane folder list).

**Install crash FIXED (2026-06-28): missing mailcore in package.** The installed
app crashed at launch with "Cannot find module '../../src/mailcore/mailbox'"
because electron-builder's `build.files` bundled only `dist/**` + `electron/**`,
omitting `src/mailcore/` (which the main process require()s at runtime). Fixed by
adding `"src/mailcore/**/*"` to `build.files`. Lesson: anything the MAIN process
require()s must be in `build.files`; `npm run dev` won't reveal the gap because
dev runs from source.

**Optional polish completed (2026-06-28).** (1) Top-menu dropdowns now open on
HOVER (with a 180ms close delay so moving onto the menu doesn't snap it shut);
click still toggles and works on touch. (2) Rebuilt the lost letter-SMTP
autodetect: a "✨ Detect settings" button on the custom/web-host step of
`EmailSettings` fills SMTP host/port/SSL from the email address (known providers
→ real servers; everything else → mail.<domain>:465 SSL, the web-host
convention). Heuristic only, no network — user still Tests before saving.

**Security audit + fixes (2026-06-27).** Audited the email-merge build; fixed:
(H1) email body HTML is now sanitized with **DOMPurify** (`sanitizeEmailHTML()`
in HestiaApp.jsx) before any `dangerouslySetInnerHTML` — the reader body and all
three reply/forward quote embeds. Strips script/iframe/object/form, event
handlers, and non-http(s)/mailto URL schemes. (H2) `unsub:open` now scheme-
validates URLs (http/https/mailto only) before `shell.openExternal`. (M1) the
letter-PDF offscreen window (`renderHTMLToPDF`) now sets `javascript:false` +
isolation + sandbox. (M2) main window has `setWindowOpenHandler` (deny; http(s)
→ external browser) and a `will-navigate` guard so rendered email links can't
hijack the app frame. (M3) fixed broken `require("../src/core/archive")` →
`../../src/mailcore/archive` in handlers.js (was crashing mail:exportPdf/print).
Verified safe (no change needed): credentials refuse plaintext fallback
(storage.js throws if safeStorage unavailable); document handlers use
path.basename. **NOT done:** `npm audit` of deps (run on your machine — sandbox
can't reach the registry); live XSS test against the running app (jsdom
unavailable here — DOMPurify config is standard and runs in the real renderer).
New dep: `dompurify`.

**Email client — LIVE OPERATIONS UNVERIFIED (2026-06-27).** The whole email
client is code-complete and builds, but NO live mail operation has been tested
against a real server (sandbox can't reach SiteGround). When John installs:
the real test is Email → Connect → enter office address + app password → Detect
→ Test → see the inbox. If a button "does nothing," the most likely cause is
server folder names not matching `Sent`/`Drafts`/`Trash`/`Spam` (SiteGround may
use `INBOX.Sent`) — map real names in imapService/handlers. Open polish (backend
already wired, lower priority): hover-open for the top-menu dropdowns, spam
"train from this message" surfaced more prominently. The lost `detectEmail`
autodetect wizard for letter-SMTP was never rebuilt (the provider-picker is
what's there).

**Autosave jank — IMPROVED (2026-06-26).** Lag also reported while editing a
letter (and potentially any screen). The letter editor code itself is light, so
the likely cross-screen cause is the **autosave**: it fired 800ms after any
change and did a **synchronous, pretty-printed** `JSON.stringify(data, null, 2)`
+ `writeFileSync` of the whole dataset (6.5MB+ with attachments/logos) on the
main process — which, with antivirus scanning each multi-MB write on Windows,
can freeze the UI. Fixes in `electron/main.js`: autosave now writes **compact**
JSON **asynchronously** (`fs.writeFile`) and **coalesces** overlapping writes
(latest-wins). Added `writeDataSync` + `hestia:saveSync` IPC for a guaranteed
synchronous write on window close (the renderer's `beforeunload` flush uses it),
so the async change can't lose data on quit. `saveSync` exposed in preload.
If lag persists specifically in the letter editor, profile next: the rich-text
editor in Instant Letter (separate app) is heavier than this one's plain
textarea; confirm WHICH letter screen John means (template editor vs mail-merge
generate vs Instant Letter).

**Contacts page lag — FIXED (2026-06-26).** Symptom: clicking into the contact
search box (and member-picker boxes) lagged before the cursor appeared, worse
after a session and with larger rosters. Root cause: the duplicate-detection
scan in `Contacts` (`dupePairs`) was **O(n^2)** and ran on **mount** — ~185ms
at 700 contacts. `useMemo` alone didn't fix it because navigating away unmounts
the component and drops the memo cache, so returning to Contacts re-ran the full
scan and blocked the render/focus. Fixes applied: (1) rewrote the scan as an
**O(n) hash-bucket grouping** (group by normalized name and by lowercased email;
pair within each bucket) — verified to find identical pairs to the old version
incl. empty-name/empty-email edge cases; dropped per-run cost from ~185ms to
~0.5ms. (2) Added **pagination** to the contacts table (50/page) so render stays
cheap regardless of roster size. (3) Memoized `filtered`/`rows`/`flaggedCount`.
Net: Contacts render went ~240ms → ~20ms at 700 contacts. If the roster ever
hits many thousands, the table is already paged; nothing further needed.

**Email/SMTP (likely still unresolved on John's machine).** John uses a **web-
host email account** (not Gmail/Outlook). History:
- "Couldn't reach/connect to mail server" → the **outgoing SMTP server field was
  BLANK**. He needs to enter his host's SMTP server name (e.g.
  `mail.dickinsonhistoricalsociety.org` / `smtp.…` / a host-specific name).
- Then he hit `WRONG_VERSION_NUMBER` (port/security mismatch). Guidance given:
  **try port 587 with security OFF (STARTTLS)**; if that fails, 465 with
  security ON. Rule: 465→SSL on, 587→SSL off.
- The fix is **data entry in the running app**, not code. If he says email still
  fails: get the provider/host name, the exact server field value, and the exact
  error text, then map it (see `smtpError` in main.js for the error families).
- "Send test" saves config, runs `transporter.verify()` (login check), and sends
  a "Hestia test email" to the user's OWN address. Success ≠ delivered — tell him
  to check the inbox/spam.

**Default-vs-saved data.** Genericizing the org name changed the *default*. John's
installed app already has the old name SAVED to disk, so he'll still see it until
he clears the field in Settings or starts from fresh data. Same caveat applies to
any "make it blank/default" change.

**Two volunteer concepts not unified** (see §3). Intentional for now.

**Envelopes / printing caveats.** Envelope alignment depends on the specific
printer's envelope feed + driver. Tell John to print ONE test envelope and adjust
the size or the printer's paper-size setting before a big batch. Same spirit for
labels.

## 7. File locations (inside this package)

- `src/HestiaApp.jsx` — the ENTIRE React app (~8,500 lines). All UI work here.
- `src/main.jsx` — mounts the app (standard createRoot).
- `src/mailcore/` — 14 pure-logic email modules (CommonJS; required by main, NOT
  by the renderer). Tests live in `src/mailcore/__tests__/` (plain Node, no
  framework; `node <file>` to run). NOTE: the __tests__ folder is stripped from
  shipped zips to keep them lean — copy from the email project if needed.
- `electron/main.js` — desktop window, local file storage (`writeData`/
  `writeDataSync`), document handlers, the 12 Phase-1 `mail:*` channels, SMTP
  send for letters, scheduled backups.
- `electron/mail/` — email-client services (storage, imapService, smtpService,
  archiveService, backupService) + `handlers.js` (the other 52 channels).
- `electron/preload.js` — exposes BOTH `window.hestia` (Hestia) and `window.api`
  (email client) bridges.
- `index.html` — the page the app loads into.
- `package.json` — scripts + electron-builder config (NSIS, appId). Deps now
  include imapflow, mailparser, nodemailer, adm-zip.
- `vite.config.js`, `build/` — build config + installer resources/icon.
- `README.md` — end-user build/run instructions.
- `EMAIL-APP-NOTES.md` — how the email client works + integration status (read
  before touching email code).

## 8. Build / test / verify pipeline

John's machine: install Node.js LTS, then from the project folder:
```powershell
npm install
npm run electron:dev      # run in development (hot reload)
npm run electron:build    # build the Windows installer → release\Hestia Setup 0.1.0.exe
```
Data lives at `%APPDATA%\Hestia\hestia-data.json`. Back up via Settings →
Backup & Restore.

**For a Claude working on the code**, the verification loop used every change
(reproduce these or equivalents in your environment):
1. Edit `src/HestiaApp.jsx`.
2. Vite build-test — look for "✓ built":
   `npx vite build 2>&1 | grep -E "✓ built|error|Error"`
3. Regenerate the browser mockup, then run the full page sweep — expect
   "ALL PAGES OK (desktop + mobile)". (Build scripts `build-cur.js` / `sweep.js`
   were kept in the Claude working dir, not shipped in this zip — recreate if
   needed: the sweep renders every page in jsdom and checks for crashes.)
4. Lint — known-good baseline is **5 problems (2 errors, 3 warnings)**, all
   non-bugs (2 `requestAnimationFrame` no-undef false positives; 3 unused
   eslint-disable directives). Any NEW finding matters.
5. Syntax-check the Electron files when touched:
   `node --check electron/main.js && node --check electron/preload.js`
6. Re-zip the project for transfer.

**jsdom limits** (be honest about these): no layout engine — can't catch CSS
overlay/stacking/pointer-events issues or measure pixels; can't reliably drive
the contact-list rows or the import wizard; can't inject seed data through the
minified mockup's state. When UI nav fails in tests, verify via direct
function-extraction tests (pull the logic out, stub deps) + static wiring checks,
and tell John the real confirmation is on his machine.

## 9. Working style reminders

- One thing at a time; exact copy-paste PowerShell.
- Screenshots over descriptions for layout. A prompt implying an image doesn't
  mean one is attached — check.
- Prefer inferring and acting over asking John to hunt for files.
- After any change: build → sweep → lint → package → present the zip + mockup.
- The injected Google Drive tools are NOT to be used. Everything ships in the
  local transfer zip the user downloads.
