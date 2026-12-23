import React, { useState } from "react";
import { Badge, Page, Panel, Stat, Field, Select, Td, Th, MemberSearch, HestiaCtx } from "../ui/primitives.jsx";
import { SortTable } from "../ui/sorttable.jsx";
import { useRemembered } from "../ui/remember.js";
import { btn, linkBtn, muted2, statRow, tiny, KV, two } from "../ui/style.jsx";
import { money, fmtDate, todayISO } from "../lib/format.js";
import { appConfirm, appAlert } from "../lib/runtime.js";
import { fullName } from "../lib/contacts.js";
import { OPP_STATUSES, OPP_CYCLES, REPORT_KINDS, newId, blankOpp, nextDeadline, nextLoi, daysUntil, amountText, funderStats, grantPayments, grantReceived, rowsToOpps, planImport, applyImport } from "../lib/grantlib.js";
import { grantBudgetSpent } from "../lib/grants.js";
import { toggleTaskIn } from "./tasks.jsx";
import { exportLibraryXLSX, downloadLibraryTemplate, readSheetFile } from "../lib/xlsx.js";

// ════ Grant library, funders, reporting & compliance, grant tasks (0.9.106) ════
// Screens for the data described in lib/grantlib.js. The Grants page (screens/grants.jsx) shows
// them as tabs next to the applications pipeline and budget overview, and adds Reporting and
// Tasks tabs to each grant.

// whole dollars with commas for amounts in the library ("$5,000–$25,000")
const whole = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const fitStars = (n) => (n > 0 ? "★".repeat(n) + "☆".repeat(5 - n) : "—");
const cycleLabel = (v) => (OPP_CYCLES.find((c) => c.value === v) || OPP_CYCLES[0]).label;
const statusTone = (T, s) => ({ Watching: T.accent, "Planning to apply": T.orange, Applied: T.green, "Not a fit": T.textMuted }[s] || T.accent);
const area = (T) => ({ width: "100%", minHeight: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, lineHeight: 1.55, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" });
const inline = (T) => ({ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 8px", fontSize: 13, color: T.text, outline: "none", boxSizing: "border-box" });

// "in 12 days" / "today" / "3 days ago"
function dueText(iso) {
  const d = daysUntil(iso); if (d == null) return "";
  return d === 0 ? "today" : d === 1 ? "tomorrow" : d > 0 ? `in ${d} days` : d === -1 ? "yesterday" : `${-d} days ago`;
}

// ── the library list ──
function GrantLibrary({ T, opps, onOpen, onAdd, onImported }) {
  const [q, setQ] = useState(""); const [status, setStatus] = useState("active"); const [cycle, setCycle] = useState(""); const [minFit, setMinFit] = useState("0");
  const [busy, setBusy] = useState(""); const [plan, setPlan] = useRemembered("grants:importPlan", null); // a preview survives leaving the page
  const fileRef = React.useRef(null);
  const today = todayISO();
  const list = (opps || []).map((o) => ({ o, next: nextDeadline(o, today) }));
  const shown = list.filter(({ o }) => {
    if (status === "active" && (o.status === "Not a fit")) return false;
    if (status !== "active" && status !== "all" && o.status !== status) return false;
    if (cycle && o.cycle !== cycle) return false;
    if ((Number(o.fit) || 0) < Number(minFit)) return false;
    const t = q.trim().toLowerCase();
    return !t || [o.funder, o.program, o.focus, o.eligibility, o.geography, o.notes].join(" ").toLowerCase().includes(t);
  }).sort((a, b) => (a.next || "9999").localeCompare(b.next || "9999") || String(a.o.funder).localeCompare(String(b.o.funder)));
  const soon = list.filter(({ o, next }) => next && o.status !== "Not a fit" && o.status !== "Applied" && daysUntil(next) >= 0 && daysUntil(next) <= 60).length;
  const planning = list.filter(({ o }) => o.status === "Planning to apply").length;

  const exportAll = async () => { setBusy("Making the workbook…"); try { await exportLibraryXLSX(opps || [], `grant-library-${today}.xlsx`); } catch (e) { appAlert("Couldn’t make the Excel file: " + (e && e.message || e)); } setBusy(""); };
  const template = async () => { setBusy("Making the template…"); try { await downloadLibraryTemplate("grant-library-template.xlsx"); } catch (e) { appAlert("Couldn’t make the template: " + (e && e.message || e)); } setBusy(""); };
  const pick = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
    setBusy("Reading " + f.name + "…");
    try {
      const rows = await readSheetFile(f);
      const parsed = rowsToOpps(rows);
      if (parsed.missingFunder) { appAlert("That sheet has no “Funder” column. Download the blank template to see the expected columns."); setBusy(""); return; }
      setPlan({ file: f.name, parsed, steps: planImport(opps || [], parsed) });
    } catch (err) { appAlert("Couldn’t read that file: " + (err && err.message || err)); }
    setBusy("");
  };
  if (plan) return <ImportPreview T={T} plan={plan} onCancel={() => setPlan(null)} onApply={(steps) => { onImported(applyImport(opps || [], steps), steps); setPlan(null); }} />;

  return (
    <>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={(opps || []).length} l="In the library" />
        <Stat T={T} n={soon} l="Deadlines in the next 60 days" tone={soon ? T.orange : undefined} />
        <Stat T={T} n={planning} l="Planning to apply" tone={planning ? T.accent : undefined} />
      </div>
      <Panel T={T} title="Grant library" head={<div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button onClick={() => fileRef.current && fileRef.current.click()} style={btn(T, "secondary", "sm")}>Import from Excel</button>
        <button onClick={exportAll} disabled={!(opps || []).length} style={btn(T, "secondary", "sm")}>Export to Excel</button>
        <button onClick={template} style={btn(T, "secondary", "sm")}>Blank template</button>
        <button onClick={onAdd} style={btn(T, "primary", "sm")}>+ Add opportunity</button>
      </div>}>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" onChange={pick} style={{ display: "none" }} data-import-file />
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>Every grant you hear about goes here, whether or not you apply — who funds what, how much, when it’s due and how well it fits. Open one and choose <strong>Start application</strong> to track it in Applications. Yearly deadlines roll forward on their own.</p>
        {busy && <p style={{ fontSize: 12.5, color: T.accent, margin: "0 0 10px" }}>{busy}</p>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12, alignItems: "flex-end" }}>
          <div style={{ flex: "2 1 240px" }}><Field T={T} label="Search" value={q} onChange={setQ} placeholder="Funder, program, focus, eligibility…" /></div>
          <div style={{ flex: "1 1 150px" }}><Select T={T} label="Status" value={status} onChange={setStatus} options={[{ value: "active", label: "All but “Not a fit”" }, { value: "all", label: "Everything" }, ...OPP_STATUSES]} /></div>
          <div style={{ flex: "1 1 130px" }}><Select T={T} label="Cycle" value={cycle} onChange={setCycle} options={[{ value: "", label: "Any" }, ...OPP_CYCLES]} /></div>
          <div style={{ flex: "1 1 110px" }}><Select T={T} label="Fit at least" value={minFit} onChange={setMinFit} options={[{ value: "0", label: "Any" }, ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: fitStars(n) }))]} /></div>
        </div>
        {shown.length === 0 ? (
          <p style={{ fontSize: 13, color: T.textMuted, margin: 0, textAlign: "center", padding: "22px 0" }}>{(opps || []).length ? "Nothing matches these filters." : "The library is empty. Add an opportunity, or import a spreadsheet (download the blank template to see the columns)."}</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr><Th T={T}>Funder</Th><Th T={T}>Program</Th><Th T={T}>Amount</Th><Th T={T}>Next deadline</Th><Th T={T}>Cycle</Th><Th T={T}>Fit</Th><Th T={T}>Status</Th></tr></thead>
              <tbody>{shown.map(({ o, next }) => { const d = next ? daysUntil(next) : null; return (
                <tr key={o.id} data-opp={o.id} onClick={() => onOpen(o.id)} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                  <Td T={T} name>{o.funder}</Td><Td T={T}>{o.program || "—"}</Td><Td T={T}>{amountText(o, whole) || "—"}</Td>
                  <Td T={T}><span style={{ color: d != null && d >= 0 && d <= 30 ? T.orange : d != null && d < 0 ? T.textDim : undefined }}>{next ? fmtDate(next) : o.cycle === "rolling" ? "Rolling" : "—"}</span></Td>
                  <Td T={T}>{cycleLabel(o.cycle)}</Td><Td T={T}>{fitStars(Number(o.fit) || 0)}</Td>
                  <Td T={T}><Badge T={T} tone={statusTone(T, o.status)}>{o.status}</Badge></Td>
                </tr>); })}</tbody>
            </SortTable>
          </div>
        )}
      </Panel>
    </>
  );
}

