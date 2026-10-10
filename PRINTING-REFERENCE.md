# HESTIA — PRINTING REFERENCE
### How letters, labels, and envelopes work as of v0.9.26 (2026-08-14)

This document exists so that if anything changes in the future, there is a
known-good baseline to come back to. It covers every print path in the app:
letters, labels, envelopes, reports, and the shared print infrastructure
underneath them all.

---

## 1. SHARED PRINT INFRASTRUCTURE

Every print in Hestia goes through the same pipeline:

1. The calling code builds an HTML string (the "body") with inline `<style>`.
2. It calls `printHTML(title, bodyHTML)`.
3. `printHTML` routes to the print-preview overlay (if registered) or directly
   to `printNow`.
4. `printNow` does three things:
   - **Hoists `<style>` blocks** out of the body and into `<head>`. This is
     critical: when a body fragment begins with `<style>`, the HTML parser can
     hoist it into `<head>` and DOMPurify's body-only sanitize drops it. The
     app extracts every `<style>` block before sanitizing and puts the CSS in
     `<head>` where it's safe. **Standing rule: never rely on `<style>` inside
     the sanitized body; `printNow` hoists it.**
   - **Sanitizes** the body with DOMPurify (allows table attributes, `align`,
     etc.).
   - **Prints** via a hidden iframe: creates an invisible iframe, writes the
     full HTML document into it, calls `window.print()` on the iframe's
     window, and cleans up after.

**Two modes**, detected automatically:
- **Label-sheet mode** (`class="label-sheet"` in the body): uses only a Google
  Fonts `@import` + `body{margin:0;padding:0}`. No report chrome.
- **Report mode** (everything else): uses `PRINT_CSS` which adds body padding,
  `max-width:760px`, and print-friendly styling. Used by reports, task prints,
  grant prints, etc.

