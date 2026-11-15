# HESTIA — CONTINUE HERE
### Handoff for a fresh chat. Updated 2026-11-15 (see §2j–2k: Document Center reads documents, previews, page tools — branch feature/document-ocr). Previously updated 2026-10-26 (main = 0.9.93 + merged 2026-10-19 work + alphabetical reports; see §2g). Source of truth: GitHub hirejohndougan-art/hestia, branch main. Originally written 2026-09-11 at the end of the v0.9.73 session.

---

## 0. READ THIS FIRST

**The container filesystem resets between sessions.** Nothing in `/home/claude/` survives.
The ONLY authoritative artifact is the latest transfer kit:

> **`HESTIA-TRANSFER_2026-08-14_v0990.zip`** — version 0.9.90

(The `2026-08-14` in the filename is a historical prefix; it does not change.)

### First commands of a new session
```bash
mkdir -p /home/claude/hestia && cd /home/claude/hestia
unzip -oq /mnt/user-data/uploads/HESTIA-TRANSFER_2026-08-14_v0990.zip   # or wherever John uploads it
node -e "console.log(require('./package.json').version)"                 # expect 0.9.90
```

Then the dev harness (dependency thrash is real — see §5):
```bash
npm install --no-save @babel/core @babel/preset-react @babel/preset-env react@18.3.1 react-dom@18.3.1 jsdom
npm install --no-save --legacy-peer-deps eslint @eslint/js eslint-plugin-react-hooks globals
```

Sanity before touching anything:
```bash
npx esbuild src/HestiaApp.jsx --loader:.jsx=jsx --jsx=automatic --outfile=/dev/null   # expect ⚡ Done, no errors
npx eslint --config eslint.audit.mjs src/HestiaApp.jsx | tail -3                      # expect 0 errors (6 harmless warnings)
node --check electron/main.js && node --check electron/preload.js && node --check electron/crypto.js && node --check electron/vault/storage.js
```

---

## 1. WHO / WHAT

**John Dougan** — Executive Director, Dickinson Historical Society (Texas). Also Hitchcock Chamber of Commerce.
Hestia is a **nonprofit CRM**: Electron 31 + React 18 + Vite 5. Since the 2026-10-10 restructure the code is split into modules (see §2d); `src/HestiaApp.jsx` is now the ~680-line app shell.

**Working style — important:**
- Windows 11 / PowerShell, terminal novice. Exact copy-paste commands, one line at a time.
- Terse. Expects Claude to infer and act. Pushes back immediately and specifically when wrong.
- **Values honesty over reassurance.** Say plainly what was verified and what wasn't. He has caught overstatements and appreciates corrections.
- Prefers seeing results. One change at a time, verified.
- Core principle he's stated: **"No silent automation — flag over fabricate; human checkpoint before any data write."** The status-review report exists BECAUSE of this (see §3).

**Hard policy (stated 2026-09-05):** *"This app should not handle emails at all. The only thing it should do is hand over generated letters to the Windows desktop email client."* The entire in-app webmail client was removed in 0.9.59. Do not re-add any sending, SMTP, IMAP, or mailbox features.

---

## 2. CURRENT STATE — v0.9.87

**Files:** `src/HestiaApp.jsx` (renderer, everything) · `electron/main.js` · `electron/preload.js` · `electron/crypto.js` (safeStorage encrypt/decrypt) · `electron/vault/storage.js` · `eslint.audit.mjs` · `index.html`

**Bridges exposed by preload.js:**
- `window.hestia.*` — load/save/backup/restore/documents/notifications (CRM)
- `window.api.*` — ONLY: `vaultList/Add/Update/Remove/Reveal/GeneratePassword`, `vaultHasMasterPassword/Verify/Set/ResetMasterPassword`, and `openInClient` (mailto handoff → `letters:openInClient` IPC)

**Deleted, do not resurrect:** `electron/mail/`, `electron/mailcore/`, npm deps `imapflow`, `mailparser`, `nodemailer`. `dompurify` STAYS (used for letter preview sanitizing).

---

## 2d. RESTRUCTURE (2026-10-10) — single file split into modules, behavior unchanged

John asked to restructure Hestia's code. Done on top of 0.9.90 (+ Polybius text removal); **no version bump and no installer built yet** — the next build (0.9.91) will be the first restructured one.

**Result:** `src/HestiaApp.jsx` 14,922 → 680 lines (just `HestiaApp`, the app shell). 36 moves into 34 modules:
- `src/lib/` (no JSX): format, contacts, giving, dues (dues + fiscal year), letters (merge fields, mergeLetter, letterDocHTML), print (letter bodies, barcode, print CSS, printNow, letterheads, label/envelope layouts, CSV), receipts (printHTML, in-kind/ticket receipts, member cards), grants, calendar, csvimport, help (NAV_GROUPS, HELP), demo, theme, **runtime.js**.
- `src/ui/`: primitives.jsx (HestiaCtx, Page, Panel, Field, Select, modals, PrintPreview, MemberSearch…), shell.jsx (TopNav, About, HelpOverview, LockScreen, ReadOnlyBanner, DataLocationProblem), style.jsx (btn, tiny, lbl, useViewport, KV, PRow…).
- `src/screens/`: contacts, giving (incl. Membership, RecordMembership, DonationEntryModal), pos (Register, sales, catalog, cash-out, CatalogImport), inventory, calendar, grants, events, letters, mailings, vault, documents, volunteers, tasks (+ committees), museum, reports (+ ReportsCenter), settings (+ backup, CSVImport, DataIO), dashboard.

**runtime.js — the one non-verbatim change.** The 7 module-level variables the app reassigns while running (LEVELS, ORG_NAME, ORG_INFO, GET_SNAPSHOT, appConfirm, appAlert, _printPreviewHandler) live here. Other modules read them through normal imports (live bindings). An import can't be assigned, so HestiaApp's 6 assignment sites became setter calls: `setLEVELS(levels)`, `setORG_NAME`, `setORG_INFO`, `setGET_SNAPSHOT`, `setAppConfirm`, `setAppAlert` (plus the existing `setPrintPreviewHandler`). **Any new shared mutable value must follow this pattern** — assigning to an imported name is a build error.

**How it was proven (git history in the repo, one commit per move):**
- `dev/move.mjs` cuts whole declarations verbatim (with their own comments) and refuses: references left behind in the root, reassigned globals, circular imports, self-imports.
- `dev/verify-move.py` independently checks each move against git: every removed root line reappears in order in the modules; the root only gained import lines.
- `dev/globals-move.py` proved the runtime.js step by reversing it byte-for-byte.
- End-to-end: all 321 original top-level declarations exist exactly once in the new tree; 320 byte-identical, HestiaApp differs only by the 6 setter lines.
- `dev/run-all.sh` after every move: parse, eslint audit (now covers ALL of src/ and requires React imports — 0 errors, same 6 warnings), units, sweep2 (46 screens), feat3, f89, f89b, merge, pos, cal, rt. ALL GREEN on every commit.
- Mutation checks: deliberately breaking moved code made the tests fail (money, fullName, isInkind, letterBodyHTML, code128, btn, every runtime setter).
- New tests: `dev/tests/units.mjs` (calls every lib export with fixed inputs, time/randomness frozen; snapshot `units.snapshot.json`, 2,838 results) and `dev/tests/rt.js` (level list in contact editor, in-app alert, print preview + org name).
- `vite build` OK; real Electron launch (Playwright `_electron`) shows dashboard, navigates, no page errors.
- NOT done: Windows install of a restructured build.

**Tooling for future work:** `./dev/do-move.sh "<title>" <target> names…` (move → proof → units → regression → commit). `./dev/mutate-check.sh <file> <old> <new> <suite>`. `./dev/build-test.sh` rebuilds `dev/tests/test.html`. The repo is a git repo now (`git log` shows every move). The transfer zip should include `.git` from now on (drop the `-x ".git/*"` exclusion) so the history travels.

**Resolved by the restructure tests:** the §4.0 "RecordMembership/contact editor reads LEVELS" question — rt.js proves the shared LEVELS list reaches the contact editor's Level dropdown with the saved levels and prices (and fails if the setter is broken).

