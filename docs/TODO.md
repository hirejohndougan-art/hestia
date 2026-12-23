# Hestia to-do list

From the code review of 2026-11-24/25, branch `feature/claude-connector` (0.9.113).
"Confirmed" = reproduced by running the real code. "Read" = found by reading the code.

**2026-11-25: merged into `main` (pull request #1, merge commit c661aaa). `main` is now 0.9.114 on Electron 45.5.0 and includes 0.9.109–0.9.113.** Full test run before the merge: all 48 suites pass, including the Electron smoke test on a packaged Linux build. Items marked ✅ are fixed.

## Fix first

- ✅ **1. Letter templates can run code inside Hestia and read the Password Vault.** Letter bodies, letterheads and report previews are sanitized; letterhead fields escaped; a Content-Security-Policy in the installed app; the vault password is checked on the desktop side; "Forgot password" is confirmed in a Windows dialog; the window only loads Hestia's own page; grant library links only for web addresses. DevTools is off in the installed app (`HESTIA_DEVTOOLS=1` turns it on).
- ✅ **2. A save on close can be overwritten by an older autosave.** Saves are numbered; an older one never replaces a newer one; own temp file; the close-time save is truly synchronous; quitting finishes a save in progress.
- ✅ **3. An open cash drawer is not saved.** Saved with the data and restored on start.
- ✅ **4. Vault passwords in a backup can't be read on another computer.** While the vault is open, `Vault/portable.json` keeps each password encrypted with a key from the vault password (scrypt + AES-256-GCM). Backups carry it and the vault password file. After a restore on another computer, the vault password in use when the backup was made opens the vault and each password is re-stored with that computer's keys. Without a vault password set there's no portable copy.

## Claude connector

- ✅ **5. `add_document` copies the file before Hestia checks anything.** A refused call now removes the copy.
- ✅ **6. `add_document` accepts any path.** Only Document Center file types; never Hestia's own folder, hidden folders or AppData.
- ✅ **7. No type checks on Claude's writes.** Lists, numbers and yes/no fields are checked and tidied; settings must keep their shape; Claude can't change backup settings.
- ✅ **8. `list_vault_logins` without the vault password.** Now needs the vault unlocked in Hestia.
- ✅ **20. Wrong field names given to Claude.** Corrected; a contact's tasks show on their record; giving by appeal works; overview counts active members as the Dashboard does.
- ✅ **21. `record_membership_payment` ignored the payment date.** Counts from the day paid.
- [ ] **34. The connector has never been run on Windows or with the real Claude desktop app.** Needs a pass on John's PC: install the extension, list tools, one read, one change, undo it.

## Speed and size

- ✅ **30. The Giving page draws every gift at once.** Gifts are shown 50 at a time with Prev/Next.
- ✅ **31. Opening or closing a menu group saved the whole data file.** Display choices ride along with the next save.
- ✅ **15. Uncapped activity log.** Keeps the newest 2,000 entries. (The data file is still written whole on each save; fine at this size.)
- ✅ **32. A copy of each printed thank-you letter is stored inside its gift.** Pictures in those letters are now kept once (`ackImages`); older files are packed on load.
- ✅ **11. Heavy work on the main thread.** PDF page tools and checksums run in a worker thread; backups compress off the main thread and are written to `.part` then renamed.

## Smaller bugs and gaps

- ✅ **9. Start-with-Windows never started hidden.** Check on Windows.
- ✅ **10. On a shared data folder, documents aren't shared.** Documents now default to `<shared folder>/documents`. Switching to a shared folder copies documents and attachments there, and computers already sharing copy theirs once on first start. Local copies are kept.
- ✅ **12. OCR had no time limit.**
- ✅ **13. Undo after emptying Recently deleted** could bring back a document with no file.
- ✅ **14. Fonts load from Google on every start.** Bundled for the app, printing and the print preview; the CSP no longer allows Google.
- ✅ **22. Merging two contacts left records pointing at the removed one.**
- ✅ **23. Restoring an older backup didn't replace everything.**
- ✅ **24. Month arithmetic overflowed at month end.**
- ✅ **25. Default thank-you templates came back on every start.**
- ✅ **26. The app password only locked at start-up.** Check on Windows.
- ✅ **27. CSV exports didn't guard against spreadsheet formulas.**
- ✅ **33. A "pattern" rule could freeze Hestia.**
- ✅ **35. Editing in Connections skipped the shared contact save.**

## Housekeeping

- ✅ **16. Dependencies.** Electron 45.5.0, electron-builder 26, Vite 8, dompurify 3.5.0, adm-zip 0.6.1. 7 advisories left, all in electron-builder's build-time chain (none ship). Needs the Windows test pass below.
- ✅ **17. `eng.traineddata`** removed and ignored.
- ✅ **18. `dev/moves/`** removed and ignored.
- ✅ **19. Merge the branches.** Pull request #1 merged into `main` on 2026-11-25.
- [ ] **36. GitHub Actions won't start.** GitHub refuses to run jobs until the account's billing is fixed (a failed payment or a spending limit; Settings → Billing & plans). The tests themselves passed locally on the merged commit.
- ✅ **28. Tests only run in Claude's sandbox.** Test tools are in `devDependencies`, paths are found automatically, and there's a GitHub Actions workflow. `dev/electron-smoke.js` runs the built app in real Electron.
- ✅ **29. Four overlapping handoff files.** `CONTINUE_HERE.md` is the one; older notes are in `docs/history/`.

## Planned: charts in reports (added 2026-12-18, not started)

Today the only chart is the Dashboard's "Giving trends (12 months)" bar chart; the ~40 Reports Center reports, the Annual Report and the Board Packet are tables only. Build charts the same way as Giving trends (plain HTML/CSS, no chart library) so they print and work offline.

- [ ] **37. Membership summary:** pie of active members by level; status breakdown (paid active / active with no level / lapsed).
- [ ] **38. Renewals coming due:** bars by month for the next 12 months.
- [ ] **39. Dues collected:** by month and by level.
- [ ] **40. Giving report:** gifts by month; gifts by giving tier; top donors (in-kind marked separately).
- [ ] **41. Annual Report and Board Packet:** add the charts above to the printed pages.
- [ ] **43. Comparison charts with date pickers:** choose two dates, months or date ranges (e.g. this fiscal year vs last, Oct 2026 vs Oct 2027, any custom range) and see them side by side — members, dues, giving and renewals. Reuse the Reports Center date filters and the fiscal-year buttons; Year over year (`yoy`) should get charts too.
- [ ] **42. Charts must print well** in color and in black and white (labels on bars/slices, not color alone).

## Planned: new reports (added 2026-12-18, not started)

- [ ] **44. Non-members report.** Reports → Membership & contacts has no report for contacts without a membership level (16 in DHS data today: volunteers, connections, organizations). List them with type, email, phone, city, tags, date added, total giving and notes; filters for type (person/organization) and tag; print and CSV like the other reports. Today the only way to see them is an unsaved Saved selection set to "Non-members only".

## Check on Windows before release

Tested on Linux only (Node, Chromium, Electron 45):
- the "Forgot vault password" dialog
- the save on close
- start hidden with Windows
- locking when closed to the tray
- the packaged app with Electron 45
- moving a vault backup to another Windows account or PC
- the Claude connector with the real Claude desktop app (item 34)