// ── Excel import: show what will happen before saving anything ──
function ImportPreview({ T, plan, onApply, onCancel }) {
  const steps = plan.steps;
  const n = (k) => steps.filter((s) => s.kind === k).length;
  const withProblems = steps.filter((s) => s.problems && s.problems.length && s.kind !== "skip");
  const word = { new: "Add", update: "Update", same: "No change", skip: "Skip" };
  const total = n("new") + n("update");
  return (
    <Page T={T} title="Import grant library" sub={`From ${plan.file}. Nothing is saved until you choose Import.`} back={onCancel}
      action={<><button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button><button onClick={() => onApply(steps)} disabled={!total} style={btn(T)}>Import {total} row{total === 1 ? "" : "s"}</button></>}>
      <div data-import-pending style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", background: T.orange + "1f", border: `1px solid ${T.orange}`, borderRadius: T.radiusMd, padding: "12px 16px", marginBottom: 14 }}>
        <div style={{ flex: "1 1 320px", fontSize: 14, color: T.text, lineHeight: 1.5 }}><strong>Not imported yet.</strong> This is a preview of {plan.file}. The library doesn{"’"}t change until you choose <strong>Import</strong>.</div>
        <button onClick={() => onApply(steps)} disabled={!total} style={{ ...btn(T), fontSize: 14, padding: "10px 18px" }}>Import {total} row{total === 1 ? "" : "s"}</button>
      </div>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={n("new")} l="New" tone={n("new") ? T.green : undefined} /><Stat T={T} n={n("update")} l="Updates" tone={n("update") ? T.accent : undefined} />
        <Stat T={T} n={n("same")} l="Already the same" /><Stat T={T} n={n("skip")} l="Skipped (no funder)" tone={n("skip") ? T.orange : undefined} />
      </div>
      {(plan.parsed.unknownHeaders.length > 0 || withProblems.length > 0) && <Panel T={T} title="Check these">
        {plan.parsed.unknownHeaders.length > 0 && <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 8px" }}>Columns Hestia doesn’t know, which will be ignored: <strong>{plan.parsed.unknownHeaders.join(", ")}</strong>.</p>}
        {withProblems.map((s) => <div key={s.row} style={{ fontSize: 13, color: T.orange, marginBottom: 4 }}>Row {s.row} ({s.opp.funder}): {s.problems.join("; ")} {"—"} that cell will be left blank.</div>)}
      </Panel>}
      <Panel T={T} title="Rows">
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><Th T={T}>Row</Th><Th T={T}>What happens</Th><Th T={T}>Funder</Th><Th T={T}>Program</Th><Th T={T}>Changes</Th></tr></thead>
          <tbody>{steps.map((s) => <tr key={s.row} style={{ borderBottom: `1px solid ${T.border}` }} data-import-row={s.kind}>
            <Td T={T}>{s.row}</Td><Td T={T}><Badge T={T} tone={{ new: T.green, update: T.accent, same: T.textMuted, skip: T.orange }[s.kind]}>{word[s.kind]}</Badge></Td>
            <Td T={T} name>{s.opp.funder || "—"}</Td><Td T={T}>{s.opp.program || "—"}</Td><Td T={T}>{s.kind === "update" ? s.changes.join(", ") : ""}</Td></tr>)}</tbody>
        </table></div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onApply(steps)} disabled={!total} style={btn(T)}>Import {total} row{total === 1 ? "" : "s"}</button>
        </div>
      </Panel>
    </Page>
  );
}