## 2g. 2026-10-26 — v0.9.94: history repaired; every report alphabetical; roster address box
- **History split, now merged.** GitHub `main` had 0.9.92 (backup retention) and 0.9.93 (Notifications page), built by a session that never saw the 2026-10-19 commits (report sorting 2e54874, family memberships d09c0ae), which existed only in `Downloads\hestia-history.bundle`. So **the installed 0.9.92/0.9.93 do NOT have report sorting or family memberships.** Merge commit brings both lines together (conflicts only in dev/run-all.sh test list and units.snapshot.json; HELP/NAV_GROUPS snapshot re-recorded since both sides changed Help). From now on GitHub is the source of truth — pull from it, push to it, no more bundles.
- **John: "make sure all reports are in alphabetical order."** Probe of all 37 report views (demo data, on screen + print preview) found these out of order, now fixed:
  - tablesort.js: names are looked up in runtime `NAME_KEYS` (built from contacts in HestiaApp via `nameKeyIndex`, `setNAME_KEYS`) so "Ann Van Dyke" files under V and an org with no tell-tale word ("Whitaker & Sons Hardware") under W; the guess remains the fallback. A "Members"/"Contacts" column of counts is no longer treated as a name column (Membership summary and Lists summary were defaulting to "sort by last name" on a number). Dated ledgers (Payments ledger, People payments, Donations & dues combined, Acknowledgments needed) now default to A–Z by name too; date order is one pick away in "Sort rows by". Tables with no name column default A–Z by a label column (List, Appeal, Task, Funder, Fund, …). `compareNames` exported for on-screen lists.
  - On-screen lists re-sorted A–Z: Donors by giving level (within each tier; was biggest first) + soft credits, Membership status review, Task report (by task title; was due date), Grants (by funder; was biggest request), Giving by appeal ("(no appeal recorded)" last), Donor retention LYBUNT/SYBUNT (was biggest first), Planned giving (was by FIRST name), Volunteer background checks (was most urgent first; status badges still show it), Volunteer hours (grouped: A–Z, "No task"/"No role" last; list and CSV: volunteer A–Z then newest first), Bank deposits picker, Board Packet due-members list and active grants; "Assigned to"/volunteer dropdowns by last name.
  - Left in their own order on purpose: Membership summary (levels in their set order), Treasurer's report (income categories), Year over year (metric rows), Board Packet upcoming events (by date), Sales & register receipts (transaction log, no names), Accounting export CSV (bookkeeper's chronological ledger).
- **Membership roster: "Only members with an address" checkbox** (John, same day): leaves out members with no street address (`addrLine1` blank), on screen and in print; the sub-line says how many were left out. Members flagged bad-address still count as having one (Bad addresses report covers those).
- Test: dev/tests/reportorder.js (17; the ordering checks fail on the pre-change code; disabling the NAME_KEYS lookup fails 3; making the roster box a no-op fails 2). In run-all.
- Version 0.9.94 (package.json + BUILD_STAMP).
- **0.9.94 delivered** to John's Downloads (sha256 06fc9268…a7e8). The v0.9.94 git tag would not push (remote hung up on tags from the cloud session; code pushes fine).

