import React from "react";
import { Badge, Page, Panel, Stat, Field, Td, Th, Select, HestiaCtx } from "../ui/primitives.jsx";
import { useRemembered } from "../ui/remember.js";
import { LibraryPicker, GrantLibrary, OppEdit, OppDetail, FundersList, FunderPage, GrantCompliance, GrantTasks } from "./grantlib.jsx";
import { blankOpp, oppToGrant, funderIndex, funderStats, newId } from "../lib/grantlib.js";
import { DEFAULT_GRANT_CONFIG, blankGrantFrom, grantBudgetSpent, grantBudgetTotal, grantStructure, stageTone, grantChecklistStats, grantPrintHTML, grantToICS, TONE_MAP, pendingStagesOf } from "../lib/grants.js";
import { HELP } from "../lib/help.js";
import { appConfirm, appAlert } from "../lib/runtime.js";
import { btn, muted2, statRow, KV, linkBtn, two, tiny, lblS } from "../ui/style.jsx";
import { money, fmtDate, dayStart } from "../lib/format.js";
import { useState } from "react";
import { downloadText } from "../lib/print.js";
import { printHTML } from "../lib/receipts.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// After a grant's stage changes, offer to record the award as income once. Used by the Status
// buttons, Edit details and the Wizard (before 0.9.91 only the Status buttons asked, so a grant
// marked Awarded any other way never reached income).
function offerAwardIncome(g, stage, C, addPayment, patch) {
  const awardedStages = (C && C.awardedStages) || [];
  const triggersIncome = stage === "Awarded" || (awardedStages.length && stage === awardedStages[0]);
  if (!(triggersIncome && (g.amountAwarded > 0 || g.amount > 0) && addPayment && !g.recorded)) return;
  const amt = g.amountAwarded > 0 ? g.amountAwarded : g.amount;
  appConfirm(`Record the ${money(amt)} award from ${g.funder} as income?`).then((ok) => {
    if (!ok) return;
    addPayment({ who: g.funder, what: `Grant: ${g.program || g.funder}`, amt, type: "Check", ref: "", src: "grant", grantId: g.id });
    patch({ recorded: true, amountAwarded: amt });
  });
}
// a Select's current value must be one of its options, or the box shows (and later saves) the first option
const withCurrent = (opts, cur, note) => (cur && !opts.some((o) => (typeof o === "object" ? o.value : o) === cur)) ? [...opts, { value: cur, label: `${cur} (${note})` }] : opts;
function Grants({ T, grants, setGrants, boiler, setBoiler, cfg, setCfg, addPayment, openId, onOpened }) {
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null);
  const [showBoiler, setShowBoiler] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [view, setView] = useRemembered("grants:view", "list"); // "list" | "library" | "funders" | "budget"
  const [oppSel, setOppSel] = useState(null); const [picking, setPicking] = useState(false); const [oppEditing, setOppEditing] = useState(null); const [funderSel, setFunderSel] = useState(null);
  const ctx = React.useContext(HestiaCtx) || {};
  const opps = ctx.grantOpps || []; const setOpps = ctx.setGrantOpps || (() => {});
  const funders = ctx.funders || []; const setFunders = ctx.setFunders || (() => {});
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const gs = grants || [];
  // a notification (or the calendar) asked for one grant or library entry
  React.useEffect(() => {
    if (!openId) return;
    if (gs.some((g) => g.id === openId)) { setOppSel(null); setFunderSel(null); setSel(openId); }
    else if (opps.some((o) => o.id === openId)) { setSel(null); setFunderSel(null); setView("library"); setOppSel(openId); }
    if (onOpened) onOpened();
  }, [openId]);
  const saveGrant = (g) => {
    const prev = gs.find((x) => x.id === g.id);
    setGrants((xs) => xs.some((x) => x.id === g.id) ? xs.map((x) => x.id === g.id ? g : x) : [g, ...xs]); setEditing(null); setSel(g.id);
    if (!prev || prev.stage !== g.stage) offerAwardIncome(g, g.stage, grantStructure(g, C), addPayment, (p) => setGrants((xs) => xs.map((x) => x.id === g.id ? { ...x, ...p } : x)));
  };
  const blank = () => blankGrantFrom(C);

  if (editing) return <GrantEdit T={T} init={editing} cfg={C} onSave={saveGrant} onCancel={() => setEditing(null)} />;
  if (showBoiler) return <GrantBoilerplate T={T} boiler={boiler} setBoiler={setBoiler} onBack={() => setShowBoiler(false)} />;
  if (showSettings) return <GrantSettings T={T} cfg={C} setCfg={setCfg} onBack={() => setShowSettings(false)} />;

  // ── library, funders ──
  const fIndex = funderIndex(funders, gs, opps);
  const statsOf = (e) => funderStats(e, (g) => grantStructure(g, C), ctx.payments);
  const openGrant = (id) => { setOppSel(null); setFunderSel(null); setSel(id); };
  const openFunderByName = (o) => { const e = fIndex.find((x) => (o.funderId && x.record && x.record.id === o.funderId) || x.opps.includes(o) || x.grants.includes(o)); if (e) { setOppSel(null); setSel(null); setFunderSel(e.key); } };
  if (oppEditing) return <OppEdit T={T} init={oppEditing} funderNames={fIndex.map((e) => e.name)} funderTypes={C.funderTypes} onCancel={() => setOppEditing(null)}
    onSave={(o) => { setOpps((xs) => (xs || []).some((x) => x.id === o.id) ? xs.map((x) => x.id === o.id ? o : x) : [o, ...(xs || [])]); setOppEditing(null); setOppSel(o.id); }} />;
  // Start application: a new tracked application filled in from a library entry, linked both ways
  const startFrom = (o) => {
    const rec = fIndex.find((e) => e.record && (e.record.id === o.funderId || e.name.toLowerCase() === String(o.funder).trim().toLowerCase()));
    const g = oppToGrant(o, C, rec && rec.record ? rec.record.id : "");
    setGrants((xs) => [g, ...(xs || [])]);
    setOpps((xs) => xs.map((x) => x.id === o.id ? { ...x, status: "Applied", grantIds: [...(x.grantIds || []), g.id] } : x));
    setPicking(false); setView("list"); openGrant(g.id);
  };
  if (picking && !sel) return <LibraryPicker T={T} opps={opps} onStart={startFrom} onCancel={() => setPicking(false)} onAddNew={() => { setPicking(false); setEditing(blank()); }} />;
  if (oppSel && !sel) {
    const o = opps.find((x) => x.id === oppSel);
    if (!o) { queueMicrotask(() => setOppSel(null)); return null; }
    const start = () => startFrom(o);
    return <OppDetail T={T} opp={o} grants={gs} onBack={() => setOppSel(null)} onEdit={() => setOppEditing(o)} onStart={start} onOpenGrant={openGrant} onOpenFunder={() => openFunderByName(o)}
      onDelete={() => appConfirm(`Delete ${o.funder}${o.program ? " — " + o.program : ""} from the library? Applications started from it are kept.`).then((ok) => { if (ok) { setOpps((xs) => xs.filter((x) => x.id !== o.id)); setOppSel(null); } })} />;
  }
  if (funderSel && !sel) {
    const e = fIndex.find((x) => x.key === funderSel) || (funderSel === "new" ? { key: "new", name: "", record: null, grants: [], opps: [] } : null);
    if (!e) { queueMicrotask(() => setFunderSel(null)); return null; }
    const save = (f) => {
      const rec = { ...f, id: f.id || newId("fd") };
      setFunders((xs) => (xs || []).some((x) => x.id === rec.id) ? xs.map((x) => x.id === rec.id ? rec : x) : [...(xs || []), rec]);
      // link this funder's grants and library entries to the record (and follow a rename)
      const names = new Set([e.name, rec.name].map((n) => String(n || "").trim().toLowerCase()).filter(Boolean));
      const hit = (x) => (x.funderId && x.funderId === rec.id) || names.has(String(x.funder || "").trim().toLowerCase());
      setGrants((xs) => (xs || []).map((x) => hit(x) ? { ...x, funderId: rec.id, funder: rec.name } : x));
      setOpps((xs) => (xs || []).map((x) => hit(x) ? { ...x, funderId: rec.id, funder: rec.name } : x));
      setFunderSel("id:" + rec.id);
    };
    return <FunderPage key={e.key} T={T} entry={e} stats={statsOf(e)} funderTypes={C.funderTypes} contacts={ctx.contacts} onSave={save} onBack={() => setFunderSel(null)} onOpenGrant={openGrant} onOpenOpp={(id) => { setFunderSel(null); setOppSel(id); }}
      onDelete={() => appConfirm(`Delete the funder record for ${e.name}? Its applications and library entries are kept.`).then((ok) => { if (ok) { setFunders((xs) => xs.filter((x) => x.id !== e.record.id)); setGrants((xs) => xs.map((x) => x.funderId === e.record.id ? { ...x, funderId: "" } : x)); setOpps((xs) => xs.map((x) => x.funderId === e.record.id ? { ...x, funderId: "" } : x)); setFunderSel(null); } })} />;
  }

  if (sel) {
    const g = gs.find((x) => x.id === sel);
    if (!g) { queueMicrotask(() => setSel(null)); return null; }
    const update = (patch) => setGrants((xs) => xs.map((x) => x.id === g.id ? { ...x, ...patch } : x));
    return <GrantDetail T={T} grant={g} update={update} boiler={boiler} cfg={C} addPayment={addPayment} onEdit={() => setEditing(g)} onBack={() => setSel(null)}
      onDelete={() => { appConfirm(`Delete the ${g.funder} grant? This cannot be undone.`).then((ok) => { if (ok) { setGrants((xs) => xs.filter((x) => x.id !== g.id)); setSel(null); } }); }} />;
  }

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const sOf = (g) => grantStructure(g, C); // this grant's structure
  // soonest future deadline across the grant's own deadline keys
  const nextDeadline = (g) => {
    const ds = (sOf(g).deadlines || []).map((d) => ({ label: d.label, val: g.deadlines && g.deadlines[d.key] })).filter((d) => d.val && dayStart(d.val) && dayStart(d.val) >= today).sort((a, b) => dayStart(a.val) - dayStart(b.val));
    return ds[0] || null;
  };
  const daysUntil = (val) => Math.round(((dayStart(val) || today) - today) / 864e5);
  const isClosed = (g) => (sOf(g).closedStages || []).includes(g.stage);
  const isAwarded = (g) => (sOf(g).awardedStages || []).includes(g.stage);
  const active = gs.filter((g) => !isClosed(g));
  const closed = gs.filter((g) => isClosed(g));
  const awarded = gs.filter(isAwarded).reduce((a, g) => a + (g.amountAwarded || g.amount || 0), 0);
  const pending = gs.filter((g) => pendingStagesOf(sOf(g)).includes(g.stage)).reduce((a, g) => a + (Number(g.amount) || 0), 0);

  const row = (g) => {
    const nd = nextDeadline(g);
    const dleft = nd ? daysUntil(nd.val) : null;
    const tone = dleft == null ? undefined : dleft <= 7 ? T.red : dleft <= 30 ? T.orange : undefined;
    const cl = g.checklist || {}; const allItems = Object.values(cl).flat(); const doneN = allItems.filter((i) => i.done).length; const pct = allItems.length ? Math.round((doneN / allItems.length) * 100) : 0;
    return (
      <div key={g.id} onClick={() => setSel(g.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{g.funder}{g.program ? ` — ${g.program}` : ""}</div>
          <div style={muted2(T)}>{isAwarded(g) && g.amountAwarded > 0 ? `${money(g.amountAwarded)} awarded` : g.amount > 0 ? `${money(g.amount)} requested` : "Amount TBD"}{nd ? ` · ${nd.label} in ${dleft}d` : ""}</div>
          <div style={{ height: 5, background: T.surfaceAlt, borderRadius: 3, overflow: "hidden", marginTop: 6 }}><div style={{ width: `${pct}%`, height: "100%", background: pct === 100 ? T.green : T.accent }} /></div>
        </div>
        {tone && <Badge T={T} tone={tone}>{nd.label} soon</Badge>}
        <Badge T={T} tone={stageTone(T, sOf(g), g.stage)}>{g.stage}</Badge>
      </div>
    );
  };

  // --- Due Next: incomplete checklist items across active grants, soonest first ---
  const dueNext = (() => {
    const out = [];
    for (const g of active) {
      const cl = g.checklist || {};
      for (const [section, arr] of Object.entries(cl)) {
        for (const item of (arr || [])) {
          if (!item.done && item.due) out.push({ grant: g, label: item.label || item.text || "Task", due: item.due, dleft: daysUntil(item.due) });
        }
      }
    }
    return out.sort((a, b) => (dayStart(a.due) || 0) - (dayStart(b.due) || 0)).slice(0, 5);
  })();
  const dotColor = (d) => d < 0 ? T.red : d <= 7 ? T.orange : T.green;

  // --- cross-grant budget roll-up ---
  const budgetRows = active.map((g) => {
    const approved = grantBudgetTotal(g), spent = grantBudgetSpent(g);
    return { g, approved, spent, remaining: approved - spent, pct: approved > 0 ? Math.round((spent / approved) * 100) : 0, over: spent > approved && approved > 0 };
  }).filter((r) => r.approved > 0 || r.spent > 0);
  const totApproved = budgetRows.reduce((a, r) => a + r.approved, 0);
  const totSpent = budgetRows.reduce((a, r) => a + r.spent, 0);
  const flaggedCount = budgetRows.filter((r) => r.over).length;
  const barColor = (pct) => pct > 100 ? T.red : pct >= 85 ? T.orange : T.green;

  return (
    <Page T={T} title="Grants" help={HELP.grants} sub="Applications through the pipeline, a library of every grant you hear about, funders, reporting and compliance."
      action={<><button onClick={() => setShowSettings(true)} style={btn(T, "secondary")}>Default template</button><button onClick={() => setShowBoiler(true)} style={btn(T, "secondary")}>Boilerplate</button><button onClick={() => setEditing(blank())} style={btn(T, "secondary")}>+ New grant</button><button data-start-from-library onClick={() => setPicking(true)} style={btn(T)}>Start from library</button></>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }} data-grant-views>
        {[["list", `Applications (${gs.length})`], ["library", `Grant library (${opps.length})`], ["funders", "Funders"], ["budget", "Budget overview"]].map(([id, label]) =>
          <button key={id} data-grant-view={id} onClick={() => setView(id)} style={btn(T, view === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>
      {view === "library" ? <GrantLibrary T={T} opps={opps} onOpen={setOppSel} onAdd={() => setOppEditing(blankOpp())}
        onImported={(next, steps) => { setOpps(next); const a = steps.filter((x) => x.kind === "new").length, u = steps.filter((x) => x.kind === "update").length; appAlert(`Imported: ${a} added, ${u} updated.`); }} />
      : view === "funders" ? <FundersList T={T} entries={fIndex} statsOf={statsOf} onOpen={setFunderSel} onAdd={() => setFunderSel("new")} />
      : gs.length === 0 ? (
        <Panel T={T}><div style={{ textAlign: "center", padding: "36px 20px", color: T.textMuted }}><div style={{ fontSize: 30, marginBottom: 8, opacity: 0.5 }}>📜</div><div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>No grants yet</div><div style={{ fontSize: 13, marginTop: 4 }}>Add a grant to start tracking it through the pipeline, or open the Grant library and choose Start application on an opportunity.</div></div></Panel>
      ) : (
        <>
          {/* Due Next strip */}
          {dueNext.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
              {dueNext.map((t, i) => (
                <button key={i} onClick={() => setSel(t.grant.id)} style={{ flex: "1 1 200px", textAlign: "left", display: "flex", alignItems: "center", gap: 9, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "8px 11px", cursor: "pointer" }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: dotColor(t.dleft), flexShrink: 0 }} />
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "block", fontSize: 12.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.label}</span>
                    <span style={{ display: "block", fontSize: 11, color: T.textMuted }}>{t.grant.funder} · {t.dleft < 0 ? `${-t.dleft}d overdue` : t.dleft === 0 ? "due today" : `in ${t.dleft}d`}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {view === "list" ? (
            <>
              <div className="stat-row" style={statRow}>
                <Stat T={T} n={active.length} l="Active grants" />
                <Stat T={T} n={money(pending)} l="Pending (with funders)" tone={pending ? T.accent : undefined} />
                <Stat T={T} n={money(awarded)} l="Awarded" tone={awarded ? T.green : undefined} />
              </div>
              <Panel T={T} title={`Active (${active.length})`}>{active.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No active grants.</p> : active.map(row)}</Panel>
              {closed.length > 0 && <Panel T={T} title={`Closed & declined (${closed.length})`}>{closed.map(row)}</Panel>}
            </>
          ) : (
            <>
              <div className="stat-row" style={statRow}>
                <Stat T={T} n={money(totApproved)} l="Total approved" />
                <Stat T={T} n={money(totSpent)} l="Total spent" tone={totSpent ? T.accent : undefined} />
                <Stat T={T} n={money(totApproved - totSpent)} l="Remaining" tone={(totApproved - totSpent) < 0 ? T.red : undefined} />
                <Stat T={T} n={flaggedCount} l="Over budget" tone={flaggedCount > 0 ? T.red : undefined} />
              </div>
              <Panel T={T} title="Spending by grant">
                {budgetRows.length === 0 ? (
                  <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No grants with a budget yet. Add approved and spent amounts in a grant's Budget tab.</p>
                ) : budgetRows.map((r) => (
                  <div key={r.g.id} onClick={() => setSel(r.g.id)} className="hrow" style={{ display: "flex", alignItems: "center", gap: 14, padding: "11px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, cursor: "pointer", background: T.surface }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.g.funder}{r.g.program ? ` — ${r.g.program}` : ""}</div>
                      <div style={{ height: 6, background: T.surfaceAlt, borderRadius: 3, overflow: "hidden", marginTop: 6 }}><div style={{ width: `${Math.min(100, r.pct)}%`, height: "100%", background: barColor(r.pct) }} /></div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0, fontSize: 12.5 }}>
                      <div style={{ fontFamily: "ui-monospace,monospace", color: r.over ? T.red : T.text }}>{money(r.spent)} / {money(r.approved)}</div>
                      <div style={{ fontSize: 11, color: r.over ? T.red : T.textMuted }}>{r.pct}%{r.over ? " · over" : ""}</div>
                    </div>
                  </div>
                ))}
              </Panel>
            </>
          )}
        </>
      )}
    </Page>
  );
}
function GrantDetail({ T, grant: g, update, boiler, cfg, addPayment, onEdit, onBack, onDelete }) {
  const C = grantStructure(g, cfg);
  const DL = C.deadlines || []; const NAR = C.narrative || []; const STAGES = (C.stages || []).map((s) => s.name);
  const [tab, setTab] = useState("overview");
  const [wizard, setWizard] = useState(false);
  const [structEdit, setStructEdit] = useState(false);
  const cstats = grantChecklistStats(g);
  const setStage = (stage) => {
    update({ stage }); // clicking the current stage again re-offers recording an award that was declined earlier
    offerAwardIncome(g, stage, C, addPayment, update);
  };
  // the wizard edits the grant directly; route its stage changes through setStage so awards reach income
  const wizUpdate = (p) => { if (p.stage !== undefined && p.stage !== g.stage) { const { stage, ...rest } = p; if (Object.keys(rest).length) update(rest); setStage(stage); } else update(p); };
  const exportICS = () => {
    const has = DL.some((d) => g.deadlines && g.deadlines[d.key]);
    if (!has) { appAlert("No deadlines set yet. Add deadlines on the Overview tab first."); return; }
    downloadText(`grant-${(g.funder || "deadlines").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.ics`, grantToICS(g, DL), "text/calendar");
  };
  const printSummary = () => printHTML(`Grant — ${g.funder}`, grantPrintHTML(g, C));

  if (wizard) return <GrantWizard T={T} grant={g} update={wizUpdate} boiler={boiler} cfg={C} onExit={() => setWizard(false)} onFinish={() => { setWizard(false); setTab("overview"); }} />;
  if (structEdit) return <GrantStructureEdit T={T} grant={g} cfg={C} update={update} onBack={() => setStructEdit(false)} />;

  const tabs = [["overview", "Overview"], ["narrative", "Narrative"], ["budget", "Budget"], ["checklist", "Checklist"], ["reporting", "Reporting & compliance"], ["tasks", "Tasks"], ["notes", "Notes"]];
  return (
    <Page T={T} title={g.funder || "Grant"} sub={g.program || "Grant application"} back={onBack}
      action={<>
        <button onClick={onDelete} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red + "55" }}>Delete</button>
        <button onClick={exportICS} style={btn(T, "secondary")}>Add to calendar</button>
        <button onClick={() => setWizard(true)} style={btn(T, "secondary")}>🧙 Wizard</button>
        <button onClick={() => setStructEdit(true)} style={btn(T, "secondary")}>Customize</button>
        <button onClick={printSummary} style={btn(T, "secondary")}>Print</button>
        <button onClick={onEdit} style={btn(T, "secondary")}>Edit details</button>
      </>}>
      <Panel T={T} title="Status">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {STAGES.map((s) => (
            <button key={s} onClick={() => setStage(s)} style={{ ...btn(T, g.stage === s ? "primary" : "secondary", "sm"), ...(g.stage === s ? { background: stageTone(T, C, s), borderColor: stageTone(T, C, s) } : {}) }}>{s}</button>
          ))}
        </div>
        <div style={{ marginTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.textMuted, marginBottom: 5 }}><span>Checklist progress</span><span>{cstats.done} / {cstats.total} · {cstats.pct}%</span></div>
          <div style={{ height: 7, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden" }}><div style={{ width: `${cstats.pct}%`, height: "100%", background: cstats.pct === 100 ? T.green : T.accent }} /></div>
        </div>
      </Panel>

      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} data-grant-tab={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "overview" && (
        <div className="two-col" style={two}>
          <Panel T={T} title="Funder information">
            <KV T={T} k="Funder" v={g.funder} />
            <KV T={T} k="Type" v={g.funderType || "—"} />
            {g.program && <KV T={T} k="Program" v={g.program} />}
            {g.contact && <KV T={T} k="Program officer" v={g.contact} />}
            {g.website && <KV T={T} k="Website" v={g.website} />}
            {g.appLink && <KV T={T} k="Application link" v={g.appLink} />}
          </Panel>
          <Panel T={T} title="Grant details">
            <KV T={T} k="Amount requested" v={g.amount > 0 ? money(g.amount) : "TBD"} />
            <KV T={T} k="Amount awarded" v={g.amountAwarded > 0 ? money(g.amountAwarded) : "—"} />
            <KV T={T} k="Stage" v={<Badge T={T} tone={stageTone(T, C, g.stage)}>{g.stage}</Badge>} />
            {g.recorded && <KV T={T} k="Award" v={<Badge T={T} tone={T.green}>recorded as income</Badge>} />}
          </Panel>
          <div style={{ gridColumn: "1 / -1" }}>
            <Panel T={T} title="Deadlines" head={<button onClick={exportICS} style={linkBtn(T)}>Add to calendar (.ics)</button>}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12 }}>
                {DL.map((d) => (
                  <Field key={d.key} T={T} label={d.label} value={(g.deadlines || {})[d.key] || ""} onChange={(v) => update({ deadlines: { ...(g.deadlines || {}), [d.key]: v } })} type="date" />
                ))}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "narrative" && (
        <>
          {NAR.map((n) => (
            <Panel T={T} key={n.key} title={n.label}>
              <p style={{ fontSize: 12, color: T.textDim, margin: "0 0 8px" }}>{n.hint}</p>
              <textarea value={(g.narrative || {})[n.key] || ""} onChange={(e) => update({ narrative: { ...(g.narrative || {}), [n.key]: e.target.value } })} rows={6} style={{ width: "100%", minHeight: 140, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
              {boiler && boiler.filter((b) => b.text).length > 0 && (
                <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600 }}>Insert:</span>
                  {boiler.filter((b) => b.text).map((b) => <button key={b.id} onClick={() => update({ narrative: { ...(g.narrative || {}), [n.key]: ((g.narrative || {})[n.key] || "") + ((g.narrative || {})[n.key] ? "\n\n" : "") + b.text } })} style={btn(T, "secondary", "sm")}>+ {b.label}</button>)}
                </div>
              )}
            </Panel>
          ))}
        </>
      )}

      {tab === "budget" && <GrantBudget T={T} g={g} update={update} />}

      {tab === "checklist" && <GrantChecklist T={T} g={g} update={update} />}

      {tab === "reporting" && <GrantCompliance T={T} g={g} update={update} />}

      {tab === "tasks" && <GrantTasks T={T} g={g} />}

      {tab === "notes" && (
        <Panel T={T} title="Notes">
          <textarea value={g.notes || ""} onChange={(e) => update({ notes: e.target.value })} rows={8} style={{ width: "100%", minHeight: 180, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        </Panel>
      )}
    </Page>
  );
}
// reusable budget editor — tracks approved vs. spent vs. remaining per category.
// The existing `amount` field is treated as the approved amount (backward
// compatible); `spent` is new and defaults to 0.
function GrantBudget({ T, g, update }) {
  const items = g.budget?.lineItems || [];
  const setItems = (lineItems) => update({ budget: { ...(g.budget || {}), lineItems } });
  const setBudget = (k, v) => update({ budget: { ...(g.budget || {}), [k]: v } });
  const addItem = () => setItems([...items, { id: "li" + Date.now(), category: "", desc: "", amount: 0, spent: 0, note: "" }]);
  const editItem = (id, patch) => setItems(items.map((l) => l.id === id ? { ...l, ...patch } : l));
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "6px 8px", fontSize: 13, color: T.text, outline: "none", width: "100%", boxSizing: "border-box" };
  const numInp = { ...inp, textAlign: "right", fontFamily: "ui-monospace,monospace" };
  const totApproved = items.reduce((a, l) => a + (Number(l.amount) || 0), 0);
  const totSpent = items.reduce((a, l) => a + (Number(l.spent) || 0), 0);
  const totRemaining = totApproved - totSpent;
  const overBudget = totSpent > totApproved && totApproved > 0;
  const remColor = (r) => r < 0 ? T.red : T.text;
  return (
    <>
      {overBudget && (
        <div style={{ background: T.redSoft, border: `1px solid ${T.red}`, color: T.red, borderRadius: T.radiusMd, padding: "9px 13px", fontSize: 13, marginBottom: 12, fontWeight: 600 }}>
          ⚠ Over budget by {money(totSpent - totApproved)} — spent {money(totSpent)} of {money(totApproved)} approved.
        </div>
      )}
      <Panel T={T} title="Budget line items" head={<button onClick={addItem} style={btn(T, "secondary", "sm")}>+ Add line</button>}>
        {items.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No line items yet. Add the costs this grant would cover.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Category", "Description", "Approved", "Spent", "Remaining", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {items.map((l) => {
                const rem = (Number(l.amount) || 0) - (Number(l.spent) || 0);
                return (
                  <tr key={l.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T}><input value={l.category} onChange={(e) => editItem(l.id, { category: e.target.value })} style={inp} /></Td>
                    <Td T={T}><input value={l.desc} onChange={(e) => editItem(l.id, { desc: e.target.value })} style={inp} /></Td>
                    <Td T={T}><input type="number" value={l.amount} onChange={(e) => editItem(l.id, { amount: Number(e.target.value) || 0 })} style={numInp} /></Td>
                    <Td T={T}><input type="number" value={l.spent || 0} onChange={(e) => editItem(l.id, { spent: Number(e.target.value) || 0 })} style={numInp} /></Td>
                    <Td T={T}><span style={{ fontFamily: "ui-monospace,monospace", color: remColor(rem) }}>{money(rem)}</span></Td>
                    <Td T={T}><button onClick={() => { const drop = () => setItems(items.filter((x) => x.id !== l.id)); if (l.category || l.desc || Number(l.amount) || Number(l.spent)) appConfirm(`Remove the budget line “${l.category || l.desc || "untitled"}” (${money(Number(l.amount) || 0)} approved, ${money(Number(l.spent) || 0)} spent)?`).then((ok) => { if (ok) drop(); }); else drop(); }} style={{ ...linkBtn(T), color: T.red }}>✕</button></Td>
                  </tr>
                );
              })}
              <tr>
                <Td T={T}><strong style={{ color: T.text }}>Total</strong></Td>
                <Td T={T}></Td>
                <Td T={T}><strong style={{ color: T.text, fontFamily: "ui-monospace,monospace" }}>{money(totApproved)}</strong></Td>
                <Td T={T}><strong style={{ color: T.text, fontFamily: "ui-monospace,monospace" }}>{money(totSpent)}</strong></Td>
                <Td T={T}><strong style={{ color: remColor(totRemaining), fontFamily: "ui-monospace,monospace" }}>{money(totRemaining)}</strong></Td>
                <Td T={T}></Td>
              </tr>
            </tbody>
          </table>
        )}
      </Panel>
      <div className="two-col" style={two}>
        <Panel T={T} title="Other funding sources">
          <textarea value={g.budget?.otherFunding || ""} onChange={(e) => setBudget("otherFunding", e.target.value)} rows={4} placeholder="Committed and pending funds from other sources…" style={{ width: "100%", minHeight: 100, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </Panel>
        <Panel T={T} title="Sustainability plan">
          <textarea value={g.budget?.sustainability || ""} onChange={(e) => setBudget("sustainability", e.target.value)} rows={4} placeholder="How the work continues after the grant ends…" style={{ width: "100%", minHeight: 100, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} />
        </Panel>
      </div>
    </>
  );
}
// reusable sectioned checklist editor (also used inside the wizard, optionally filtered to one section)
function GrantChecklist({ T, g, update, onlySection }) {
  const cl = g.checklist || {};
  const [adds, setAdds] = useState({});
  const sections = onlySection ? [onlySection] : Object.keys(cl);
  const toggle = (sec, idx) => update({ checklist: { ...cl, [sec]: (cl[sec] || []).map((it, i) => i === idx ? { ...it, done: !it.done } : it) } });
  const addItem = (sec) => { const v = (adds[sec] || "").trim(); if (!v) return; update({ checklist: { ...cl, [sec]: [...(cl[sec] || []), { label: v, done: false, custom: true }] } }); setAdds({ ...adds, [sec]: "" }); };
  const removeItem = (sec, idx) => update({ checklist: { ...cl, [sec]: (cl[sec] || []).filter((_, i) => i !== idx) } });
  return (
    <>
      {sections.map((sec) => {
        const items = cl[sec] || []; const done = items.filter((i) => i.done).length;
        return (
          <Panel T={T} key={sec} title={sec} head={<span style={{ fontSize: 12, color: T.textMuted }}>{done} / {items.length}</span>}>
            {items.map((it, idx) => (
              <div key={idx} className="hrow" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
                <input type="checkbox" checked={!!it.done} onChange={() => toggle(sec, idx)} style={{ width: 16, height: 16, accentColor: T.green }} />
                <span style={{ flex: 1, fontSize: 13.5, color: it.done ? T.textDim : T.text, textDecoration: it.done ? "line-through" : "none" }}>{it.label}</span>
                {it.custom && <button onClick={() => removeItem(sec, idx)} style={{ ...linkBtn(T), color: T.red }}>✕</button>}
              </div>
            ))}
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <input value={adds[sec] || ""} onChange={(e) => setAdds({ ...adds, [sec]: e.target.value })} onKeyDown={(e) => e.key === "Enter" && addItem(sec)} placeholder="+ Add custom item" style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text, outline: "none" }} />
              <button onClick={() => addItem(sec)} style={btn(T, "secondary", "sm")}>Add</button>
            </div>
          </Panel>
        );
      })}
    </>
  );
}
// guided wizard over the same grant data — steps built from config
function GrantWizard({ T, grant: g, update, boiler, cfg, onExit, onFinish }) {
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const NAR = C.narrative || []; const DL = C.deadlines || []; const STAGES = (C.stages || []).map((s) => s.name);
  const sectionSteps = (C.checklist || []).map((s) => s.section);
  const steps = ["Basics", ...sectionSteps, "Budget", "Review"];
  const [step, setStep] = useState(0);
  const label = steps[step];
  const last = step === steps.length - 1;
  const set = (k, v) => update({ [k]: v });
  const narForSection = (sec) => NAR.find((n) => n.label.toLowerCase().includes(sec.toLowerCase().split(" ")[0]) || sec.toLowerCase().includes(n.label.toLowerCase().split(" ")[0]));
  const narBox = (n) => {
    return (
      <Panel T={T} title={n.label}>
        <p style={{ fontSize: 12, color: T.textDim, margin: "0 0 8px" }}>{n.hint}</p>
        <textarea value={(g.narrative || {})[n.key] || ""} onChange={(e) => update({ narrative: { ...(g.narrative || {}), [n.key]: e.target.value } })} rows={6} style={{ width: "100%", minHeight: 130, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "12px 14px", fontSize: 13.5, color: T.text, lineHeight: 1.6, resize: "vertical", outline: "none", fontFamily: "inherit", boxSizing: "border-box" }} />
        {boiler && boiler.filter((b) => b.text).length > 0 && (
          <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600 }}>Insert:</span>
            {boiler.filter((b) => b.text).map((b) => <button key={b.id} onClick={() => update({ narrative: { ...(g.narrative || {}), [n.key]: ((g.narrative || {})[n.key] || "") + ((g.narrative || {})[n.key] ? "\n\n" : "") + b.text } })} style={btn(T, "secondary", "sm")}>+ {b.label}</button>)}
          </div>
        )}
      </Panel>
    );
  };
  const cstats = grantChecklistStats(g);
  let body;
  if (label === "Basics") body = (
    <Panel T={T} title="Basics">
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        <Field T={T} label="Funder / foundation" value={g.funder} onChange={(v) => set("funder", v)} w={2} />
        <Field T={T} label="Program / project" value={g.program} onChange={(v) => set("program", v)} w={2} />
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
        <Select T={T} label="Funder type" value={g.funderType} onChange={(v) => set("funderType", v)} options={withCurrent(C.funderTypes || [], g.funderType, "not in the list")} />
        <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={withCurrent(STAGES, g.stage, "not in this grant’s stages")} />
        <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginTop: 12 }}>
        {DL.map((d) => <Field key={d.key} T={T} label={d.label} value={(g.deadlines || {})[d.key] || ""} onChange={(v) => update({ deadlines: { ...(g.deadlines || {}), [d.key]: v } })} type="date" />)}
      </div>
    </Panel>
  );
  else if (label === "Budget") body = <GrantBudget T={T} g={g} update={update} />;
  else if (label === "Review") body = (
    <Panel T={T} title="Review">
      <KV T={T} k="Funder" v={g.funder || "—"} />
      <KV T={T} k="Amount requested" v={g.amount > 0 ? money(g.amount) : "TBD"} />
      {DL.filter((d) => (g.deadlines || {})[d.key]).map((d) => <KV key={d.key} T={T} k={d.label} v={fmtDate(g.deadlines[d.key])} />)}
      <KV T={T} k="Budget total" v={money(grantBudgetTotal(g))} />
      <KV T={T} k="Checklist" v={`${cstats.done} / ${cstats.total} (${cstats.pct}%)`} />
      {NAR.map((n) => <KV key={n.key} T={T} k={n.label} v={(g.narrative || {})[n.key] ? "✓ drafted" : "— empty"} />)}
      <p style={tiny(T)}>Everything's saved as you go. Finish to return to the full editor.</p>
    </Panel>
  );
  else {
    const n = narForSection(label);
    body = (
      <>
        {n && narBox(n)}
        {/eval/i.test(label) && <Panel T={T} title="Success metrics"><textarea value={g.metrics || ""} onChange={(e) => set("metrics", e.target.value)} rows={4} placeholder="What numbers/outcomes will you track and report?" style={{ width: "100%", minHeight: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", boxSizing: "border-box" }} /></Panel>}
        {/attach/i.test(label) && <Panel T={T} title="Documents"><p style={{ fontSize: 13, color: T.textMuted, margin: 0, lineHeight: 1.6 }}>Attach supporting documents (501(c)(3) letter, board list, financials) to the relevant contact under Contacts → Attachments, or keep them with your application files. Check off the items below as you gather them.</p></Panel>}
        <GrantChecklist T={T} g={g} update={update} onlySection={label} />
      </>
    );
  }
  return (
    <Page T={T} title={`Wizard: ${g.funder || "New grant"}`} sub={`Step ${step + 1} of ${steps.length} — ${label}`} back={onExit}
      action={<button onClick={onExit} style={btn(T, "secondary")}>Exit wizard</button>}>
      <Panel T={T}>
        <div style={{ height: 7, background: T.surfaceAlt, borderRadius: 4, overflow: "hidden", marginBottom: 12 }}><div style={{ width: `${Math.round(((step + 1) / steps.length) * 100)}%`, height: "100%", background: T.accent }} /></div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {steps.map((s, i) => (
            <button key={s} onClick={() => setStep(i)} style={{ border: "none", background: "transparent", cursor: "pointer", fontSize: 12, fontWeight: i === step ? 800 : 600, color: i === step ? T.accent : i < step ? T.green : T.textDim }}>{s}{i < steps.length - 1 ? " ›" : ""}</button>
          ))}
        </div>
      </Panel>
      {body}
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginTop: 4 }}>
        <button onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} style={{ ...btn(T, "secondary"), opacity: step === 0 ? 0.4 : 1 }}>← Previous</button>
        {last ? <button onClick={onFinish} style={btn(T)}>Finish &amp; save</button> : <button onClick={() => setStep(step + 1)} style={btn(T)}>Next →</button>}
      </div>
    </Page>
  );
}
function GrantEdit({ T, init, cfg, onSave, onCancel }) {
  const C = grantStructure(init, cfg);
  const [g, setG] = useState(init);
  const set = (k, v) => setG({ ...g, [k]: v });
  return (
    <Page T={T} title={init.funder ? `Edit ${init.funder}` : "New grant"} sub="Funder, amount, stage, and contact details." back={onCancel}>
      <Panel T={T} title="Funder & details">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Funder / foundation" value={g.funder} onChange={(v) => set("funder", v)} placeholder="e.g. Moody Foundation" w={2} />
          <Field T={T} label="Program / project" value={g.program} onChange={(v) => set("program", v)} placeholder="e.g. Archive digitization" w={2} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Select T={T} label="Funder type" value={g.funderType} onChange={(v) => set("funderType", v)} options={withCurrent(C.funderTypes || [], g.funderType, "not in the list")} />
          <Select T={T} label="Stage" value={g.stage} onChange={(v) => set("stage", v)} options={withCurrent((C.stages || []).map((s) => s.name), g.stage, "not in this grant’s stages")} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Amount requested ($)" value={String(g.amount)} onChange={(v) => set("amount", Number(v) || 0)} type="number" />
          <Field T={T} label="Amount awarded ($)" value={String(g.amountAwarded || 0)} onChange={(v) => set("amountAwarded", Number(v) || 0)} type="number" />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Funder website" value={g.website} onChange={(v) => set("website", v)} placeholder="https://" w={2} />
          <Field T={T} label="Application link" value={g.appLink} onChange={(v) => set("appLink", v)} placeholder="https://" w={2} />
        </div>
        <div style={{ marginTop: 12 }}><Field T={T} label="Program officer (name / email)" value={g.contact} onChange={(v) => set("contact", v)} /></div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
          <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
          <button onClick={() => onSave(g)} disabled={!g.funder.trim()} style={{ ...btn(T), opacity: g.funder.trim() ? 1 : 0.5 }}>Save grant</button>
        </div>
      </Panel>
    </Page>
  );
}
function GrantBoilerplate({ T, boiler, setBoiler, onBack }) {
  const edit = (id, patch) => setBoiler(boiler.map((b) => b.id === id ? { ...b, ...patch } : b));
  const add = () => setBoiler([...boiler, { id: "gb" + Date.now(), label: "New section", text: "" }]);
  const remove = (id) => { appConfirm("Remove this boilerplate section?").then((ok) => { if (ok) setBoiler(boiler.filter((b) => b.id !== id)); }); };
  return (
    <Page T={T} help={HELP.boilerplate} title="Grant boilerplate" sub="Reusable organization text that grant applications commonly need. Fill these in once and insert them into any grant narrative." back={onBack}
      action={<button onClick={add} style={btn(T)}>+ Add section</button>}>
      {boiler.map((b) => (
        <Panel T={T} key={b.id} title={null} head={null}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}>
            <input value={b.label} onChange={(e) => edit(b.id, { label: e.target.value })} style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, fontWeight: 700, color: T.text, outline: "none" }} />
            <button onClick={() => remove(b.id)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
          </div>
          <textarea value={b.text} onChange={(e) => edit(b.id, { text: e.target.value })} rows={3} placeholder={`Your ${b.label.toLowerCase()}…`} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 12px", fontSize: 13.5, color: T.text, outline: "none", fontFamily: "inherit", resize: "vertical", lineHeight: 1.6, boxSizing: "border-box" }} />
        </Panel>
      ))}
      <p style={tiny(T)}>These appear as insert buttons under a grant's narrative. Common sections: mission, EIN, organization history, annual budget, and board list.</p>
    </Page>
  );
}
// ── Grant framework customization: stages, deadlines, narrative, checklist, funder types ──
function GrantSettings({ T, cfg, setCfg, onBack }) {
  const [tab, setTab] = useState("stages");
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const update = (patch) => setCfg({ ...C, ...patch });
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const TONES = ["orange", "green", "red", "accent", "purple", "muted"];
  const toneColor = (t) => TONE_MAP(T)[t] || T.orange;

  // ── stages ──
  const stages = C.stages || [];
  const moveStage = (i, dir) => { const a = [...stages]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; update({ stages: a }); };
  const renameIn = (list, from, to) => (list || []).map((x) => x === from ? to : x);
  const editStage = (i, patch) => { const old = stages[i].name; const ren = patch.name !== undefined && patch.name !== old;
    update({ stages: stages.map((s, k) => k === i ? { ...s, ...patch } : s), ...(ren ? { awardedStages: renameIn(C.awardedStages, old, patch.name), closedStages: renameIn(C.closedStages, old, patch.name), pendingStages: renameIn(pendingStagesOf(C), old, patch.name) } : {}) }); };
  const addStage = () => update({ stages: [...stages, { name: "New stage", tone: "orange" }] });
  const removeStage = (i) => { if (stages.length <= 1) { appAlert("Keep at least one stage."); return; } update({ stages: stages.filter((_, k) => k !== i) }); };

  // ── deadlines (key stays stable; label editable) ──
  const deadlines = C.deadlines || [];
  const addDeadline = () => update({ deadlines: [...deadlines, { key: "dl" + Date.now(), label: "New deadline" }] });
  const editDeadline = (i, label) => update({ deadlines: deadlines.map((d, k) => k === i ? { ...d, label } : d) });
  const removeDeadline = (i) => { appConfirm("Remove this deadline type? Dates already entered on grants under this type stay stored but won't show.").then((ok) => { if (ok) update({ deadlines: deadlines.filter((_, k) => k !== i) }); }); };

  // ── narrative sections ──
  const narrative = C.narrative || [];
  const addNarrative = () => update({ narrative: [...narrative, { key: "nar" + Date.now(), label: "New section", hint: "" }] });
  const editNar = (i, patch) => update({ narrative: narrative.map((n, k) => k === i ? { ...n, ...patch } : n) });
  const removeNar = (i) => { appConfirm("Remove this narrative section?").then((ok) => { if (ok) update({ narrative: narrative.filter((_, k) => k !== i) }); }); };

  // ── checklist template ──
  const checklist = C.checklist || [];
  const uniqueSection = (base) => { let n = base, k = 2; while (checklist.some((s) => s.section === n)) n = `${base} ${k++}`; return n; };
  const addSection = () => update({ checklist: [...checklist, { section: uniqueSection("New section"), items: [] }] });
  const editSection = (i, section) => update({ checklist: checklist.map((s, k) => k === i ? { ...s, section } : s) });
  const removeSection = (i) => { appConfirm("Remove this checklist section and its items?").then((ok) => { if (ok) update({ checklist: checklist.filter((_, k) => k !== i) }); }); };
  const addItem = (si) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: [...s.items, "New item"] } : s) });
  const editItem = (si, ii, val) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.map((it, j) => j === ii ? val : it) } : s) });
  const removeItem = (si, ii) => update({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.filter((_, j) => j !== ii) } : s) });

  // ── funder types ──
  const funderTypes = C.funderTypes || [];
  const addFunder = () => update({ funderTypes: [...funderTypes, "New type"] });
  const editFunder = (i, val) => update({ funderTypes: funderTypes.map((f, k) => k === i ? val : f) });
  const removeFunder = (i) => update({ funderTypes: funderTypes.filter((_, k) => k !== i) });

  const resetAll = () => { appConfirm("Reset the grant framework to defaults? Your existing grants keep their data; only the templates for new grants and the labels/stages change back.").then((ok) => { if (ok) setCfg(JSON.parse(JSON.stringify(DEFAULT_GRANT_CONFIG))); }); };

  const tabs = [["stages", "Pipeline"], ["deadlines", "Deadlines"], ["narrative", "Narrative"], ["checklist", "Checklist"], ["funders", "Funder types"]];
  return (
    <Page T={T} title="Default grant template" sub="The starting structure for new grants — pipeline stages, deadline types, narrative sections, checklist, and funder types. Each grant gets its own copy when created and can be customized independently afterward." back={onBack}
      action={<button onClick={resetAll} style={{ ...btn(T, "secondary"), color: T.red }}>Reset to defaults</button>}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "stages" && (
        <Panel T={T} title="Pipeline stages" head={<button onClick={addStage} style={btn(T, "secondary", "sm")}>+ Add stage</button>}>
          <p style={tiny(T)}>The stages a grant moves through. Reorder with the arrows; pick a color for each. The first stage is where new grants start; a stage colored green and named the first "won" stage records income when reached.</p>
          {stages.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button onClick={() => moveStage(i, -1)} disabled={i === 0} style={{ ...linkBtn(T), opacity: i === 0 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▲</button>
                <button onClick={() => moveStage(i, 1)} disabled={i === stages.length - 1} style={{ ...linkBtn(T), opacity: i === stages.length - 1 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▼</button>
              </div>
              <input value={s.name} onChange={(e) => editStage(i, { name: e.target.value })} style={{ ...inp, flex: 1 }} />
              <select value={s.tone} onChange={(e) => editStage(i, { tone: e.target.value })} style={{ ...inp, width: 110 }}>
                {TONES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: toneColor(s.tone), flexShrink: 0 }} />
              <button onClick={() => removeStage(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <div>
              <label style={lblS(T)}>"Awarded" stages (count toward awarded $)</label>
              <input value={(C.awardedStages || []).join(", ")} onChange={(e) => update({ awardedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} />
            </div>
            <div>
              <label style={lblS(T)}>"Closed/declined" stages (move to closed list)</label>
              <input value={(C.closedStages || []).join(", ")} onChange={(e) => update({ closedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} />
            </div>
            <div>
              <label style={lblS(T)}>"Pending" stages (waiting on the funder)</label>
              <input value={pendingStagesOf(C).join(", ")} onChange={(e) => update({ pendingStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} />
            </div>
          </div>
        </Panel>
      )}

      {tab === "deadlines" && (
        <Panel T={T} title="Deadline types" head={<button onClick={addDeadline} style={btn(T, "secondary", "sm")}>+ Add deadline</button>}>
          <p style={tiny(T)}>The kinds of deadlines each grant tracks. These appear on the Overview tab and feed the calendar and .ics export.</p>
          {deadlines.map((d, i) => (
            <div key={d.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={d.label} onChange={(e) => editDeadline(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeDeadline(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}

      {tab === "narrative" && (
        <Panel T={T} title="Narrative sections" head={<button onClick={addNarrative} style={btn(T, "secondary", "sm")}>+ Add section</button>}>
          <p style={tiny(T)}>The sections of the grant narrative, each with a guiding hint shown under its heading.</p>
          {narrative.map((n, i) => (
            <div key={n.key} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input value={n.label} onChange={(e) => editNar(i, { label: e.target.value })} placeholder="Section title" style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeNar(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
              </div>
              <input value={n.hint} onChange={(e) => editNar(i, { hint: e.target.value })} placeholder="Guiding hint (optional)" style={{ ...inp, width: "100%" }} />
            </div>
          ))}
        </Panel>
      )}

      {tab === "checklist" && (
        <>
          <p style={tiny(T)}>The default checklist every new grant starts with, grouped into sections. Each section also becomes a wizard step. Changing this doesn't alter checklists on existing grants.</p>
          {checklist.map((s, si) => (
            <Panel T={T} key={si} title={null} head={null}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <input value={s.section} onChange={(e) => editSection(si, e.target.value)} style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeSection(si)} style={{ ...linkBtn(T), color: T.red }}>Remove section</button>
              </div>
              {s.items.map((it, ii) => (
                <div key={ii} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                  <span style={{ color: T.textDim, fontSize: 12 }}>•</span>
                  <input value={it} onChange={(e) => editItem(si, ii, e.target.value)} style={{ ...inp, flex: 1 }} />
                  <button onClick={() => removeItem(si, ii)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
                </div>
              ))}
              <button onClick={() => addItem(si)} style={btn(T, "secondary", "sm")}>+ Add item</button>
            </Panel>
          ))}
          <button onClick={addSection} style={btn(T)}>+ Add section</button>
        </>
      )}

      {tab === "funders" && (
        <Panel T={T} title="Funder types" head={<button onClick={addFunder} style={btn(T, "secondary", "sm")}>+ Add type</button>}>
          <p style={tiny(T)}>The funder categories available when adding a grant.</p>
          {funderTypes.map((f, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={f} onChange={(e) => editFunder(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeFunder(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}
    </Page>
  );
}
// ── per-grant structure editor: edits THIS grant's structure + reconciles its data ──
function GrantStructureEdit({ T, grant: g, cfg, update, onBack }) {
  const [tab, setTab] = useState("stages");
  const S = grantStructure(g, cfg || DEFAULT_GRANT_CONFIG); // an older grant without its own copy starts from YOUR default template (was: built-in defaults)
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" };
  const TONES = ["orange", "green", "red", "accent", "purple", "muted"];
  const toneColor = (t) => TONE_MAP(T)[t] || T.orange;
  // write a new structure; optionally reconcile grant data alongside
  const setStruct = (patch, dataPatch = {}) => update({ structure: { ...S, ...patch }, ...dataPatch });

  // ── stages ──
  const stages = S.stages || [];
  const moveStage = (i, dir) => { const a = [...stages]; const j = i + dir; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setStruct({ stages: a }); };
  const renameIn = (list, from, to) => (list || []).map((x) => x === from ? to : x);
  const editStage = (i, p) => { const old = stages[i].name; const ren = p.name !== undefined && p.name !== old;
    setStruct({ stages: stages.map((s, k) => k === i ? { ...s, ...p } : s), ...(ren ? { awardedStages: renameIn(S.awardedStages, old, p.name), closedStages: renameIn(S.closedStages, old, p.name), pendingStages: renameIn(pendingStagesOf(S), old, p.name) } : {}) },
      ren && g.stage === old ? { stage: p.name } : {}); };
  const addStage = () => setStruct({ stages: [...stages, { name: "New stage", tone: "orange" }] });
  const removeStage = (i) => { if (stages.length <= 1) { appAlert("Keep at least one stage."); return; } setStruct({ stages: stages.filter((_, k) => k !== i) }); };

  // ── deadlines (reconcile g.deadlines) ──
  const deadlines = S.deadlines || [];
  const addDeadline = () => { const key = "dl" + Date.now(); setStruct({ deadlines: [...deadlines, { key, label: "New deadline" }] }, { deadlines: { ...(g.deadlines || {}), [key]: "" } }); };
  const editDeadline = (i, label) => setStruct({ deadlines: deadlines.map((d, k) => k === i ? { ...d, label } : d) });
  const removeDeadline = (i) => { appConfirm("Remove this deadline type from this grant? Any date entered stays stored but won't show.").then((ok) => { if (ok) setStruct({ deadlines: deadlines.filter((_, k) => k !== i) }); }); };

  // ── narrative (reconcile g.narrative) ──
  const narrative = S.narrative || [];
  const addNar = () => { const key = "nar" + Date.now(); setStruct({ narrative: [...narrative, { key, label: "New section", hint: "" }] }, { narrative: { ...(g.narrative || {}), [key]: "" } }); };
  const editNar = (i, p) => setStruct({ narrative: narrative.map((n, k) => k === i ? { ...n, ...p } : n) });
  const removeNar = (i) => { appConfirm("Remove this narrative section from this grant?").then((ok) => { if (ok) setStruct({ narrative: narrative.filter((_, k) => k !== i) }); }); };

  // ── checklist (reconcile g.checklist) ──
  const checklist = S.checklist || [];
  const cl = g.checklist || {};
  const uniqueSection = (base) => { let n = base, k = 2; while (checklist.some((s) => s.section === n) || n in cl) n = `${base} ${k++}`; return n; };
  const addSection = () => { const name = uniqueSection("New section"); setStruct({ checklist: [...checklist, { section: name, items: [] }] }, { checklist: { ...cl, [name]: [] } }); };
  const renameSection = (i, name) => {
    const old = checklist[i].section;
    if (name !== old && (checklist.some((s, k) => k !== i && s.section === name) || name in cl)) return; // would merge into (and overwrite) another section
    const newCl = { ...cl }; if (old in newCl) { newCl[name] = newCl[old]; delete newCl[old]; }
    setStruct({ checklist: checklist.map((s, k) => k === i ? { ...s, section: name } : s) }, { checklist: newCl });
  };
  const removeSection = (i) => { appConfirm("Remove this checklist section from this grant?").then((ok) => { if (!ok) return; const old = checklist[i].section; const newCl = { ...cl }; delete newCl[old]; setStruct({ checklist: checklist.filter((_, k) => k !== i) }, { checklist: newCl }); }); };
  const addItem = (si) => { const sec = checklist[si].section; const newCl = { ...cl, [sec]: [...(cl[sec] || []), { label: "New item", done: false, custom: true }] }; setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: [...s.items, "New item"] } : s) }, { checklist: newCl }); };
  // A template item and this grant's checklist entry are matched by their text (and which
  // repeat of that text it is), not by position: the grant's own list can have items added,
  // removed or reordered from the checklist view, and matching by position used to rename,
  // or delete, the wrong entry (losing its ticked "done" state).
  const dataIndexFor = (si, ii) => {
    const sec = checklist[si].section; const label = checklist[si].items[ii];
    const nth = checklist[si].items.slice(0, ii).filter((x) => x === label).length;
    let seen = -1; return (cl[sec] || []).findIndex((it) => it && it.label === label && ++seen === nth);
  };
  const editItem = (si, ii, val) => { const sec = checklist[si].section; const di = dataIndexFor(si, ii); const items = [...(cl[sec] || [])]; if (di >= 0) items[di] = { ...items[di], label: val }; setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.map((it, j) => j === ii ? val : it) } : s) }, { checklist: { ...cl, [sec]: items } }); };
  const removeItem = (si, ii) => { const sec = checklist[si].section; const di = dataIndexFor(si, ii); const items = (cl[sec] || []).filter((_, j) => j !== di); setStruct({ checklist: checklist.map((s, k) => k === si ? { ...s, items: s.items.filter((_, j) => j !== ii) } : s) }, { checklist: { ...cl, [sec]: items } }); };

  // ── funder types ──
  const funderTypes = S.funderTypes || [];
  const addFunder = () => setStruct({ funderTypes: [...funderTypes, "New type"] });
  const editFunder = (i, val) => setStruct({ funderTypes: funderTypes.map((f, k) => k === i ? val : f) });
  const removeFunder = (i) => setStruct({ funderTypes: funderTypes.filter((_, k) => k !== i) });

  const tabs = [["stages", "Pipeline"], ["deadlines", "Deadlines"], ["narrative", "Narrative"], ["checklist", "Checklist"], ["funders", "Funder types"]];
  return (
    <Page T={T} title={`Customize: ${g.funder || "grant"}`} sub="This grant's own structure. Changes here affect only this grant, not the default template or other grants." back={onBack}>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {tabs.map(([id, label]) => <button key={id} onClick={() => setTab(id)} style={btn(T, tab === id ? "primary" : "secondary", "sm")}>{label}</button>)}
      </div>

      {tab === "stages" && (
        <Panel T={T} title="Pipeline stages" head={<button onClick={addStage} style={btn(T, "secondary", "sm")}>+ Add stage</button>}>
          <p style={tiny(T)}>This grant's pipeline. Reorder with arrows; pick a color each.</p>
          {stages.map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <button onClick={() => moveStage(i, -1)} disabled={i === 0} style={{ ...linkBtn(T), opacity: i === 0 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▲</button>
                <button onClick={() => moveStage(i, 1)} disabled={i === stages.length - 1} style={{ ...linkBtn(T), opacity: i === stages.length - 1 ? 0.3 : 1, padding: 0, lineHeight: 1 }}>▼</button>
              </div>
              <input value={s.name} onChange={(e) => editStage(i, { name: e.target.value })} style={{ ...inp, flex: 1 }} />
              <select value={s.tone} onChange={(e) => editStage(i, { tone: e.target.value })} style={{ ...inp, width: 110 }}>{TONES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
              <span style={{ width: 16, height: 16, borderRadius: 4, background: toneColor(s.tone), flexShrink: 0 }} />
              <button onClick={() => removeStage(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
          <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <div><label style={lblS(T)}>"Awarded" stages</label><input value={(S.awardedStages || []).join(", ")} onChange={(e) => setStruct({ awardedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} /></div>
            <div><label style={lblS(T)}>"Closed/declined" stages</label><input value={(S.closedStages || []).join(", ")} onChange={(e) => setStruct({ closedStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} /></div>
            <div><label style={lblS(T)}>"Pending" stages</label><input value={pendingStagesOf(S).join(", ")} onChange={(e) => setStruct({ pendingStages: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} style={{ ...inp, width: "100%" }} /></div>
          </div>
        </Panel>
      )}

      {tab === "deadlines" && (
        <Panel T={T} title="Deadline types" head={<button onClick={addDeadline} style={btn(T, "secondary", "sm")}>+ Add deadline</button>}>
          <p style={tiny(T)}>The deadlines this grant tracks. They feed its Overview tab, the calendar, and .ics export.</p>
          {deadlines.map((d, i) => (
            <div key={d.key} style={{ display: "flex", gap: 8, alignItems: "center", padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={d.label} onChange={(e) => editDeadline(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeDeadline(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}

      {tab === "narrative" && (
        <Panel T={T} title="Narrative sections" head={<button onClick={addNar} style={btn(T, "secondary", "sm")}>+ Add section</button>}>
          <p style={tiny(T)}>The narrative sections for this grant, each with a guiding hint.</p>
          {narrative.map((n, i) => (
            <div key={n.key} style={{ padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <input value={n.label} onChange={(e) => editNar(i, { label: e.target.value })} placeholder="Section title" style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeNar(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
              </div>
              <input value={n.hint} onChange={(e) => editNar(i, { hint: e.target.value })} placeholder="Guiding hint (optional)" style={{ ...inp, width: "100%" }} />
            </div>
          ))}
        </Panel>
      )}

      {tab === "checklist" && (
        <>
          <p style={tiny(T)}>This grant's checklist sections and items. Each section is also a wizard step.</p>
          {checklist.map((s, si) => (
            <Panel T={T} key={si} title={null} head={null}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <input value={s.section} onChange={(e) => renameSection(si, e.target.value)} style={{ ...inp, flex: 1, fontWeight: 700 }} />
                <button onClick={() => removeSection(si)} style={{ ...linkBtn(T), color: T.red }}>Remove section</button>
              </div>
              {s.items.map((it, ii) => (
                <div key={ii} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                  <span style={{ color: T.textDim, fontSize: 12 }}>•</span>
                  <input value={it} onChange={(e) => editItem(si, ii, e.target.value)} style={{ ...inp, flex: 1 }} />
                  <button onClick={() => removeItem(si, ii)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
                </div>
              ))}
              <button onClick={() => addItem(si)} style={btn(T, "secondary", "sm")}>+ Add item</button>
            </Panel>
          ))}
          <button onClick={addSection} style={btn(T)}>+ Add section</button>
        </>
      )}

      {tab === "funders" && (
        <Panel T={T} title="Funder types" head={<button onClick={addFunder} style={btn(T, "secondary", "sm")}>+ Add type</button>}>
          {funderTypes.map((f, i) => (
            <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${T.border}` }}>
              <input value={f} onChange={(e) => editFunder(i, e.target.value)} style={{ ...inp, flex: 1 }} />
              <button onClick={() => removeFunder(i)} style={{ ...linkBtn(T), color: T.red }}>✕</button>
            </div>
          ))}
        </Panel>
      )}
    </Page>
  );
}

// ── exports ──
export { Grants, GrantDetail, GrantBudget, GrantChecklist, GrantWizard, GrantEdit, GrantBoilerplate, GrantSettings, GrantStructureEdit };
