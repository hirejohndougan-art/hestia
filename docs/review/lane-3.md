Status: DONE

# Lane 3 — letters, printing, mailings, events, grants, documents, museum, volunteers, tasks, calendar

2026-12-22, branch `fix/review-3` from f93ba1d (0.9.118). 53 fixes: 8 High, 21 Med, 24 Low. Each was reproduced first with the real code and made-up data, and has a check that failed before its fix. Not tried on Windows, on a real printer or in real Electron.

## Fixed

1. **Letters longer than one page were cut off** (High, a44ab2e). Every printed letter was a fixed one-page box; anything past the first page was hidden and never printed, while the editor said "2 pages". It now runs on to the next sheet with the same margins. One-page letters are unchanged. `src/lib/print.js`
2. **Postcards left off the apartment / suite line** (High, 3c42a60). The second address line was missing on every postcard. The on-screen label and envelope previews left it out too (their printouts had it). `src/screens/events.jsx, mailings.jsx`
3. **Lifetime members missing from "Active members" mailings** (High, d58076b). Labels, envelopes and postcards tested for status "active" only, so anyone with status "lifetime" got nothing. `src/screens/mailings.jsx, events.jsx`
4. **Emailed letters had wrong or missing values** (High, 2520d23). "Email in batches" didn't pass gifts, custom fields or the organization's settings: {pledge_balance} ignored payments already made, {renew_url} was blank, {custom_…} arrived as the code itself. `src/screens/letters.jsx`
5. **Files added while viewing the Inbox vanished from the folders** (High, a889331). They were saved in a folder called "inbox" that doesn't exist: not in Unfiled, not in any folder. New ones are Unfiled; ones saved that way before now show under Unfiled (their records aren't touched). `src/screens/documents.jsx`
6. **Document tags: only one tag could be typed** (High, e438fce). Commas and spaces disappeared as they were typed ("2026, board" became "2026board"). `src/screens/documents.jsx, new src/screens/commainput.jsx`
7. **A task with no repeat setting blanked the app** (High, fe66c42). Tasks made by Claude (or old ones) can lack it; Edit crashed the page. `src/screens/tasks.jsx`
8. **Society events at the wrong time on the Calendar** (High, 02c172c). The free-text time "6:30 PM" showed as "6:NaNam", sat at 6 in the morning in Week and Day, and made an invalid time in the .ics file. A time in words ("after church") now shows as all day, with the words in the details. `src/lib/calendar.js`
9. **The letter editor could crash while dragging a picture** (Med, 3e5b7ca). A quick drag and release crashed the page and lost the edits. `src/screens/letters.jsx`
10. **Emailed letters: john.smith@… became a web link** (Med, 7fdd53c). Any address with a dot before the @ got "https://" in front. `src/lib/print.js`
11. **{full_address} printed on one line** (Med, c85e5f6). In any template saved from the letter editor, street and city ran together. `src/lib/letters.js`
12. **"No letterhead" was ignored** (Med, 4f04097). The template kept printing with the default letterhead, and reopening it showed the default again. (Saved as headerId "none"; templates that never chose still use the default.) `src/screens/letters.jsx`
13. **"Addressee on mail" ignored on single labels and envelopes** (Med, 44b48dd). It worked only with "one per household" on. `src/screens/mailings.jsx`
14. **Labels / envelopes sent from Letters didn't match the letters** (Med, eda5e1b). If each partner got a letter, the couple still got one label. `src/screens/mailings.jsx`
15. **One letter per household could go to nobody** (Med, e042ee5). With "Skip contacts with no street address" off, the household letter could be given to the partner who has no address or has died, and then neither got one. The mailing history also listed the partner who had died. `src/screens/letters.jsx`
16. **Group emails went to "Print only" people** (Med, f558106). From Letters → Email in batches (Batch email already skipped them). A person picked by hand can still be emailed. `src/screens/letters.jsx`
17. **"Who this reaches" counted "Print only" people as emailed** (Low, ed3a2b8). Follow-up to the one above. `src/screens/letters.jsx`
18. **"No solicitations" ignored on a list sent to Batch email** (Med, 9f2c831). Ticking "asks for money" did nothing when the list came from another screen. `src/screens/letters.jsx`
19. **Year-end statement addressed "Dear Anonymous"** (Med, 7c0ae5e). All anonymous gifts were added up on one statement. `src/screens/letters.jsx`
20. **Year-end statements said "No goods or services" when there were some** (Med, cf54239). A benefit with no dollar value, or any on a cash gift, was ignored. The standing sentences are unchanged. `src/screens/letters.jsx`
21. **Calendar skipped February** (Med, c251644). From the 29th–31st, Next jumped over a short month. `src/screens/calendar.jsx`
22. **Calendar entries on the 1st vanished at month end** (Med, 563f3d7). On the 29th–31st of some months, everything on the 1st disappeared from that month. `src/screens/calendar.jsx`
23. **Changing a committee meeting left the old one on the Calendar** (Med, 62d54af). A new time never showed; a new date added a second meeting. The entry now moves, keeping its notes. Meetings already held stay. `src/screens/tasks.jsx`
24. **Repeating grant tasks didn't repeat** (Med, c48e4b7). Ticked off on the grant's Tasks tab, the next one was never made. `src/screens/grantlib.jsx`
25. **Grant stage lists held only one stage** (Med, 6d3670c). Same typing fault as the tags, on the Awarded, Closed and Pending boxes (default template and Customize). `src/screens/grants.jsx`
26. **Yearly grants: old letter-of-inquiry date** (Med, 5e9fbf2). Start application rolled the deadline forward but left the LOI date years in the past. `src/lib/grantlib.js, src/screens/grantlib.jsx`
27. **Sign-in sheet made visitors "active"** (Med, d34288a). New contacts got status "active" with no membership level, the thing item 67 cleaned up elsewhere. `src/screens/museum.jsx`
28. **Sign-in sheet matched the wrong person in a couple** (Med, 135deb7). With a shared email, the first of the two was changed whatever name was typed. The confirmation now also names the record when the name differs. `src/screens/museum.jsx`
29. **Words missing from Excel files in document search** (Med, 5fb5737). After a blank formatted cell, Hestia stored an internal number instead of the words. Files already read need "Read again". `electron/docindex/extract.js`
30. **Letters: lifetime members in the dues-due and lapsing groups** (Med, f623d17). Left out now, as in the Renewal run. `src/screens/letters.jsx`
31. **Lists and headings ran together in emailed letters** (Low, 25f9127). "TourLecture". Each item has its own line now. `src/lib/print.js`
32. **Batch email dropped text in angle brackets** (Low, 32cc783). "Jo <jo@dhs.org>" lost the address. `src/screens/letters.jsx`
33. **"Supporter" wording changed names on mail** (Low, 432f15f). "Members Choice Credit Union" became "Supporters Choice"; your postcard message changed too. `src/screens/mailings.jsx, events.jsx`
34. **QR codes lost accents and curly quotes** (Low, 1c22173). `src/screens/letters.jsx`
35. **Document pictures not made when the list changed** (Low, 8cc9cdd). `src/screens/docpreview.jsx`
36. **A saved view with a deleted folder showed nothing** (Low, ba6c1b8). `src/screens/documents.jsx`
37. **Deleted starter folders came back** (Low, 77b15d6). Only for documents from before folders existed. `src/screens/documents.jsx`
38. **Scan folder ignored files from a scanner with a fast clock** (Low, a2eda58). Until the computer's clock caught up. `electron/docindex/intake.js`
39. **Word / OpenDocument text ran together** (Low, 83d843e). Headings, page breaks and spreadsheet cells. `electron/docindex/extract.js`
40. **RTF curly quotes and special letters** (Low, 533e6c1). `electron/docindex/extract.js`
41. **Two-digit years like 12/25/48 ignored in date suggestions** (Low, 8e99e40). `electron/docindex/suggest.js`
42. **.ics all-day entries on the day the clocks change** (Low, 8613424). Had no length. `src/screens/calendar.jsx`
43. **A calendar event could be saved with no date** (Low, bbc3256). It then showed nowhere. `src/screens/calendar.jsx`
44. **Yearly task due February 29** (Low, 5df488b). Came back on March 1. `src/lib/calendar.js`
45. **Grant wizard: Budget shown twice** (Low, c9b7e65). And its checklist never. `src/screens/grants.jsx`
46. **Library import read "Not applying" as "Planning to apply"** (Low, 51f51cc). `src/lib/grantlib.js`
47. **Sign-in sheet rounded dues** (Low, 2303850). 37.50 printed as 38. `src/screens/museum.jsx`
48. **Volunteer hours CSV** (Low, 0050fc2). Rounded quarter hours, and was the one export missed by item 27 (formulas). `src/screens/volunteers.jsx`
49. **Add volunteer offered people who have died** (Low, 43c6cc0). `src/screens/volunteers.jsx`
50. **A shift with no number of slots read "Full"** (Low, 53bb332). Claude and the sample data can make these. `src/screens/volunteers.jsx`
51. **A full event's button said "Register & charge"** (Low, d61b6da). It adds to the waitlist and takes no money. `src/screens/events.jsx`
52. **An event with no date showed today's date** (Low, e8ef9fd). `src/screens/events.jsx`
53. **Supplies: "undefined · undefined"** (Low, 299046a). `src/screens/inventory.jsx`

