# Hestia — Handoff v0.9.0 (2026-08-08)

Supplements HANDOFF.md (v0.8.1). All changes are in `src/HestiaApp.jsx` and
`electron/main.js` (BUILD_STAMP only). No electron/preload.js changes.

## What was added

### 1. Renew dialog
Clicking "Mark dues paid" / "Renew now" on a member's contact detail now opens
an in-app modal instead of silently updating the record. The modal shows:
- Payment date (date picker, defaults to today)
- Dues amount for their level (read-only, from live Levels config)
- Payment method dropdown (Cash / Check / Credit card / Online / In-kind / Other)
- Computed new renewal date (one term from today: annual +1yr, monthly +1mo, lifetime → no date shown)
- Optional note field (check #, remarks)

Confirming: sets `status: active`, advances `renews` to the new date, records a
`{ src: 'dues', who, contact, what, amt, type, date, note }` payment, and appends
an activity log entry.

### 2. Dues history panel
New panel in each member's contact detail (shown only when `c.level` is set).
Lists all `payments` where `src === 'dues'` and `who === fullName(c)` (or
`contact === c.id`). Shows amount, date, method, notes. Total badge in header.
Each row has **Edit** and **Delete** buttons (see §3).

### 3. Transaction edit / delete
Both the **Giving** panel (donations) and the new **Dues history** panel now have
Edit and Delete buttons on every row.

- **Edit** opens an in-app modal (date, amount, fund [donations only], method,
  note). Save patches the record in-place via functional setState. Logs activity.
- **Delete** removes the record immediately. Logs activity.
- All modals are in-app (no `window.prompt` / `window.confirm`).

### 4. Activity log
New `activityLog` state array (append-only). `addActivity({ kind, who, desc })`
prepends a timestamped entry. Persisted in the data file (`buildSnapshot` +
both restore paths). Kinds: `renewal`, `donation_deleted`, `donation_edited`,
`dues_deleted`, `dues_edited`.

Displayed as a panel at the bottom of the **Document Center** page. Shows up to
200 entries, formatted with icon, who, description, and local timestamp.

### 5. Two new financial reports
In Financial Reports:
- **Dues collected** — all `src:'dues'` payments, date-filtered, with member,
  amount, date, method, notes. Total at bottom.
- **Donations & dues combined** — merges filtered donations + filtered dues into
  one chronological table. Subtotals + grand total for treasurer review.

### 6. Custom report filters
A filter bar now appears above the report selector on both Financial and Contact
report pages:
- **Both**: From date / To date (YYYY-MM-DD, applied to transaction dates for
  financial reports; to `renews` for contact reports)
- **Contact reports only**: Level dropdown, Status dropdown, List dropdown
- Active filter warning shown when any filter is set; "Clear all" resets
- All existing contact reports (summary, roster, due, donor history) now use
  `filteredMem` / `filteredDs` so filters actually affect printed output
- Reports note when filtered (e.g. "247 members (filtered)")

## Props threaded (new/changed)
- `Contacts`: now receives `payments`, `setPayments`, `addActivity`
- `RecordsReports` / `Reports`: now receive `levels`
- `Documents`: now receives `activityLog`
- `activityLog` / `addActivity` defined at app root; wired into all three
  report pages and Documents

## Data model additions
```js
// activityLog entry
{ id: "act…", ts: ISO string, kind: string, who: string, desc: string }

// dues payment (existing shape, clarified)
{ id: "pay…", who: fullName, contact: c.id, what: "Level membership dues",
  amt: number, type: method, date: YYYY-MM-DD, src: "dues", note?: string }
```

## Build
```powershell
cd hestia
npm install
npm run electron:build
```
Installer lands in `hestia\dist` with **0.9.0** in the filename.

## Files changed
- `src/HestiaApp.jsx` — all renderer changes
- `electron/main.js` — BUILD_STAMP only
- `package.json` — version 0.9.0