Letters, labels, and envelopes all use label-sheet mode (they set their own
exact page geometry and don't want report chrome).

---

## 2. LETTERS

### Who gets printed
- **Filter:** `recipients.filter(hasMailingAddress)` — only people with a
  street address (specifically, `addr1` is non-empty after trimming).
- **Email is irrelevant.** Whether or not someone has an email address does
  not affect whether they get a printed letter.
- **Sort:** alphabetical by last name, then first name. Organizations sort by
  org name. Uses the shared `byLastName` comparator (case-insensitive,
  locale-aware via `localeCompare`).
- **The count on the Print button matches the label count** for the same
  group, because both use `hasMailingAddress` as their filter.

### How a letter is built (`letterDocHTML`)
Each letter is a self-contained page:
```
<div class="label-sheet">        ← wrapper, one per letter
  <style>...</style>             ← page geometry + fonts
  <div class="letter-page">     ← the 8.5×11 page
    [letterhead HTML]
    [merged letter body]
    [floating images]
  </div>
</div>
```

### Page geometry (`LETTER_PAGE_CSS`)
- `@page { size: 8.5in 11in; margin: 0 }` — zero printer margins; padding
  is on the `.letter-page` div instead.
- `.letter-page`: `width: 8.5in`, `height: calc(11in - 0.04in)` — shaved
  0.04in below page height so it **cannot overflow**. This is intentional:
  an element at exactly page height causes cumulative drift on printers
  without true borderless printing (each page overflows by a fraction,
  and the overflow accumulates page over page).
- `break-inside: avoid` on each letter page.
- Page breaks are on the **wrapper**, not the letter page:
  `.label-sheet { break-after: page }` with
  `.label-sheet:last-of-type { break-after: auto }` so there's exactly one
  page per recipient and no trailing blank.
- Padding: `0.5in top/bottom, 0.75in left/right` — matches the WYSIWYG
  editor canvas.
- Font: Georgia serif, 14px, line-height 1.75.

### Merge fields
The WYSIWYG letter editor wraps each `{field_name}` tag in a blue highlight
`<span data-field="...">` so staff can see fields while editing. Before
printing, `stripFieldSpans()` unwraps these (both current `data-field` spans
and legacy inline-blue-style spans) so substituted values print in normal
body color. The editor still highlights them on screen.

Available merge fields include `{first_name}`, `{last_name}`, `{full_name}`,
`{full_address}`, `{org_name}`, `{level}`, `{status}`, `{joined}`,
`{renews}`, `{amount_due}`, `{today}`, and others defined in
`LETTER_FIELDS`.

### Floating images
Images placed via the editor's image tool are stored as a hidden
`<div data-floating-imgs>` in the template body. On print, they're extracted
and rendered as absolutely-positioned `<img>` elements at their exact
canvas positions (96dpi mapping: 1 canvas pixel = 1/96 inch). Legacy images
from the pre-v0.9.23 narrower canvas (680px) are automatically rescaled to
the current 816px (8.5in) canvas.

### Letterhead
Rendered from org info (Settings → Organization) + a stored logo data-URL.
Configurable: show/hide name, address, contact info, social, tagline, logo
alignment (left/center/right), and a bottom rule. CSS is in `LH_CSS`.
Multiple letterheads can be saved; one is marked default.

### Mail Merge (email path, separate from printing)
The Mail Merge button emails each recipient their personalized letter as a
PDF attachment. It filters by: has email AND not on the do-not-mail-merge
list (`emailOptOut`). This is independent of the Print button — Mail Merge
handles email, Print handles paper.

---

## 3. LABELS

### Who gets printed
- **Filter:** `recipients.filter(hasMailingAddress)` — same test as letters.
  Only people with a street address.
- **Sort:** alphabetical by last name (`byLastName`), same comparator as
  letters. **Labels and letters are in the same order.**
- **Groups** (on the Labels page): Active members, Lapsed members, Donors,
  All contacts. Each filters from the full contacts list; contacts with
  `commPref === "No contact"` are always excluded.

### Label templates (`LABEL_TEMPLATES`)
Built-in templates with exact Avery/Office Depot geometry:

| ID    | Brand        | Name              | Cols | Rows | Label W×H    | Page   | Left margin | Top margin | Gutter X |
|-------|-------------|-------------------|------|------|-------------|--------|-------------|------------|----------|
| 5160  | Avery       | 5160 Address      | 3    | 10   | 2.625×1.0"  | 8.5×11 | 0.21975"    | 0.5"       | 0.125"   |
| 5161  | Avery       | 5161 Address      | 2    | 10   | 4.0×1.0"    | 8.5×11 | 0.16"       | 0.5"       | 0.19"    |
| 5163  | Avery       | 5163 Shipping     | 2    | 5    | 4.0×2.0"    | 8.5×11 | 0.16"       | 0.5"       | 0.19"    |
| 8160  | Avery       | 8160 Inkjet Addr  | 3    | 10   | 2.625×1.0"  | 8.5×11 | 0.21975"    | 0.5"       | 0.125"   |
| 8610  | Avery       | 8610 Address      | 3    | 10   | 2.625×1.0"  | 8.5×11 | 0.21975"    | 0.5"       | 0.125"   |
| 5167  | Avery       | 5167 Return Addr  | 4    | 20   | 1.75×0.5"   | 8.5×11 | 0.3"        | 0.5"       | 0.3"     |
| od612 | Office Depot| OD-612 Address    | 3    | 10   | 2.625×1.0"  | 8.5×11 | 0.21975"    | 0.5"       | 0.125"   |
| od613 | Office Depot| OD-613 Shipping   | 2    | 5    | 4.0×2.0"    | 8.5×11 | 0.16"       | 0.5"       | 0.19"    |

Custom sizes are also supported (user enters all dimensions).

### How labels are positioned (`printLabels`)
Labels use **absolute positioning by pitch** — no HTML tables. Each label is
placed at an exact (left, top) coordinate calculated from the template
geometry:
```
left = marginLeft + column × (labelWidth + gutterX) + perColumnDX
top  = marginTop  + row × (labelHeight + gutterY) + perColumnDY
```
This design eliminates the old table-gutter-cell layout which caused
sub-pixel rounding to accumulate across columns (the "right column clipped"
bug).

### Per-column alignment and on/off
Each label template stores per-column settings (`labelSettings`):
- `nudgeX`, `nudgeY` — whole-sheet offset (shifts every label)
- `cols[i].dx`, `cols[i].dy` — per-column fine-tune offset
- `cols[i].on` — enable/disable individual columns

Settings are per-template (so 8610 and 5160 keep separate nudges) and
persist across sessions.

Disabled columns are skipped entirely: recipients flow only into enabled
columns, so if column 3 is off on a 3-column template, labels fill
columns 1 and 2 only.

### Skip positions
The "Skip first N labels" control lets you start partway into a sheet
(for partially-used label sheets). Skipped positions are left blank.

### Sheet sizing
Each sheet is `height: calc(pageH - 0.04in)` — shaved below exact page
height to prevent cumulative drift. Uses `break-after: page` between sheets
and `break-inside: avoid` on each sheet.

### Alignment test sheet
A single-page test print: 1-inch grid lines + every label position outlined
and labeled (R1C1, R2C3, etc.) so the user can see exactly where labels
land on their printer and adjust the nudge without wasting label stock.
Disabled columns show dashed outlines and "(off)".

---

## 4. ENVELOPES

### Who gets printed
- **Filter:** `recipients.filter(hasMailingAddress)` — same test as letters
  and labels.
- **Sort:** alphabetical by last name (`byLastName`), same as letters and
  labels. **All three stacks are in the same order.**
- **Groups:** same group picker as labels (Active/Lapsed/Donors/All), plus
  a single-contact mode when arriving from a contact's page.

### Envelope sizes (`ENVELOPE_SIZES`)

| ID     | Name              | Width   | Height  |
|--------|-------------------|---------|---------|
| no10   | No. 10 (business) | 9.5"    | 4.125"  |
| no9    | No. 9             | 8.875"  | 3.875"  |
| no634  | No. 6¾ (personal) | 6.5"    | 3.625"  |
| no7    | No. 7 / Monarch   | 7.5"    | 3.875"  |
| a2     | A2 (note card)    | 5.75"   | 4.375"  |
| a6     | A6                | 6.5"    | 4.75"   |
| a7     | A7 (invitation)   | 7.25"   | 5.25"   |
| a9     | A9                | 8.75"   | 5.75"   |
| c5     | C5                | 9.02"   | 6.38"   |
| c6     | C6                | 6.38"   | 4.49"   |
| dl     | DL                | 8.66"   | 4.33"   |
| sq55   | Square 5½"        | 5.5"    | 5.5"    |
| cat6x9 | Catalog 6 × 9    | 9.0"    | 6.0"    |
| cat9x12| Catalog 9 × 12   | 12.0"   | 9.0"    |

Custom sizes also supported. Portrait feed option (rotates 90°) available.

### Layout
- **Return address:** top-left corner, absolute positioned at
  `top: 0.3" + nudgeY`, `left: 0.35" + nudgeX`. Shows org name + address
  (with optional logo). In remittance mode, shows the member's address
  instead.
- **Recipient address:** centered at `left: 50% + nudgeX`,
  `top: 55% + nudgeY`, transformed to center. Bold name, then address lines.
- Both positions are adjustable via per-printer alignment offsets
  (`envSettings`: `retX`, `retY`, `toX`, `toY`). Offsets persist across
  sessions.

### Modes
- **Outgoing** (`mode: "out"`): return corner = your organization,
  recipient = the contact. Default.
- **Remittance** (`mode: "remit"`): return corner = the contact's address,
  recipient = your organization. For reply envelopes.

### Sizing
Each envelope is `height: calc(H - 0.03in)` — shaved below exact size.
Same cumulative-drift prevention as letters and labels. Uses
`break-after: page` between envelopes, `break-inside: avoid` on each.

### Alignment test
Single-page test: 1-inch grid + red crosshairs at each address block's
anchor point, labeled with the current size and feed mode. Nudge offsets
and reprint until crosshairs hit the right spot.

---

## 5. REPORTS / OTHER PRINTS

Reports (membership, financial, sales, volunteer hours, tasks, grants) use
the standard `printHTML` in **report mode** (not label-sheet mode). They get
`PRINT_CSS` body padding and a `max-width: 760px` content area. Each report
builds its own HTML table/layout and calls `printHTML`.

These are not affected by the label/letter/envelope geometry system.

---

## 6. SORT ORDER — HOW THEY ALL LINE UP

As of v0.9.26, letters, labels, and envelopes all share one sort:

```javascript
const sortKey = (c) => (c.org ? c.org : `${c.last || ""} ${c.first || ""}`).trim().toLowerCase();
const byLastName = (a, b) => sortKey(a).localeCompare(sortKey(b));
```

- **People** sort by last name, then first name.
- **Organizations** sort by org name.
- Case-insensitive, locale-aware.

This means: if you print 213 labels, then print letters for the same group,
letter #1 and label #1 are the same person, all the way through.

### Where the sort is applied
- Letters: `printAllMailable` (the list that feeds the Print button)
- Labels: `mailable` in the Mailings (Labels) component
- Envelopes: `mailable` in the Envelopes component

All three filter by `hasMailingAddress` first, then sort by `byLastName`.

---

## 7. THE ADDRESS FILTER

All three print paths use the same test:

```javascript
function hasMailingAddress(c) { return !!addrLine1(c).trim(); }
```

`addrLine1` checks: `c.addr1 || c.address1 || c.address || c.addressLine1
|| c.street || c.streetAddress || c.mailingAddress`. This flexibility exists
because imports from different sources use different field names.

A contact is mailable if it has at least a street line. City/state/ZIP
aren't required by the filter (though they'll print blank if missing).

