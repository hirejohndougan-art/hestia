
> **PACKAGING GOTCHA (fixed 2026-06-28).** The main process require()s mailcore
> modules from `src/mailcore/` at RUNTIME (e.g. imapService.js does
> `require("../../src/mailcore/mailbox")`). electron-builder's `build.files` only
> bundled `dist/**` + `electron/**`, so `src/mailcore/` was NOT in the packaged
> app.asar — the installed app crashed at launch with "Cannot find module
> '../../src/mailcore/mailbox'". FIX: added `"src/mailcore/**/*"` to `build.files`
> in package.json. If mailcore is ever moved or another main-process require
> points at `src/`, update `build.files` to match, or the installed build breaks
> even though `npm run dev` works fine (dev runs from source, so the gap is
> invisible until you package).

# Email App — How It Works (integration notes for Hestia)

> **INTEGRATION STATUS (2026-06-27).** Full-parity merge into Hestia is underway,
> built in vertical slices (backend + bridge + UI per capability), each verified
> end-to-end before the next.
> - **Phase 1 — Connection foundation: DONE (code-complete, UNVERIFIED live).**
>   Ported `electron/mail/storage.js`, `electron/mail/imapService.js`,
>   `src/mailcore/{mailconfig,mailbox,addresses}.js`. Added deps `imapflow` +
>   `mailparser`. Main.js registers `mail:*` channels (getDataFolder,
>   chooseDataFolder, autoConfigure, detectHost, testConnection, listAccounts,
>   addAccount, removeAccount, listFolders, syncFolder, getMessages, setSeen) via
>   `mailSafe()`; exposed as `window.api.*` in preload (alongside `window.hestia`).
>   Email page now: loads saved accounts on mount, shows a Connect prompt if none,
>   `MailSetupModal` does detect/test/add, real folder sync + cached message load,
>   setSeen on open. Uses its own storage (settings.json + accounts/ under
>   userData) — does NOT touch hestia-data.json. Spam annotation on sync was
>   stripped (returns in Phase 4). **Verified:** modules load, require chain
>   resolves, renderer builds, Email + setup render with stubbed api. **NOT
>   verified:** real IMAP login/sync — only confirmable on Windows vs a real
>   SiteGround account.
> - **Phase 2 — Reading actions: backend DONE, UI DONE.** Reader toolbar now has
>   Reply / Reply-all (shown when toList/ccList present) / Forward / Archive /
>   Move / Spam / PDF / Print / Delete (→Trash) / Delete forever (in Trash).
>   Attachments render as save buttons. All wired to window.api
>   (archiveMessage/trash/move/deleteForever/exportPdf/print/saveAttachment).
>   Remaining Phase-2 UI not yet built: bulk select + advanced search, remote-image
>   blocking prompt, empty-trash/empty-spam buttons.
> - **Phase 3 — Sending: rich composer DONE.** RichComposeModal (contentEditable +
>   execCommand toolbar: B/I/U, lists, align, color, link, image, font size;
>   To/Cc/Bcc, attachments, Send, Send-later/schedule, Save-as-template) replaces
>   the old plain ComposeModal on the Email page. Wired to composeSend / pickFiles
>   / draftsSave / tplSave. Remaining: multi-draft sidebar model, signature
>   auto-insert, drafts list/restore UI.
> - **Phase 4 — Search & spam:** backend wired (mail:search, spam:*); UI TODO.
> - **Phase 5 — Address book, templates, unsubscribe, backups:** backend wired
>   (contacts:*, tpl:*, unsub:*, backup:*); UI TODO.
>
> **UPDATE (2026-06-27, final pass): remaining polish items DONE.** (1) Multi-draft
> sidebar — Drafts folder expands into clickable "Draft - {subject}" sub-items
> (🕐 marks scheduled); click reopens in composer; sent drafts cleared via
> draftId. (2) Signature auto-insert — sigHtml() built from settings, appended by
> openCompose() on new/reply/forward when appendSignature is on. (3) Remote-image
> blocking — reader strips http(s) <img src>, shows "N images blocked · Show
> images · Always from this sender" bar (imgSetPolicy persists per-sender).
> (4) Send-later processing — composeProcessScheduled() called on account load,
> re-syncs Sent if any went out. (5) Account switcher — dropdown in folder column
> when >1 account connected. (6) New-mail desktop notifications (notify:show) when
> sync brings unseen inbox mail and notifyNewMail is on. **Email client feature
> parity with the uploaded app is now complete (UI + backend).** Only live-server
> verification against a real SiteGround mailbox remains, which can't be done in
> this sandbox.


