# Hestia: developer guide

Hestia is an offline desktop CRM for a small historical society: Electron, React and Vite, with all data in one JSON file on the user's computer (or a shared folder). This file is what a new developer or coding session needs first.

## Start

```bash
ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci     # the test tools are dev dependencies
npx playwright install chromium            # once per computer
bash dev/run-all.sh                        # the whole regression run; "ALL GREEN" at the end
```

The browser tests find Playwright and Chromium through `dev/tests/pw.js` (override with `HESTIA_PLAYWRIGHT` / `HESTIA_CHROMIUM`). `.github/workflows/test.yml` runs the same suite on every push. The real-Electron smoke test runs only when the Electron program and `xvfb-run` are there (`node node_modules/electron/install.js` gets the program).

Quick checks before and after an edit:

```bash
./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/dev/null --loader:.jsx=jsx --jsx=automatic --loader:.woff2=dataurl --loader:.webp=dataurl
./node_modules/.bin/eslint --config eslint.audit.mjs src | tail -1     # 0 errors (6 known warnings)
node --check electron/main.js && node --check electron/preload.js
```

Developer tools open in development, or in the installed app when it is started with `HESTIA_DEVTOOLS=1`.

## Where things are

- `src/HestiaApp.jsx`: the app shell: state, saving, undo, menus, routing.
- `src/lib/` (no JSX): money, dates, contacts, dues, giving, letters, printing, receipts, calendar, grants, imports, change history, Claude's tools (`claudetools.js`).
- `src/lib/runtime.js`: the few values shared by every module. An import can't be assigned, so change them through their setters.
- `src/ui/`: shared pieces, menus, lock screen, undo. `src/screens/`: one file per page.
- `electron/main.js`: files, saving, the lock, backups, notifications. `electron/preload.js`: the bridge (`window.hestia`, `window.api`).
- `electron/docindex/`: reading documents, OCR, the scan folder. `electron/vault/`: the Password Vault. `electron/claude/`: the Claude desktop extension.
- `PRINTING-REFERENCE.md`: letters, labels and envelopes.

## Rules that hold everywhere

- **No email is sent or received.** Letters are handed to the computer's own email program (mailto). No SMTP, IMAP or mailbox features.
- **No silent automation.** Flag problems and let a person decide before anything is written. Statuses never change by themselves. Nothing rewrites or deletes existing records on start.
- **Offline first.** No web services, no fonts or scripts from the internet.
- `fullName()` is the plain matching key; titles and suffixes belong in `displayName()`. Gifts keep the donor's name beside `contactId`.
- Dates are this computer's calendar dates: `todayISO()`, `toISODate()` on input, `dayStart()` to compare. Never `toISOString().slice(0, 10)`, which is tomorrow in the evening.
- Escape everything that goes into printed HTML (`escHtml`); exports use `csvCell`.
- `window.prompt`, `window.confirm` and `window.open` don't work in Electron: use `appConfirm`, `appAlert` and `printHTML`.
- A number box must be given a number, `value={Number(x) || 0}`, never `String(x)`, or 12.05 becomes 125 while it is typed.
- Every saved list needs a loader, a line in the snapshot, and a line in `applyFullRestore`.

## Good to know

- **Saving:** saves are numbered; an older one never replaces a newer one. `stillOurs()` checks the lock and the file before every save, `mustReload` refuses saves until the window has loaded the file it points at, and a failed save is retried every 10 seconds.
- **Lifetime** comes from the level's term: `isLifetime(c, levels)` in `lib/dues.js`.
- **Dues as money:** `isCashDues` / `isNoncashPay` in `lib/giving.js`. Receipt numbers also look in Recently deleted: pass `deletedBin` to `withReceipt`, `nextReceiptNo` and `withDuesReceipt`.
- **Repeating meetings:** `nextMeetingDate` in `lib/calendar.js` has a twin in `electron/main.js`; change both.
- **The Claude extension** (`electron/claude/tools.js`): after a change, Settings > Claude says "Needs updating" until the user clicks "Update in Claude desktop". From 0.9.120 the extension asks the running Hestia for its tool list, so new tools appear without that click (after Claude desktop is restarted).

- **The look (0.9.122):** `src/lib/theme.js` (colors), `src/ui/blocks.jsx` (rows, chips, bars, menus) and `src/ui/glyph.jsx` (line icons in place of emoji). Text boxes in pages are styled in `HestiaApp.jsx`; add `data-plain` to a box that sits inside its own frame. The top bar and the side menu are two separate menus: anything added to one belongs in the other.
- **Help (0.9.123):** the text is in `src/lib/helptext.js` (`HELP` by page, `HOWTO` for "How do I…"). Bold means "this is on the screen", and `dev/tests/help.js` fails when it isn't. After changing a screen, remake its picture: `bash dev/build-test.sh && node dev/help-shots.js mailing labels` (no names = all).
- **`joined`** is the day someone became a member, blank until then: set it with `memberSince()` in `lib/terms.js`.
- **Mail:** everything printed or emailed to people starts in `src/screens/mailing.jsx`; `pastmailings.jsx` lists what went out.

## Tests

- `dev/tests/*.js` run the built page in Chromium with a stand-in for the desktop side; `mainproc.js` runs the real `electron/main.js` with a stand-in for Electron. `review1-harness`, `review1-browser`, `review2-kit` and `review3-lib` are helpers, not tests.
- `dev/tests/units.mjs` calls every `src/lib` export with fixed inputs and compares the results with `units.snapshot.json`. Re-record with `TZ=UTC node dev/tests/units.mjs --update --force`, then check that only the expected entries changed.
- For "after a restart" checks use `restart(p)` from `dev/tests/pw.js`, not `p.reload()`: the test browser sometimes loses its storage over a reload.
- All names, addresses and gifts in the tests and the sample data are made up. Keep it that way: never add real records.

## A new version

Set the version in `package.json`, `package-lock.json` and `BUILD_STAMP` in `electron/main.js`, then `npm run electron:build` on Windows. The installer lands in `release/`.