---

## 8. KNOWN BUG CLASSES & STANDING RULES

These are the printing bugs that have been found and fixed. They're
documented here because they can recur if the same patterns are
reintroduced.

### Exact-page-height elements cause cumulative drift
**The bug:** an element at exactly the page height (e.g., `height: 11in` on
an 11in page) overflows by a sub-pixel amount on printers without true
borderless printing. The overflow accumulates page over page — the first
page is fine, the second shifts slightly, the tenth is noticeably off.
**The fix:** shave a hair off: `height: calc(11in - 0.04in)` for letters,
`calc(pageH - 0.04in)` for label sheets, `calc(H - 0.03in)` for envelopes.
**Standing rule:** never make a print element exactly page height. Always
shave at least 0.03in.

### `<style>` blocks dropped by the sanitizer
**The bug:** when a body fragment begins with `<style>`, the HTML parser
hoists it into `<head>`, and DOMPurify's body-only sanitize drops it. All
positioning CSS vanishes; absolutely-placed content (labels, envelopes)
collapses into stacked text down the left margin across many pages.
**The fix:** `printNow` extracts every `<style>` from the body BEFORE
sanitizing and hoists the CSS into `<head>`.
**Standing rule:** never rely on `<style>` surviving inside a sanitized
print body. `printNow` hoists it; new print paths should assume this.