> Added to the Email page: bulk select (per-row checkboxes, select-all, bulk
> Trash/Move/Spam), advanced search panel (from/to/subject/body/has-attachment/
> unread → mail:search), empty-Trash/empty-Spam, attachment 📎 indicator + save
> buttons, full reader toolbar (reply/reply-all/forward/archive/move/spam/PDF/
> print/delete/delete-forever). New `MailToolsModal` (📇 Tools button) with tabs:
> Address book (list/add/edit/remove + vCard/CSV import/export via contacts:*),
> Templates (list/remove via tpl:*), Unsubscribe (scan inbox + bulk open via
> unsub:*). Mailbox backup create/restore buttons added to Settings → Email →
> Mail client. RichComposeModal is the composer. Still TODO (lower priority):
> multi-draft sidebar sub-items, signature auto-insert into new messages, spam
> train-from-message UI, remote-image per-sender block prompt in the reader.

# Email App — original notes

Source: `email-project-1.zip` — a standalone local-first desktop email client for
**SiteGround (IMAP/SMTP)** mailboxes. Electron + React 18 + Vite 5, Windows 11.
No cloud, no OAuth: connects to a mail server with username + password; all data
in a user-chosen local folder. These notes capture how it works so its behavior
and settings can be folded into Hestia's Email page.

---

## 1. Architecture (two processes + shared pure core)

- **Main process** (`electron/`, Node): owns the window, all disk + network I/O,
  and **64 `ipcMain.handle` channels**. Files: `main.js` (window, security,
  handlers), `preload.js` (the ONLY renderer bridge — exposes a fixed
  `window.api` surface via contextBridge; renderer never sees ipcRenderer/Node),
  `storage.js` (app config + DPAPI `safeStorage` for credentials),
  `imapService.js` (imapflow), `smtpService.js` (nodemailer),
  `archiveService.js` (.eml/PDF), `backupService.js` (zip).
- **Renderer** (`renderer/`, React): pure UI; everything real goes through
  `window.api`. `App.jsx` is the whole shell (one large component, ~876 lines).
  Components: SetupWizard, RichCompose, Settings, TemplateManager, Compose
  (legacy), ErrorBoundary.
- **Shared pure logic** (`src/core/`, CommonJS, with sibling tests): addresses,
  mailbox, images, maintenance, archive, signatures, templates, search, spam,
  contacts, backup, unsubscribe, drafts, richtext. Loaded by **main** via
  `require()`. Renderer does NOT import them — it uses `renderer/src/core-lite.js`
  (ESM copies of 7 helpers) to avoid a CJS↔ESM bridging trap (see §6).
- **Data flow:** renderer `window.api.xxx()` → preload `invoke()` → `ipcMain`
  handler → service module → result. Handlers return `{ ok:true, data }` or
  `{ ok:false, error }`. UI checks `.ok` everywhere. **Adopt this same contract
  when wiring into Hestia.**
- Dependencies added by this app: `imapflow`, `mailparser`, `nodemailer`,
  `adm-zip`.

## 2. The `window.api` surface (64 channels, grouped)

- **settings/config:** getDataFolder, chooseDataFolder, autoConfigure,
  getSettings, setSettings
- **imap/accounts:** detectHost, testConnection, listAccounts, addAccount,
  removeAccount
