Status: DONE

# Lane 1: saving, lock, backups, imports, undo, vault, Claude connector, app shell

Branch `fix/review-1`, from f93ba1d (0.9.118). Every bug below was reproduced with the real code first; the named test fails without its fix. "When" says what makes it happen.

## Fixed

### Data could be lost or overwritten
| What went wrong, and when | File | Priority | Commit |
|---|---|---|---|
| **Switching to a shared data folder could replace the shared data with this computer's.** If the theme or menu had been changed since the last save, the reload after the switch saved the old window's data into the new folder. The same happened when a read-only window got the file back: its old data went over the other computer's work. The desktop side now refuses saves until the window has loaded the file again. | electron/main.js | High | 96991b8 |
| **An autosave still being written during the switch landed in the other folder's file.** | electron/main.js | High | 69a502a |
| **After sleep or a network drop on a shared folder, the first save could overwrite another computer's work.** The lock was only checked every 30 seconds, and never noticed a computer that had opened, saved and closed again. It is now checked before every save, and the file's size and time are compared. | electron/main.js | High | acb64f2 |
| **A save that failed was not tried again** until the next edit, and closing Hestia didn't save it. It now retries every 10 seconds and on close. | src/HestiaApp.jsx | High | df7fbfe, 85bd07d (test) |
| **Restore accepted any .json file** and would have emptied every list. | electron/main.js, settings.jsx | High | df7a567 |
| Restoring while read-only wrote the backup's documents and vault although the data itself wasn't saved. | electron/main.js, settings.jsx | Med | 03530b6 |
| Restoring a backup with no volunteer hours or shifts kept today's. | src/HestiaApp.jsx | Med | 5d7f35f |
| Restoring ignored the open cash drawer (lost when moving to a new computer). Backups made before the drawer was saved leave today's alone. | src/HestiaApp.jsx | Med | af38beb |
| A backup copy cut off half-way (USB full or pulled out) was left looking like a finished backup, milestones too. | electron/main.js, backupRetention.js | Med | 3e79c9c |
| Moving the documents folder skipped files it couldn't copy and switched anyway, so those documents couldn't be opened. | electron/main.js | Med | 9d0bdb4 |
| Recovery from a damaged file could write a backup over data another computer had open. | electron/main.js | Med | 46d7e04 |
| A change made just before closing (or a vault change up to 2.5 s before) was missing from Change history, so it couldn't be undone. | src/HestiaApp.jsx | Med | 0141e2f |

### Password Vault
| What went wrong, and when | File | Priority | Commit |
|---|---|---|---|
| **Vault changes could never be undone from Change history** once a vault password was set (since 0.9.114): leaving the vault page locks it, and undo was refused. Change history now asks for the vault password there. The vault stays locked. | main.js, HestiaApp.jsx, changelog.jsx | High | f7d0547 |
| "Lock now" locked only the screen; Claude could still list the logins. | vault.jsx | Med | 5f48aeb |
| A website saved without https:// was not shown. | vault.jsx | Low | 24a7c2a |