## Needs John

1. **Repeating committee meetings stop after the first one.** (Reproduced.) A monthly meeting set for January 12 shows on the Calendar and in Notifications once. Nothing moves it to February until someone opens the committee and presses Save. Choice: (a) Hestia works out the next date each time it shows the Calendar and Notifications, changing no record (suggested), or (b) it moves the date by itself when Hestia opens. Touches `src/lib/calendar.js` and `electron/main.js`.
2. **Wide or tall photos in letters print higher than they look in the editor.** (Reproduced: a 200 × 100 photo that sits 350 px down in the editor prints at 300.) The editor centers the photo in a square box; the printout puts it at the top. Choice: make the printout match the editor, which would move photos in letters you already use, or leave it. Change: `floatingImgsHTML` in `src/lib/print.js`, `height:auto` → the box height plus `object-fit:contain`.
3. **Scanning something again after deleting it.** (Reproduced.) If the document is in Recently deleted, the scan folder skips the new scan as "already in the Document Center" and it never reaches the Inbox (the file itself is safe in Imported). Choice: bring it in as new, or offer to restore the deleted one.
4. **Sign-in sheet, someone else's email.** If the email belongs to one contact but the name typed is different (a wife using her husband's email, only he is on file), the visit and tick boxes go on his record. Hestia now says so. Choice: keep that, or add a new contact whenever the name doesn't match.
5. **Monthly tasks on the 31st.** After February they stay on the 28th. Choice: remember the original day, or leave it.
6. **Existing records, for information.** Visitors added from sign-in sheets before this fix still say "active" with no level: Membership → Checks lists them with a button to clear it. Excel, Word and RTF files already read keep their old words until "Read again".