// ── one library entry ──
// An amount typed as text ("2,500.50"). The box keeps what was typed: showing the saved number instead dropped
// the decimal point as it was typed, so 2500.50 became 250050.
function AmountField({ T, label, value, onChange }) {
  const num = (s) => Number(String(s).replace(/[^0-9.]/g, "")) || 0;
  const plain = Number(value) ? String(value) : "";
  const [text, setText] = useState(plain);
  return <Field T={T} label={label} value={num(text) === (Number(value) || 0) ? text : plain} onChange={(v) => { setText(v); onChange(num(v)); }} />;
}
function OppEdit({ T, init, funderNames, funderTypes, onSave, onCancel }) {
  const [o, setO] = useState(init);
  const set = (k, v) => setO((p) => ({ ...p, [k]: v }));
  const ok = String(o.funder || "").trim();
  return (
    <Page T={T} title={init.funder ? `Edit ${init.funder}${init.program ? " — " + init.program : ""}` : "New grant opportunity"} sub="What you know about it now; fill in the rest later." back={onCancel}>
      <Panel T={T} title="Funder and program">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "2 1 260px" }}><Field T={T} label="Funder" value={o.funder} onChange={(v) => set("funder", v)} placeholder="e.g. Moody Foundation" /></div>
          <datalist id="funder-names">{(funderNames || []).map((n) => <option key={n} value={n} />)}</datalist>
          <div style={{ flex: "2 1 260px" }}><Field T={T} label="Program" value={o.program} onChange={(v) => set("program", v)} placeholder="e.g. Community history grants" /></div>
          <div style={{ flex: "1 1 160px" }}><Select T={T} label="Funder type" value={o.funderType} onChange={(v) => set("funderType", v)} options={Array.from(new Set([...(funderTypes || []), o.funderType].filter(Boolean)))} /></div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div style={{ flex: "2 1 260px" }}><Field T={T} label="Focus areas" value={o.focus} onChange={(v) => set("focus", v)} placeholder="History, preservation, education…" /></div>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Geography" value={o.geography} onChange={(v) => set("geography", v)} placeholder="Texas, Galveston County…" /></div>
        </div>
        <div style={{ marginTop: 12 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Eligibility</label><textarea value={o.eligibility} onChange={(e) => set("eligibility", e.target.value)} style={area(T)} placeholder="Who can apply; anything that rules the Society in or out" /></div>
      </Panel>
      <Panel T={T} title="Money and dates">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 130px" }}><AmountField T={T} label="Amount min ($)" value={o.amountMin} onChange={(v) => set("amountMin", v)} /></div>
          <div style={{ flex: "1 1 130px" }}><AmountField T={T} label="Amount max ($)" value={o.amountMax} onChange={(v) => set("amountMax", v)} /></div>
          <div style={{ flex: "1 1 150px" }}><Field T={T} label="Deadline" type="date" value={o.deadline} onChange={(v) => set("deadline", v)} /></div>
          <div style={{ flex: "1 1 150px" }}><Field T={T} label="LOI deadline" type="date" value={o.loiDeadline} onChange={(v) => set("loiDeadline", v)} /></div>
          <div style={{ flex: "1 1 160px" }}><Select T={T} label="Cycle" value={o.cycle} onChange={(v) => set("cycle", v)} options={OPP_CYCLES} /></div>
        </div>
        <p style={tiny(T)}>{o.cycle === "yearly" ? "Every year: once this year’s deadline passes, Hestia shows next year’s." : o.cycle === "rolling" ? "Rolling: applications any time, so no deadline is tracked." : "One time: the deadline is shown as entered."}</p>
      </Panel>
      <Panel T={T} title="Fit, status and links">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "0 0 auto" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Fit</label>
            <div style={{ display: "flex", gap: 2 }}>{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => set("fit", o.fit === n ? 0 : n)} title={`${n} of 5`} aria-label={`Fit ${n} of 5`} style={{ background: "none", border: "none", fontSize: 22, color: n <= (o.fit || 0) ? T.orange : T.textDim, padding: "0 2px", cursor: "pointer" }}>{n <= (o.fit || 0) ? "★" : "☆"}</button>)}</div></div>
          <div style={{ flex: "1 1 180px" }}><Select T={T} label="Status" value={o.status} onChange={(v) => set("status", v)} options={OPP_STATUSES} /></div>
          <div style={{ flex: "1 1 160px" }}><Field T={T} label="Last reviewed" type="date" value={o.lastReviewed} onChange={(v) => set("lastReviewed", v)} /></div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div style={{ flex: "1 1 260px" }}><Field T={T} label="Website" value={o.website} onChange={(v) => set("website", v)} placeholder="https://" /></div>
          <div style={{ flex: "1 1 260px" }}><Field T={T} label="Application link" value={o.appLink} onChange={(v) => set("appLink", v)} placeholder="https://" /></div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Contact name" value={o.contactName} onChange={(v) => set("contactName", v)} /></div>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Contact email" value={o.contactEmail} onChange={(v) => set("contactEmail", v)} /></div>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Where we heard about it" value={o.source} onChange={(v) => set("source", v)} /></div>
        </div>
        <div style={{ marginTop: 12 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Notes</label><textarea value={o.notes} onChange={(e) => set("notes", e.target.value)} style={area(T)} /></div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 14 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onSave({ ...o, funder: o.funder.trim(), program: String(o.program || "").trim() })} disabled={!ok} style={{ ...btn(T), opacity: ok ? 1 : 0.5 }}>Save opportunity</button>
        </div>
      </Panel>
    </Page>
  );
}
function OppDetail({ T, opp: o, grants, onEdit, onBack, onStart, onDelete, onOpenGrant, onOpenFunder }) {
  const next = nextDeadline(o);
  const apps = (grants || []).filter((g) => g.oppId === o.id || (o.grantIds || []).includes(g.id));
  // only web addresses become links (as in the vault); anything else shows as text (0.9.114)
  const link = (u) => !u ? "—" : /^https?:\/\//i.test(String(u).trim()) ? <a href={String(u).trim()} target="_blank" rel="noreferrer" style={{ color: T.accent, wordBreak: "break-all" }}>{u}</a> : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(String(u).trim()) ? <a href={"https://" + String(u).trim()} target="_blank" rel="noreferrer" style={{ color: T.accent, wordBreak: "break-all" }}>{u}</a> : <span style={{ wordBreak: "break-all" }}>{u}</span>;
  return (
    <Page T={T} title={o.funder} sub={o.program || "Grant opportunity"} back={onBack}
      action={<>
        <button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete</button>
        <button onClick={onEdit} style={btn(T, "secondary")}>Edit</button>
        <button onClick={onStart} style={btn(T)}>{apps.length ? "Start another application" : "Start application"}</button>
      </>}>
      <div className="two-col" style={two}>
        <Panel T={T} title="The opportunity">
          <KV T={T} k="Funder" v={<button onClick={onOpenFunder} style={linkBtn(T)}>{o.funder}</button>} />
          <KV T={T} k="Program" v={o.program || "—"} /><KV T={T} k="Funder type" v={o.funderType || "—"} />
          <KV T={T} k="Amount" v={amountText(o, whole) || "—"} />
          <KV T={T} k="Focus areas" v={o.focus || "—"} /><KV T={T} k="Geography" v={o.geography || "—"} />
          <KV T={T} k="Fit" v={fitStars(Number(o.fit) || 0)} /><KV T={T} k="Status" v={<Badge T={T} tone={statusTone(T, o.status)}>{o.status}</Badge>} />
        </Panel>
        <Panel T={T} title="Dates and links">
          <KV T={T} k="Next deadline" v={o.cycle === "rolling" ? "Rolling — any time" : next ? `${fmtDate(next)} (${dueText(next)})` : "—"} />
          {o.loiDeadline && <KV T={T} k="LOI deadline" v={fmtDate(nextLoi(o))} />}
          <KV T={T} k="Cycle" v={cycleLabel(o.cycle)} />
          <KV T={T} k="Website" v={link(o.website)} /><KV T={T} k="Application link" v={link(o.appLink)} />
          <KV T={T} k="Contact" v={[o.contactName, o.contactEmail].filter(Boolean).join(" · ") || "—"} />
          <KV T={T} k="Where we heard" v={o.source || "—"} /><KV T={T} k="Last reviewed" v={o.lastReviewed ? fmtDate(o.lastReviewed) : "—"} />
        </Panel>
      </div>
      {o.eligibility && <Panel T={T} title="Eligibility"><p style={{ fontSize: 13.5, margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{o.eligibility}</p></Panel>}
      {o.notes && <Panel T={T} title="Notes"><p style={{ fontSize: 13.5, margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{o.notes}</p></Panel>}
      <Panel T={T} title={`Applications from this opportunity (${apps.length})`}>
        {apps.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>None yet. <strong>Start application</strong> creates one in Applications with the funder, program, links, amount and deadlines filled in.</p>
          : apps.map((g) => <div key={g.id} onClick={() => onOpenGrant(g.id)} className="hrow" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 6, cursor: "pointer" }}>
            <span style={{ fontWeight: 600 }}>{g.program || g.funder}</span><span style={muted2(T)}>{g.stage}{g.amount ? " · " + money(g.amount) : ""}</span></div>)}
      </Panel>
    </Page>
  );
}

// ── funders ──
function FundersList({ T, entries, statsOf, onOpen, onAdd }) {
  const [q, setQ] = useState("");
  const shown = entries.filter((e) => !q.trim() || e.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Panel T={T} title={`Funders (${entries.length})`} head={<button onClick={onAdd} style={btn(T, "primary", "sm")}>+ Add funder</button>}>
      <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.5 }}>Everyone who funds or might fund the Society: saved funder records, plus every funder named in an application or the library. Open one to see its contact person, opportunities, every application, the win rate and money received.</p>
      <div style={{ maxWidth: 360, marginBottom: 12 }}><Field T={T} label="Search" value={q} onChange={setQ} placeholder="Funder name" /></div>
      {shown.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>{entries.length ? "No funder matches." : "No funders yet. They appear here as soon as a grant or library entry names one."}</p> : (
        <div style={{ overflowX: "auto" }}><SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><Th T={T}>Funder</Th><Th T={T}>Type</Th><Th T={T}>Applications</Th><Th T={T}>Awarded</Th><Th T={T}>Win rate</Th><Th T={T}>Received</Th><Th T={T}>Library</Th></tr></thead>
          <tbody>{shown.map((e) => { const s = statsOf(e); return (
            <tr key={e.key} data-funder={e.name} onClick={() => onOpen(e.key)} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
              <Td T={T} name>{e.name}{!e.record && <span style={{ fontSize: 11, color: T.textDim, fontWeight: 400 }}> (no record yet)</span>}</Td>
              <Td T={T}>{(e.record && e.record.type) || (e.grants[0] && e.grants[0].funderType) || (e.opps[0] && e.opps[0].funderType) || "—"}</Td>
              <Td T={T}>{s.applications}</Td><Td T={T}>{s.awarded}</Td><Td T={T}>{s.winRate == null ? "—" : s.winRate + "%"}</Td>
              <Td T={T}>{s.received ? money(s.received) : "—"}</Td><Td T={T}>{e.opps.length}</Td>
            </tr>); })}</tbody>
        </SortTable></div>
      )}
    </Panel>
  );
}
function FunderPage({ T, entry, stats, funderTypes, contacts, onSave, onBack, onOpenGrant, onOpenOpp, onDelete }) {
  const blank = { id: "", name: entry.name, type: (entry.grants[0] && entry.grants[0].funderType) || (entry.opps[0] && entry.opps[0].funderType) || "Foundation", website: (entry.grants[0] && entry.grants[0].website) || (entry.opps[0] && entry.opps[0].website) || "", contactName: (entry.opps[0] && entry.opps[0].contactName) || "", contactTitle: "", contactEmail: (entry.opps[0] && entry.opps[0].contactEmail) || "", contactPhone: "", address: "", focus: (entry.opps[0] && entry.opps[0].focus) || "", notes: "", contactId: "" };
  const [f, setF] = useState(entry.record ? { ...blank, ...entry.record } : blank);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(f) !== JSON.stringify(entry.record ? { ...blank, ...entry.record } : blank);
  const linked = f.contactId ? (contacts || []).find((c) => c.id === f.contactId) : null;
  return (
    <Page T={T} title={entry.name || "New funder"} sub={entry.record ? "Funder record" : "Not saved as a funder yet — fill in what you know and save."} back={onBack}
      action={<>{entry.record && <button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete record</button>}
        <button onClick={() => onSave({ ...f, name: String(f.name || "").trim() })} disabled={!String(f.name || "").trim() || (!dirty && !!entry.record)} style={btn(T)}>{entry.record ? "Save changes" : "Save as funder"}</button></>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={stats.applications} l="Applications" /><Stat T={T} n={stats.awarded} l="Awarded" tone={stats.awarded ? T.green : undefined} />
        <Stat T={T} n={stats.winRate == null ? "—" : stats.winRate + "%"} l="Win rate (decided)" /><Stat T={T} n={money(stats.received)} l="Received" tone={stats.received ? T.green : undefined} />
      </div>
      <div className="two-col" style={two}>
        <Panel T={T} title="Funder">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "2 1 220px" }}><Field T={T} label="Name" value={f.name} onChange={(v) => set("name", v)} /></div>
            <div style={{ flex: "1 1 140px" }}><Select T={T} label="Type" value={f.type} onChange={(v) => set("type", v)} options={Array.from(new Set([...(funderTypes || []), f.type].filter(Boolean)))} /></div>
          </div>
          <div style={{ marginTop: 10 }}><Field T={T} label="Website" value={f.website} onChange={(v) => set("website", v)} placeholder="https://" /></div>
          <div style={{ marginTop: 10 }}><Field T={T} label="Address" value={f.address} onChange={(v) => set("address", v)} /></div>
          <div style={{ marginTop: 10 }}><Field T={T} label="What they fund" value={f.focus} onChange={(v) => set("focus", v)} /></div>
        </Panel>
        <Panel T={T} title="Contact person">
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 180px" }}><Field T={T} label="Name" value={f.contactName} onChange={(v) => set("contactName", v)} /></div>
            <div style={{ flex: "1 1 160px" }}><Field T={T} label="Title" value={f.contactTitle} onChange={(v) => set("contactTitle", v)} placeholder="Program officer" /></div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ flex: "1 1 200px" }}><Field T={T} label="Email" value={f.contactEmail} onChange={(v) => set("contactEmail", v)} /></div>
            <div style={{ flex: "1 1 140px" }}><Field T={T} label="Phone" value={f.contactPhone} onChange={(v) => set("contactPhone", v)} /></div>
          </div>
          <div style={{ marginTop: 10 }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Also in Contacts (optional)</label>
            <MemberSearch T={T} contacts={contacts || []} value={f.contactId || ""} onPick={(id) => set("contactId", id || "")} />
            {linked && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>Linked to {fullName(linked) || linked.org} <button onClick={() => set("contactId", "")} style={{ ...linkBtn(T), marginLeft: 6 }}>Unlink</button></div>}</div>
        </Panel>
      </div>
      <Panel T={T} title="Notes"><textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} style={area(T)} placeholder="Relationship history, what they like to see, site visits…" /></Panel>
      <Panel T={T} title={`Applications (${entry.grants.length})`}>
        {entry.grants.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No applications to this funder yet.</p> : entry.grants.map((g) => (
          <div key={g.id} onClick={() => onOpenGrant(g.id)} className="hrow" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 6, cursor: "pointer" }}>
            <span style={{ fontWeight: 600 }}>{g.program || g.funder}</span><span style={muted2(T)}>{g.stage}{g.amountAwarded ? " · " + money(g.amountAwarded) + " awarded" : g.amount ? " · " + money(g.amount) + " requested" : ""}</span></div>))}
      </Panel>
      <Panel T={T} title={`In the library (${entry.opps.length})`}>
        {entry.opps.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No library entries for this funder.</p> : entry.opps.map((o) => { const nd = nextDeadline(o); return (
          <div key={o.id} onClick={() => onOpenOpp(o.id)} className="hrow" style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 12px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 6, cursor: "pointer" }}>
            <span style={{ fontWeight: 600 }}>{o.program || o.funder}</span><span style={muted2(T)}>{o.status}{nd ? " · due " + fmtDate(nd) : ""}</span></div>); })}
      </Panel>
    </Page>
  );
}