### Merge field highlight spans surviving into print
**The bug:** the letter editor wraps `{field_name}` in blue `<span>` tags
for visibility. These survived into merged output, so substituted values
(names, dues amounts) printed blue instead of black.
**The fix:** `stripFieldSpans()` in `mergeLetter` unwraps them before
substitution. Handles both current `data-field` spans and legacy inline
blue-style spans.

### Table-based label layout accumulating column drift
**The bug:** labels were positioned in an HTML table with label cells +
gutter cells. Sub-pixel rounding of cell widths accumulated across columns,
pushing the middle column left and the right column partially off the page.
**The fix:** absolute positioning by pitch. No tables. Each label's position
is computed mathematically from the template geometry.

### `window.prompt` / `window.confirm` dead in packaged Electron
These return `null` silently in packaged builds. All instances replaced with
in-app modals (`TextPromptModal`, the confirm dialog). Do not reintroduce.

---

## 9. PRINTER-SPECIFIC NOTES (Epson EcoTank ET-3850)

The reference printer is the **Epson EcoTank ET-3850**. Notes from real
print testing:

- **Envelopes:** the ET-3850's rear envelope feed is never truly borderless.
  The 0.03in shave on envelope height prevents drift. Random per-envelope
  skew (not consistently in one direction) is a mechanical feed issue, not
  software — caused by envelopes shifting in the rear feed path. Mitigations:
  fewer envelopes per stack, snug edge guides, driver media type set to
  "Envelope". Do NOT keep changing CSS for random-direction mechanical skew.
- **Labels:** Avery 5160/8610 geometry is verified against this printer.
  The per-column and whole-sheet nudge controls exist for fine-tuning the
  residual printer-specific offset.
- **Letters:** print at 0.5in/0.75in margins. If the printer's own margins
  clip content, adjust the driver's margin settings, not the CSS.
- **Windows spooler:** after canceling a large print job, leftover pages may
  still print from the spooler queue. Clear it:
  `net stop spooler; Remove-Item "$env:SystemRoot\System32\spool\PRINTERS\*" -Force; net start spooler`
  (PowerShell as admin).

---

## 10. QUICK REFERENCE — WHAT PRINTS WHAT

| Print path   | Filter                | Sort        | Page size       | Shave    | Mode        |
|-------------|----------------------|-------------|-----------------|----------|-------------|
| Letters     | hasMailingAddress     | byLastName  | 8.5 × 11"      | 0.04in   | label-sheet |
| Labels      | hasMailingAddress     | byLastName  | 8.5 × 11"      | 0.04in   | label-sheet |
| Envelopes   | hasMailingAddress     | byLastName  | varies by size  | 0.03in   | label-sheet |
| Reports     | (varies per report)  | (varies)    | default         | N/A      | report      |

**Key guarantee:** for the same group of contacts, the Print button on
Letters and the Print button on Labels will show the same count and print
in the same order.