Not reproduced, only read: two applications to the same funder with the same program name may both count an award recorded before 0.9.106 (`grantPayments` in `src/lib/grantlib.js`).

## For the combining chat

1. **Add the new tests to `dev/run-all.sh`:** `review3-print review3-mail review3-docs review3-desk` in the `for t in …` list. `review3-lib.js` is their shared helper, not a test.
2. **`src/lib/claudetools.js`, `fillLetter` (lane 1's file). Please make this one:** Claude's fill_letter strips tags with nothing in their place, so lines run together, and since fix c85e5f6 street and city do too. It also returns a letter's hidden picture data and leaves pledge, custom and renewal-page fields wrong. Add `import { extractFloatingImgs, letterBodyPlainText } from "./print.js";` and make the last line:
   ```js
   return { template: tp.name, contact: fullName(c), text: letterBodyPlainText(mergeLetter(extractFloatingImgs(tp.body || "").html, c, { orgInfo: A.orgInfo || {}, levels: A.levels, contacts: A.contacts, customFields: A.customFields || [], donations: A.donations || [] })) };
   ```
   Tried here and backed out: `dev/tests/claude.js` 50/50. Proof: template `<p>Dear {first_name},</p><p>{full_address}</p><p>{renew_url} {custom_table}</p>` + a `data-floating-imgs` div. Before: `Dear Ann,1 Main StDickinson, TX 77539 {custom_table}%5B…`. After: separate lines, real values, no picture data.
3. **`src/lib/receipts.js`, `printMemberCards` (lane 2 or whoever has it), Low:** with "Supporter" wording on, a member card changes names ("Members Choice Credit Union" → "Supporters Choice…"). Add ` data-noterm` to the `mc-name` and `mc-also` divs. Proof: `supporterWordingHTML('<div class="mc-name" data-noterm>Members Choice</div><div class="mc-level">Individual Member</div>', true)` keeps the name and still changes the level.
4. **`src/lib/demo.js` (lane 1), Low:** sample shifts use `need`; the app uses `slots`. Volunteers now reads either.
5. **Tests that fail now and then without any of these changes** (same rate on f93ba1d, 8 runs each): `security.js` "the merged letter preview is shown, picture included" (it reloads before the 0.7 s autosave has written; wait about 1.5 s before `p.reload()`), and `menus.js` "Money in opens …". Run them again alone before suspecting a merge.
6. **`dev/tests/units.snapshot.json`:** changed `letters.js:letterDocHTML#0,8–11` and `print.js:LETTER_PAGE_CSS`; added `calendar.js:clockTime*` and `grantlib.js:nextLoi*`. If it conflicts, take either side and run `TZ=UTC node dev/tests/units.mjs --update --force`, then check only expected names changed.

## New test files

- `dev/tests/review3-lib.js` (helper), `review3-print.js` (9 checks), `review3-mail.js` (35), `review3-docs.js` (20), `review3-desk.js` (37).

## Test results

- `dev/run-all.sh` on the finished code: parse, lint (0 errors, the 6 known warnings), raw escapes, units (32 modules) and sweep2 (54 screens, 0 problems) pass, and every suite passes except `menus.js`, which failed once in the full run and then passed in most runs alone; see 5 above. The Electron smoke test was skipped (no Electron program here).
- review3 suites: 101 checks, all pass. The baseline before any change was all green.
- Also opened about 50 screens and dialogs in this area with records holding almost no fields: nothing crashed after the fixes above.

## Not covered

- Printing on paper, Windows, the packaged app. The multi-page letter was checked as a PDF from Chromium 159; the feature it relies on (repeated page margins) needs Chromium 130 or later, and Electron 45 has a newer one.
- Scans whose page is stored as several strips or as a black-and-white mask: only the largest ordinary picture on a page is read. Not tried.
- `src/vendor/` was only checked for how Hestia uses it. Tasks help still mentions a "Print report" button that is now "Task reports".