// ── a grant's reporting & compliance ──
function GrantCompliance({ T, g, update }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const reports = g.reports || []; const delivs = g.deliverables || [];
  const setReports = (r) => update({ reports: r }); const setDelivs = (d) => update({ deliverables: d });
  const pays = grantPayments(g, ctx.payments);
  const received = grantReceived(g, ctx.payments); const spent = grantBudgetSpent(g);
  const awarded = Number(g.amountAwarded) || 0;
  const [pay, setPay] = useState({ amt: "", date: todayISO(), type: "Check", ref: "" });
  const recordPayment = () => {
    const amt = Number(String(pay.amt).replace(/[^0-9.]/g, "")); if (!(amt > 0)) { appAlert("Enter the amount received."); return; }
    if (!ctx.addPayment) return;
    ctx.addPayment({ who: g.funder, what: `Grant: ${g.program || g.funder}`, amt, type: pay.type || "Check", ref: pay.ref || "", src: "grant", grantId: g.id, date: pay.date || todayISO() });
    if (!g.recorded) update({ recorded: true });
    setPay({ amt: "", date: todayISO(), type: "Check", ref: "" });
  };
  const docs = (ctx.documents || []).filter((d) => d.linkRef && d.linkRef.type === "grant" && d.linkRef.id === g.id);
  const openDoc = async (d) => { if (window.hestia && window.hestia.openDocument) { const r = await window.hestia.openDocument(d.storedName); if (r && !r.ok) appAlert(r.error || "Couldn’t open that file."); } else appAlert("Opening files works in the installed desktop app."); };
  const now = todayISO();
  return (
    <>
      <Panel T={T} title="Money from this grant">
        <div className="stat-row" style={{ ...statRow, marginBottom: 12 }}>
          <Stat T={T} n={awarded ? money(awarded) : "—"} l="Awarded" /><Stat T={T} n={money(received)} l="Received" tone={received ? T.green : undefined} />
          <Stat T={T} n={awarded ? money(Math.max(0, awarded - received)) : "—"} l="Still to come" tone={awarded > received ? T.orange : undefined} />
          <Stat T={T} n={money(spent)} l="Spent (Budget tab)" /><Stat T={T} n={money(received - spent)} l="Unspent restricted funds" tone={received - spent < 0 ? T.red : undefined} />
        </div>
        {pays.length > 0 && <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginBottom: 10 }}><thead><tr><Th T={T}>Date</Th><Th T={T}>Amount</Th><Th T={T}>Method</Th><Th T={T}>Reference</Th></tr></thead>
          <tbody>{pays.map((p) => <tr key={p.id} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T}>{fmtDate(p.date)}</Td><Td T={T} name>{money(p.amt)}</Td><Td T={T}>{p.type || "—"}</Td><Td T={T}>{p.ref || p.checkNumber || ""}</Td></tr>)}</tbody></table>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "0 0 130px" }}><Field T={T} label="Amount received ($)" value={pay.amt} onChange={(v) => setPay((p) => ({ ...p, amt: v }))} /></div>
          <div style={{ flex: "0 0 160px" }}><Field T={T} label="Date" type="date" value={pay.date} onChange={(v) => setPay((p) => ({ ...p, date: v }))} /></div>
          <div style={{ flex: "0 0 140px" }}><Select T={T} label="Method" value={pay.type} onChange={(v) => setPay((p) => ({ ...p, type: v }))} options={["Check", "ACH / transfer", "Credit card", "Cash", "Other"]} /></div>
          <div style={{ flex: "1 1 140px" }}><Field T={T} label="Check # / reference" value={pay.ref} onChange={(v) => setPay((p) => ({ ...p, ref: v }))} /></div>
          <button onClick={recordPayment} style={btn(T)}>Record payment received</button>
        </div>
        <p style={tiny(T)}>Each payment is recorded as grant income (Financial reports, the Treasurer{"’"}s report and the accounting export) and counted here. Grant money is usually restricted to what the grant is for: “Unspent restricted funds” is what you’ve received minus what the Budget tab shows as spent.</p>
      </Panel>

      <Panel T={T} title="Reports to the funder" head={<button onClick={() => setReports([...reports, { id: newId("rp"), kind: reports.length ? "Final" : "Interim", due: "", submitted: "", notes: "" }])} style={btn(T, "secondary", "sm")}>+ Add report</button>}>
        {reports.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No reports listed. Add each interim, final or financial report the funder asks for, with its due date. They show on the Calendar and in Notifications.</p> : reports.map((r) => {
          const late = r.due && !r.submitted && r.due < now;
          const setR = (patch) => setReports(reports.map((x) => x.id === r.id ? { ...x, ...patch } : x));
          return (
            <div key={r.id} data-report-row style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: "0 0 130px" }}><Select T={T} label="Report" value={r.kind} onChange={(v) => setR({ kind: v })} options={Array.from(new Set([...REPORT_KINDS, r.kind]))} /></div>
              <div style={{ flex: "0 0 160px" }}><Field T={T} label="Due" type="date" value={r.due} onChange={(v) => setR({ due: v })} /></div>
              <div style={{ flex: "0 0 160px" }}><Field T={T} label="Submitted on" type="date" value={r.submitted} onChange={(v) => setR({ submitted: v })} /></div>
              <div style={{ flex: "1 1 200px" }}><Field T={T} label="Notes" value={r.notes} onChange={(v) => setR({ notes: v })} /></div>
              <div style={{ paddingBottom: 8, display: "flex", gap: 8, alignItems: "center" }}>
                {r.submitted ? <Badge T={T} tone={T.green}>submitted</Badge> : late ? <Badge T={T} tone={T.red}>overdue</Badge> : r.due ? <Badge T={T} tone={T.accent}>{dueText(r.due)}</Badge> : null}
                <button onClick={() => appConfirm(`Remove the ${r.kind.toLowerCase()} report?`).then((ok) => ok && setReports(reports.filter((x) => x.id !== r.id)))} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
              </div>
            </div>);
        })}
      </Panel>

      <Panel T={T} title="Deliverables" head={<button onClick={() => setDelivs([...delivs, { id: newId("dv"), text: "", due: "", done: false }])} style={btn(T, "secondary", "sm")}>+ Add deliverable</button>}>
        {delivs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>What you promised the funder you{"’"}d do (“digitize 500 photographs by June”, “host two public programs”), each with a date.</p> : delivs.map((d) => {
          const setD = (patch) => setDelivs(delivs.map((x) => x.id === d.id ? { ...x, ...patch } : x));
          return (
            <div key={d.id} style={{ display: "flex", gap: 10, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap" }}>
              <input type="checkbox" checked={!!d.done} onChange={(e) => setD({ done: e.target.checked })} aria-label="Done" />
              <input value={d.text} onChange={(e) => setD({ text: e.target.value })} placeholder="What will be delivered" style={{ ...inline(T), flex: "1 1 260px", textDecoration: d.done ? "line-through" : "none" }} />
              <input type="date" value={d.due || ""} onChange={(e) => setD({ due: e.target.value })} style={{ ...inline(T), width: 160 }} aria-label="Due" />
              {!d.done && d.due && d.due < now && <Badge T={T} tone={T.red}>overdue</Badge>}
              <button onClick={() => setDelivs(delivs.filter((x) => x.id !== d.id))} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
            </div>);
        })}
      </Panel>

      <Panel T={T} title={`Documents (${docs.length})`}>
        {docs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No files linked yet. In the Document Center, add the award letter, signed agreement, reports and receipts and link them to this grant {"—"} they{"’"}ll be listed here.</p>
          : docs.map((d) => <div key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}><span style={{ fontSize: 13.5 }}>{"📄"} {d.name}</span><button onClick={() => openDoc(d)} style={linkBtn(T)}>Open</button></div>)}
        {ctx.setPage && <button onClick={() => ctx.setPage("documents")} style={{ ...linkBtn(T), marginTop: 10 }}>Go to the Document Center</button>}
      </Panel>
    </>
  );
}