### Claude connector
| What went wrong, and when | File | Priority | Commit |
|---|---|---|---|
| **Everything Claude added except contacts lost its name** (events, shop items, committees, appeals…), and levels couldn't be added at all. | claudetools.js | High | 7a6e6aa |
| **When Claude opened Hestia itself, its first call ran before the data had loaded**: it saw no records, and a change it reported as saved was lost. Or it waited 90 seconds and failed. | HestiaApp.jsx, claude/server.js | High | 16642d8, b434b31 |
| Dues recorded by Claude got no receipt number and never appeared under Dues to thank. | claudetools.js | High | 4b47c2a |
| "Paid" event registrations counted as $1 of ticket income with no payment recorded; a full event was overbooked. Now recorded as the Events page does, and a full event uses the waitlist. | claudetools.js, claude/tools.js | High | 18973d4 |
| Claude was told field names Hestia doesn't use (phone, sku, category, goal…), so phone numbers were stored where nothing shows them. | claudetools.js | Med | df1d936, 9698536 |
| Volunteer hours from Claude didn't show what was done or the note. | claudetools.js | Med | 39a25c7 |
| Claude found no volunteers (it looked at a list that has been empty for months). | claudetools.js | Med | 9698536 |
| Renaming a level through Claude left its members on the old name, with $0 dues. | claudetools.js | Med | 7541663 |
| Asking Claude to undo twice put the first change back. | claudetools.js | Med | 5fbaad1, b2c883e (syntax slip) |
| A contact added by Claude said "undefined" on its page. | claudetools.js | Low | a870a89 |
| Lifetime members were listed as past renewal. | claudetools.js | Low | 6fd3e7f |
| "Show in Hestia" opened a blank page for email; Lists, Reports, Postcards and Object donations couldn't be opened. | claude/tools.js | Low | 77a0ce9 |
| A document Claude added slowly could lose its file. | claude/server.js | Low | 08cf897 |
| A link in Documents could reach a file in a hidden folder or Hestia's own folder. | claude/server.js | Med | 5aadc0e |

### Import and export (Settings)
| What went wrong, and when | File | Priority | Commit |
|---|---|---|---|
| **Accented letters were destroyed when importing a CSV saved by Excel** ("Jos�"), with no warning. | csvimport.js, xlsx.js, settings.jsx | High | 02d313c |
| Importing donations took a "Gift ID" or "Gift Date" column for the amount. | settings.jsx | High | b522e13, e511169 |
| Two columns on one field (Phone and Home Phone): a blank second one wiped the first. | settings.jsx | Med | f6d21e9 |
| Dates Hestia can't read (12/31/26) were imported without a word. The review step now lists them. | settings.jsx | Med | 6101834 |
| Exported CSVs showed accents wrong in Excel, and a leading apostrophe came back on import. | settings.jsx | Med | 013a2a2 |
| A person's title at their organization was missing from the export. | settings.jsx | Low | 59ffc29 |

### App shell, notifications, shared pieces
| What went wrong, and when | File | Priority | Commit |
|---|---|---|---|
| **A page that hit an error blanked the whole window**, menu included. Now only that page shows it. | HestiaApp.jsx | High | 2a4fa66 |
| **A password turned on in Settings didn't lock Hestia** (tray, idle, Lock button) until the next restart. | HestiaApp.jsx, settings.jsx | Med | a4680b2 |
| Notifications: organizations had no name, lifetime members showed as overdue, the thank-you reminder opened Contacts and came back every evening (UTC date). | main.js, HestiaApp.jsx | Med | 6e7b29c |
| "0 days ahead" was treated as 14 or 30. | main.js | Low | b8d0d84 |
| Pasting several tags with commas kept only the last. | ui/tagpicker.jsx | Med | e101533 |
| Top menu: clicking a menu the mouse had just opened closed it. This also made `menus.js` fail in the baseline. | ui/shell.jsx | Low | bf932b8 |
| Top menu: Contacts did nothing while a contact was open. | HestiaApp.jsx | Low | 34f0864 |
| Top menu never counted prospective volunteers. | HestiaApp.jsx | Low | be94bb2 |
| Search everything left out events, grants and documents when 40 contacts matched. | ui/shell.jsx | Low | 64a9f7c |
| The shared-folder panel still said to set documents up separately. | settings.jsx | Low | 96a322b |

## Needs John