## 2l. 2026-11-15 — v0.9.111 (same branch `feature/document-ocr`): rules, archive numbers, custom fields, trash, languages, TIFF, export
- **Matching rules:** new data key **`docRules`** `[{id, name, how: any|all|phrase|pattern, words, set: {tags[], folderId, docType, correspondent}}]` (HestiaApp state, snapshot, both load paths, undo). suggest.js `matchRule` (whole words, case + accents folded; a bad pattern never matches) / `ruleError`; `suggest({…, rules})`: rule values carry `{rule: name}`, win over learned ones, rule tags first; nothing the document already has is suggested. IPC `docRuleTest({rule, within})` → stored names whose read text matches. UI src/screens/docsetup.jsx `RulesManager`; Suggestions show “rule: Name” as the reason. Still accept-by-click only.
- **Archive serial numbers:** `doc.asn` (integer), shown `#00042` (`fmtAsn`); `nextAsn` = highest + 1; details: number input, “Give it the next number”, duplicate warning; selection bar “Number them” (list order, only unnumbered); search `#42` / `42`; sort “Archive number”.
- **Custom document fields:** new data key **`docFields`** `[{id, name, type: text|number|date|choice|check, options[]}]`, values in `doc.fields[fieldId]`. `FieldsManager` (removing a used field asks and strips values), `FieldInputs` in details, searched, exported. (Separate from the contacts' `customFields`.)
- **Trash:** deleting a document (✕, bulk Delete, split's “remove original”) → `deletedBin` entry `{kind: "document", record}`; files KEPT. `binRestore` puts it back; `binPurge`/`binEmpty` call `deleteDocument` for its file + history files, skipping any file a live document still uses. Document Center “🗑 Recently deleted (n)” panel; Settings › Recently deleted has a Documents tab. `documents`, `docFolders`, `docViews`, `docRules`, `docFields` added to undo (undo.js KINDS + HestiaApp undo maps). “Remove the new copy” on the duplicate banner still deletes at once (just-added file).
- **OCR languages:** `@tesseract.js-data/{spa,deu,fra,ita,ces}` (4.0.0_best_int). extract.js `LANGUAGES`, `setLanguages` (English always on; changing closes the OCR worker; >1 language → `.traineddata.gz` copied into `<cacheDir>/lang/`); worker.js applies a language change between files. `<userData>/doc-text-settings.json {langs}`; IPC `docTextSettings`, `docTextSetLanguages`. UI `LanguagesPanel` with “read all scanned documents again”. Packaging exclusion generalized to `!**/node_modules/@tesseract.js-data/*/4.0.0/**`.
- **Multi-page TIFF:** utif2 4.1 (`tiffPages`, `tiffPagePng`), every page OCR'd, `pageTexts` → separator sheets found in TIFFs. extractFile now accepts ext with or without a dot. Preview/thumbnails of TIFF in the window: still not done.
- **Export:** IPC `docExport({files:[{storedName, relPath}], texts:[…], csv})` → folder `Hestia documents YYYY-MM-DD[ (n)]` under the chosen folder; unsafe characters cleaned per path part; never overwrites (“ (2)”); `{{file:storedName}}` in the CSV replaced with where the copy really landed; documents.csv written with a BOM; opens the folder. UI `ExportDialog` (shown list or all, keep folders, .txt of read words).
- **Windows installer 0.9.111 built** (wine cross-build), 110 MB, sha256 d2da0983…91faa, delivered to `C:\Users\dicki\Downloads\Hestia Setup 0.9.111.exe` (parts left in `Downloads\hestia-0.9.111-parts`, safe to delete) with test scans in `Downloads\Hestia test scans`. `!**/node_modules/@napi-rs/**` excluded from the build: pdfjs-dist 4 pulls in @napi-rs/canvas (61 MB of Linux-only binaries); doctext's 115 checks pass without it (pdf.js only warns about DOMMatrix/Path2D, which the desktop side never needs). **Not yet run on Windows hardware.**
- Tests: doctext.js 115 (rules, languages incl. real Spanish OCR fixture `spanish-scan.png`, two-page TIFF fixture `two-page.tif`, rule test / languages / export over IPC), doccenter.js 74. Help: seven new Documents topics.

## 2k. 2026-11-15 — v0.9.110 (same branch `feature/document-ocr`): previews, page tools, duplicates, filters
- **Thumbnails + preview (src/screens/docpreview.jsx):** pdf.js (pdfjs-dist 4.10 legacy build) draws pages IN THE WINDOW with no separate worker (`globalThis.pdfjsWorker` = the worker module, so it runs on the main thread; works from file:// — verified in the packaged app). Vite splits it into two lazy chunks (~1.8 MB, loaded on first preview). Thumbnails: first page / picture → 220 px JPEG made once by the window (`thumbSave`), kept in `<documents>/.hestia-thumbs/<storedName>.jpg`; deleted with the document; moved with “Choose folder…”. Only the first 120 listed documents get thumbnails made at a time, one after another.
- **Page tools (electron/docindex/pages.js, pdf-lib 1.17.1):** `editPages` (quarter turns, leave pages out; can't remove every page), `splitPdf` (groups of 0-based pages; ≥2 parts), `mergePdfs`, `separatorSheet` (one-page PDF: “HESTIA SEPARATOR” three times), `findSeparators(pageTexts)`. Every tool writes a new file. Edit → new version (old file in history with note “before: …”). Split → new documents after the original, inheriting folder/tags/From/Type/link/Inbox (original kept unless “Remove the combined original afterwards” is ticked; turned pages must be saved before splitting). Combine (selection bar, PDFs only, list order) → new document, originals kept. Encrypted/damaged PDFs give a plain error.
- **Separator sheets:** extract.js now returns `pageTexts` for multi-page PDFs (stored in the text record); the preview asks `docPageInfo` and offers “Mark the splits” (cuts after each separator, separator pages left out). OCR reads a scanned separator sheet at ~93% (fixture dev/tests/fixtures/separator-scan.png).
- **Duplicates:** SHA-256 of stored files cached in `.hestia-text/_checksums.json` (by size + mtime; files starting “_” are ignored by the text index). addDocument returns `checksum` and `duplicateOf` (stored name of the same bytes) → orange banner “X is the same file as Y” with Remove the new copy / Keep both. The scan folder skips duplicates (original still moves to Imported) and lists them (`info.skipped`). New docs carry `checksum`.
- **Filters + saved views:** “More filters”: From, Type, Dated from/to (docDate), Text (scanned / OCR under 70% / no text / not read). “Save view” stores `{q, folder, tag, sortBy, from, type, dateA, dateB, text}` in new top-level data key **`docViews`** (HestiaApp state, snapshot, both load paths). Sidebar “Saved views”.
- Dashboard: “N documents waiting in the Document Center Inbox”.
- Tests: doctext.js now 96 (page tools, separators by OCR in a scanned batch, checksums, intake duplicate skip, all new IPC), doccenter.js 50 (thumbnails, preview drawing real PDF pages, turn+save, separator split, combine, duplicate banner, filters, saved views, Dashboard). Packaged Linux app run (xvfb + `_electron`): batch scan → Inbox → thumbnail → preview → separator found → split → parts read → saved.
- Still not built (see the list given to John): matching rules, archive serial numbers, custom document fields, workflows, trash/restore for documents, other OCR languages, multi-page TIFF, export with metadata.

## 2j. 2026-11-15 — v0.9.109 (branch `feature/document-ocr`, NOT merged): Document Center reads documents
John asked for a from-scratch, Paperless-ngx-style document system inside Hestia. Built into the existing Document Center (no second library). **No email intake**: the 2026-09-05 policy ("no SMTP, IMAP, or mailbox features") stands; the scan folder is the way in, and attachments are saved into it by hand.
- **Reading (electron/docindex/):** `extract.js` gets the words out of PDFs (pdf.js text layer), scanned PDF pages (largest picture on the page → OCR, incl. 1-bit black-and-white scans), pictures (png/jpg/gif/bmp/webp/tif; TIFF first page only), Word/Excel/PowerPoint/ODF (XML in the zip), RTF, plain text (UTF-8/UTF-16/latin1). OCR = tesseract.js 7 + `@tesseract.js-data/eng` 4.0.0_best_int (bundled, offline). Runs in ONE worker thread (`worker.js`), one file at a time; a crash marks that file and starts a fresh thread. Words are kept in `<documents folder>/.hestia-text/<storedName>.json` (not in backups — re-readable; moves with “Choose folder…”; deleted with the document). `index.js`: queue, per-file state (waiting/reading/read/empty/error/unread/unsupported), search (every word or "quoted phrase", accents/case ignored, snippet), suggestions.
- **pdfjs-dist is pinned to 4.10.38** on purpose: 5.x needs Node 22.13+, Electron 31 runs Node 20.18 (would break in the app). Verified in Electron's own runtime (`ELECTRON_RUN_AS_NODE=1 node_modules/electron/dist/electron dev/tests/doctext.js`).
- **Suggestions (suggest.js, pure):** first date written in the document (Month D, YYYY / D Month YYYY / YYYY-MM-DD / M/D/YYYY, US order; impossible or far-future dates ignored); contacts whose full name appears (either order, any case; single-word names skipped); From/Type/Folder/Tags learned from filed (non-Inbox) documents by tf-idf similarity to each value's documents — a value needs **2 filed examples** and similarity ≥ 0.18; a known sender written in the text wins. **Nothing is applied automatically**: each suggestion has its own Accept (plus Accept all), per John's "flag over fabricate".
- **Scan folder (intake.js):** settings `<userData>/doc-intake.json {dir, enabled}`; every 20 s; a file must look the same on two looks and be ≥3 s old; Office lock files/partial downloads/empty files skipped; copied into the documents folder, original moved to `Imported/` (never overwritten: "name (2).pdf"; if the move fails the copy is undone and retried later); picked-up docs wait in `<userData>/doc-intake-pending.json` until the app takes them (`intakeTake`) → `documents[]` with `inbox: true, source: "scan folder"`. Not run on a read-only (lock-lost) computer. The documents folder itself can't be the scan folder.
- **Document Center UI (src/screens/doctext.jsx + documents.jsx):** Scan folder bar (choose/on-off/Check now/Open/How it works), reading progress bar + “Read all N” for documents not yet read (older documents are NOT read automatically — CPU), Inbox in the folder list and an “In the Inbox” tile, “File it” on Inbox rows → details with Suggestions, new fields **From** (`correspondent`), **Type** (`docType`), **Date on the document** (`docDate`), Text viewer + Read again, “Mark as filed” bulk action, search box also searches inside documents (📝 snippet with the words highlighted, “words found inside N”, “Best match first” sort), “Date on the document” sort, OCR badge with confidence (orange below 70%). Browser preview without the bridge shows none of it (unchanged behaviour).
- **Packaging (package.json build):** `asarUnpack` electron/docindex, tesseract.js, tesseract.js-core, @tesseract.js-data, pdfjs-dist, pngjs (worker threads + wasm can't run from inside app.asar); excluded pdfjs web/types/maps/non-legacy build, browser-only `*.wasm.js` cores, the non-best eng data. Adds ~33 MB unpacked. Verified with `electron-builder --linux dir` + the packaged runtime, and a real packaged-app launch (Playwright `_electron`, xvfb): scan dropped in folder → Inbox → OCR 95% → found by words only in the image → date suggested → filed → saved. **Windows installer not built/tested yet.**
- Tests: dev/tests/doctext.js (66, desktop side incl. real main.js IPC; fixture dev/tests/fixtures/scan.png), dev/tests/doccenter.js (28, browser). Both in run-all. units snapshot re-recorded for HELP only. Help: three new Documents topics.
- Ideas not built: thumbnails/preview pane, multi-page TIFF, searchable-PDF (text layer) copies, saved searches, other OCR languages (add `@tesseract.js-data/<lang>`), a Dashboard “N in the Inbox” item.

## 2i. 2026-10-27 — John: "Do them all" (the 19-item build list in project doc claude/HESTIA_FEATURE_GAPS.md)
Shipping in groups: 0.9.96 (#1-3, 7, 10, 15, 17), 0.9.97 (#4-6), 0.9.98 (#8-9), 0.9.99 (#11-14, 16), 0.9.100 (#18-19). Defaults chosen without asking: reciprocal mark = per-level free-text program name; optional giving features all built; term-history backfill shown for review before saving.
**0.9.100 (build list complete):** lib/pledges.js: `c.pledges[]` `{ id, amount, frequency once|monthly|quarterly|yearly, total, start, fund, note, status open|closed|written off, closed, writtenOff, legacyCount }`; old `c.pledge` reads as id "legacy" (counts every unlinked gift since start) and converts with `legacyCount` on any save; gifts link by `donation.pledgeId` (DonationEntryModal "Toward a pledge?", preselected when exactly one open pledge on a new gift); `pledgeStatus` → paid/balance/nextDue/overdue; contact Pledges panel (+ Add, Edit, Mark complete, Write off balance); Reports → Pledges; Letters group `pledges_due` (14 days or overdue) and merge fields `{pledge_amount} {pledge_balance} {pledge_next_due}` (first open pledge; mergeOpts.donations); Dashboard pledges item. `recurringExpected` (latest recurring gift + period; overdue after 15 days) on Giving's Recurring donors panel + Dashboard. Soft credit: `softCreditId` via MemberSearch (text kept for non-contacts); credited contact's timeline. Funds: `orgInfo.funds [{ name, code }]` (giving.js `fundNames`, `fundCode`), Giving → Funds → Edit funds (rename moves gifts), used by all fund pickers; Accounting export adds "Account code". Giving → "Enter a batch" (`BatchGiftEntry`: shared date/fund/method/appeal, rows donor/amount/check #, deposit slip total check). Settings → Import & Export → Donations: `DonationImport` (column mapping, match by email then exact name/org, per-row contact override, duplicates = same date+amount+donor held back unless ticked, "already thanked" default on, `imported` date) and Export CSV of donations. Visitor Log "Member visit" (number + Enter / name, Party size; entry with `memberId`, notes "Member visit: …"); contact Membership panel "Museum visits", timeline. `Field` now passes `onKeyDown` and sets `aria-label` from its label. `MemberSearch` takes an optional `placeholder` (then no autoFocus) — the donation form's credit-to box uses it so it isn't mistaken for the donor box. Test: dev/tests/giftextras.js (26).

**0.9.99:** `c.memberNo` (contacts.js `nextMemberNo` 1001+, `findByMemberNo`): assigned by RecordMembership/RenewModal when missing; Membership page "Give N members a number" (A–Z); editable "Member #" in the editor; Contacts search matches "#1002"; register "Member # or scan card, then Enter". Cards (`printMemberCards(list, org, { levels, contacts, onePerFamily, onSent })`): Code 128 barcode of memberNo, "A & B" for a two-person family (Also: … for more), `level.reciprocal` mark (Settings levels column), "Valid through"; Membership page "Membership cards" panel: Print N waiting (`c.cardDue`, set on record/renew, cleared on Mark as sent of kind "cards") / Print all current / one card per family toggle. RetentionReport: **fixed crash** (state `listName` shadowed the `listName()` import → renamed `listLabel`); FEP split tiles (new kept, repeat kept, recaptured, first-time). `welcomeList` (terms.js): first gift or non-rebuilt "new" term in last 60 days, not deceased/No contact, until a call/meeting or "welcome" note is logged; Reports → Welcome calls (Log call / Welcomed another way) + Dashboard item. Tasks: `contactId` via MemberSearch ("About which contact"), free text kept as "Contact note"; contact page "Open tasks"; ctx now has `tasks`, `customFields`. Custom fields: contact page KVs, `{custom_<label_slug>}` merge fields (letters.js `customKey`, `customFieldValue`; editor INSERT FIELD row lists them; mergeOpts.customFields), contact/membership CSV columns "custom: Label" plus memberNo, addressee, salutation, noSolicit, spouse, coveredBy, familyMembers, organizations. Saved selections: new collection `selections` (wired like mailLog), groups.js `selectionFilter` (who, statuses, levels, list, renews {from,to} relative days, gave any|this|last|lastNotThis|ever|never by fiscal year), `selectionGroups`, `extraGroups(ctx)` replaces listGroups in all pickers ("Saved: …"); editor screens/selections.jsx (Letters → Saved selections). Test: dev/tests/cards.js (22).

**0.9.98:** Membership terms on the contact, `c.terms` = `{ id, start, end, level, kind: new|renewal|rejoin|upgrade|downgrade|unknown, recorded, amount, tender, gift, reconstructed }` (lib/terms.js). Written only by RenewModal (`addTerm`; start = old renewal date if renewing early or "continue from old" chosen) and RecordMembership (existing/new, register-deferred). `classifyTerm`: no prior level/terms → new; paid > grace after old renewal date → rejoin; higher/lower dues level → upgrade/downgrade; else renewal. One grace setting `orgInfo.graceDays` (default 30): Settings → Membership Levels → Renewal dates panel; StatusReviewReport's box edits the same value; Dashboard status drift uses it. RenewModal offers "Continue from the old renewal date" when paid 1..grace days late (`renewDateFor(level, { fromISO: old })`). Reports (contact): Membership activity (`membershipActivity`), Renewal rate (`renewalRates`: terms ending in range with grace over; first-year = kind new; Comp/Free period/In-kind left out; renewed = next term within 120 days before end onward and not a rejoin), Membership history (rebuild) (`TermRebuild` → `rebuildTerms` from dues payments incl. gifts via forContact; first payment within 45 days of joined = new else unknown; all `reconstructed`; saved only after review + confirm). Status review: optional `lapseReason { reason, date }` (LAPSE_REASONS). Contact page "Membership history" panel. Board Packet membership rows. Merges union terms. Test: dev/tests/history.js (21).

**0.9.97:** Mailing history = new top-level collection `mailLog` (HestiaApp: state, load, snapshot, restore, undo, ctx) of `{ id, date, name, kind, template, templateId, stage, giftId, ids[] }` (lib/maillog.js `mailEntry`, `MAIL_KINDS`). `printHTML(title, body, header, mailing)` → PrintPreview asks "Did it print correctly?" after Print…; **Mark as sent** appends the entry (if ids) and calls `mailing.onSent(entry)`; Not now/Escape records nothing. Wired: Letters runs (ids incl. spouse sharing a household letter), Labels/Envelopes (not for "one" or "fromLetters"), Postcards, EmailStepper close ("Record N emails as sent?"), thank-yous, tribute notices, renewal run. Timeline shows entries. **Renewal run** (screens/renewals.jsx, lib/renewals.js; Letters → Renewal run; Dashboard and Membership "Send renewal letters" open it): stages n1 −60..−1, n2 0..29, n3 30..60, lapsed 61..1095 repeating every 90 days; saved in `orgInfo.renewalStages` (window, templateId, enabled); a stage lists `renewable` members (primary, not lifetime/Life, not deceased/No contact/noSolicit) in the window without that stage's notice since the cycle start (renews − 61 days) or, for lapsed, in the last 90 days; offers Envelopes/Labels for the marked batch and "Email them instead" for no-address members. **Thank-yous:** `ackGift` (giving.jsx) → `printGiftAck` with `orgInfo.ackTemplateId` (Giving page "Thank-you letter" select; gift merge fields `{gift_amount} {gift_fund} {gift_date} {receipt_no} {gift_tax_statement}`) or built-in; ack only on Mark as sent: `ack, ackDate, ackTemplate, ackCopy` (Reprint letter). In-kind receipt same. `printTributeNotice` → `tributeNotified`; Dashboard "N tribute notices to send". Ack item on Dashboard now opens Giving. Test: dev/tests/mailhistory.js (19).

**0.9.96:** `src/lib/groups.js` (`listGroups` = "List: X" groups from contactTags, `solicitOk`, `looksLikeAsk`) used by Letters, Labels, Envelopes, Postcards, Batch Email. Postcards (events.jsx `PostcardPrinter`) now: Send to picker, `mailList` (bad address/deceased out, one per household, householdName), "No contact" out, skipped-count note. Batch Email now also drops "No contact" and "Print only". `noSolicit` flag + "asks for money" toggles (Letters defaults from template name, others off). `addressee` (householdName → envelopes/labels/postcards) and `salutation` (greetName → "Dear …") overrides; merges keep them. Levels: `benefitValue`; merge fields `{benefits_value}`, `{deductible_amount}`, `{dues_tax_statement}` (lib/letters.js `duesTaxStatement`; ≤$75 or no value = fully deductible wording); seed "Thank you for renewing" includes it (existing saved templates untouched). `printGiftAck` (receipts.js) replaces the two copied thank-you letters and states goods/services received (`quidDesc`/`quidValue`). PrintPreview "Export CSV" (tablesort `reportTablesCSV`, order shown, BOM, formula-safe). Register: member list A–Z "Last, First"; suggests the member discount for active/lifetime members, note for others. Contact editor: marking a family primary deceased offers to make the spouse (or first covered member) primary. Help fixed (lists, postcards, CSV, ack order, names, flags). Test: dev/tests/quickwins.js (26; fails at its first check on 0.9.95).

## 2h. 2026-10-26 (later) — v0.9.95: "Last, First" in reports; Settings → Theme tab
- John: "better if it listed last name first and then first name and did so in alphabetical order." `nameKeyIndex` now maps each shown name → `{ key, listed }`; `listName(contact | shown name)` gives "Van Dyke, Ann" / "Adams Jr., Bob", organisations and unknown names ("Walk-in", "Anonymous") as written. `sortReportHTML` rewrites every name column of a sorted table to the listed form (not when that column is sorted "as written", not "As built"); text already "Last, First" sorts by itself. On-screen special reports use `listName`. **Donors by giving level keeps "First Last"** (public recognition lists). CSV exports unchanged.
- John: "split the theme off into its own tab in settings and rework it where users can better see what each theme looks like." Settings → **Theme** tab (`ThemePicker`, `ThemeCard` in settings.jsx): Dark/Light switch (only changes which cards show), background-style filter chips, 40 cards per mode each drawn with that theme's real tokens from `buildTheme` (menu strip, panel, text, accent button + soft badge, green/orange/red); click applies at once; "✓ In use" on the current one. Menu layout moved here from Organization. Help "Theme" topic rewritten. Test: dev/tests/theme.js (11). sweep2 visits the new tab.
- One-row report tables also get "Last, First" (analyse accepts 1 body row). reports.js accepts either name order.
- **0.9.95 built and delivered** to Downloads (sha256 8891bdb7…637c). Full run-all green. Not yet run on Windows.

## 2f. 2026-10-19 (merged 2026-10-26 — see 2g; NOT in the 0.9.92/0.9.93 installers)
- **Report sorting** (commit 2e54874): `src/lib/tablesort.js` + Print preview "Sort rows by" menu (any column; names by last name or as written; money/number/date by value; blanks last; trailing Total rows pinned; tables with colspan or no thead untouched). Default: alphabetical by the first name column unless the table starts with a date column (ledgers stay chronological). Reports page preview uses the same default. Test: sorting.js.
- **Family memberships** (commit d09c0ae): `syncFamilyMembers(list, primary)` in lib/contacts.js, run from HestiaApp `saveContact` (and Membership-page Mark due, bin restore). Covered members carry `familyOf` = primary id + the primary's level/status/renews; `duesForContact` returns 0 for them; excluded from due/lapsed counts, Members due, Dues paid, status review, renewal letters/labels, calendar renewals, notifications (main.js). Test: family.js.
- The GitHub repo still hasn't been confirmed from a session with access (see the GitHub note at the end).

## 2e. 2026-10-13 follow-ups (commit c75d319, in 0.9.91)
- Waitlist "Give a place" asks payment method + check number (was always Cash).
- Grants Pending: `pendingStagesOf(structure)` — editable "Pending" stages list in both Customize screens (old templates fall back to stage names like submit/review/pending).
- Per-grant Customize: checklist edits match the grant's entry by text + repeat index (`dataIndexFor`), not position.
- Attachments: inventory photo/receipt and shop item photos are files in `<data folder>/attachments/` (`photoFile`, `receiptFile`); shrunk to 1600 px JPEG; inline ones moved on start-up; in auto/manual backups and restore; start-up tidy deletes only `att-*` files older than the session that nothing references. Browser preview keeps them inline. lib/attachments.js; main IPC hestia:saveAttachment/readAttachment/openAttachment/cleanAttachments.
- Drawer: cash refunds while the drawer is open (`drawerRefunds`) reduce Expected in drawer; shown on End of Day and the cash-out report.
- Register: dues/donation lines carry `meta`; on completion the shop part is one "Shop sale" payment, dues are src "dues" payments, gifts are donations paid by the tender (no more method "Register"); membership bookkeeping and the gift happen only when the sale completes; shop discounts apply to shop items only. Refunds (`reverseSale` in reports.jsx) reverse each part; the gift goes to Recently deleted.
- Found by tests: MemberSearch crashed on any contact without an email; run-all's lint gate had been passing on errors (fixed).
- Tests: extras.js (16), undo.js (14), mainproc.js now 19.

## 2c. v0.9.90 (2026-10-07) — line sweep: Register → Calendar

**Sweep (2026-10-12): ALL 12 remaining screen files DONE — Grants, Events, Letters, Labels/Envelopes, Password Vault, Document Center, Reports, Visitor Log/Research, Supplies & Equipment, Volunteers, Tasks/Committees, Settings (7,777 lines). One browser suite per area in dev/tests (grants, events, letters, mailings, vault, documents, reports, inventory, volunteers, tasks, settings — each fails on the old code; all in run-all) + dev/raw-escapes.mjs.**
**Review COMPLETE (2026-10-12): every file has now been line-read.** The last pieces — Membership page, POSSettings/CatalogImport, member cards/in-kind/ticket receipts, lib/grants, lib/contacts address helpers, lib/dues, incomeRows, shell screens, the HestiaApp shell (load/save/restore/bin/ctx), and the whole desktop side (electron/main.js, preload.js, crypto.js, vault/storage.js) — were reviewed in commits 27b72f9 (test: membership.js) and 0cbd8c7 (tests: desktop.js, mainproc.js). Highlights of 0cbd8c7: a damaged data file used to open as EMPTY and be overwritten by the next autosave (now: untouched copy kept, recovery screen, "Use this backup"); failed autosaves were only logged (now a banner); opening a backup .zip replaced the vault/documents before Cancel (now written only after confirm + safety backup, from memory so pruning can't delete the backup); a damaged vault file read as empty and the next add wiped every login (now an error, atomic writes); a damaged vault master file opened the gate (now stays locked). Verified with a real Electron launch too.
`dev/tests/mainproc.js` runs the real electron/main.js in Node with a stubbed `electron` module (temp userData) and calls the IPC handlers — use it for any main-process change.
**Left as-is (by decision/design):** the vault gate lives in the renderer (main's vault:reveal doesn't check it) — the "forgot password" reset clears the gate anyway, per the standing decision, so a main-side check adds nothing.
Released in 0.9.91 (built 2026-10-13, includes the §2e follow-ups — BUILD_STAMP in electron/main.js still says 0.9.90; update it with a plain-English changelog when building). All previously noted not-fixed items were fixed on 2026-10-13 — see §2e.
Previous sweep pointer: the start of `function Grants` in `src/screens/grants.jsx` (was `// ════ GRANTS`, line ~6,686 of the old single file; then grants → events → letters → mailings → vault → documents → reports → museum → volunteers → inventory → settings → tasks, i.e. the remaining screens files). Swept this session: `function EndOfDay` through `function CalDetail` (≈1,260 lines). Note: code added in 0.9.88/0.9.89 above this point was written and feature-tested but not line-swept.

Fixed (all verified in pos.js 11/11 and cal.js 7/7, plus every earlier suite re-run):
- Register: `addLine` (membership/donation lines) now `taxExempt: true, kind: "nonsale"` — they were being charged sales tax.
- Register: sales now decrement catalog stock (`productId` on lines); can't add more than on hand (`onHand`); custom amount must be > 0.
- Sale numbers: `nextSaleNum` uses session sales AND `salesHistory` (POS now receives salesHistory) — sessions restarted at S0043. Refunds and the records detail match on `id + iso` (`saleKey`) because older data has duplicate ids; restock by productId (name fallback), skipping nonsale lines.
- Receipts/labels: escHtml on item names, member, tender, ref, org name, refund reason; reprint shows discount and "Exempt" tax; refunded receipts say REFUNDED.
- Sales records: Total sales net of refunds; Paid-by filter includes custom tenders; row keys unique.
- Catalog: StockAdjust reason now saved to `product.stockLog` [{date, from, to, reason}] and shown in the item editor; adjust requires a whole number ≥ 0 and a change; category Select keeps unlisted categories; price ≥ 0; stale "scanner is a later step" text fixed.
- Cash-out: Close drawer requires a counted amount (was saving counted $0 / variance $0); custom payment types included (`otherTotal`); note escaped; `iso` stored on close records.
- Calendar: user events map `start` → `time` (timed events showed/exported as all-day); .ics UID per occurrence + DTEND; delete confirms (warns for series); end-before-start and repeat-until-before-date blocked; renewals skip deceased and lifetime-term levels; Agenda resets to today.

(Both items noted here were fixed on 2026-10-13 — see §2e.)

## 2b. v0.9.89 (2026-10-07) — gap-report build: what changed, how verified

**Architecture added**
- `HestiaCtx` React context (root `ctxValue`): deletedBin + binPut/binRestore/binPurge/binEmpty, appeals, visitorLog, researchRequests, deposits (+ setters), contacts/donations/payments/inventory setters, contactTags/setContactTags, events, volHours, orgInfo, addActivity, openContact, setPage. New screens use `React.useContext(HestiaCtx)` instead of prop threading.
- New root collections (in snapshot, deps, load, applyFullRestore, demo seed): `deletedBin`, `appeals`, `visitorLog`, `researchRequests`, `deposits`. applyFullRestore REPLACES these (absent = empty).
- `GET_SNAPSHOT` module global = the exact autosave object. **Manual backup (“Create backup file”/“Save off-site copy”) now uses it** — before 0.9.89 manual backups held only contacts/catalog/inventory/levels/donations/payments.
- `incomeRows(payments, donations)` = single income ledger. Skips donations with method "Register" (inside shop-sale payment) and in-kind-dues companions (`duesInkind` or legacy fund "In-kind"). Used by Treasurer (rewritten; now includes Giving-page gifts + event tickets and honors date filters), Bank deposits, Accounting export, Year over year, Dashboard undeposited nudge. `INCOME_CATS`.
- Fiscal year: `orgInfo.fiscalStartMonth`; `fiscalYearRange(offset)`, `fiscalYearOf(iso)`, `fiscalStartMonth()`.
- main.js: `dataFile` is now `let`; optional shared dir via `userData/data-location.json`; **single-writer lock** `hestia.lock` beside the data file (30 s heartbeat, 2 min stale); `readOnly` refuses writes; `hestia:load` returns `{locationUnavailable}` or data with `_meta {readOnly, lockedBy}`. IPC: retryLock, getDataLocation, chooseDataFolder, setDataFolder(dir, "copy"|"use"), appLockStatus/Verify/Set (scrypt in `userData/app-lock.json`), backupStatus, chooseBackupFolder; `autoBackupNow(keep, offsiteDir)`; scheduler uses `backupCfg.offsiteDir`; restoreAutoBackup also restores the vault. Lock released on before-quit.
- installer.nsh: genuine uninstall ASKS before deleting %APPDATA%\Hestia (MB_DEFBUTTON2 = No; /SD IDNO for silent). Upgrades never touch data.

**Features**: Recently deleted (Settings tab; contacts restore hours/shifts/regs/spouse/family/org links); Giving cash vs in-kind totals + fund list from data; event `fmvPerTicket`/`fmvDesc`, registration payment method + check #, `printTicketReceipt` (quid-pro-quo wording); Bank deposits; Accounting CSV; Giving by appeal (+ AppealsPanel, appeal picker in DonationEntryModal); Donor retention LYBUNT/SYBUNT (+ add to list); Year over year; gift memberships (payment under giver with `forContact`, member gets `giftedBy`); planned giving (`contact.planned`) + report; Visitor Log page; Research Requests page (Museum nav group); in-kind “Also add to Supplies and Equipment” (opt-in); background-check dates (`vol.bgCheckDate/bgCheckExpires`, `bgCheckState`) + report + Dashboard nudge; DataLocationPanel, AppLockPanel, LockScreen, ReadOnlyBanner, DataLocationProblem; **+ Record membership** on Membership page (non-register RecordMembership was unreachable before); check # on membership payments.

**Bugs fixed**: 0.9.88 Register → Membership crashed (TDZ: `rate` read `dues` — my 0.9.88 blanket replace); RecordMembership crashed if no level named "Individual"; Annual Report volunteer count read `h.volunteerId` (field is `volId`) and mixed in-kind into donations; contact merge now moves payments/forContact, volHours, shifts, event regs/waitlist, research contactId, giftedBy, and unions orgLinks, keeps duesOverride/planned/giftedBy/spouseId; CSV import/export: duesOverride, plannedStatus, legacySociety (+ export-only plannedType, giftMembershipFrom, bgCheck dates).

**Verified**: parse; eslint 0 errors (6 known warnings); browser suites f89 (35 + 1 known artifact: test init script inside sandboxed print iframe), f89b (5), merge (7), 0.9.88 suite (19); 46-screen sweep 0 errors/0 raw escapes; real Electron (18 checks): shared-folder copy, lock file, second “computer” (separate XDG_CONFIG_HOME) opens read-only and cannot write, lock released on quit, app password on restart, off-site backup copy + failure reporting, unreachable shared folder stop screen. Installer built + silent install/uninstall under wine (data kept). **Not verified on Windows hardware.**

**Known limits / not built**: data file is not encrypted at rest (app password gates the UI only — decided: encryption tied to a Windows account risks unrecoverable data on profile reset/machine move); documents stay per-computer unless Document Center root is pointed at a shared folder; OneDrive/Google Drive can’t enforce the lock across machines (UI says so); code signing needs a purchased certificate (README explains); POS sale lines that are donations count as “Shop sales” in category totals (pre-existing).

## 2a. v0.9.88 (2026-10-07) — what changed and how it was verified

- **Volunteer checkbox** on the contact edit form (Membership & preferences). Checking adds the `Volunteer` tag + `vol.status="Active"` if no vol data; unchecking removes the tag only (hours kept). `+ Add volunteer` button now on every Volunteers tab.
- **Dues:** `levelLabel(l)` ("Family — $60.00 / year") in the edit-form Level select and Record membership. New contact field **`duesOverride`** (blank = level price). Helpers `hasDuesOverride(c)`, `levelDues(name, levels)`, `duesForContact(c, levels)` (0 when no level). Wired into: `{dues}`/`{amount_due}` merge fields, RenewModal prefill (+ "this payment only" note, `proratedDues(level, through, fullOverride)`), Membership dashboard outstanding/potential/by-level/due list, Reports due totals, contact page Level line. Record membership: editable Dues amount (`amtStr`, null = rate); standing rate applies only when the picked contact stays on the same level.
- **In-kind gifts:** DonationEntryModal has Money | Donated items (in-kind) toggle → `inkind:true, method:"In-kind", desc, condition, quidDesc, quidValue`; amount = donor's estimate (may be 0). `isInkind(d)`, `INKIND_CONDITIONS`, `printInkindReceipt(d, contact)` ("Receipt for Non-Cash Contribution": org + EIN, donor + address, date, description, condition, value labeled "estimated by the donor" or "to be determined by the donor", no-appraisal statement, quid-pro-quo or "no goods or services", 501(c)(3), Form 8283 note, signature line). Ack buttons on Giving page and contact Giving panel print this for in-kind gifts; "Reprint receipt" once acknowledged. New global `ORG_INFO` synced like `ORG_NAME`.
- **Fixes:** `orgAddressLine` printed "TX, 77539"; ten JSX texts/attributes showed literal `\u2014`-style codes (JSX attribute strings and JSX text do NOT process escapes — use real characters or `{"\u2014"}`).
- **Installer:** `build.publish: null` added — without it electron-builder 24 fails after building with `Cannot read properties of null (reading 'provider')`. Cross-building the Windows installer on Linux needs wine64 + wine32:i386 (with `/usr/lib/wine` on PATH).
- **Verified:** esbuild parse, eslint audit 0 errors (6 known warnings), 19-step Playwright feature test (save-to-store checks), 43-screen sweep with 0 runtime errors / 0 raw escapes, real Electron run with restart confirming volunteer tag + in-kind gift persist. NOT verified on Windows hardware.
- **Open:** John reported added volunteers "vanish right away" on his installed copy. Not reproducible on 0.9.87/0.9.88 source (clean data, 7 malformed-data shapes, real Electron + restart). His installed copy was likely older (he also couldn't find the Add volunteer button, which is prominent in 0.9.87). Re-check with him on 0.9.88; if it recurs, get Settings → About version + a screenshot/recording.
- Contact-page donation **Edit** still uses the simple TxnEditModal (no in-kind fields); edit in-kind gifts from the Giving page.

## 3. WHAT THIS SESSION DID (0.9.50 → 0.9.73), most relevant first

### Architecture-level
- **0.9.87** Spouses: mutual `spouseId` written to BOTH contacts (`SpousePanel`). Helpers `spouseOf` / `householdName` / `householdSalutation` / `dedupeHouseholds`. Merge fields need `contacts` in mergeOpts — every `mergeLetter()` call site now passes it. Group mailings dedupe households by default. Distinct from `family[]` (family membership). Both `SpousePanel` and `FamilyPanel` take `onChange` (immediate on the contact page, `setC` in the edit form's **Spouses & Family** tab). **Partner-record writes in the edit form are staged in `pendingOthers` and applied in `doSave`** — never write the other side immediately from a staged form, or Cancel leaves a one-sided link.
- **0.9.87** Person↔org links are now many-to-many via `orgLinks: [{contactId,title}]` on the PERSON; `orgLinksOf(c)` merges the legacy single `orgLink` so all readers see one list. `OrgLinksPanel` is used in BOTH the contact page (`onChange={saveContact}`, saves at once) and the edit form's Organizations tab (`onChange={setC}`, stages until Save) — one searchable control, no second picker. **Never disable that search** — it was disabled when no Organization-type contact existed (the post-CSV-import norm) and looked broken; it now always accepts typing and offers '+ Create … as a new organization' via the `createOrg` prop. **And it searches ALL contacts, not just `type==="Organization"`** — real records are entered/imported inconsistently, so type-filtering hid the very things the user was looking for and pushed them toward creating duplicates. Connecting a non-org record converts it. Lesson: don't let a type flag decide what a user is allowed to find. `OrgPeoplePanel` (org page) edits the same links from the other side. Merge/delete cleanup handle both fields. Sweep resume point still `function EndOfDay`.
- **0.9.87** Gap pass (not part of the line sweep): receipt numbers surfaced everywhere + `backfillReceiptNumbers()` migration at all three donation load points; reports `acksneeded` and `tributes`; Contacts Print list; proration wired into `RenewModal`; help updated for all post-0.9.69 features. **Line-by-line sweep resume point is unchanged: line 4,591** (line numbers shifted slightly by these additions; re-find `function EndOfDay` to be safe).
- **0.9.87** Code sweep. `todayISO()` is now a hoisted LOCAL-date function; **never use `new Date().toISOString().slice(0,10)` for a calendar date** (it's UTC = tomorrow after 6–7 PM Central). `mergeLetter()` HTML-escapes merged values via `escHtml`; `letterBodyPlainText()` decodes them for email. Lint config for deep sweeps: see §5.
- **0.9.59** Removed entire webmail client (~5,500 lines). Kept only mailto handoff. Vault encryption moved to `electron/crypto.js`.
- **0.9.62** Removed an old startup check that verified `electron/mailcore/mailbox.js` existed — it blocked launch after the removal. **Lesson:** grep for preflight/existence checks before deleting a module.
- **0.9.73** Donations now link to contacts by `contactId`, not name text. `donationBelongsTo(d,c)` is the read helper; `linkDonationsToContacts()` is an idempotent migration run on every load/restore/demo-seed. Merge remaps the id. **The name is still stored for display.**

### Email (mailto handoff only)
- `EmailStepper` component — **batch mode**: pick 5/10/15/20, one click opens that many `mailto:` windows in the OS client (250ms stagger), "Next batch" advances. Used by Letters → Generate → "Email in batches" and by Batch Email page.
- Strips floating images (QR codes) via `extractFloatingImgs()` BEFORE merge, and `letterBodyPlainText()` also strips them as a safety net (a QR blob leaked into an email once).
- `autoSchemeBareUrls()` adds `https://` to bare domains so links are clickable (Thunderbird issue). Verified it skips emails, already-schemed URLs, "Ph.D.", "v2.5".
- Live character counter: warns >1800, red + confirm >2000 (Outlook mailto ceiling).
- Three "reach members who can't get mail" surfaces: Dashboard nudge, "Unreachable by mail" report, callout inside Letters group-generate. All jump to Batch Email with a preset list via root `batchEmailIntent` state.

### Password Vault
- Encrypted at rest (safeStorage). **Master-password gate** added 0.9.66: scrypt hash in `Vault/master.json`, separate from entry encryption. Locks on every visit and app start. Change requires current; "Forgot" needs typed `RESET`, clears the gate only, never touches entries. **A bug was caught before ship where reset granted direct access — fixed to route back to setup.**
- Included in unified backup zip under `vault/`. Restore announces it.

### Contacts / membership / giving (0.9.70–0.9.73)
- New contact fields: `prefix`, `preferred`, `suffix`, `deceased`. `fullName()` is the **plain matching key** (`first last` / org) — **must not include prefix/suffix** (a regression did this in 0.9.70 and detached giving history; fixed 0.9.72). `displayName()` carries prefix/suffix for headings. Letters: `{first_name}` uses `preferred`; new `{formal_name}`, `{legal_first_name}`.
- `deceased` excluded from: `hasMailingAddress()`, all email recipient filters, Members Due, dues-due group, `{amount_due}`, Dashboard member counts, Unreachable-by-mail. Banner on contact page; no Card button.
- Delete contact: impact dialog (counts payments/donations kept, hours/regs removed), cascades volHours/shift signups/event regs, logs activity.
- Validation on save: blank record blocked; bad email/ZIP warns (not blocks); duplicate warning on NEW contacts (same email, or same last name + addr1).
- Level-mismatch banner on contact page when `c.level` isn't in configured `levels` (real data had 8 such — they showed $0 dues silently).
- **Membership status review** report: finds status ≠ renewal-date suggestion (grace period control, default 30d). Bulk apply. **Never automatic** by John's principle. Dashboard nudges when drift exists.
- Receipt numbers `YYYY-NNNN` via `nextReceiptNo()` / `withReceipt()`, applied on ALL three donation paths (Register, Contacts page, Giving page).
- Soft credit field on donations (`softCredit` name text). Giving tiers (`givingTiers` state, `seedGivingTiers`, `tierFor()`, editor under Settings → Membership Levels), "Donors by giving level" report.
- Event **waitlist**: at capacity, signups go to `ev.waitlist` with no payment; "Give a place" promotes + charges. (App previously showed a banner promising a waitlist that didn't exist.)
- Membership card print (CR80) from contact page. `proratedDues()` helper exists (not yet surfaced in UI).
- Dedicated `checkNumber` on dues payments; Dues Paid report prefers it, falls back to `ref || note`.
- `addressBad` flag exported/imported in CSV (was missing — a mail house could get a known-bad address).
- Recently-viewed chips on Contacts list (root `recentContacts`, session-only).

### Themes
- 40 hue families × 2 modes = 80 themes, in one grouped dropdown. 5 base background variants per mode (`DARK_BASES`, `LIGHT_BASES`) cycled by accent index (`buildTheme(dark, accentId)`), so backgrounds genuinely vary, not just accents.

### Help
- Fully rewritten 0.9.68–0.9.69: 26 topics, all defined/indexed/attached (cross-checked programmatically). Removed stale Email topic; added Vault, Membership, Giving, Postcards, Contact lists, Cleanup, Boilerplate, Reports.

### Other fixes worth knowing
- Dead "Email reminder" options on Tasks/Committees removed (their senders called deleted functions). Old `notify:"email"` meeting reminders now go to calendar instead of vanishing.
- Backup/restore audited: 34 snapshot categories, write/read symmetric (verified by diffing). Stale mail text removed.
- Letters `hasAddr` now uses shared `hasMailingAddress()` (was ignoring `addressBad`).

---

## 4. OPEN ITEMS

### 4.0 LINE-BY-LINE SWEEP — DONE (2026-10-12; see §2c). The notes below are the checklist that was used, kept for future reviews.
John asked for a full line-by-line read of `src/HestiaApp.jsx` with a running tally. Done: lines 1–4,590 (34.7%). **Next chunk starts at line 4,591** — `EndOfDay` (End of Day / drawer), then `CashOut`, then Point of Sale proper. Checklist for each component: unescaped data into HTML, UTC date parsing (`new Date(iso)` → use `dayStart`), `.sort()` on props, fields added this month (prefix/preferred/suffix/deceased/contactId/givingTiers/checkNumber/softCredit/receiptNo/waitlist) not handled, $0/blank guards on money inputs; **unescaped ${...} inside printHTML template literals** (use `escHtml`); **deletes with no appConfirm**; **`<Select>` whose value may not be in `options`** (silently rewrites on save); **dates stored unnormalized** (always `toISODate()` on input); **a button that flips a flag (ack/done/complete) without doing the thing the flag implies**; **any write path that changes a contact's displayed name — check whether donations/payments linked by contactId need their own stored display text refreshed too, not just their id link** (this is now handled centrally in `saveContact`, but a NEW field added elsewhere that snapshots a name would need the same treatment) — check whether it should also print/send/create something, per the Giving-page Send-ack gap in 0.9.87.

**Known unresolved, not a confirmed bug:** `RecordMembership` (Register > Add membership) reads the module-level `LEVELS` global, not a `levels` prop. Static reasoning says the root's `LEVELS = levels` reassignment (runs during render, line ~1583) stays ahead of it via parent-before-child render order, but this was never cleanly proven with a passing DOM test — my two attempts had selector problems, not confirmed app behavior either way. If you have reason to check this for real (e.g. John reports wrong dues at the register), it's the first place to look; don't re-mark it fixed without an actual passing reproduction. Read ~180 lines per call, at width 150–170 via `python3 -c "import sys; [print(l.rstrip()[:160]) for l in sys.stdin]"` (plain `cut` breaks on emoji). Report `lines done / total / % / left` at the end of every turn. Bank fixes each turn into a new version; don't hold them.

### 4a. Undo — BUILT (2026-10-13, commit c75d319)
John chose "both": Undo/Redo buttons + Ctrl+Z/Ctrl+Y history (50 steps, session only; src/ui/undo.jsx, src/lib/undo.js) AND a 10-second "Saved: … · Undo" note after changes made with a button (not while typing in a box). Steps = each ~0.7 s quiet period. Covered: every collection in `undoData` in HestiaApp.jsx (incl. till/posSales/drawerRefunds). Not covered: activityLog, display settings, documents/docFolders (files on disk), the vault. Start-up attachment migration calls `undo.rebase()` so it isn't a step. Test: dev/tests/undo.js.

### 4b. Prorated dues — BUILT (2026-10-13)
John chose a setting: Settings → Membership Levels → Renewal dates (`orgInfo.renewalMode` "anniversary" | "shared", `renewalMonth`, `renewalDay`). Helpers in lib/dues.js: `renewDateFor`, `proratedDuesFor`, `termMonths`, `renewalPolicy`. Used by RenewModal (contacts), RecordMembership (Membership page + register). Proration is OFFERED ("Use prorated amount"), never applied. Early renewals continue from the current renewal date. "2 years" levels now renew after two years (was one). Test: dev/tests/undo.js (second half).

### 4c. First-open migration note
0.9.73's donation-ID migration runs on first load with real data. John was told to back up first. It's idempotent.

### 4d. Known limitation, not a bug
Browser mockup demo data has only 10 emailable contacts, so "Next batch" never activates there. Real data will show it.

---

## 5. DEV HARNESS — THE RECURRING TRAP

**esbuild / babel / eslint / dompurify prune each other under `--no-save`.** Symptoms:
- A wave of render-test failures → pruned deps, not a regression. Reinstall babel line.
- eslint shows `Cannot find module` or output looks truncated → reinstall eslint line.
- `vite build` fails resolving `dompurify` → `npm install --no-save dompurify@^3.4.11` (it gets pruned when eslint installs).

**Deep-lint sweep** (beyond eslint.audit.mjs): add no-dupe-keys, no-unreachable, no-fallthrough, use-isnan, valid-typeof, no-self-assign, no-self-compare, no-unsafe-optional-chaining, array-callback-return, no-unmodified-loop-condition (2 known false positives at the reminder-advance loop), no-unused-vars. Config must live INSIDE the project dir for plugins to resolve.

**Verification pattern that works** (used every version this session):
1. Parse: `npx esbuild src/HestiaApp.jsx --loader:.jsx=jsx --jsx=automatic --outfile=/dev/null`
2. Lint: `npx eslint --config eslint.audit.mjs src/HestiaApp.jsx | tail -3` — 0 errors required
3. Render test in jsdom: mount `App`, stub `window.api` (`openInClient`, `vaultList`, `vaultHasMasterPassword`), click through nav. Nav group headers start with `▾`/`▴`; item labels are `📝Letters`-style so match with `.includes()` not `===`. Settings tabs and modal buttons match with `.trim()===`. Contact rows are `<tr class*="hrow">`.
4. Full run-through script visits ~39–48 screens; expect 0 problems, 0 runtime errors.

**Ship pipeline:**
```bash
# bump package.json version; update BUILD_STAMP (line ~44 of electron/main.js) with a plain-English changelog
node --check electron/main.js && npx vite build
npx esbuild src/main.jsx --bundle --outfile=/tmp/hb.js --loader:.jsx=jsx --jsx=automatic --minify --define:process.env.NODE_ENV='"production"'
python3 -c "html=open('index.html',encoding='utf-8').read(); b=open('/tmp/hb.js',encoding='utf-8').read(); open('HESTIA-mockup-vNNNN-demo.html','w',encoding='utf-8').write(html.replace('<script type=\"module\" src=\"/src/main.jsx\"></script>','<script>\n'+b+'\n</script>'))"
zip -qr /mnt/user-data/outputs/HESTIA-TRANSFER_2026-08-14_vNNNN.zip . -x "node_modules/*" -x "dist/*" -x "release/*" -x ".git/*" -x "CONTINUE_HERE_v0926.md" -x "CONTINUE_HERE_v0924_old.md"
cp HESTIA-mockup-vNNNN-demo.html /mnt/user-data/outputs/ && chmod 644 /mnt/user-data/outputs/HESTIA-mockup-vNNNN-demo.html
# then unzip to /tmp and re-verify version + node --check + esbuild parse BEFORE present_files
```
Remove the previous version's mockup from outputs when shipping a new one. Always `present_files` both the zip and the mockup.

**File-editing rules:** use `str_replace` or a Python `s.replace()` with `assert old in s`. Never truncate the big file. Grep line output is often truncated by `cut` — view the exact lines before building an `old_str`. Emoji/em-dash in JSX text: use `{"\u2014"}` expressions, not bare `\u2014` in JSX text (renders literally).

**Testing gotcha learned the hard way:** when mocking `window.api`/`window.hestia` in a test, mock the bridge that **preload.js actually exposes**, not whatever the renderer happens to call — a test once passed against a method that never existed.

---

## 6. THINGS DECIDED — DO NOT RE-PROPOSE
- **Hestia and Polybius are fully separate (John, 2026-10-10).** No connection, no shared data, no integration — do not propose one. Polybius references were removed from README, package description and comments.
- No email sending/receiving of any kind. mailto handoff only.
- Statuses never change automatically. Review report + human apply.
- Vault master-password reset clears the gate only; entries untouched.
- `fullName()` stays plain (matching key). Titles go in `displayName()`.
- Donations keep the name text alongside `contactId` (display + legacy).
- Batch size capped at 20 (mail clients drop windows past that).
- Address standardization / USPS lookup: not doing (offline-first).

---

## 7. NAV MAP (for test scripts)
Dashboard · Calendar · ▾People: Contacts, Volunteers, Committees, Tasks · ▾Fundraising: Membership, Giving, Events, Grants · ▾Store: Register, Shop Catalog · ▾Reports: Membership & contacts, Financial, Sales & register, Volunteer hours, Tasks, Grants, Annual Report, Board Packet · ▾Correspondence: Letters, Envelopes, Postcards, Labels · Supplies and Equipment · Document Center · Password Vault · Settings (tabs: Organization, Import & Export, Membership Levels, Point of Sale, Letter Templates, Letterheads, Notifications, Backup & Restore, About, Custom Fields, Help) · Help

**Delivering the installer (2026-10-13):** the .exe (~78 MB) is over the 30 MB chat/commit limit. What worked: `split -b 20m` into /mnt/user-data/outputs/<dir>/partN, device_commit_files each (27 MB pieces were rejected), then device_bash `cat part0 part1 … > "Hestia Setup X.exe"` in Downloads and compare sha256.

**GitHub (2026-10-13):** empty private repo **hirejohndougan-art/hestia** created; the Claude GitHub app installed on it. The 2026-10-12/13 session couldn't reach it (repo access is fixed when a session starts), so the full history was left at `C:\Users\dicki\Downloads\hestia-history.bundle` (git bundle, `--all`: 62 commits on main + tag v0.9.91, head 3afbb23). To push from a session that has the repo: stage the bundle from Downloads (device_stage_files), then `git clone <bundle> hestia && cd hestia && git remote set-url origin https://github.com/hirejohndougan-art/hestia.git && git push -u origin main && git push origin --tags`. Don't commit release/, dist/ or node_modules (they're not in the history).