// ── tasks for a grant ──
function GrantTasks({ T, g }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const tasks = (ctx.tasks || []).filter((t) => t.grantId === g.id).sort((a, b) => Number(!!a.done) - Number(!!b.done) || String(a.due || "9999").localeCompare(String(b.due || "9999")));
  const people = (ctx.contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !c.deceased).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const [t, setT] = useState({ title: "", due: "", assignedTo: "" });
  const add = () => {
    if (!t.title.trim() || !ctx.setTasks) return;
    ctx.setTasks((prev) => [{ id: "t" + Date.now() + Math.random().toString(36).slice(2, 5), title: t.title.trim(), description: `For the ${g.funder}${g.program ? " — " + g.program : ""} grant.`, contact: "", priority: "Medium", due: t.due || "", reminder: "", done: false, file: "", assignedTo: t.assignedTo || "", assignedToCommittee: "", recurrence: { type: "none" }, completionNotes: "", grantId: g.id }, ...(prev || [])]);
    setT({ title: "", due: "", assignedTo: "" });
  };
  // same as on the Tasks page: finishing a repeating task makes the next one
  const toggle = (id, done) => ctx.setTasks && ctx.setTasks((prev) => toggleTaskIn(prev, id).map((x) => x.id === id && done ? { ...x, completedOn: todayISO() } : x));
  const who = (id) => { const c = (ctx.contacts || []).find((x) => x.id === id); return c ? fullName(c) : id || ""; };
  return (
    <Panel T={T} title={`Tasks for this grant (${tasks.filter((x) => !x.done).length} open)`}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
        <div style={{ flex: "2 1 260px" }}><Field T={T} label="Task" value={t.title} onChange={(v) => setT((p) => ({ ...p, title: v }))} placeholder="e.g. Get board list signed" onKeyDown={(e) => { if (e.key === "Enter") add(); }} /></div>
        <div style={{ flex: "0 0 160px" }}><Field T={T} label="Due" type="date" value={t.due} onChange={(v) => setT((p) => ({ ...p, due: v }))} /></div>
        <div style={{ flex: "1 1 180px" }}><Select T={T} label="Who" value={t.assignedTo} onChange={(v) => setT((p) => ({ ...p, assignedTo: v }))} options={[{ value: "", label: "Unassigned" }, ...people.map((c) => ({ value: c.id, label: fullName(c) }))]} /></div>
        <button onClick={add} disabled={!t.title.trim()} style={btn(T)}>Add task</button>
      </div>
      {tasks.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No tasks yet. Tasks added here also appear on the Tasks page, the Calendar and in Notifications, marked with this grant.</p> : tasks.map((x) => (
        <div key={x.id} data-grant-task style={{ display: "flex", gap: 10, alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
          <input type="checkbox" checked={!!x.done} onChange={(e) => toggle(x.id, e.target.checked)} aria-label={`Done: ${x.title}`} />
          <span style={{ flex: 1, fontSize: 13.5, textDecoration: x.done ? "line-through" : "none", color: x.done ? T.textMuted : T.text }}>{x.title}</span>
          <span style={muted2(T)}>{[x.assignedTo ? who(x.assignedTo) : "", x.due ? (x.done ? fmtDate(x.due) : `due ${fmtDate(x.due)}`) : ""].filter(Boolean).join(" · ")}</span>
          {!x.done && x.due && x.due < todayISO() && <Badge T={T} tone={T.red}>overdue</Badge>}
        </div>))}
      {ctx.setPage && <button onClick={() => ctx.setPage("tasks")} style={{ ...linkBtn(T), marginTop: 10 }}>Open the Tasks page</button>}
    </Panel>
  );
}

// ── choose a library entry to start an application from ──
function LibraryPicker({ T, opps, onStart, onCancel, onAddNew }) {
  const [q, setQ] = useState(""); const [showAll, setShowAll] = useState(false);
  const today = todayISO();
  const t = q.trim().toLowerCase();
  const list = (opps || []).filter((o) => (showAll || o.status !== "Not a fit") && (!t || [o.funder, o.program, o.focus, o.eligibility, o.geography, o.notes].join(" ").toLowerCase().includes(t)))
    .map((o) => ({ o, next: nextDeadline(o, today) }))
    .sort((a, b) => (a.o.status === "Applied") - (b.o.status === "Applied") || (b.o.fit || 0) - (a.o.fit || 0) || String(a.o.funder).localeCompare(String(b.o.funder)));
  return (
    <Page T={T} title="Start an application from the library" sub="Search the grant library, then choose Start application on the one you're applying for." back={onCancel}
      action={<button onClick={onAddNew} style={btn(T, "secondary")}>New grant without the library</button>}>
      <Panel T={T}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ flex: "1 1 320px" }} data-picker-search><Field T={T} label="Search the library" value={q} onChange={setQ} placeholder="Funder, program, focus, eligibility, geography…" /></div>
          <label style={{ fontSize: 13, color: T.textMuted, display: "flex", gap: 6, alignItems: "center", paddingBottom: 10 }}><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Include “Not a fit”</label>
        </div>
        {(opps || []).length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>The library is empty. Add opportunities (or import a spreadsheet) on the Grant library tab.</p>
          : list.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Nothing in the library matches “{q}”.</p>
          : <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 6 }}>{list.length} of {(opps || []).length}, best fit first</div>}
        {list.map(({ o, next }) => (
          <div key={o.id} data-pick={o.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 6, background: T.surface }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>{o.funder}{o.program ? ` — ${o.program}` : ""}</div>
              <div style={muted2(T)}>{[amountText(o, whole), o.cycle === "rolling" ? "Rolling" : next ? `due ${fmtDate(next)}` : "", fitStars(Number(o.fit) || 0), o.focus ? o.focus.slice(0, 90) + (o.focus.length > 90 ? "…" : "") : ""].filter(Boolean).join(" · ")}</div>
            </div>
            {o.status === "Applied" && <Badge T={T} tone={T.green}>applied</Badge>}
            <button onClick={() => onStart(o)} style={btn(T, o.status === "Applied" ? "secondary" : "primary", "sm")}>{o.status === "Applied" ? "Start another" : "Start application"}</button>
          </div>))}
      </Panel>
    </Page>
  );
}

export { LibraryPicker, GrantLibrary, OppEdit, OppDetail, FundersList, FunderPage, GrantCompliance, GrantTasks };