- **mail:** listFolders, syncFolder, getMessages, setSeen, searchMessages,
  getContacts
- **smtp:** sendMail
- **dialog:** pickAttachments
- **signatures:** sigTemplates, sigBuild, sigSave
- **maintenance:** checkUpdates
- **images (remote-image blocking):** imgDecide, imgCount, imgSetPolicy
- **archive:** archiveMessage, getArchiveFolder, chooseArchiveFolder
- **spam:** spamGetModel, spamClassify, spamTrain, spamAddRule, spamRemoveRule
- **templates:** tplList, tplSaveFromMessage, tplSave, tplRemove
- **contacts:** contactsList, contactSave, contactRemove

## 3. Features

- **Setup wizard:** auto-detects SiteGround host as `mail.<domain>` then
  `<domain>`; credentials stored with DPAPI. Multi-account.
- **Folders:** Inbox, Starred (local flagged filter), Drafts, Templates, Sent,
  Spam, Trash. Per-folder sync. Sync-on-launch defaults ON.
- **Reading/composing:** read / reply / reply-all / forward; rich-text composer
  (RichCompose: fonts, sizes, B/I/U, lists, alignment, color, emoji, links,
  inline or attached images, Cc/Bcc, attachments); multi-draft model (each open
  draft is a Drafts sub-item "Draft - {subject}", persists across navigation,
  auto-discards if empty); send-later (app-running-only; sends overdue on
  reopen); Save-as-template from the composer.
- **Reader toolbar split-buttons:** Reply ▾ (Reply all — caret shown ONLY when
  the message has recipients beyond sender + account owner, via
  `replyAllRecipientCount`), Star, Forward, Archive, Print ▾ (Save as PDF),
  Delete ▾ (Mark spam). No New button in the reader.
- **Bulk inbox actions:** per-row checkboxes + select-all → Trash, Move…, Spam.
  Empty Trash / Empty Spam (permanent, confirmed). Two-step delete (→Trash, then
  permanent).
- **Advanced search:** field operators `from: to: subject: body: filename:
  has:attachment is:unread`.
- **Remote-image blocking:** per-sender policy (block/allow, remember).
- **3-layer spam:** rules + keywords + Bayesian, threshold slider, auto-move.
- **Unsubscribe manager:** groups senders, one page per sender, opens in external
  browser, capped at 10.
- **Address book:** Thunderbird field set, groups/lists, vCard + CSV.
- **Backup/restore:** single zip; scheduled auto-backups + retention.
- **Other:** Save-as-PDF + Print, save attachments, desktop notifications,
  tray/run-in-background, 20 signature templates, sync-on-launch.

## 4. Settings (the app's Settings has 7 tabs — fold ALL of these under Hestia
Settings → Email)

- **General:** data folder (choose); `syncOnLaunch` (default on);
  `markReadOnOpen` (on); `syncLimit` messages per sync (10–500, default 50);
  archiving — `archiveServerAction` = keep | move | delete; `trashAutoDeleteDays`
  (0 = never); `runInBackground` (tray); `notifyNewMail` (on); `notifyErrors`
  (on).
- **Account:** list/add/remove mail accounts (host auto-detect, test connection,
  DPAPI credentials).
- **Signatures:** `appendSignature` (on) + "your details" (name, title, business,
  phone, email, website, address, logo URL, social links) + signature templates
  (up to 20).
- **Updates:** "Check for dependency updates" (dev/maintenance); apply via
  `npm run patch:apply`.
- **Spam:** `spamThreshold` slider (50–99%, default 90%); `spamAutoMove` (on);
  block-sender / block-domain / keyword rules.
- **Contacts:** address book CRUD (Thunderbird fields) + groups/lists.
- **Backup:** category checkboxes; frequency; retention `keepCount` (default 10) +
  `keepDays` (0 = never).