1. **Two-digit years in imports.** Excel often writes 12/31/26. Hestia now warns but still stores it as text. Choice: read it as 2026 (anything more than 10 years ahead as 19xx), or keep asking for full years. The change would be in `toISODate` (lib/format.js, lane 3).
2. **A power cut in the middle of a save** could leave an empty or damaged data file, because Hestia doesn't wait for Windows to finish writing before swapping the files. Couldn't be reproduced here. Hestia already detects it and offers a backup (up to a day old). Choice: make each save wait for the disk (a little slower on a network folder), or leave it.
3. **Lock after 30 minutes idle.** With the app password on, a half-typed form is lost when Hestia locks itself. Found by reading. Choice: keep the page underneath the lock screen, or leave it.
4. **Change history has no size limit**, only 2,000 entries. A big import or restore adds more than its own size to the data file (800 contacts: 0.35 MB). Choice: cap the total size (oldest entries listed but no longer undoable), or leave it.
5. **Importing people who have a company.** A row with a name and a company comes in as an organization called by the company name. Choice: treat it as a person when there is a first or last name, or leave it.
6. **Exported member number, addressee, greeting, no-solicitations and custom fields can't be imported back.** Choice: add them to the import (member numbers could clash), or leave it.
7. **Party size.** Claude can register "2 people", but the Events page counts one registration. Choice: make one registration per person, or show the party size.
8. **Search everything** opens the right page for an event, document or shop item, but not the item itself. Needs events.jsx, documents.jsx and pos.jsx.

## For the combining chat

- **`src/screens/pos.jsx` (lane 2), `CatalogImport`, about line 1006:** the shop catalog import has the same Excel-accents bug. Import `readCSVText` from `../lib/csvimport.js` and replace the `FileReader` / `reader.onload` / `readAsText` with `readCSVText(f).then((text) => { … parseCSV(text) … }, () => setError("Could not read the file."))`, exactly as `CSVImport` in settings.jsx does now. To prove it: import a Windows-1252 file with `name,price\r\nCaf\xe9 mug,9` and check the item is "Café mug" (see `review1-import.js` for writing such a file with `latin1`).
- **`dev/run-all.sh`:** add the 16 tests listed below. `review1-harness.js` and `review1-browser.js` are helpers, not tests.
- **`dev/tests/units.snapshot.json`:** changed `claudetools.js:COLLECTIONS`, added `csvimport.js:readCSVText#0–23`. After merging the lanes, `TZ=UTC node dev/tests/units.mjs --update` adds missing new keys without changing existing ones.
- **`BUILD_STAMP`** in electron/main.js still says 0.9.117 although package.json is 0.9.118.
- **The Claude extension changed** (`electron/claude/tools.js`, and its built copy hestia.mcpb). With a new version number, Settings › Claude shows "Needs updating"; John has to click "Update in Claude desktop" once.
- **Overlap to watch:** `HestiaApp.jsx` is lane 1's, but the lanes may meet in `units.snapshot.json`.

## New test files

`review1-switch`, `review1-inflight`, `review1-sleep`, `review1-saveretry`, `review1-vaultundo`, `review1-vaultpage`, `review1-restore`, `review1-wrongfile`, `review1-files`, `review1-alerts`, `review1-claude`, `review1-claudeserver`, `review1-import`, `review1-shell`, `review1-closelog`, `review1-small` (all `.js`, in dev/tests), with helpers `review1-harness.js` and `review1-browser.js`.

## Test results

- Full `dev/run-all.sh` near the end of the work (before the last one-line menu fix): everything passed except one check in `security.js` ("the merged letter preview is shown"). That check also fails now and then on the untouched f93ba1d: 2 runs in 8 there, 2 in 8 here.
- **Real Electron:** the smoke test ran on the built app (Linux, Electron 45): 13 of 13. To get the program: `node node_modules/electron/install.js`.
- After the last fix: all 16 new tests pass (121 checks), and so do menus, undo, claude, desktop, mainproc and settings.
- **Known now-and-then failures, same on f93ba1d:** "after a restart" in `drawer.js` and `claude.js` (the test browser sometimes comes back with empty storage after a reload), and the `security.js` check above.
- Baseline: `menus.js` failed 2 checks before any change; the top-menu fix (bf932b8) cured it.
- Not tested on Windows, on a real network share, or with the real Claude desktop app. Sleep, locks and other computers were simulated.

## Not covered

- Not read line by line: `lib/demo.js` (made-up sample data), the color tables in `lib/theme.js`, and the legal text in Settings.
- Change history on very old sales that share a sale number: undoing such a change could match the wrong sale. Seen by reading only; new sales have unique numbers since 0.9.90.
