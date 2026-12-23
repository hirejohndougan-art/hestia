import { Badge, Page, Panel, Field, HestiaCtx } from "../ui/primitives.jsx";
import { extraGroups, solicitOk } from "../lib/groups.js";
import { HELP } from "../lib/help.js";
import React, { useState } from "react";
import { btn, linkBtn, tiny, two } from "../ui/style.jsx";
import { byLastName, fullName, hasMailingAddress, addrCity, addrLine1, addrLine2, addrState, addrZip, dedupeHouseholds, householdName } from "../lib/contacts.js";
import { escHtml } from "../lib/format.js";
import { isLifetime } from "../lib/dues.js";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { LABEL_TEMPLATES, labelAlignFor, DEFAULT_ENV_SETTINGS, ENVELOPE_SIZES, orgAddressLine } from "../lib/print.js";
import { printHTML } from "../lib/receipts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// "City, ST 12345" without a stray comma when the city or state is missing
const cityLine = (c) => [[addrCity(c), addrState(c)].filter(Boolean).join(", "), addrZip(c)].filter(Boolean).join(" ");
// Who gets a label/envelope for a group, and the name printed on it. One per household by
// default (same as Letters): linked spouses get one piece addressed to both.
const mailList = (recipients, contacts, perHousehold) => {
  const base = recipients.filter(hasMailingAddress).slice().sort(byLastName);
  // each person on their own piece: their "Addressee on mail" if there is one, otherwise their name
  if (!perHousehold) return { list: base, nameFor: (c) => String(c.addressee || "").trim() || fullName(c), merged: 0 };
  const list = dedupeHouseholds(base);
  return { list, nameFor: (c) => householdName(c, contacts) || fullName(c), merged: base.length - list.length };
};
// Letters run with "one per household" off (or a batch picked by hand) printed a letter for each
// partner; the labels and envelopes that go with them must then be one each too.
const hasBothPartners = (list) => { const ids = new Set(list.map((c) => c.id)); return list.some((c) => c.spouseId && ids.has(c.spouseId)); };
// "Active members" for a mailing: current members and lifetime members. (Lifetime members have the
// status "lifetime", so a test for "active" alone left them out of labels, envelopes and postcards.)
const isActiveMember = (c) => !!c.level && (c.status === "active" || isLifetime(c));
const SolicitToggle = ({ T, on, set, left }) => (
  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 1 }} />
    <span>This mailing asks for money (renewal or appeal) {"\u2014"} leave out anyone marked {"\u201c"}No solicitations{"\u201d"}{on && left > 0 ? <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{left} left out</span> : null}</span>
  </label>
);
const HouseholdToggle = ({ T, on, set, merged }) => (
  <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 10, fontSize: 13, color: T.text, cursor: "pointer" }}>
    <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 1 }} />
    <span>One per household (couples get a single piece addressed to both){on && merged > 0 ? <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{merged} partner{merged === 1 ? "" : "s"} merged into a household</span> : null}</span>
  </label>
);
function Mailings({ T, contacts, labelTarget, clearLabelTarget, labelGroup, clearLabelGroup, labelSettings, setLabelSettings }) {
  const printRef = React.useRef(null);          // LabelPicker hands its print() up here
  const [canPrint, setCanPrint] = useState(0);  // recipient count, to enable/disable the top button
  // when arriving from a contact's page, default to that one contact; otherwise the usual group
  // when arriving from Letters with a group, default to the "from letters" segment
  const [seg, setSeg] = useState(labelGroup ? "fromLetters" : labelTarget ? "one" : "active");
  // if a target arrives after mount, switch to it
  React.useEffect(() => { if (labelTarget) setSeg("one"); }, [labelTarget]);
  React.useEffect(() => { if (labelGroup) setSeg("fromLetters"); }, [labelGroup]);

  const fromLettersIds = labelGroup ? new Set(labelGroup.ids) : null;
  const baseSegs = [
    { id: "active", label: "Active members", filter: isActiveMember },
    { id: "lapsed", label: "Lapsed members", filter: (c) => c.status === "lapsed" && !c.familyOf && !isLifetime(c) }, // the primary is mailed for a family membership
    { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "all", label: "All contacts", filter: () => true },
    ...extraGroups(React.useContext(HestiaCtx)), // contact lists and saved selections
  ];
  // synthetic segments: single contact from detail page, or letter recipients
  let segs = baseSegs;
  if (labelGroup) segs = [{ id: "fromLetters", label: labelGroup.label || "From letters", filter: (c) => fromLettersIds.has(c.id) }, ...segs];
  if (labelTarget) segs = [{ id: "one", label: `Just ${fullName(labelTarget)}`, filter: (c) => c.id === labelTarget.id }, ...segs];
  const cur = segs.find((s) => s.id === seg) || segs[0];
  const [isAsk, setIsAsk] = useState(false);
  const recipients = contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact").filter(solicitOk(isAsk));
  const askLeft = isAsk ? contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact" && c.noSolicit).length : 0;
  const [perHouseholdPick, setPerHousehold] = useState(null); // null until the person ticks or unticks the box
  const perHousehold = perHouseholdPick !== null ? perHouseholdPick : !(seg === "fromLetters" && hasBothPartners(recipients));
  const { list: mailable, nameFor, merged } = mailList(recipients, contacts, perHousehold && seg !== "one");

  const pickGroup = (id) => { setSeg(id); if (id !== "one" && clearLabelTarget) clearLabelTarget(); if (id !== "fromLetters" && clearLabelGroup) clearLabelGroup(); };

  return (
    <Page T={T} title="Labels" help={HELP.mailings} sub="Print address labels for a group of contacts on Avery, Office Depot, or custom label sheets."
      action={<button onClick={() => printRef.current && printRef.current()} disabled={!canPrint} style={{ ...btn(T), opacity: canPrint ? 1 : 0.5, cursor: canPrint ? "pointer" : "not-allowed" }}>Print labels{canPrint ? ` (${canPrint})` : ""}</button>}>
      {labelTarget && seg === "one" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing a label for <strong>{fullName(labelTarget)}</strong>. Pick a template on the right, then Print labels.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      {labelGroup && seg === "fromLetters" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing labels for the <strong>{mailable.length}</strong> recipients from your letter run — same people, same order. Pick a template on the right, then Print labels.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      <div className="two-col" style={two}>
        <Panel T={T} title="Choose a group">
          {segs.map((s) => {
            const n = contacts.filter(s.filter).length;
            return (
              <button key={s.id} onClick={() => pickGroup(s.id)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 13px", border: `1px solid ${seg === s.id ? T.accent : T.border}`, borderRadius: T.radiusMd, background: seg === s.id ? T.accentSoft : T.surfaceAlt, marginBottom: 8, fontSize: 13.5, color: T.text, fontWeight: 500 }}>
                <span>{s.label}</span><Badge T={T} tone={seg === s.id ? T.accent : undefined}>{n}</Badge>
              </button>
            );
          })}
          {seg !== "one" && <HouseholdToggle T={T} on={perHousehold} set={setPerHousehold} merged={merged} />}
          {seg !== "one" && <SolicitToggle T={T} on={isAsk} set={setIsAsk} left={askLeft} />}
          <p style={tiny(T)}>Contacts with no mailing address are excluded from labels. To mail-merge personalized letters or invoices, use the Letters page.</p>
          {(() => {
            // same rules as every other email list: no deceased, no opted-out, one per address
            const seen = new Set();
            const emails = recipients.filter((c) => c.email && c.commPref !== "Print only" && !c.deceased && !c.emailOptOut).map((c) => c.email.trim()).filter((e) => { const k = e.toLowerCase(); if (!e || seen.has(k)) return false; seen.add(k); return true; });
            const openBcc = () => {
              const url = `mailto:?bcc=${encodeURIComponent(emails.join(","))}`;
              const go = () => { window.location.href = url; };
              if (url.length > 2000) appConfirm(`That's ${emails.length} addresses — longer than many email programs (Outlook especially) accept in one link, so some addresses may be silently dropped. Batch Email (Letters → Batch email) opens them in smaller groups. Open it anyway?`).then((ok) => { if (ok) go(); });
              else go();
            };
            return emails.length > 0 ? (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
                <button onClick={openBcc} style={btn(T, "secondary", "sm")}>Email this group ({emails.length})</button>
                <p style={tiny(T)}>Opens your email program with everyone on BCC. Hestia doesn't send email itself; your mail client does.</p>
              </div>
            ) : null;
          })()}
        </Panel>
        <LabelPicker T={T} mailing={seg === "one" || seg === "fromLetters" ? null : { kind: "labels", name: `${cur.label} \u2014 labels, ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}`, ids: recipients.filter(hasMailingAddress).map((c) => c.id) }} recipients={mailable} nameFor={nameFor} segLabel={cur.label} totalRecip={recipients.length} printRef={printRef} onCountChange={setCanPrint} labelSettings={labelSettings} setLabelSettings={setLabelSettings} />
      </div>
    </Page>
  );
}
// ── Label template picker with visual preview ──
function LabelPicker({ T, recipients, nameFor = fullName, segLabel, totalRecip, printRef, onCountChange, labelSettings, setLabelSettings, mailing }) {
  const [tplId, setTplId] = useState("5160");
  const [brand, setBrand] = useState("Avery");
  const [skip, setSkip] = useState(0); // number of label positions to skip at the start (already-used labels)
  const [custom, setCustom] = useState({ cols: 3, rows: 10, w: 2.625, h: 1, mT: 0.5, mB: 0.5, mL: 0.21975, mR: 0.21975, gx: 0.125, gy: 0 });
  const bump2 = (v, d) => Math.round(((Number(v) || 0) + d) * 100) / 100;
  const brands = ["Avery", "Office Depot", "Custom"];
  const tpls = LABEL_TEMPLATES.filter((t) => t.brand === brand);
  const tpl = brand === "Custom"
    ? { id: "custom", brand: "Custom", name: "Custom size", cols: Number(custom.cols) || 1, rows: Number(custom.rows) || 1, w: Number(custom.w) || 1, h: Number(custom.h) || 1, pageW: 8.5, pageH: 11, mT: Number(custom.mT) || 0, mB: Number(custom.mB) || 0, mL: Number(custom.mL) || 0, mR: Number(custom.mR) || 0, gx: Number(custom.gx) || 0, gy: Number(custom.gy) || 0 }
    : (tpls.find((t) => t.id === tplId) || tpls[0]);
  // Persisted alignment for THIS template (whole-sheet nudge + per-column
  // offsets & on/off). Reading through labelAlignFor gives safe defaults so a
  // template with nothing saved behaves exactly as before.
  const align = labelAlignFor(labelSettings, tpl.id, tpl.cols || 0);
  const nudgeX = align.nudgeX, nudgeY = align.nudgeY;
  // Update helpers write back into the per-template slot and persist via setLabelSettings.
  const writeAlign = (mut) => {
    if (!setLabelSettings) return;
    setLabelSettings((prev) => {
      const all = { ...(prev || {}) };
      const cur = { nudgeX: 0, nudgeY: 0, cols: {}, ...(all[tpl.id] || {}) };
      cur.cols = { ...(cur.cols || {}) };
      mut(cur);
      all[tpl.id] = cur;
      return all;
    });
  };
  const setNudge = (axis, val) => writeAlign((cur) => { cur[axis] = val; });
  const setColField = (ci, field, val) => writeAlign((cur) => { cur.cols[ci] = { dx: 0, dy: 0, on: true, ...(cur.cols[ci] || {}), [field]: val }; });
  const resetAlign = () => writeAlign((cur) => { cur.nudgeX = 0; cur.nudgeY = 0; cur.cols = {}; });
  // Which columns actually print (on !== false). Off columns are skipped.
  const colOn = (ci) => (align.cols[ci] ? align.cols[ci].on !== false : true);
  const activeCols = [];
  for (let c = 0; c < (tpl.cols || 0); c++) if (colOn(c)) activeCols.push(c);

  // per-page capacity now depends on how many columns are enabled
  const effCols = activeCols.length || 1;
  const perPage = effCols * tpl.rows;
  const skipN = Math.max(0, Math.min(Number(skip) || 0, perPage - 1)); // never skip a whole sheet
  const pages = Math.ceil((recipients.length + skipN) / perPage) || 1;

  const printLabels = () => {
    if (!activeCols.length) { appAlert("All label columns are turned off. Turn at least one back on under Printer alignment."); return; }
    const pageW = tpl.pageW || 8.5, pageH = tpl.pageH || 11;
    const mT = (tpl.mT ?? 0.5) + (Number(nudgeY) || 0);
    const mL = (tpl.mL ?? 0.21975) + (Number(nudgeX) || 0);
    const rowsPer = tpl.rows || 10;
    const gx = tpl.gx || 0, gy = tpl.gy || 0;
    const w = tpl.w || 2.625, h = tpl.h || 1;
    const pitchX = w + gx;   // exact step from one label's left edge to the next
    const pitchY = h + gy;
    const nCols = effCols;   // only enabled columns receive recipients
    const cellsPerPage = nCols * rowsPer;

    // Flat cell list: leading blanks (partial-sheet offset) then recipients
    const allCells = [...Array.from({ length: skipN }).map(() => null), ...recipients];

    const cellHTML = (c) => c
      ? `<div class="nm">${escHtml(nameFor(c))}</div><div>${escHtml(addrLine1(c))}${addrLine2(c) ? "<br>" + escHtml(addrLine2(c)) : ""}</div><div>${escHtml(cityLine(c))}</div>`
      : "";

    // ABSOLUTE positioning by exact pitch, into ENABLED columns only. Each label
    // sits at its true die-cut position plus this column's saved dx/dy offset, so
    // a single column can be nudged independently and disabled columns are skipped
    // entirely (their positions are never filled).
    // data-noterm: names and addresses print as they are, whatever "member" is called (lib/wording.js)
    const sheets = [];
    for (let p = 0; p * cellsPerPage < Math.max(allCells.length, 1); p++) {
      const pageCells = allCells.slice(p * cellsPerPage, (p + 1) * cellsPerPage);
      const labels = [];
      for (let idx = 0; idx < pageCells.length; idx++) {
        const c = pageCells[idx];
        if (!c) continue; // blank (skipped) position
        const slot = idx % nCols;            // which enabled column in this row
        const realCol = activeCols[slot];    // its true column index on the sheet
        const row = Math.floor(idx / nCols);
        const co = align.cols[realCol] || { dx: 0, dy: 0 };
        const left = mL + realCol * pitchX + (Number(co.dx) || 0);
        const top = mT + row * pitchY + (Number(co.dy) || 0);
        labels.push(`<div class="lbl" style="left:${left}in;top:${top}in;width:${w}in;height:${h}in">${cellHTML(c)}</div>`);
      }
      sheets.push(`<div class="sheet">${labels.join("")}</div>`);
    }

    const body = `<style>
      @page { size: ${pageW}in ${pageH}in; margin: 0; }
      html, body { margin: 0; padding: 0; }
      .label-sheet { font-family: Arial, Helvetica, sans-serif; }
      .sheet {
        position: relative;
        width: ${pageW}in; height: calc(${pageH}in - 0.04in); box-sizing: border-box;
        page-break-after: always; break-after: page; overflow: hidden;
        page-break-inside: avoid; break-inside: avoid;
      }
      .sheet:last-child { page-break-after: auto; break-after: auto; }
      .lbl {
        position: absolute; box-sizing: border-box;
        padding: 0.10in 0.16in; overflow: hidden;
        font-size: 11px; line-height: 1.28; color: #000;
        display: flex; flex-direction: column; justify-content: center;
      }
      .nm { font-weight: 700; }
      @media screen {
        .sheet { background:#fff; box-shadow:0 1px 6px rgba(0,0,0,.2); margin:0 auto 14px; }
        .lbl { outline: 1px dashed #cbd5e1; outline-offset: -1px; }
      }
      @media print { .lbl { outline: none; } .sheet { box-shadow: none; margin: 0; } }
    </style>
    <div class="label-sheet" data-noterm>${sheets.join("")}</div>`;

    printHTML(`${tpl.brand} ${tpl.name} labels`, body, undefined, mailing || null);
  };

  // A single-sheet alignment test: a 1" grid + every label position outlined
  // with its column/row number, so the user can nudge and see where labels land
  // without wasting a sheet of stock.
  const printLabelAlignTest = () => {
    const pageW = tpl.pageW || 8.5, pageH = tpl.pageH || 11;
    const mT = (tpl.mT ?? 0.5) + (Number(nudgeY) || 0);
    const mL = (tpl.mL ?? 0.21975) + (Number(nudgeX) || 0);
    const cols = tpl.cols || 3, rowsPer = tpl.rows || 10;
    const w = tpl.w || 2.625, h = tpl.h || 1;
    const pitchX = w + (tpl.gx || 0), pitchY = h + (tpl.gy || 0);
    const boxes = [];
    for (let r = 0; r < rowsPer; r++) for (let c = 0; c < cols; c++) {
      const co = align.cols[c] || { dx: 0, dy: 0, on: true };
      const off = co.on === false;
      const left = mL + c * pitchX + (off ? 0 : (Number(co.dx) || 0));
      const top = mT + r * pitchY + (off ? 0 : (Number(co.dy) || 0));
      boxes.push(`<div class="lbl${off ? " off" : ""}" style="left:${left}in;top:${top}in;width:${w}in;height:${h}in"><span>R${r + 1}C${c + 1}${off ? " (off)" : ""}</span></div>`);
    }
    const grid = [];
    for (let x = 1; x < Math.floor(pageW); x++) grid.push(`<div class="v" style="left:${x}in"><span>${x}"</span></div>`);
    for (let y = 1; y < Math.floor(pageH); y++) grid.push(`<div class="h" style="top:${y}in"><span>${y}"</span></div>`);
    const body = `<style>
      @page { size: ${pageW}in ${pageH}in; margin: 0; }
      html, body { margin: 0; padding: 0; }
      .sheet { position: relative; width: ${pageW}in; height: calc(${pageH}in - 0.04in); overflow: hidden; font-family: Arial, sans-serif; page-break-inside: avoid; break-inside: avoid; }
      .lbl { position: absolute; box-sizing: border-box; border: 1px solid #dc2626; display: flex; align-items: center; justify-content: center; font-size: 9px; color: #dc2626; }
      .lbl.off { border-style: dashed; border-color: #cbd5e1; color: #cbd5e1; }
      .v { position: absolute; top: 0; bottom: 0; border-left: 0.5px solid #cbd5e1; }
      .h { position: absolute; left: 0; right: 0; border-top: 0.5px solid #cbd5e1; }
      .v span, .h span { position: absolute; font-size: 7px; color: #94a3b8; }
      .v span { top: 2px; left: 2px; } .h span { left: 2px; top: 1px; }
      .note { position: absolute; bottom: 0.2in; left: 0.3in; font-size: 8px; color: #64748b; }
    </style><div class="label-sheet"><div class="sheet">${grid.join("")}${boxes.join("")}<div class="note">Alignment test — ${tpl.name}. Red boxes are label positions (nudge X ${nudgeX >= 0 ? "+" : ""}${nudgeX}", Y ${nudgeY >= 0 ? "+" : ""}${nudgeY}"). Grid = 1".</div></div></div>`;
    printHTML(`Label alignment test — ${tpl.name}`, body);
  };

  // expose the print action to the page header, and keep the top button's count in sync
  if (printRef) printRef.current = printLabels;
  React.useEffect(() => { if (onCountChange) onCountChange(recipients.length); }, [recipients.length, onCountChange]);

  // on-screen scaled preview of one sheet
  const scale = 46; // px per inch
  return (
    <Panel T={T} title="Address labels" head={<Badge T={T} tone={T.accent}>{recipients.length} labels</Badge>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        {brands.map((b) => <button key={b} onClick={() => { setBrand(b); if (b !== "Custom") { const t = LABEL_TEMPLATES.find((t) => t.brand === b); if (t) setTplId(t.id); } }} style={{ ...btn(T, brand === b ? "primary" : "secondary", "sm") }}>{b}</button>)}
      </div>
      {brand !== "Custom" ? (
        <select value={tplId} onChange={(e) => setTplId(e.target.value)} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, marginBottom: 14 }}>
          {tpls.map((t) => <option key={t.id} value={t.id}>{t.brand} {t.name} — {t.cols}×{t.rows}, {t.w}" × {t.h}"</option>)}
        </select>
      ) : (
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <Field T={T} label="Columns" value={custom.cols} onChange={(v) => setCustom({ ...custom, cols: v })} type="number" />
            <Field T={T} label="Rows" value={custom.rows} onChange={(v) => setCustom({ ...custom, rows: v })} type="number" />
            <Field T={T} label="Label W (in)" value={custom.w} onChange={(v) => setCustom({ ...custom, w: v })} type="number" />
            <Field T={T} label="Label H (in)" value={custom.h} onChange={(v) => setCustom({ ...custom, h: v })} type="number" />
          </div>
          <div style={{ fontSize: 11, color: T.textDim, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, margin: "4px 0 7px" }}>Page margins (in)</div>
          <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>
            <Field T={T} label="Top" value={custom.mT} onChange={(v) => setCustom({ ...custom, mT: v })} type="number" />
            <Field T={T} label="Bottom" value={custom.mB} onChange={(v) => setCustom({ ...custom, mB: v })} type="number" />
            <Field T={T} label="Left" value={custom.mL} onChange={(v) => setCustom({ ...custom, mL: v })} type="number" />
            <Field T={T} label="Right" value={custom.mR} onChange={(v) => setCustom({ ...custom, mR: v })} type="number" />
          </div>
          <div style={{ fontSize: 11, color: T.textDim, fontWeight: 600, textTransform: "uppercase", letterSpacing: 0.5, margin: "4px 0 7px" }}>Gaps between labels (in)</div>
          <div style={{ display: "flex", gap: 10 }}>
            <Field T={T} label="Between columns" value={custom.gx} onChange={(v) => setCustom({ ...custom, gx: v })} type="number" />
            <Field T={T} label="Between rows" value={custom.gy} onChange={(v) => setCustom({ ...custom, gy: v })} type="number" />
          </div>
        </div>
      )}

      {/* start position — for sheets where the first labels are already used */}
      <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Start on a partly-used sheet</div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Already peeled some labels off the top? Set how many to skip, or click the first blank spot in the preview below.</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12.5, color: T.textMuted }}>Skip first</span>
            <input type="number" min="0" max={perPage - 1} value={skip} onChange={(e) => setSkip(e.target.value)}
              style={{ width: 64, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surface, padding: "7px 9px", fontSize: 13.5, color: T.text, textAlign: "center" }} />
            <span style={{ fontSize: 12.5, color: T.textMuted }}>labels</span>
            {skipN > 0 && <button onClick={() => setSkip(0)} style={{ ...linkBtn(T), marginLeft: 4 }}>Reset</button>}
          </div>
        </div>
      </div>

      {/* printer alignment: whole-sheet nudge + per-column adjust + test print */}
      <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 240px" }}>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Printer alignment <span style={{ fontSize: 11, color: T.textMuted, fontWeight: 500 }}>· saved for {tpl.name}</span></div>
            <div style={{ fontSize: 12, color: T.textMuted, marginTop: 2 }}>Nudge the whole sheet, or adjust each column on its own below. Right/down are positive. Print the test sheet on plain paper first. Settings are remembered per label type.</div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Across</span>
            <button onClick={() => setNudge("nudgeX", bump2(nudgeX, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>←</button>
            <span style={{ fontSize: 12.5, minWidth: 46, textAlign: "center", color: T.text }}>{(Number(nudgeX) || 0) >= 0 ? "+" : ""}{(Number(nudgeX) || 0).toFixed(2)}"</span>
            <button onClick={() => setNudge("nudgeX", bump2(nudgeX, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>→</button>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, color: T.textMuted }}>Down</span>
            <button onClick={() => setNudge("nudgeY", bump2(nudgeY, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>↑</button>
            <span style={{ fontSize: 12.5, minWidth: 46, textAlign: "center", color: T.text }}>{(Number(nudgeY) || 0) >= 0 ? "+" : ""}{(Number(nudgeY) || 0).toFixed(2)}"</span>
            <button onClick={() => setNudge("nudgeY", bump2(nudgeY, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>↓</button>
          </div>
          <button onClick={printLabelAlignTest} style={{ ...btn(T, "secondary", "sm") }}>Print test sheet</button>
        </div>

        {/* per-column controls */}
        <div style={{ marginTop: 12, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: T.text, marginBottom: 8 }}>Adjust individual columns</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {Array.from({ length: tpl.cols || 1 }).map((_, ci) => {
              const co = align.cols[ci] || { dx: 0, dy: 0, on: true };
              const on = co.on !== false;
              return (
                <div key={ci} style={{ flex: "1 1 150px", minWidth: 150, border: `1px solid ${on ? T.border : T.borderMid}`, borderRadius: T.radiusMd, padding: "9px 11px", background: on ? T.surface : T.surfaceAlt, opacity: on ? 1 : 0.7 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 7 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>Column {ci + 1}</span>
                    <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: T.textMuted, cursor: "pointer" }}>
                      <input type="checkbox" checked={on} onChange={(e) => setColField(ci, "on", e.target.checked)} /> Print
                    </label>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 5, opacity: on ? 1 : 0.5, pointerEvents: on ? "auto" : "none" }}>
                    <span style={{ fontSize: 11, color: T.textMuted, width: 42 }}>Across</span>
                    <button onClick={() => setColField(ci, "dx", bump2(co.dx, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>←</button>
                    <span style={{ fontSize: 11.5, minWidth: 42, textAlign: "center", color: T.text }}>{(Number(co.dx) || 0) >= 0 ? "+" : ""}{(Number(co.dx) || 0).toFixed(2)}"</span>
                    <button onClick={() => setColField(ci, "dx", bump2(co.dx, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>→</button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5, opacity: on ? 1 : 0.5, pointerEvents: on ? "auto" : "none" }}>
                    <span style={{ fontSize: 11, color: T.textMuted, width: 42 }}>Down</span>
                    <button onClick={() => setColField(ci, "dy", bump2(co.dy, -0.02))} style={{ ...btn(T, "secondary", "sm") }}>↑</button>
                    <span style={{ fontSize: 11.5, minWidth: 42, textAlign: "center", color: T.text }}>{(Number(co.dy) || 0) >= 0 ? "+" : ""}{(Number(co.dy) || 0).toFixed(2)}"</span>
                    <button onClick={() => setColField(ci, "dy", bump2(co.dy, 0.02))} style={{ ...btn(T, "secondary", "sm") }}>↓</button>
                  </div>
                </div>
              );
            })}
          </div>
          {activeCols.length === 0 && <div style={{ fontSize: 12, color: T.red, marginTop: 8 }}>All columns are turned off — turn at least one back on to print.</div>}
          {(nudgeX || nudgeY || Object.keys(align.cols).some((k) => { const c = align.cols[k]; return c.dx || c.dy || c.on === false; })) ?
            <button onClick={resetAlign} style={{ ...linkBtn(T), marginTop: 8 }}>Reset all alignment for {tpl.name}</button> : null}
        </div>
      </div>


      {/* visual sheet preview */}
      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 7 }}>How the first sheet will print ({activeCols.length} of {tpl.cols} column{tpl.cols === 1 ? "" : "s"} × {tpl.rows} = {perPage} per page){skipN > 0 ? ` — first ${skipN} skipped` : ""}. Click a cell to start there:</div>
      <div data-noterm style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: 12, display: "flex", justifyContent: "center", marginBottom: 12, overflow: "auto" }}>
        <div style={{ width: 8.5 * scale, background: "#fff", boxShadow: T.shadow, paddingTop: ((tpl.mT ?? 0.5) + (Number(nudgeY) || 0)) * scale, paddingBottom: (tpl.mB ?? tpl.mT ?? 0.5) * scale, paddingLeft: ((tpl.mL ?? 0.21975) + (Number(nudgeX) || 0)) * scale, paddingRight: (tpl.mR ?? tpl.mL ?? 0.21975) * scale, borderRadius: 2 }}>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(${tpl.cols}, ${tpl.w * scale}px)`, columnGap: (tpl.gx || 0) * scale, rowGap: (tpl.gy || 0) * scale }}>
            {(() => {
              // Fill recipients row-major into ENABLED columns only, so the preview
              // matches what prints. Disabled columns show hatched "off".
              const cellsN = tpl.rows * tpl.cols;
              let fillIdx = 0; // advances only for enabled columns
              const out = [];
              for (let i = 0; i < cellsN; i++) {
                const gc = i % tpl.cols;               // grid column index
                const on = colOn(gc);
                const co = align.cols[gc] || { dx: 0, dy: 0 };
                let content;
                if (!on) {
                  content = { off: true };
                } else {
                  const used = fillIdx < skipN;
                  const c = used ? null : recipients[fillIdx - skipN];
                  content = { used, c, myIdx: fillIdx };
                  fillIdx++;
                }
                out.push({ gc, on, co, ...content });
              }
              return out.map((cell, i) => (
                <div key={i} onClick={() => { if (cell.on && !cell.off) setSkip(cell.myIdx); }} title={cell.off ? "Column turned off" : cell.used ? "Already used, click to change start" : "Click to start printing here"}
                  style={{ width: tpl.w * scale, height: tpl.h * scale, border: `1px dashed ${T.borderMid}`, borderRadius: 2, padding: "3px 5px", overflow: "hidden", fontSize: Math.max(5, tpl.h * scale * 0.16), lineHeight: 1.15, color: "#0f172a", display: "flex", flexDirection: "column", justifyContent: "center", cursor: cell.off ? "default" : "pointer", transform: (!cell.off && (cell.co.dx || cell.co.dy)) ? `translate(${(Number(cell.co.dx) || 0) * scale}px, ${(Number(cell.co.dy) || 0) * scale}px)` : "none", background: cell.off ? "repeating-linear-gradient(45deg,#f8fafc,#f8fafc 4px,#eef2f7 4px,#eef2f7 8px)" : cell.used ? "repeating-linear-gradient(45deg,#f1f5f9,#f1f5f9 4px,#e2e8f0 4px,#e2e8f0 8px)" : "transparent", position: "relative" }}>
                  {cell.off ? <span style={{ color: "#cbd5e1", fontWeight: 600, alignSelf: "center", fontSize: Math.max(6, tpl.h * scale * 0.14) }}>off</span>
                    : cell.used ? <span style={{ color: "#94a3b8", fontWeight: 600, alignSelf: "center" }}>used</span>
                    : cell.c ? (<><div style={{ fontWeight: 700 }}>{nameFor(cell.c)}</div><div>{addrLine1(cell.c)}</div>{addrLine2(cell.c) && <div>{addrLine2(cell.c)}</div>}<div>{cityLine(cell.c)}</div></>)
                    : <span style={{ color: "#cbd5e1" }}>—</span>}
                </div>
              ));
            })()}
          </div>
        </div>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, color: T.textMuted }}>{recipients.length} labels across {pages} sheet{pages !== 1 ? "s" : ""}{skipN > 0 ? `, starting at position ${skipN + 1}` : ""}. {totalRecip - recipients.length > 0 && `${totalRecip - recipients.length} skipped (no address).`}</span>
      </div>
    </Panel>
  );
}
// ════ ENVELOPES ════
// Modeled on the Labels feature: pick a group of contacts, pick an envelope size (or custom),
// and print one envelope per page with the org return address (top-left) and the contact address (centered).
function Envelopes({ T, contacts, orgInfo, letterLogo, labelTarget, clearLabelTarget, labelGroup, clearLabelGroup, envSettings, setEnvSettings }) {
  const printRef = React.useRef(null);
  const [canPrint, setCanPrint] = useState(0);
  const [seg, setSeg] = useState(labelGroup ? "fromLetters" : labelTarget ? "one" : "active");
  React.useEffect(() => { if (labelTarget) setSeg("one"); }, [labelTarget]);
  React.useEffect(() => { if (labelGroup) setSeg("fromLetters"); }, [labelGroup]);

  const fromLettersIds = labelGroup ? new Set(labelGroup.ids) : null;
  const baseSegs = [
    { id: "active", label: "Active members", filter: isActiveMember },
    { id: "lapsed", label: "Lapsed members", filter: (c) => c.status === "lapsed" && !c.familyOf && !isLifetime(c) }, // the primary is mailed for a family membership
    { id: "donors", label: "Donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "all", label: "All contacts", filter: () => true },
    ...extraGroups(React.useContext(HestiaCtx)), // contact lists and saved selections
  ];
  let segs = baseSegs;
  if (labelGroup) segs = [{ id: "fromLetters", label: labelGroup.label || "From letters", filter: (c) => fromLettersIds.has(c.id) }, ...segs];
  if (labelTarget) segs = [{ id: "one", label: `Just ${fullName(labelTarget)}`, filter: (c) => c.id === labelTarget.id }, ...segs];
  const cur = segs.find((s) => s.id === seg) || segs[0];
  const [isAsk, setIsAsk] = useState(false);
  const recipients = contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact").filter(solicitOk(isAsk));
  const askLeft = isAsk ? contacts.filter(cur.filter).filter((c) => c.commPref !== "No contact" && c.noSolicit).length : 0;
  const [perHouseholdPick, setPerHousehold] = useState(null); // null until the person ticks or unticks the box
  const perHousehold = perHouseholdPick !== null ? perHouseholdPick : !(seg === "fromLetters" && hasBothPartners(recipients));
  const { list: mailable, nameFor, merged } = mailList(recipients, contacts, perHousehold && seg !== "one");
  const pickGroup = (id) => { setSeg(id); if (id !== "one" && clearLabelTarget) clearLabelTarget(); if (id !== "fromLetters" && clearLabelGroup) clearLabelGroup(); };

  return (
    <Page T={T} title="Envelopes" help={HELP.envelopes} sub="Print envelopes for a group of contacts in standard sizes or a custom size — your return address and each contact's mailing address."
      action={<button onClick={() => printRef.current && printRef.current()} disabled={!canPrint} style={{ ...btn(T), opacity: canPrint ? 1 : 0.5, cursor: canPrint ? "pointer" : "not-allowed" }}>Print envelopes{canPrint ? ` (${canPrint})` : ""}</button>}>
      {labelTarget && seg === "one" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing an envelope for <strong>{fullName(labelTarget)}</strong>. Pick a size on the right, then Print envelopes.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      {labelGroup && seg === "fromLetters" && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, background: T.accentSoft, border: `1px solid ${T.accent}55`, borderRadius: T.radiusMd, padding: "10px 14px", marginBottom: 14 }}>
          <span style={{ fontSize: 13.5, color: T.text }}>Printing envelopes for the <strong>{mailable.length}</strong> recipients from your letter run — same people, same order. Pick a size on the right, then Print envelopes.</span>
          <button onClick={() => pickGroup("all")} style={{ ...linkBtn(T), marginLeft: "auto" }}>Switch to a group</button>
        </div>
      )}
      <div className="two-col" style={two}>
        <Panel T={T} title="Choose a group">
          {segs.map((s) => {
            const n = contacts.filter(s.filter).length;
            return (
              <button key={s.id} onClick={() => pickGroup(s.id)} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 13px", border: `1px solid ${seg === s.id ? T.accent : T.border}`, borderRadius: T.radiusMd, background: seg === s.id ? T.accentSoft : T.surfaceAlt, marginBottom: 8, fontSize: 13.5, color: T.text, fontWeight: 500 }}>
                <span>{s.label}</span><Badge T={T} tone={seg === s.id ? T.accent : undefined}>{n}</Badge>
              </button>
            );
          })}
          {seg !== "one" && <HouseholdToggle T={T} on={perHousehold} set={setPerHousehold} merged={merged} />}
          {seg !== "one" && <SolicitToggle T={T} on={isAsk} set={setIsAsk} left={askLeft} />}
          <p style={tiny(T)}>Contacts with no mailing address are excluded. Your return address comes from Settings → Organization.</p>
          {(!orgInfo || !orgInfo.addr1) && <p style={{ ...tiny(T), color: T.orange }}>Tip: fill in your organization's address under Settings → Organization so envelopes show a return address.</p>}
        </Panel>
        <EnvelopePicker T={T} mailing={seg === "one" || seg === "fromLetters" ? null : { kind: "envelopes", name: `${cur.label} \u2014 envelopes, ${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })}`, ids: recipients.filter(hasMailingAddress).map((c) => c.id) }} recipients={mailable} nameFor={nameFor} orgInfo={orgInfo} logo={letterLogo} totalRecip={recipients.length} printRef={printRef} onCountChange={setCanPrint} env={envSettings || DEFAULT_ENV_SETTINGS} setEnv={setEnvSettings} />
      </div>
    </Page>
  );
}
// ── Envelope size picker with visual preview + per-printer alignment ──
function EnvelopePicker({ T, recipients, nameFor = fullName, orgInfo, logo, totalRecip, printRef, onCountChange, env, setEnv, mailing }) {
  // mode: "out" = mail to members (return corner = society) · "remit" = envelopes
  // members mail BACK — recipient block is the society, return corner is the member.
  const [mode, setMode] = useState("out");
  const [showLogo, setShowLogo] = useState(true);
  const [sizeId, setSizeId] = useState("no10");
  const [isCustom, setIsCustom] = useState(false);
  const [custom, setCustom] = useState({ w: 9.5, h: 4.125 });
  const [showReturn, setShowReturn] = useState(true);
  const [showAlign, setShowAlign] = useState(false);
  const o = orgInfo || {};
  const e = env || DEFAULT_ENV_SETTINGS;
  const setOne = (k, v) => setEnv && setEnv({ ...e, [k]: v });
  const nudge = (k, d) => setOne(k, Math.round(((Number(e[k]) || 0) + d) * 100) / 100);

  const baseSize = isCustom
    ? { id: "custom", name: "Custom size", w: Number(custom.w) || 1, h: Number(custom.h) || 1 }
    : (ENVELOPE_SIZES.find((s) => s.id === sizeId) || ENVELOPE_SIZES[0]);
  // Page dimensions sent to the printer. In portrait feed the sheet is rotated 90°.
  const pageW = e.portrait ? baseSize.h : baseSize.w;
  const pageH = e.portrait ? baseSize.w : baseSize.h;
  const size = baseSize;

  const returnLines = [o.name, orgAddressLine(o)].filter(Boolean);
  const remit = mode === "remit";
  const logoOn = showLogo && !!logo;
  const contactAddr = (c) => `<div>${escHtml(addrLine1(c))}${addrLine2(c) ? "<br>" + escHtml(addrLine2(c)) : ""}</div><div>${escHtml(cityLine(c))}</div>`;
  const recipBlock = (c) => remit
    ? `<div class="rname">${escHtml(o.name || "")}</div><div>${escHtml(orgAddressLine(o) || "")}</div>`
    : `<div class="rname">${escHtml(nameFor(c))}</div>${contactAddr(c)}`;
  // Return corner: outbound = society (with optional logo) · remit = the member's own address
  const retBlock = (c) => {
    if (remit) return `<div class="rtxt"><div>${escHtml(nameFor(c))}</div>${contactAddr(c)}</div>`;
    const img = logoOn ? `<img class="rlogo" src="${logo}" alt="" />` : "";
    return `${img}<div class="rtxt">${returnLines.map((l) => `<div>${escHtml(l)}</div>`).join("")}</div>`;
  };

  // base positions (inches) + per-printer offsets
  const retTop = 0.3 + (Number(e.retY) || 0), retLeft = 0.35 + (Number(e.retX) || 0);
  const toX = Number(e.toX) || 0, toY = Number(e.toY) || 0;

  const pageCSS = (w, h) => `@page { size: ${w}in ${h}in; margin: 0; }`;
  const envCSS = (w, h) => `
    html, body { margin:0; padding:0; }
    .label-sheet{ font-family:Inter,system-ui,sans-serif; color:#0f172a; }
    .label-sheet .env{ position:relative; width:${w}in; height:calc(${h}in - 0.03in); box-sizing:border-box; overflow:hidden; page-break-after:always; break-after:page; page-break-inside:avoid; break-inside:avoid; }
    .label-sheet .env + .env{ page-break-before:always; break-before:page; }
    .label-sheet .env:last-child{ page-break-after:auto; break-after:auto; }
    .label-sheet .ret{ position:absolute; top:${retTop}in; left:${retLeft}in; font-size:10px; line-height:1.3; color:#0f172a; display:flex; align-items:flex-start; gap:0.08in; }
    .label-sheet .ret .rlogo{ max-height:0.45in; max-width:0.9in; object-fit:contain; display:block; }
    .label-sheet .to{ position:absolute; left:calc(50% + ${toX}in); top:calc(55% + ${toY}in); transform:translate(-50%,-50%); text-align:left; font-size:13px; line-height:1.4; min-width:3in; }
    .label-sheet .to .rname{ font-weight:700; }
    @media screen { .label-sheet .env{ outline:1px dashed #cbd5e1; outline-offset:-1px; margin:0 auto 12px; background:#fff; } }`;

  const printEnvelopes = () => {
    const pages = recipients.map((c) => {
      const ret = showReturn && (remit || returnLines.length) ? `<div class="ret">${retBlock(c)}</div>` : "";
      return `<div class="env">${ret}<div class="to">${recipBlock(c)}</div></div>`;
    }).join("");
    const body = `<style>${pageCSS(pageW, pageH)}${envCSS(pageW, pageH)}</style><div class="label-sheet" data-noterm>${pages}</div>`;
    printHTML(`${remit ? "Remittance envelopes" : "Envelopes"} — ${size.name}`, body, undefined, mailing || null);
  };

  // One test page: a ruled grid + crosshairs where the two address blocks land,
  // so the user can see exactly where text prints and nudge it without wasting a batch.
  const printAlignTest = () => {
    const grid = []; // vertical & horizontal inch lines
    for (let x = 1; x <= Math.floor(pageW); x++) grid.push(`<div class="vline" style="left:${x}in"><span>${x}"</span></div>`);
    for (let y = 1; y <= Math.floor(pageH); y++) grid.push(`<div class="hline" style="top:${y}in"><span>${y}"</span></div>`);
    const sampleC = recipients[0] || { first: "Sample", last: "Recipient", addr1: "123 Main St", city: "Dickinson", state: "TX", zip: "77539" };
    const ret = showReturn && (remit || returnLines.length)
      ? `<div class="ret"><div class="cross"></div>${retBlock(sampleC)}</div>` : "";
    const to = `<div class="to"><div class="cross"></div>${recipBlock(sampleC)}</div>`;
    const body = `<style>
      ${pageCSS(pageW, pageH)}
      .label-sheet{ font-family:Inter,system-ui,sans-serif; color:#0f172a; }
      html, body { margin:0; padding:0; }
      .label-sheet .env{ position:relative; width:${pageW}in; height:calc(${pageH}in - 0.03in); box-sizing:border-box; overflow:hidden; }
      .label-sheet .ret{ position:absolute; top:${retTop}in; left:${retLeft}in; font-size:10px; line-height:1.3; display:flex; align-items:flex-start; gap:0.08in; }
      .label-sheet .ret .rlogo{ max-height:0.45in; max-width:0.9in; object-fit:contain; display:block; }
      .label-sheet .to{ position:absolute; left:calc(50% + ${toX}in); top:calc(55% + ${toY}in); transform:translate(-50%,-50%); text-align:left; font-size:13px; line-height:1.4; min-width:3in; }
      .label-sheet .to .rname{ font-weight:700; }
      .label-sheet .vline{ position:absolute; top:0; bottom:0; width:0; border-left:0.5px solid #cbd5e1; }
      .label-sheet .hline{ position:absolute; left:0; right:0; height:0; border-top:0.5px solid #cbd5e1; }
      .label-sheet .vline span,.label-sheet .hline span{ position:absolute; font-size:7px; color:#94a3b8; }
      .label-sheet .vline span{ top:0.05in; left:2px; }
      .label-sheet .hline span{ left:0.05in; top:1px; }
      .label-sheet .cross{ position:absolute; left:-6px; top:-6px; width:12px; height:12px; }
      .label-sheet .cross::before,.label-sheet .cross::after{ content:""; position:absolute; background:#dc2626; }
      .label-sheet .cross::before{ left:5px; top:0; width:1px; height:12px; }
      .label-sheet .cross::after{ top:5px; left:0; height:1px; width:12px; }
      .label-sheet .note{ position:absolute; bottom:0.15in; left:0.35in; font-size:8px; color:#94a3b8; }
    </style><div class="label-sheet"><div class="env">${grid.join("")}${ret}${to}<div class="note">Alignment test — ${size.name} (${pageW}" × ${pageH}"${e.portrait ? ", portrait feed" : ""}). Red crosshairs mark each block's anchor. Grid lines are 1" apart.</div></div></div>`;
    printHTML(`Envelope alignment test — ${size.name}`, body);
  };

  if (printRef) printRef.current = printEnvelopes;
  React.useEffect(() => { if (onCountChange) onCountChange(recipients.length); }, [recipients.length, onCountChange]);

  const scale = 46;
  const sample = recipients[0];
  const inputStyle = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, marginBottom: 14, boxSizing: "border-box" };
  // preview uses the same rotation + offset math as print
  const pvW = e.portrait ? size.h : size.w, pvH = e.portrait ? size.w : size.h;

  const NudgePad = ({ label, xKey, yKey }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
      <div style={{ flex: 1, fontSize: 13, color: T.text }}>{label}<div style={{ fontSize: 11, color: T.textMuted }}>{(Number(e[xKey]) || 0) >= 0 ? "+" : ""}{(Number(e[xKey]) || 0).toFixed(2)}" across · {(Number(e[yKey]) || 0) >= 0 ? "+" : ""}{(Number(e[yKey]) || 0).toFixed(2)}" down</div></div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 26px)", gridTemplateRows: "repeat(3, 26px)", gap: 2 }}>
        <span></span><NB onClick={() => nudge(yKey, -0.05)}>↑</NB><span></span>
        <NB onClick={() => nudge(xKey, -0.05)}>←</NB><NB onClick={() => setEnv && setEnv({ ...e, [xKey]: 0, [yKey]: 0 })} title="Reset">•</NB><NB onClick={() => nudge(xKey, 0.05)}>→</NB>
        <span></span><NB onClick={() => nudge(yKey, 0.05)}>↓</NB><span></span>
      </div>
    </div>
  );
  const NB = ({ onClick, children, title }) => (
    <button onClick={onClick} title={title} style={{ width: 26, height: 26, border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, color: T.text, fontSize: 13, cursor: "pointer", display: "grid", placeItems: "center", padding: 0 }}>{children}</button>
  );

  return (
    <Panel T={T} title="Envelopes" head={<Badge T={T} tone={T.accent}>{recipients.length} envelope{recipients.length === 1 ? "" : "s"}</Badge>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <button onClick={() => setIsCustom(false)} style={btn(T, !isCustom ? "primary" : "secondary", "sm")}>Standard size</button>
        <button onClick={() => setIsCustom(true)} style={btn(T, isCustom ? "primary" : "secondary", "sm")}>Custom size</button>
      </div>
      {!isCustom ? (
        <select value={sizeId} onChange={(e2) => setSizeId(e2.target.value)} style={inputStyle}>
          {ENVELOPE_SIZES.map((s) => <option key={s.id} value={s.id}>{s.name} — {s.w}" × {s.h}"</option>)}
        </select>
      ) : (
        <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
          <Field T={T} label="Width (in)" value={custom.w} onChange={(v) => setCustom({ ...custom, w: v })} type="number" />
          <Field T={T} label="Height (in)" value={custom.h} onChange={(v) => setCustom({ ...custom, h: v })} type="number" />
        </div>
      )}

      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        <button onClick={() => setMode("out")} style={{ ...btn(T, mode === "out" ? "primary" : "secondary", "sm"), flex: 1 }}>Mail to members</button>
        <button onClick={() => setMode("remit")} style={{ ...btn(T, mode === "remit" ? "primary" : "secondary", "sm"), flex: 1 }}>Remittance (back to us)</button>
      </div>
      {remit && <p style={{ ...tiny(T), marginTop: -6, marginBottom: 10 }}>Addressed to <strong>{o.name || "your organization"}</strong>; each member's own address prints in the return corner. Tuck one into a renewal or invoice mailing so sending money back is effortless.</p>}
      <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10, cursor: "pointer" }}>
        <input type="checkbox" checked={showReturn} onChange={(e2) => setShowReturn(e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
        <span style={{ fontSize: 13.5, color: T.text }}>{remit ? "Print member's address in the return corner" : `Print return address ${returnLines.length ? "" : "(set it under Settings → Organization)"}`}</span>
      </label>
      {!remit && (
        <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 10, cursor: logo ? "pointer" : "not-allowed", opacity: logo ? 1 : 0.55 }}>
          <input type="checkbox" disabled={!logo} checked={logoOn} onChange={(e2) => setShowLogo(e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
          <span style={{ fontSize: 13.5, color: T.text }}>Include the society logo in the return corner{logo ? "" : " (upload one under Letters → Headers)"}</span>
        </label>
      )}
      <label style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 14, cursor: "pointer" }}>
        <input type="checkbox" checked={!!e.portrait} onChange={(e2) => setOne("portrait", e2.target.checked)} style={{ width: 17, height: 17, accentColor: T.accent }} />
        <span style={{ fontSize: 13.5, color: T.text }}>Portrait feed (short edge first)</span>
      </label>

      <div style={{ fontSize: 11.5, color: T.textMuted, marginBottom: 7 }}>Preview ({size.name}, {pvW}" × {pvH}"). One envelope per page:</div>
      <div data-noterm style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: 12, display: "flex", justifyContent: "center", marginBottom: 12, overflow: "auto" }}>
        <div style={{ position: "relative", width: pvW * scale, height: pvH * scale, background: "#fff", boxShadow: T.shadow, borderRadius: 3, flexShrink: 0 }}>
          {showReturn && (remit ? !!sample : returnLines.length > 0) && (
            <div style={{ position: "absolute", top: retTop * scale, left: retLeft * scale, fontSize: 8.5, lineHeight: 1.3, color: "#0f172a", display: "flex", alignItems: "flex-start", gap: 4 }}>
              {!remit && logoOn && <img src={logo} alt="" style={{ maxHeight: 0.45 * scale, maxWidth: 0.9 * scale, objectFit: "contain" }} />}
              <div>
                {remit
                  ? <><div>{nameFor(sample)}</div><div>{addrLine1(sample)}</div>{addrLine2(sample) && <div>{addrLine2(sample)}</div>}<div>{cityLine(sample)}</div></>
                  : returnLines.map((l, i) => <div key={i}>{l}</div>)}
              </div>
            </div>
          )}
          <div style={{ position: "absolute", left: `calc(50% + ${toX * scale}px)`, top: `calc(55% + ${toY * scale}px)`, transform: "translate(-50%,-50%)", fontSize: 10.5, lineHeight: 1.35, color: "#0f172a", textAlign: "left", whiteSpace: "nowrap" }}>
            {remit ? (
              <><div style={{ fontWeight: 700 }}>{o.name || "Your organization"}</div><div>{orgAddressLine(o)}</div></>
            ) : sample ? (
              <><div style={{ fontWeight: 700 }}>{nameFor(sample)}</div><div>{addrLine1(sample)}</div>{addrLine2(sample) && <div>{addrLine2(sample)}</div>}<div>{cityLine(sample)}</div></>
            ) : <span style={{ color: "#cbd5e1" }}>No addressed contacts in this group</span>}
          </div>
        </div>
      </div>

      <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10, marginBottom: 6 }}>
        <button onClick={() => setShowAlign((s) => !s)} style={{ ...linkBtn(T), fontSize: 13 }}>{showAlign ? "▾" : "▸"} Printer alignment {(e.retX || e.retY || e.toX || e.toY) ? "(adjusted)" : ""}</button>
      </div>
      {showAlign && (
        <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: "4px 14px 14px", marginBottom: 12 }}>
          <p style={{ ...tiny(T), marginTop: 10 }}>Every printer feeds envelopes a little differently. Print the test page, see where the text lands against the inch grid, then nudge each block until it's where you want. Each tap moves it 1/20" (0.05"). The setting is saved for next time.</p>
          <button onClick={printAlignTest} style={{ ...btn(T, "secondary", "sm"), marginBottom: 6 }}>Print alignment test page</button>
          <NudgePad label="Return address" xKey="retX" yKey="retY" />
          <NudgePad label="Recipient address" xKey="toX" yKey="toY" />
          <button onClick={() => setEnv && setEnv({ ...DEFAULT_ENV_SETTINGS, portrait: e.portrait })} style={{ ...linkBtn(T), fontSize: 12, marginTop: 8 }}>Reset all offsets</button>
        </div>
      )}

      <div style={{ fontSize: 12, color: T.textMuted }}>
        {recipients.length} envelope{recipients.length === 1 ? "" : "s"}{totalRecip - recipients.length > 0 ? `, ${totalRecip - recipients.length} skipped (no address)` : ""}. Load envelopes into your printer's manual feed and set the printer's paper size to match. Print one as a test first.
      </div>
    </Panel>
  );
}

// ── exports ──
export { Mailings, LabelPicker, Envelopes, EnvelopePicker, mailList, cityLine, isActiveMember, HouseholdToggle, SolicitToggle };