Canonical defaults (storage.js): `{ syncLimit:50, syncOnLaunch:true,
markReadOnOpen:true, appendSignature:true, archiveServerAction:"move",
spamThreshold:0.9, spamAutoMove:true, backupRetention:{keepCount:10,keepDays:0},
trashAutoDeleteDays:0, runInBackground:false, notifyNewMail:true,
notifyErrors:true }`.

## 5. Tests

`npm test` = 14 plain-Node test files (no framework) over `src/core/`: addresses,
mailbox, signatures, maintenance, images, archive, search, spam, templates,
contacts, backup, unsubscribe, drafts, mailconfig. They do NOT cover IMAP/SMTP,
the window, or live-server behavior.

## 6. The CommonJS ↔ ESM trap (read before touching imports)

`src/core/*` are **CommonJS** (`require()` from main). Renderer is **ESM** (Vite).
Bridging the two was repeatedly unreliable: a top-level `export` in a core file
crashes main at parse time; named `import` from a core file fails the Vite build;
`import * as ns` landed functions under `ns.default` inconsistently (blank window
via ErrorBoundary). **Current solution:** renderer imports NOTHING from
`src/core/*`; `renderer/src/core-lite.js` holds ESM copies of the 7 helpers the UI
needs (`newDraft, upsertDraft, buildQueryString, applyTemplate, countRemoteImages,
blockRemoteImages, unblockRemoteImages`). If core logic changes, mirror into
core-lite. Keep ErrorBoundary — it's how these bugs became visible (Ctrl+Shift+I →
Console for raw errors).

**For Hestia:** Hestia is one big ESM file via Vite. The cleanest path is to keep
the email **services as main-process CommonJS modules** (copy `electron/*Service`
+ `src/core/*` in as-is, loaded by Hestia's main via `require()`), bridge them
through Hestia's preload as `window.api.*` (or fold under `window.hestia.mail.*`),
and rebuild the UI in Hestia's idiom (already started — the Email page). Don't try
to import core modules into Hestia's renderer.

## 7. Windows gotchas

- **"Electron failed to install correctly":** the ~115 MB binary didn't finish on
  `npm install` (work network/proxy/AV). `npm run dist` works anyway (builder
  fetches its own). Fix: `npm run fix-electron`, or delete `node_modules/electron`
  + reinstall, or use the installer.
- **EBUSY/EPERM on install:** file locking (AV / open editor). Close everything,
  reboot, delete node_modules, `npm cache clean --force`, add a Defender
  exclusion, use a path outside Downloads.
- **Don't** `npm audit fix --force` — vulns are build-time only; force breaks it.
- **Folder-name caveat:** server ops assume folders are exactly `Sent` `Drafts`
  `Trash` `Spam`. SiteGround/others vary (`INBOX.Sent`). #1 cause of "button does
  nothing." Map real folder names if an action fails.
- Window chrome: native menu removed via `removeMenu()` +
  `setMenuBarVisibility(false)`; F12 / Ctrl+Shift+I re-registered for DevTools.

## 8. Verified vs UNVERIFIED (per the app's own handoff)

- **Verified:** 14 tests pass; renderer builds + inlines to one self-contained
  `index.html`; main require-chain loads; CSS confirmed. User confirmed live sync
  (inbox downloads) and the unsubscribe scanner work against the real inbox.
- **UNVERIFIED (only confirmable on Windows vs a real SiteGround account):** login,
  IMAP sync correctness, SMTP send, reply-all recipients, folder moves,
  delete/empty-trash/empty-spam, attachments, scheduled send, unsubscribe-page
  opening, PDF export, printing, notifications.

## 9. Conventions to carry into Hestia

- IPC returns `{ ok, data | error }`; UI checks `.ok`.
- Pure logic in a core module + a matching test; wire via IPC; expose via
  preload; call from renderer.
- Keep core CommonJS; keep renderer ESM; never bridge by importing core into the
  renderer.
- App ID (email app): `org.dickinsonhistoricalsociety.emailproject1`.
