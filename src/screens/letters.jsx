import { isLifetime } from "../lib/dues.js";
import { HELP } from "../lib/help.js";
import { LEVELS, appAlert, appConfirm } from "../lib/runtime.js";
import { Page, Panel, Badge, Field, Select, MemberSearch, Td, Th, HestiaCtx, Tabs } from "../ui/primitives.jsx";
import { extraGroups, solicitOk, looksLikeAsk } from "../lib/groups.js";
import { mailEntry } from "../lib/maillog.js";
import { pledgesDue } from "../lib/pledges.js";
import { RenewalRun } from "./renewals.jsx";
import { SavedSelections } from "./selections.jsx";
import React, { useState, useMemo } from "react";
import { btn, linkBtn, tiny, lblS } from "../ui/style.jsx";
import { escHtml, decodeEntities, fmtAnyDate, money, toISODate, dayStart, todayISO } from "../lib/format.js";
import { printHTML } from "../lib/receipts.js";
import { safeHTML, renderLetterhead, letterBodyHTML, extractFloatingImgs, letterBodyPlainText, LETTER_BODY_CSS, LH_CSS, migrateFloatingImgs } from "../lib/print.js";
import { LETTER_FIELDS, mergeLetter, letterDocHTML, customKey } from "../lib/letters.js";
import { byLastName, fullName, displayName, formalName, sortKey, dedupeHouseholds, hasMailingAddress, donationBelongsTo } from "../lib/contacts.js";
import { isInkind } from "../lib/giving.js";
import qrcode from "../vendor/qrcode.mjs";
qrcode.stringToBytes = qrcode.stringToBytesFuncs["UTF-8"]; // the library's default drops everything outside plain English letters ("José", curly quotes)

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// A short readable preview of a template body for lists: no tags, no hidden
// floating-image data (which is a long encoded blob), entities decoded.
const bodySnippet = (body, n) => { const t = decodeEntities(extractFloatingImgs(body || "").html.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6])>/gi, " ").replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n) + "…" : t; };
// one message per email address: spouses or family members who share an inbox
// would otherwise get the same email twice
const onePerEmail = (list) => { const seen = new Set(); return list.filter((c) => { const k = (c.email || "").trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
// ════ LETTERS (mail-merge templates: build, edit, delete, generate, print) ════
function Letters({ T, contacts, donations, templates, setTemplates, logo, setLogo, orgInfo, levels, letterheads, setLetterheads, intent, clearIntent, goLabels, goEnvelopes, goBatchEmail }) {
  const lctx = React.useContext(HestiaCtx) || {};
  const mergeOpts = { orgInfo, levels: (levels && levels.length ? levels : LEVELS), contacts, customFields: lctx.customFields || [], donations: donations || lctx.donations || [] };
  const [view, setView] = useState("list");     // list | edit | generate
  const [tab, setTab] = useState("letters");    // letters | invoices | headers
  const [editing, setEditing] = useState(null);  // template being edited
  const [genFor, setGenFor] = useState(null);    // template being generated
  const [genGroup, setGenGroup] = useState(null); // pre-selected recipient group (from an intent)
  const [genContact, setGenContact] = useState(null); // pre-selected contact (from a contact-detail "Letter" jump)
  // When arriving with a renewal intent, jump straight to Generate with a
  // renewal-ish template pre-picked and the lapsing group selected.
  React.useEffect(() => {
    if (intent && intent.view === "renewals") { setView("renewals"); if (clearIntent) clearIntent(); return; }
    if (intent && intent.group) {
      const renewalTpl = (templates || []).find((t) => /renew/i.test(t.name)) || (templates || []).find((t) => t.kind !== "invoice") || (templates || [])[0];
      if (renewalTpl) { setGenFor(renewalTpl); setGenGroup(intent.group); setView("generate"); }
      if (clearIntent) clearIntent();
    }
    // eslint-disable-next-line
    if (intent && intent.contactId) {
      setGenContact(intent.contactId);
      clearIntent && clearIntent();
    }
  }, [intent]);
  const heads = letterheads || [];
  const defaultHead = heads.find((h) => h.isDefault) || heads[0] || null;
  // resolve which letterhead a template should use (its assigned one, else the default)
  // "none" = the person chose "No letterhead"; blank = never chosen, so the default is used
  const headFor = (tpl) => (tpl && tpl.headerId === "none") ? null : heads.find((h) => h.id === (tpl && tpl.headerId)) || defaultHead;
  // render a template's letterhead to print HTML
  const headerHTMLFor = (tpl) => renderLetterhead(headFor(tpl), orgInfo, logo);
  const onLogoFile = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { appAlert("Please choose an image file (PNG, JPG, etc.)."); return; }
    if (f.size > 2 * 1024 * 1024) { appAlert("That image is over 2 MB. Please use a smaller logo."); return; }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(f);
  };

  // Batch year-end giving statements: one per donor, summarizing a chosen year's gifts.
  // window.prompt is unreliable in packaged Electron, so year selection is an in-app modal.
  const [stmtYearDlg, setStmtYearDlg] = React.useState(null); // { years, value }
  const yearEndStatements = () => {
    const ds = donations || [];
    const now = new Date();
    const defaultYear = now.getMonth() <= 2 ? now.getFullYear() - 1 : now.getFullYear();
    const yearsWithGifts = [...new Set(ds.map((d) => { const iso = toISODate(d.date); return iso ? Number(iso.slice(0, 4)) : null; }).filter(Boolean))].sort((a, b) => b - a);
    const promptDefault = yearsWithGifts.includes(defaultYear) ? defaultYear : (yearsWithGifts[0] || defaultYear);
    setStmtYearDlg({ years: yearsWithGifts, value: String(promptDefault) });
  };
  // Rewritten in the 0.9.91 review. Before: gifts were grouped by the donor's NAME TEXT (two
  // people with the same name shared one statement), in-kind items were added into the cash
  // total under a "no goods or services" line, undated gifts landed in every year, anonymous
  // gifts printed "Dear undefined", names weren't escaped, and the table had 3 headers over
  // 4 columns (amounts sat under no heading).
  const runYearEndStatements = (yearStr) => {
    setStmtYearDlg(null);
    const ds = donations || [];
    const year = parseInt(yearStr, 10);
    if (!year || year < 1900 || year > 2200) { appAlert("Please enter a valid four-digit year."); return; }
    const byDonor = {}; let anon = 0;
    ds.forEach((d) => {
      const iso = toISODate(d.date);
      if (!iso || Number(iso.slice(0, 4)) !== year) return; // undated / yearless legacy dates can't be placed in a year (Settings → Import & Export fix-up reports these)
      const c = d.contactId ? (contacts || []).find((x) => x.id === d.contactId) : null;
      const nm = /^anonymous$/i.test((d.contact || "").trim()) ? "" : (d.contact || "").trim(); // anonymous gifts are stored with the name "Anonymous"
      const key = c ? "id:" + c.id : nm ? "name:" + nm.toLowerCase() : "";
      if (!key) { anon++; return; }
      (byDonor[key] = byDonor[key] || { c, name: c ? (displayName(c) || fullName(c)) : nm, gifts: [] }).gifts.push(d);
    });
    const donors = Object.values(byDonor).sort((a, b) => (a.c ? sortKey(a.c) : a.name.toLowerCase()).localeCompare(b.c ? sortKey(b.c) : b.name.toLowerCase()));
    if (donors.length === 0) { appAlert(`No donations with a donor recorded for ${year}.${anon ? ` (${anon} anonymous gift${anon === 1 ? "" : "s"} can't get a statement.)` : ""}`); return; }
    const org = escHtml((orgInfo && orgInfo.name) || "");
    const P = 'style="font-size:14px;line-height:1.7"';
    const body = donors.map(({ c, name, gifts }) => {
      const byDate = gifts.slice().sort((a, b) => String(toISODate(a.date)).localeCompare(String(toISODate(b.date))));
      const cash = byDate.filter((g) => !isInkind(g));
      const items = byDate.filter(isInkind);
      const total = cash.reduce((a, g) => a + (Number(g.amount) || 0), 0);
      const rcpt = (g) => g.receiptNo ? "#" + escHtml(g.receiptNo) : "";
      const cashTable = cash.length ? `<table><thead><tr><th>Date</th><th>Fund</th><th>Receipt</th><th style="text-align:right">Amount</th></tr></thead><tbody>${cash.map((g) => `<tr><td>${fmtAnyDate(g.date)}</td><td>${escHtml(g.fund || "General")} fund</td><td style="font-family:monospace;color:#64748b">${rcpt(g)}</td><td style="text-align:right">${money(g.amount)}</td></tr>`).join("")}</tbody></table>
        <div class="row tot"><span>Total ${year} cash contributions</span><span>${money(total)}</span></div>` : "";
      const itemTable = items.length ? `<h2 style="font-size:15px;margin:18px 0 6px">Donated items (non-cash)</h2>
        <table><thead><tr><th>Date</th><th>Description</th><th>Receipt</th><th style="text-align:right">Your estimate</th></tr></thead><tbody>${items.map((g) => `<tr><td>${fmtAnyDate(g.date)}</td><td>${escHtml(g.desc || "Donated items")}</td><td style="font-family:monospace;color:#64748b">${rcpt(g)}</td><td style="text-align:right">${Number(g.amount) > 0 ? money(g.amount) : "not stated"}</td></tr>`).join("")}</tbody></table>
        <p style="font-size:12.5px;line-height:1.6;color:#475569">${org || "The organization"} does not place a value on donated items. Any value shown is your own estimate; determining the deductible value is your responsibility.</p>` : "";
      // anything received in return, cash gifts too, and with or without a dollar value (the statement
      // said "No goods or services" for those, which the gift's own receipt contradicts)
      const quid = byDate.filter((g) => String(g.quidDesc || "").trim() || Number(g.quidValue) > 0);
      const quidText = quid.length
        ? `In exchange for ${quid.length === 1 ? "one of these contributions" : "some of these contributions"} you received ${quid.map((g) => `${escHtml(g.quidDesc || "goods or services")}${Number(g.quidValue) > 0 ? ` valued at ${money(g.quidValue)}` : ""}`).join("; ")}. No other goods or services were provided.`
        : "No goods or services were provided in exchange for these contributions.";
      return `<div style="page-break-after:always">
        ${renderLetterhead(defaultHead, orgInfo, logo)}
        <h1>${year} Giving Statement</h1>
        <div class="sub">${escHtml(name)}${org ? " · " + org : ""} · prepared ${new Date().toLocaleDateString()}</div>
        <p ${P}>Dear ${escHtml(c ? formalName(c) || name : name)},</p>
        <p ${P}>Thank you for your generous support during ${year}. For your tax records, here is a summary of your contributions:</p>
        ${cashTable}${itemTable}
        <p style="font-size:13px;line-height:1.7;margin-top:16px">${quidText} ${org || "The organization"} is a 501(c)(3) tax-exempt organization; please retain this statement for your records.</p>
        <p style="font-size:14px;line-height:1.7;margin-top:20px">With gratitude,<br>${org}</p>
      </div>`;
    }).join("");
    printHTML(`${year} Giving Statements`, body);
    if (anon) appAlert(`${anon} anonymous gift${anon === 1 ? " was" : "s were"} left out — there's no donor to send a statement to.`);
  };

  const removeTemplate = (id) => { appConfirm("Delete this template? This cannot be undone.").then((ok) => { if (ok) setTemplates(templates.filter((t) => t.id !== id)); }); };
  // Copy everything about a template — name, kind, header, body, floating
  // images/QR codes and all, since those live inside body as saved text — under
  // a new id, so it appears as its own separate entry right away, ready to
  // rename or tweak without touching the original.
  const duplicateTemplate = (t) => {
    const copy = { ...t, id: "lt" + Date.now() + Math.random().toString(36).slice(2, 5), name: t.name + " (Copy)" };
    setTemplates((ts) => [...ts, copy]);
  };
  const saveTemplate = (tpl) => { setTemplates((ts) => ts.some((t) => t.id === tpl.id) ? ts.map((t) => t.id === tpl.id ? tpl : t) : [...ts, tpl]); setEditing(null); setView("list"); };
  const newTemplate = (kind) => { setTab(kind === "invoice" ? "invoices" : "letters"); setEditing({ id: "lt" + Date.now(), name: kind === "invoice" ? "New invoice" : "New letter", kind, headerId: (defaultHead && defaultHead.id) || "", body: kind === "invoice" ? "INVOICE\n\nDate: {today}\n\n{full_name}\n{full_address}\n\nAmount due: {amount_due}\n\nThank you." : "Dear {first_name},\n\n\n\n" + ((orgInfo && orgInfo.name) || "") }); setView("edit"); };

  if (view === "edit" && editing) return <LetterEditor T={T} initial={editing} mergeOpts={mergeOpts} headers={heads} headerHTMLFor={headerHTMLFor} onSave={saveTemplate} onCancel={() => { setEditing(null); setView("list"); }} />;
  if (view === "selections") return <SavedSelections T={T} contacts={contacts} levels={mergeOpts.levels} onBack={() => setView("list")} />;
  if (view === "renewals") return <RenewalRun T={T} contacts={contacts} templates={templates} mergeOpts={mergeOpts} headerHTMLFor={headerHTMLFor} onBack={() => setView("list")} goLabels={goLabels} goEnvelopes={goEnvelopes} goBatchEmail={goBatchEmail} />;
  if (view === "generate" && genFor) return <LetterGenerate T={T} template={genFor} mergeOpts={mergeOpts} contacts={contacts} initialGroup={genGroup} initialContactId={genContact} headerHTML={headerHTMLFor(genFor)} orgName={(orgInfo && orgInfo.name) || ""} onBack={() => { setGenFor(null); setGenGroup(null); setView("list"); }} goLabels={goLabels} goEnvelopes={goEnvelopes} goBatchEmail={goBatchEmail} />;

  const letters = templates.filter((t) => (t.kind || "letter") !== "invoice");
  const invoices = templates.filter((t) => t.kind === "invoice");
  const card = (t) => (
    <div key={t.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, marginBottom: 8, background: T.surface }}>
      <span style={{ fontSize: 20 }}>{t.kind === "invoice" ? "🧾" : "📝"}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{t.name}</div>
        <div style={{ fontSize: 12, color: T.textMuted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{bodySnippet(t.body, 70)}</div>
      </div>
      <button onClick={() => { setGenFor(t); setView("generate"); }} style={btn(T, "primary", "sm")}>Generate</button>
      <button onClick={() => { setEditing(t); setView("edit"); }} style={btn(T, "secondary", "sm")}>Edit</button>
      <button onClick={() => duplicateTemplate(t)} style={linkBtn(T)}>Duplicate</button>
      <button onClick={() => removeTemplate(t.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
    </div>
  );

  return (
    <Page T={T} title="Letters" help={HELP.letters} sub="Build mail-merge letters and membership invoices. Click fields to drop in contact information, then generate and print for one person or a whole group."
      action={<><button onClick={() => setView("renewals")} style={btn(T, "secondary")}>Renewal run</button><button onClick={() => (lctx.setPage ? lctx.setPage("lists") : setView("selections"))} title="Saved selections now live under People → Lists" style={btn(T, "secondary")}>Saved selections</button>{goBatchEmail && <button onClick={goBatchEmail} style={btn(T, "secondary")}>Batch email</button>}<button onClick={yearEndStatements} style={btn(T, "secondary")}>Year-end statements</button><button onClick={() => newTemplate("invoice")} style={btn(T, "secondary")}>+ Invoice</button><button onClick={() => newTemplate("letter")} style={btn(T)}>+ Letter</button></>}>
      <Tabs T={T} label="Letters" value={tab} onChange={setTab} tabs={[{ id: "letters", label: "Letter templates", count: letters.length }, { id: "invoices", label: "Invoice templates", count: invoices.length }, { id: "headers", label: "Headers", count: heads.length }]} />
      {tab === "letters" && (
        <Panel T={T} title="Letter templates">
          {letters.length === 0 ? <div style={{ fontSize: 13.5, color: T.textMuted, padding: "8px 0" }}>No letter templates yet. Use “+ Letter” above to add one.</div> : letters.map(card)}
        </Panel>
      )}
      {stmtYearDlg && (
        <div onClick={() => setStmtYearDlg(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Year-end giving statements</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>One statement per donor, listing every gift in the chosen year.{stmtYearDlg.years.length ? ` Years with donations: ${stmtYearDlg.years.join(", ")}.` : ""}</p>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Statement year</label>
            {stmtYearDlg.years.length > 0 ? (
              <select autoFocus value={stmtYearDlg.value} onChange={(e) => setStmtYearDlg((d) => ({ ...d, value: e.target.value }))}
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", marginBottom: 16 }}>
                {stmtYearDlg.years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
              </select>
            ) : (
              <input autoFocus type="number" value={stmtYearDlg.value} onChange={(e) => setStmtYearDlg((d) => ({ ...d, value: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") runYearEndStatements(stmtYearDlg.value); if (e.key === "Escape") setStmtYearDlg(null); }}
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13.5, color: T.text, outline: "none", marginBottom: 16 }} />
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setStmtYearDlg(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={() => runYearEndStatements(stmtYearDlg.value)} style={btn(T)}>Generate statements</button>
            </div>
          </div>
        </div>
      )}
      {tab === "invoices" && (
        <Panel T={T} title="Invoice templates">
          {invoices.length === 0 ? <div style={{ fontSize: 13.5, color: T.textMuted, padding: "8px 0" }}>No invoice templates yet. Use “+ Invoice” above to add one for membership dues.</div> : invoices.map(card)}
        </Panel>
      )}
      {tab === "headers" && (
        <LetterheadManager T={T} heads={heads} setLetterheads={setLetterheads} orgInfo={orgInfo} logo={logo} setLogo={setLogo} onLogoFile={onLogoFile} />
      )}
      {tab !== "headers" && <p style={tiny(T)}>Templates are shared with the per-contact letter tool and Settings. Deleting a template here removes it everywhere.</p>}
    </Page>
  );
}
// ── manage composable letterheads: logo + which org lines, alignment, default ──
function LetterheadManager({ T, heads, setLetterheads, orgInfo, logo, setLogo, onLogoFile }) {
  // Settings renders this panel too and doesn't pass a handler, so fall back to
  // a local one rather than silently rendering a dead "Upload logo" button.
  const handleLogoFile = onLogoFile || ((e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    if (!/^image\//.test(f.type)) { appAlert("Please choose an image file (PNG, JPG, etc.)."); return; }
    if (f.size > 2 * 1024 * 1024) { appAlert("That image is over 2 MB. Please use a smaller logo."); return; }
    const reader = new FileReader();
    reader.onload = () => setLogo(String(reader.result));
    reader.readAsDataURL(f);
  });
  const update = (id, patch) => setLetterheads(heads.map((h) => h.id === id ? { ...h, ...patch } : h));
  const addHead = () => setLetterheads([...heads, { id: "lh" + Date.now(), name: "New letterhead", isDefault: heads.length === 0, logoAlign: "center", showName: true, showAddress: true, showContact: true, showSocial: false, showTagline: false, rule: true }]);
  const removeHead = (id) => {
    const h = heads.find((x) => x.id === id);
    appConfirm(`Delete the "${h.name}" letterhead?`).then((ok) => {
      if (!ok) return;
      let next = heads.filter((x) => x.id !== id);
      if (h.isDefault && next.length) next = next.map((x, i) => i === 0 ? { ...x, isDefault: true } : x);
      setLetterheads(next);
    });
  };
  const makeDefault = (id) => setLetterheads(heads.map((h) => ({ ...h, isDefault: h.id === id })));
  return (
    <>
      <Panel T={T} title="Shared logo">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>One logo is shared across all letterheads; each letterhead controls whether and how it's aligned. PNG or JPG, up to 2 MB.</p>
        <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
          {logo ? (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 10, background: "#fff", minWidth: 120, textAlign: "center" }}><img src={logo} alt="logo preview" style={{ maxHeight: 70, maxWidth: 220, objectFit: "contain" }} /></div>
          ) : <div style={{ border: `1px dashed ${T.borderMid}`, borderRadius: T.radiusMd, padding: "22px 28px", color: T.textDim, fontSize: 13 }}>No logo set</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <label style={{ ...btn(T, "secondary"), display: "inline-block", textAlign: "center" }}>{logo ? "Replace logo" : "Upload logo"}<input type="file" accept="image/*" onChange={handleLogoFile} style={{ display: "none" }} /></label>
            {logo && <button onClick={() => { appConfirm("Remove the logo?").then((ok) => { if (ok) setLogo(""); }); }} style={{ ...btn(T, "secondary"), color: T.red }}>Remove logo</button>}
          </div>
        </div>
      </Panel>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", margin: "4px 0 10px" }}>
        <div style={{ fontSize: 13, color: T.textMuted }}>Compose one or more letterheads. The default is used by any template that doesn't pick its own.</div>
        <button onClick={addHead} style={btn(T)}>+ New letterhead</button>
      </div>
      {(!orgInfo || !orgInfo.addr1) && <p style={{ ...tiny(T), color: T.orange }}>Tip: fill in your organization's address and contact info under Settings → Organization so letterheads have something to show.</p>}
      {heads.map((h) => (
        <Panel T={T} key={h.id}>
          <div className="two-col" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            <div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
                <input value={h.name} onChange={(e) => update(h.id, { name: e.target.value })} style={{ flex: 1, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 14, fontWeight: 700, color: T.text, outline: "none" }} />
                {h.isDefault ? <Badge T={T} tone={T.accent}>default</Badge> : <button onClick={() => makeDefault(h.id)} style={btn(T, "secondary", "sm")}>Make default</button>}
              </div>
              <label style={lblS(T)}>Logo alignment</label>
              <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
                {["left", "center", "right"].map((a) => <button key={a} onClick={() => update(h.id, { logoAlign: a })} style={btn(T, h.logoAlign === a ? "primary" : "secondary", "sm")}>{a[0].toUpperCase() + a.slice(1)}</button>)}
              </div>
              <label style={lblS(T)}>Show on this letterhead</label>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={h.showName !== false} onChange={(e) => update(h.id, { showName: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Organization name</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showTagline} onChange={(e) => update(h.id, { showTagline: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Tagline</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showAddress} onChange={(e) => update(h.id, { showAddress: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Address</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showContact} onChange={(e) => update(h.id, { showContact: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Phone / email / website</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={!!h.showSocial} onChange={(e) => update(h.id, { showSocial: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Social media</label>
                <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, cursor: "pointer" }}><input type="checkbox" checked={h.rule !== false} onChange={(e) => update(h.id, { rule: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent }} />Divider line under header</label>
              </div>
              {heads.length > 1 && <button onClick={() => removeHead(h.id)} style={{ ...btn(T, "secondary", "sm"), color: T.red, marginTop: 14 }}>Delete letterhead</button>}
            </div>
            <div>
              <label style={lblS(T)}>Preview</label>
              <div style={{ background: "#fff", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 18, marginTop: 4 }}>
                <div dangerouslySetInnerHTML={{ __html: `<style>.lh{margin-bottom:0;padding-bottom:12px;border-bottom:2px solid #0f172a;}.lh-name{font-size:18px;font-weight:800;margin:0;color:#0f172a;}.lh-line{font-size:11.5px;color:#475569;margin:2px 0 0;}.lh img{max-height:64px;max-width:240px;object-fit:contain;display:inline-block;}</style>${safeHTML(renderLetterhead(h, orgInfo, logo)) || '<div style="color:#94a3b8;font-size:13px">Nothing selected to show</div>'}` }} />
              </div>
            </div>
          </div>
        </Panel>
      ))}
    </>
  );
}
// ── generate a template for one contact or a batch, preview + print ──
// ── Progress dialog shown while Mail Merge sends ──
// ── Batch Email: compose and send a plain email to a group of contacts ──
// ── Batch Email: compose one message for a group, then hand each copy to the
// computer's own default email program one at a time (same mechanism as
// Letters' "Email one at a time" — see EmailStepper below). Hestia never sends
// anything itself; this only prepares messages and opens them for you to send.
function BatchEmail({ T, contacts, orgInfo, intent, clearIntent, onBack }) {
  const [subject, setSubject] = useState((intent && intent.subject) || "");
  const [body, setBody] = useState((intent && intent.body) || "");
  const [presetIds, setPresetIds] = useState((intent && intent.ids) || null);
  const [presetLabel, setPresetLabel] = useState((intent && intent.label) || "");
  const [group, setGroup] = useState(intent && intent.ids ? "custom" : "all");
  const [step, setStep] = useState(null); // set to start the one-at-a-time stepper
  const [isAsk, setIsAsk] = useState(false); // leave out "No solicitations" contacts
  // Consume the intent once on arrival so a later visit without one doesn't reuse stale data.
  React.useEffect(() => {
    if (intent && intent.ids) {
      setPresetIds(intent.ids); setPresetLabel(intent.label || ""); setGroup("custom");
      if (intent.subject) setSubject(intent.subject);
      if (intent.body) setBody(intent.body);
      clearIntent && clearIntent();
    }
  }, [intent]);
  const lists = extraGroups(React.useContext(HestiaCtx)); // contact lists and saved selections
  const groups = [
    ...(presetIds ? [{ value: "custom", label: presetLabel || `This list (${presetIds.length})` }] : []),
    { value: "all", label: "All with email" },
    { value: "members", label: "Members" },
    { value: "donors", label: "Donors" },
    { value: "volunteers", label: "Volunteers" },
    { value: "active", label: "Active members" },
    ...lists.map((g) => ({ value: g.id, label: g.label })),
  ];
  const recipients = useMemo(() => {
    if (group === "custom" && presetIds) {
      const idSet = new Set(presetIds);
      return onePerEmail(contacts.filter((c) => idSet.has(c.id) && c.email && !c.emailOptOut && !c.deceased && c.commPref !== "No contact" && c.commPref !== "Print only").filter(solicitOk(isAsk)).sort(byLastName));
    }
    let list = contacts.filter((c) => c.email && !c.emailOptOut && !c.deceased);
    if (group === "members") list = list.filter((c) => c.level);
    else if (group === "donors") list = list.filter((c) => (c.tags || []).includes("Donor"));
    else if (group === "volunteers") list = list.filter((c) => (c.tags || []).includes("Volunteer"));
    else if (group === "active") list = list.filter((c) => c.level && (c.status === "active" || isLifetime(c)));
    else { const g = lists.find((x) => x.id === group); if (g) list = list.filter(g.filter); }
    return onePerEmail(list.filter((c) => c.commPref !== "No contact" && c.commPref !== "Print only").filter(solicitOk(isAsk)).sort(byLastName));
  }, [contacts, group, presetIds, lists.map((g) => g.id).join("|"), isAsk]);

  return (
    <Page T={T} title="Batch Email" help={HELP.email} sub="Compose a message once, then open it in your email program for a batch of recipients at a time." back={onBack}>
      {/* the message box is plain text: escaped so "<jo@example.org>" isn't taken for formatting and dropped */}
      {step && <EmailStepper T={T} recipients={recipients} contacts={contacts} template={{ name: subject || "Message", body: escHtml(body) }} orgInfo={orgInfo} step={step} setStep={setStep} onClose={() => setStep(null)} />}
      <div className="two-col" style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "1 1 400px", minWidth: 0 }}>
          <Panel T={T} title="Compose">
            <div style={{ marginBottom: 12 }}>
              <Select T={T} label="Send to" value={group} onChange={setGroup} options={groups} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={isAsk} onChange={(e) => setIsAsk(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                This email asks for money {"\u2014"} leave out anyone marked {"\u201c"}No solicitations{"\u201d"}
              </label>
            </div>
            <div style={{ marginBottom: 12 }}>
              <Field T={T} label="Subject" value={subject} onChange={setSubject} />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Message</label>
              <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} placeholder="Write your message here. Use {first_name}, {full_name}, or {org_name} for simple merge fields." style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 14, color: T.text, resize: "vertical", fontFamily: T.fontBody, lineHeight: 1.6, boxSizing: "border-box" }} />
            </div>
            <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 14px" }}>This hands each message to your computer's own email program, plain text, a batch at a time — you review and press send yourself over there.</p>
            <button onClick={() => setStep({ start: 0, batchSize: 10, subject, opened: new Set() })} disabled={!subject.trim() || !body.trim() || !recipients.length} style={{ ...btn(T), opacity: subject.trim() && body.trim() && recipients.length ? 1 : 0.5 }}>Start — {recipients.length} recipient{recipients.length === 1 ? "" : "s"}</button>
          </Panel>
        </div>
        <div style={{ flex: "0 0 260px", minWidth: 220 }}>
          <Panel T={T} title={"Recipients (" + recipients.length + ")"}>
            {recipients.slice(0, 20).map((c) => (
              <div key={c.id} style={{ padding: "5px 0", borderBottom: "1px solid " + T.border, fontSize: 12.5 }}>
                <div style={{ fontWeight: 600 }}>{fullName(c)}</div>
                <div style={{ color: T.textMuted, fontSize: 11.5 }}>{c.email}</div>
              </div>
            ))}
            {recipients.length > 20 && <p style={{ fontSize: 12, color: T.textMuted, margin: "8px 0 0" }}>… and {recipients.length - 20} more</p>}
            {recipients.length === 0 && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No contacts with email in this group.</p>}
          </Panel>
        </div>
      </div>
    </Page>
  );
}
// ── Email one at a time: opens each recipient's message in the computer's own
// email program (Outlook, Mail, Thunderbird, whatever is set as default) via
// mailto:, instead of Hestia sending it directly through its own SMTP config.
// Plain text only — no letterhead, no attachments, that's a mailto: limitation,
// not something this can work around. Progress is session-only.
// ── Email in batches: opens a handful of messages in the computer's own email
// program (Outlook, Mail, Thunderbird, etc.) at once via mailto:, instead of
// Hestia sending anything itself. You go send each one over there, then come
// back and open the next batch — repeat until done. Batch size is capped at 20:
// beyond that, mail clients and Windows itself start dropping or mishandling
// windows opened that fast, which looks like the app is broken rather than
// working. Progress is session-only — closing this resets where you were.
function EmailStepper({ T, recipients, contacts, template, orgInfo, step, setStep, onClose }) {
  const hasApi = !!(typeof window !== "undefined" && window.api && window.api.openInClient);
  const total = recipients.length;
  const batchSize = step.batchSize || 10;
  const start = Math.min(step.start || 0, Math.max(total - 1, 0));
  const batch = recipients.slice(start, start + batchSize);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState(null);
  const mctx = React.useContext(HestiaCtx) || {};
  // On close, offer to record the emails that were opened as sent (the mailing history).
  const closeAndLog = async () => {
    const n = step.opened ? step.opened.size : 0;
    if (n && mctx.setMailLog && await appConfirm(`Record the ${n} email${n === 1 ? "" : "s"} you opened as sent today?\n\nEach person gets an \u201cEmail: ${template.name || "Message"}\u201d entry on their timeline. Choose Cancel if you didn\u2019t send them.`)) {
      const entry = mailEntry({ kind: "email", name: template.name || "Email", template: template.name, templateId: template.id, ids: [...step.opened] }, todayISO());
      mctx.setMailLog((prev) => [...(prev || []), entry]);
    }
    onClose();
  };
  if (!batch.length) return null;

  const MAILTO_SAFE = 1800, MAILTO_LIMIT = 2000;
  // Build every message in this batch up front so length warnings show BEFORE
  // opening anything, not discovered one at a time.
  // Same data as a printed letter: pledge fields need the gifts, {renew_url} the organization's
  // settings, {custom_…} the custom fields. (They came out blank, wrong or as {code} in emails.)
  const mergeData = { orgInfo: { ...(mctx.orgInfo || {}), ...orgInfo }, levels: LEVELS, contacts, customFields: mctx.customFields || [], donations: mctx.donations || [] };
  const built = batch.map((c) => {
    // Strip any floating images (QR codes, embedded photos) BEFORE merging —
    // these are stored as a hidden <div data-floating-imgs>[JSON with base64
    // image data]</div> appended to the template body for the print layout.
    // A plain-text email can't show a positioned image anyway, and without
    // this the raw JSON (including the full base64 image) leaks straight into
    // the email body as unreadable text.
    const { html: bodyNoImages } = extractFloatingImgs(template.body);
    const mergedRaw = mergeLetter(bodyNoImages, c, mergeData);
    const plainBody = letterBodyPlainText(mergedRaw);
    const mailtoLen = `mailto:${encodeURIComponent(c.email || "")}?subject=${encodeURIComponent(step.subject || "")}&body=${encodeURIComponent(plainBody)}`.length;
    const lenTone = mailtoLen > MAILTO_LIMIT ? "bad" : mailtoLen > MAILTO_SAFE ? "warn" : "ok";
    return { c, plainBody, mailtoLen, lenTone };
  });
  const anyBad = built.some((b) => b.lenTone === "bad");
  const anyWarn = built.some((b) => b.lenTone === "warn");
  const batchOpened = batch.every((c) => step.opened.has(c.id));
  const isLastBatch = start + batchSize >= total;

  const setBatchSize = (n) => setStep((s) => ({ ...s, batchSize: n }));
  const nextBatch = () => setStep((s) => ({ ...s, start: Math.min(total - 1, (s.start || 0) + (s.batchSize || 10)) }));
  const prevBatch = () => setStep((s) => ({ ...s, start: Math.max(0, (s.start || 0) - (s.batchSize || 10)) }));

  const openBatch = async () => {
    if (!hasApi) { setErr("Opening an email program requires the installed desktop app — this browser preview has no email client to hand off to."); return; }
    if (anyBad) {
      const ok = await appConfirm(`${built.filter((b) => b.lenTone === "bad").length} of these ${batch.length} messages are longer than the ~${MAILTO_LIMIT.toLocaleString()} characters Outlook and some other email programs reliably handle. Those may arrive cut off partway through.\n\nOpen the batch anyway?`);
      if (!ok) return;
    }
    setErr(null); setOpening(true);
    const opened = new Set(step.opened);
    try {
      // A small stagger between calls — opening this many windows in one
      // instant tick is exactly the kind of "too fast" that makes mail clients
      // drop or misplace some of them.
      for (const { c, plainBody } of built) {
        const r = await window.api.openInClient({ to: c.email, subject: step.subject, body: plainBody });
        if (r && r.ok) opened.add(c.id);
        else { setErr(`Opened ${opened.size - step.opened.size} of ${batch.length} before hitting an error: ${(r && r.error) || "unknown"}`); break; }
        await new Promise((res) => setTimeout(res, 250));
      }
    } finally {
      setStep((s) => ({ ...s, opened }));
      setOpening(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 950, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 26, width: 560, maxWidth: "95vw", maxHeight: "90vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
          <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800 }}>Email in batches</div>
          <div style={{ fontSize: 12.5, color: T.textMuted }}>{step.opened.size} of {total} opened</div>
        </div>
        <p style={{ fontSize: 12, color: T.textMuted, margin: "0 0 16px", lineHeight: 1.5 }}>Opens this whole batch in your computer's own email program — plain text, no letterhead. Go send each one over there, then come back and open the next batch.</p>

        <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 220px", minWidth: 180 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Subject (used for everyone)</label>
            <input value={step.subject} onChange={(e) => setStep((s) => ({ ...s, subject: e.target.value }))} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} />
          </div>
          <div style={{ width: 120 }}>
            <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Batch size</label>
            <select value={batchSize} onChange={(e) => setBatchSize(Number(e.target.value))} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none" }}>
              {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n} at a time</option>)}
            </select>
          </div>
        </div>

        <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 6, fontWeight: 600 }}>
          This batch: {start + 1}–{start + batch.length} of {total}
        </div>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden", marginBottom: 14, maxHeight: 260, overflowY: "auto" }}>
          {built.map(({ c, mailtoLen, lenTone }, idx) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 12px", background: idx % 2 ? T.surfaceAlt : "transparent", borderBottom: idx < built.length - 1 ? `1px solid ${T.border}` : "none" }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{fullName(c)} {step.opened.has(c.id) && <span style={{ fontSize: 11, fontWeight: 600, color: T.green || "#16a34a", marginLeft: 6 }}>✓ opened</span>}</div>
                <div style={{ fontSize: 11.5, color: T.textMuted }}>{c.email}</div>
              </div>
              {lenTone !== "ok" && <span style={{ fontSize: 11, fontWeight: 700, color: lenTone === "bad" ? (T.red || "#dc2626") : (T.orange || "#c2410c"), flexShrink: 0 }} title={`${mailtoLen.toLocaleString()} characters`}>{lenTone === "bad" ? "too long" : "long"}</span>}
            </div>
          ))}
        </div>

        {(anyBad || anyWarn) && (
          <div style={{ marginTop: -8, marginBottom: 14, padding: "9px 12px", background: (anyBad ? (T.red || "#dc2626") : (T.orange || "#c2410c")) + "1a", border: `1px solid ${(anyBad ? (T.red || "#dc2626") : (T.orange || "#c2410c"))}55`, borderRadius: T.radiusSm, fontSize: 12, color: T.text, lineHeight: 1.5 }}>
            {anyBad
              ? "One or more of these messages are over the length most email programs allow — they may arrive cut off partway through."
              : "One or more of these messages are getting long. A few email programs (Outlook especially) may truncate past about 2,000 characters."}
          </div>
        )}
        {err && <div style={{ fontSize: 12.5, color: T.red, marginBottom: 12 }}>{err}</div>}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={prevBatch} disabled={start === 0} style={{ ...btn(T, "secondary", "sm"), opacity: start === 0 ? 0.5 : 1 }}>◂ Previous batch</button>
            <button onClick={nextBatch} disabled={isLastBatch} style={{ ...btn(T, "secondary", "sm"), opacity: isLastBatch ? 0.5 : 1 }}>Next batch ▸</button>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={closeAndLog} style={btn(T, "secondary", "sm")}>Close</button>
            <button onClick={openBatch} disabled={opening} style={btn(T)}>{opening ? "Opening…" : batchOpened ? `Re-open this batch (${batch.length})` : `Open this batch (${batch.length})`}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
function LetterGenerate({ T, template, mergeOpts, contacts, initialGroup, initialContactId, headerHTML, orgName, onBack, goLabels, goEnvelopes, goBatchEmail }) {
  const cs = contacts || [];
  const lh = headerHTML || "";
  const orgInfoName = orgName || "our organization";
  const [scope, setScope] = useState(initialGroup ? "group" : "one"); // one | group
  const [contactId, setContactId] = useState(initialContactId || "");
  const [group, setGroup] = useState(initialGroup || "members_due");
  // Batch queue: type names, check them off, print the checked set in one run
  const [queue, setQueue] = useState([]); // [{id, checked}]
  const queueAdd = (id) => { if (!id) return; setQueue((prev) => prev.some((x) => x.id === id) ? prev : [...prev, { id, checked: true }]); };
  const queueToggle = (id) => setQueue((prev) => prev.map((x) => x.id === id ? { ...x, checked: !x.checked } : x));
  const queueRemove = (id) => setQueue((prev) => prev.filter((x) => x.id !== id));
  const [excludeNoAddr, setExcludeNoAddr] = useState(true); // skip contacts with no street address when printing a group
  // When two linked spouses are both in the group, send the household ONE
  // letter instead of two to the same address. On by default: a couple getting
  // duplicate mail is the more embarrassing and more expensive mistake.
  const [onePerHousehold, setOnePerHousehold] = useState(true);
  const [isAsk, setIsAsk] = useState(() => looksLikeAsk(template)); // leave out "No solicitations" contacts
  // Was a LOCAL check that only looked at addr1 — meaning a contact flagged
  // "bad address" (but with some addr1 text still on file) could still get
  // printed and mailed here, even though every other mailing surface
  // (Envelopes, Labels, Postcards) already excludes them via the shared
  // hasMailingAddress(). Fixed to use the same single choke point.
  const hasAddr = hasMailingAddress;
  const groups = [
    { id: "members_due", label: "Members with dues due", filter: (c) => c.level && !c.deceased && !c.familyOf && !isLifetime(c, mergeOpts.levels) && (c.status === "due" || c.status === "lapsed") }, // covered family members: the primary gets the letter
    { id: "all_members", label: "All members", filter: (c) => !!c.level },
    { id: "lapsing", label: "Members lapsing within 30 days", filter: (c) => { if (c.familyOf || isLifetime(c, mergeOpts.levels)) return false; const r = dayStart(c.renews); if (!r) return false; const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getTime() + 30 * 864e5); return r >= t0 && r <= in30; } },
    { id: "donors", label: "All donors", filter: (c) => (c.tags || []).includes("Donor") },
    { id: "pledges_due", label: "Pledge payments due (next 14 days or overdue)", filter: (c) => pledgesDue([c], mergeOpts.donations, donationBelongsTo).length > 0 },
    { id: "all", label: "All contacts", filter: () => true },
    ...extraGroups(React.useContext(HestiaCtx)), // contact lists and saved selections
  ];
  const selectedGroup = groups.find((g) => g.id === group) || groups[0];
  // everyone in the chosen group, before the address filter
  // Honor a contact's "No contact" preference here too, matching Envelopes and
  // Labels. Was omitted before, so a "No contact" person got letters/emails
  // despite the setting.
  const groupMatches = (scope === "one" ? cs.filter((c) => c.id === contactId) : scope === "queue" ? queue.filter((x) => x.checked).map((x) => cs.find((c) => c.id === x.id)).filter(Boolean) : cs.filter(selectedGroup.filter)).filter((c) => c.commPref !== "No contact").filter(scope === "group" ? solicitOk(isAsk) : () => true);
  const noContactExcluded = scope === "group" ? cs.filter(selectedGroup.filter).filter((c) => c.commPref === "No contact").length : 0;
  // for a group, optionally drop anyone without a street address (single-contact prints are never filtered)
  const addrFiltered = scope === "group" && excludeNoAddr ? groupMatches.filter(hasAddr) : groupMatches;
  // When only one partner can get mail (the other has no address, a bad one, or has died), that
  // partner keeps the household's letter; it used to go to whoever came first, and then to nobody.
  const mailableFirst = [...addrFiltered.filter(hasAddr), ...addrFiltered.filter((c) => !hasAddr(c))];
  const recipients = scope === "group" && onePerHousehold ? dedupeHouseholds(mailableFirst) : addrFiltered;
  const excludedCount = scope === "group" && excludeNoAddr ? groupMatches.length - addrFiltered.length : 0;
  const householdMerged = scope === "group" && onePerHousehold ? addrFiltered.length - recipients.length : 0;
  // Of those excluded for lack of a mailing address, who can still be reached by email —
  // the exact "send these people an email instead" follow-up.
  const excludedWithEmail = (scope === "group" && excludeNoAddr)
    ? groupMatches.filter((c) => !hasAddr(c) && !!(c.email || "").trim())
    : [];
  // Everyone in the current group/queue/one selection who has an email — a
  // street address isn't relevant here, so this is computed from groupMatches
  // (before the mailing address filter), same population BatchEmail would use.
  const emailRecipients = onePerEmail(groupMatches.filter((c) => !!(c.email || "").trim() && !c.emailOptOut && !c.deceased && c.commPref !== "No contact" && !(scope === "group" && c.commPref === "Print only"))); // "Print only": a group email leaves them out, as Batch email does
  // One-at-a-time email stepper: opens each message in the OS default mail app
  // (Outlook, Mail, Thunderbird, etc.) via mailto:, instead of sending through
  // Hestia's own SMTP config. Session-only progress — not persisted, so leaving
  // this page resets where you were.
  const [emailStep, setEmailStep] = useState(null); // { i, subject, opened: Set<id> }

  // Full recipient breakdown — surfaced BEFORE the user commits to Print or Mail
  // Merge, so they know exactly how many will go each way and who's being left out
  // and why. Uses the same filters the send/print paths use so the numbers match.
  const breakdown = useMemo(() => {
    if (scope !== "group") return null;
    const optsOut = (c) => c.emailOptOut || c.commPref === "Print only";
    const mailMergeable = recipients.filter((c) => c.email && !optsOut(c));
    const noEmail = recipients.filter((c) => !c.email);
    const optedOut = recipients.filter((c) => c.email && optsOut(c));
    return {
      total: recipients.length,
      groupTotal: groupMatches.length + noContactExcluded, // people the group filter picked, before ANY exclusion
      mailMergeable: mailMergeable.length,           // will go via Mail Merge
      noEmailWillPrint: noEmail.length,              // in recipients but no email → must be printed
      optedOut: optedOut.length,                     // have email but on do-not-mail-merge → must be printed
      noAddrSkipped: excludedCount,                  // no street address (only if the checkbox is on)
      noContactExcluded,                             // "No contact" preference — always excluded
    };
  }, [scope, recipients, groupMatches, excludedCount, noContactExcluded]);

  const docFor = (c) => letterDocHTML(template.body, c, mergeOpts, lh); // .letter-page breaks after itself
  const printList = (list) => {
    if (!list || list.length === 0) return;
    // for the mailing history: everyone this run reached, including a spouse who shared the
    // household's single letter
    const printed = new Set(list.map((c) => c.id));
    const ids = [...printed, ...addrFiltered.filter((c) => !c.deceased && !printed.has(c.id) && c.spouseId && printed.has(c.spouseId)).map((c) => c.id)];
    const when = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
    printHTML(template.name, list.map(docFor).join(""), undefined, { kind: "letter", name: `${template.name} \u2014 ${scope === "group" ? selectedGroup.label + ", " : ""}${when}`, template: template.name, templateId: template.id, ids });
  };
  // "Print all" = a paper copy for everyone with a mailing address (email is
  // irrelevant here), sorted alphabetically so the stack matches the labels.
  const printAllMailable = recipients.filter(hasMailingAddress).slice().sort(byLastName);
  // A group prints only people with a usable mailing address. A single contact or a
  // hand-picked batch prints exactly who you chose (was: Print stayed at 0 for anyone
  // without an address, e.g. a letter to hand over in person).
  const printTargets = scope === "group" ? printAllMailable : recipients;
  const printAll = () => printList(printTargets);

  return (
    <Page T={T} title={`Generate: ${template.name}`} sub="Choose one contact or a group. Each copy fills in that person's details, then prints or emails." back={onBack}
      action={<div style={{ display: "flex", gap: 8 }}>
        {goLabels && <button onClick={() => goLabels(printAllMailable.map((c) => c.id), `From letters: ${template.name} (${printAllMailable.length})`)} disabled={!printAllMailable.length} style={{ ...btn(T, "secondary"), opacity: printAllMailable.length ? 1 : 0.5 }}>Labels</button>}
        {goEnvelopes && <button onClick={() => goEnvelopes(printAllMailable.map((c) => c.id), `From letters: ${template.name} (${printAllMailable.length})`)} disabled={!printAllMailable.length} style={{ ...btn(T, "secondary"), opacity: printAllMailable.length ? 1 : 0.5 }}>Envelopes</button>}
        <button onClick={() => setEmailStep({ start: 0, batchSize: 10, subject: template.name, opened: new Set() })} disabled={!emailRecipients.length} title="Opens messages in your computer's default email program in batches, so you review and send each yourself" style={{ ...btn(T, "secondary"), opacity: emailRecipients.length ? 1 : 0.5 }}>Email in batches ({emailRecipients.length})</button>
        <button onClick={printAll} disabled={!printTargets.length} title={scope === "group" ? "Print a letter for everyone with a mailing address, in alphabetical order" : "Print a letter for the contact(s) you picked"} style={{ ...btn(T), opacity: printTargets.length ? 1 : 0.5 }}>Print {printTargets.length}{printAllMailable.length === 1 ? " letter" : " letters"}</button>
      </div>}>
      {emailStep && <EmailStepper T={T} recipients={emailRecipients} contacts={contacts} template={template} orgInfo={{ name: orgInfoName }} step={emailStep} setStep={setEmailStep} onClose={() => setEmailStep(null)} />}
      <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
        {/* Who panel — fixed narrow width */}
        <div style={{ width: 260, flexShrink: 0 }}>
        <Panel T={T} title="Who">
          <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
            <button onClick={() => setScope("one")} style={{ ...btn(T, scope === "one" ? "primary" : "secondary", "sm"), flex: 1 }}>One contact</button>
            <button onClick={() => setScope("group")} style={{ ...btn(T, scope === "group" ? "primary" : "secondary", "sm"), flex: 1 }}>A group</button>
            <button onClick={() => setScope("queue")} style={{ ...btn(T, scope === "queue" ? "primary" : "secondary", "sm"), flex: 1 }}>A batch</button>
          </div>
          {scope === "one" ? (
            <>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Choose a contact</label>
              <MemberSearch T={T} contacts={cs} value={contactId} onPick={setContactId} />
            </>
          ) : scope === "queue" ? (
            <>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Add contacts to the batch</label>
              <MemberSearch T={T} contacts={cs.filter((c) => !queue.some((x) => x.id === c.id))} value="" onPick={queueAdd} />
              {queue.length === 0 ? (
                <p style={{ fontSize: 12.5, color: T.textDim, margin: "10px 0 0" }}>Type a name above and pick people — they collect here. Checked names print together in one batch.</p>
              ) : (
                <div style={{ marginTop: 12, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, overflow: "hidden" }}>
                  {queue.map((x) => { const qc = cs.find((c) => c.id === x.id); if (!qc) return null; return (
                    <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderBottom: `1px solid ${T.border}`, background: x.checked ? T.surface : T.surfaceAlt }}>
                      <input type="checkbox" checked={x.checked} onChange={() => queueToggle(x.id)} style={{ width: 16, height: 16, accentColor: T.accent, flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 600, color: x.checked ? T.text : T.textDim }}>{fullName(qc)}</div>
                        <div style={{ fontSize: 11.5, color: T.textDim }}>{[qc.level, hasMailingAddress(qc) ? null : "no usable mailing address"].filter(Boolean).join(" · ")}</div>
                      </div>
                      <button onClick={() => queueRemove(x.id)} style={{ ...linkBtn(T), color: T.red, fontSize: 11, flexShrink: 0 }}>Remove</button>
                    </div>
                  ); })}
                  <div style={{ padding: "7px 12px", fontSize: 12, color: T.textMuted }}>{queue.filter((x) => x.checked).length} of {queue.length} checked will print</div>
                </div>
              )}
            </>
          ) : (
            <>
              <Select T={T} label="Send to" value={group} onChange={setGroup} options={groups.map((g) => ({ value: g.id, label: g.label }))} />
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={excludeNoAddr} onChange={(e) => setExcludeNoAddr(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                Skip contacts with no street address
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={onePerHousehold} onChange={(e) => setOnePerHousehold(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent }} />
                One letter per household (couples get a single copy)
              </label>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 8, fontSize: 13, color: T.text, cursor: "pointer" }}>
                <input type="checkbox" checked={isAsk} onChange={(e) => setIsAsk(e.target.checked)} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 1 }} />
                <span>This letter asks for money (a renewal or appeal) {"\u2014"} leave out anyone marked {"\u201c"}No solicitations{"\u201d"}{(() => { const n = cs.filter(selectedGroup.filter).filter((c) => c.noSolicit && c.commPref !== "No contact").length; return isAsk && n ? <span style={{ display: "block", fontSize: 11.5, color: T.textMuted }}>{n} left out</span> : null; })()}</span>
              </label>
              {householdMerged > 0 && <div style={{ fontSize: 11.5, color: T.textMuted, margin: "5px 0 0 25px" }}>{householdMerged} partner{householdMerged === 1 ? "" : "s"} merged into {householdMerged === 1 ? "their household\u2019s" : "their households\u2019"} letter. Use {"{household_name}"} in the template to address both.</div>}
              {breakdown && (
                <div style={{ marginTop: 12, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "11px 13px" }}>
                  <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>Who this reaches</div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                    <span style={{ fontFamily: T.fontDisplay, fontSize: 24, fontWeight: 800, color: T.text }}>{breakdown.mailMergeable}</span>
                    <span style={{ fontSize: 13, color: T.textMuted }}>have an <strong style={{ color: T.text }}>email on file</strong> (not opted out) — usable with Email in batches</span>
                  </div>
                  {(breakdown.noEmailWillPrint > 0 || breakdown.optedOut > 0) && (
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontFamily: T.fontDisplay, fontSize: 24, fontWeight: 800, color: T.text }}>{breakdown.noEmailWillPrint + breakdown.optedOut}</span>
                      <span style={{ fontSize: 13, color: T.textMuted }}>need to be <strong style={{ color: T.text }}>printed</strong>{breakdown.optedOut > 0 ? ` (incl. ${breakdown.optedOut} excluded from email sends)` : ""}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, borderTop: `1px solid ${T.border}`, paddingTop: 8, marginTop: 8 }}>
                    <span style={{ fontFamily: T.fontDisplay, fontSize: 15, fontWeight: 700, color: T.text }}>{breakdown.total}</span>
                    <span style={{ fontSize: 12, color: T.textMuted }}>total in this send{breakdown.total !== breakdown.groupTotal ? ` · ${breakdown.groupTotal - breakdown.total} more matched the group but were excluded below` : ""}</span>
                  </div>
                  {(breakdown.noAddrSkipped > 0 || breakdown.noContactExcluded > 0) && (
                    <div style={{ marginTop: 8, fontSize: 12, color: T.orange, lineHeight: 1.55 }}>
                      Excluded: {[
                        breakdown.noAddrSkipped > 0 ? `${breakdown.noAddrSkipped} with no street address` : null,
                        breakdown.noContactExcluded > 0 ? `${breakdown.noContactExcluded} on "No contact" preference` : null,
                      ].filter(Boolean).join(" · ")}
                    </div>
                  )}
                  {excludedWithEmail.length > 0 && goBatchEmail && (
                    <div style={{ marginTop: 10, padding: "10px 12px", background: T.accentSoft, border: `1px solid ${T.accentBorder}`, borderRadius: T.radiusSm, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12.5, color: T.text }}>{excludedWithEmail.length} of those excluded {excludedWithEmail.length === 1 ? "has" : "have"} an email on file.</span>
                      <button onClick={() => goBatchEmail(excludedWithEmail.map((c) => c.id), `Couldn't mail — ${selectedGroup.label} (${excludedWithEmail.length})`)} style={btn(T, "secondary", "sm")}>Email them instead</button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </Panel>
        </div>

        {/* Preview panel — fills remaining width */}
        <div style={{ flex: 1, minWidth: 0 }}>
        <Panel T={T} title="Preview">
          {recipients.length === 0 ? (
            <div style={{ fontSize: 13, color: T.textMuted, padding: "20px 0", textAlign: "center" }}>{scope === "one" ? "Pick a contact to preview." : scope === "queue" ? "Add and check at least one contact above." : "No one matches this group right now."}</div>
          ) : (
            <>
              {/* Render the merged letter as an actual page, not raw text */}
              <div style={{ background: "#cbd5e1", padding: 16, borderRadius: T.radiusMd, overflowY: "auto", maxHeight: "60vh" }}>
                <div style={{ width: 816, margin: "0 auto", zoom: 0.72, boxShadow: "0 1px 4px rgba(0,0,0,.15)", borderRadius: 4, overflow: "hidden" }}
                  dangerouslySetInnerHTML={{ __html: safeHTML(letterDocHTML(template.body, recipients[0], mergeOpts, lh)) }} />
              </div>
              {scope !== "one" && recipients.length > 1 && <p style={tiny(T)}>Showing the first of {recipients.length}. Printing produces one per recipient, each on its own page.</p>}
            </>
          )}
        </Panel>
        </div>
      </div>
    </Page>
  );
}
// ── reusable letter editor: write a template, insert {fields}, see a live preview ──
// ── Full-page Word-style letter editor ──────────────────────────────────────
// Toolbar at top, A-letter page canvas below, live page-break markers + page
// numbers, draggable images/QR codes, merge-field palette in toolbar.
// Bodies stored as HTML. Legacy plain-text converted on load.
function LetterEditor({ T, initial, mergeOpts, onSave, onCancel, previewContact, headers, headerHTMLFor }) {
  const _mo = mergeOpts || { orgInfo: undefined, levels: LEVELS };
  const [name, setName] = React.useState(initial?.name || "");
  const [headerId, setHeaderId] = React.useState(initial?.headerId || (headers && (headers.find((h) => h.isDefault) || headers[0]) || {}).id || "");
  const [kind, setKind] = React.useState(initial?.kind || "letter");
  const initialHeaderId = React.useRef(headerId);
  const edRef = React.useRef(null);
  const baseRef = React.useRef(null); // body as loaded, to detect unsaved changes
  const savedRange = React.useRef(null);
  const [rev, setRev] = React.useState(0);
  const [pages, setPages] = React.useState(1);
  const previewTimer = React.useRef(null);
  const [qrDialog, setQrDialog] = React.useState(null);
  const [linkDialog, setLinkDialog] = React.useState(null);
  const [fieldOpen, setFieldOpen] = React.useState(false);
  // Floating images: separately positioned on the page canvas, not in the text flow
  const [floatingImgs, setFloatingImgs] = React.useState([]); // [{id,src,x,y,w,h,isQr}]
  const [selFlt, setSelFlt] = React.useState(null); // id of selected floating image
  const canvasRef = React.useRef(null); // the page canvas div
  // Inline images (in text flow, text wraps) — keep old machinery for inline inserts
  const [selImg, setSelImg] = React.useState(null);
  const selImgRef = React.useRef(null);
  const PAGE_H = 1056; // 11in at 96dpi — canvas is 1:1 with the printed sheet

  const schedulePreview = () => {
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => setRev((n) => n + 1), 350);
  };
  React.useEffect(() => () => { if (previewTimer.current) clearTimeout(previewTimer.current); }, []);

  const toHtml = (b) => {
    if (!b) return "";
    if (/<[a-zA-Z][^>]*>|<br\s*\/?>/i.test(b)) {
      let h = b.replace(/\n/g, "<br>");
      // Runs of <br> were how old bodies faked paragraph breaks. Two or more in
      // a row become a real paragraph so they space like everything else, and
      // trailing <br> before a block close (which added a phantom blank line)
      // is dropped.
      h = h.replace(/(?:\s*<br\s*\/?>\s*){2,}/gi, "</p><p>");
      h = h.replace(/(?:\s*<br\s*\/?>\s*)+(?=<\/(?:p|div|li)>)/gi, "");
      if (!/^\s*<(p|div|h[1-6]|ul|ol|blockquote)/i.test(h)) h = `<p>${h}</p>`;
      return h;
    }
    return b.split(/\n{2,}/).map((para) => `<p>${para.replace(/\n/g, "<br>")}</p>`).join("");
  };
  React.useEffect(() => {
    try { document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* not supported — harmless */ }
    const { html, imgs } = extractFloatingImgs(initial?.body || "");
    if (edRef.current) edRef.current.innerHTML = safeHTML(toHtml(html));
    const migrated = imgs.length ? migrateFloatingImgs(imgs) : [];
    if (imgs.length) setFloatingImgs(migrated);
    // baseline in exactly the form getHtml() produces, so "changed?" compares like with like
    baseRef.current = (edRef.current ? edRef.current.innerHTML : "") + (migrated.length ? `<div data-floating-imgs style="display:none">${encodeURIComponent(JSON.stringify(migrated))}</div>` : "");
    setRev((n) => n + 1);
    // eslint-disable-next-line
  }, []);

  // Page count is measured on the whole page wrapper (letterhead + body), since
  // the letterhead consumes page-1 space too. Re-measured on every settled edit.
  const pageWrapRef = React.useRef(null);
  const lhRef = React.useRef(null);
  const [lhH, setLhH] = React.useState(0);
  React.useEffect(() => {
    setLhH(lhRef.current ? lhRef.current.offsetHeight : 0);
  }, [rev, headerId]);
  React.useEffect(() => {
    const el = pageWrapRef.current || edRef.current;
    if (!el) return;
    // -4px tolerance: content that exactly fills a page shouldn't tip into the next.
    setPages(Math.max(1, Math.ceil((el.scrollHeight - 4) / PAGE_H)));
  }, [rev, headerId, lhH]);

  const saveSel = () => {
    const s = window.getSelection();
    if (s && s.rangeCount && edRef.current && edRef.current.contains(s.anchorNode))
      savedRange.current = s.getRangeAt(0).cloneRange();
  };
  const restoreSel = () => { const s = window.getSelection(); if (savedRange.current) { s.removeAllRanges(); s.addRange(savedRange.current); } };
  const focusEd = () => { edRef.current && edRef.current.focus(); restoreSel(); };
  const exec = (cmd, val) => { focusEd(); document.execCommand(cmd, false, val); saveSel(); schedulePreview(); };

  const insertHTMLAtCaret = (html) => {
    focusEd();
    try {
      const sel = window.getSelection();
      let range;
      if (sel && sel.rangeCount && edRef.current && edRef.current.contains(sel.anchorNode)) {
        range = sel.getRangeAt(0);
      } else if (edRef.current) {
        range = document.createRange();
        range.selectNodeContents(edRef.current);
        range.collapse(false);
      } else { return; }
      range.deleteContents();
      const tpl = document.createElement("template");
      tpl.innerHTML = safeHTML(html);
      const frag = tpl.content;
      const last = frag.lastChild;
      range.insertNode(frag);
      if (last && sel) {
        const r2 = document.createRange();
        r2.setStartAfter(last);
        r2.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r2);
      }
    } catch {
      try { document.execCommand("insertHTML", false, html); } catch { /* quiet */ }
    }
    saveSel();
    schedulePreview();
  };

  // (getHtml defined above with floating image serialization)
  const insertField = (key) => { insertHTMLAtCaret(`<span data-field="${key}" style="background:#dbeafe;color:#1d4ed8;border-radius:3px;padding:0 3px;font-size:.9em">{${key}}</span>`); setFieldOpen(false); };

  // Add a freely-draggable floating image on the canvas overlay
  const addFloatingImg = (imgSrc, isQr) => {
    const id = "fi" + Date.now();
    const sz = isQr ? 140 : 200;
    setFloatingImgs((prev) => [...prev, { id, src: imgSrc, x: 72, y: 72, w: sz, h: sz, isQr, v: 2 }]);
    setSelFlt(id);
  };

  // Build inline (text-flow) image wrapper — for when user explicitly wants inline
  const makeImgWrap = (imgSrc, size, floatDir, isSquare) => {
    const sq = isSquare ? `width:${size}px;height:${size}px;` : `width:${size}px;height:auto;`;
    const floatStyle = floatDir === "none"
      ? `display:block;margin:8px auto;clear:both;`
      : `float:${floatDir};margin:${floatDir === "left" ? "4px 14px 4px 0" : "4px 0 4px 14px"};`;
    return `<span contenteditable="false" data-imgwrap="1" data-float="${floatDir}" style="${floatStyle}${sq}resize:both;overflow:hidden;display:${floatDir === "none" ? "block" : "inline-block"};min-width:40px;min-height:40px;cursor:pointer;position:relative;"><img src="${imgSrc}" style="width:100%;height:100%;object-fit:contain;display:block;pointer-events:none;" /></span>`;
  };

  // Mouse handlers for drag-move and resize of floating images
  const onFltMouseDown = (e, id, mode) => {
    e.preventDefault(); e.stopPropagation();
    setSelFlt(id);
    const img = floatingImgs.find((f) => f.id === id);
    if (!img) return;
    // Kept here, not in a ref the mouse-up clears: React can apply the last moves after the mouse is
    // released, and reading the cleared ref then crashed the editor (losing unsaved changes).
    const from = { startX: e.clientX, startY: e.clientY, origX: img.x, origY: img.y, origW: img.w };
    const onMove = (mv) => {
      const dx = mv.clientX - from.startX;
      const dy = mv.clientY - from.startY;
      setFloatingImgs((prev) => prev.map((f) => {
        if (f.id !== id) return f;
        if (mode === "drag") return { ...f, x: Math.max(0, from.origX + dx), y: Math.max(0, from.origY + dy) };
        const nw = Math.max(40, from.origW + dx);
        return { ...f, w: nw, h: nw }; // keep square for QR; free for photos
      }));
    };
    const onUp = () => { window.removeEventListener("mousemove", onMove); window.removeEventListener("mouseup", onUp); };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Serialize floating images into the saved body so they persist
  const getHtml = () => {
    const bodyHtml = edRef.current ? edRef.current.innerHTML : "";
    if (floatingImgs.length === 0) return bodyHtml;
    // Append floating images as absolutely-positioned data (stored in a hidden div)
    const fltData = JSON.stringify(floatingImgs);
    return bodyHtml + `<div data-floating-imgs style="display:none">${encodeURIComponent(fltData)}</div>`;
  };

  const insertLink = () => setLinkDialog({ url: "https://", text: "" });
  const commitLink = () => {
    const url = (linkDialog?.url || "").trim();
    if (!url) { setLinkDialog(null); return; }
    const text = (linkDialog.text || "").trim() || url;
    insertHTMLAtCaret(`<a href="${url.replace(/"/g, "&quot;")}">${text.replace(/</g, "&lt;")}</a>`);
    setLinkDialog(null);
  };

  const insertImage = () => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        const placeRaw = () => addFloatingImg(reader.result, false);
        img.onload = () => {
          const MAX = 1400;
          const scale = Math.min(1, MAX / Math.max(img.width || 1, img.height || 1));
          const big = typeof reader.result === "string" && reader.result.length > 400000;
          if (scale >= 1 && !big) { placeRaw(); return; }
          try {
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
            canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            addFloatingImg(canvas.toDataURL("image/jpeg", 0.85), false);
          } catch { placeRaw(); }
        };
        img.onerror = placeRaw;
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
    };
    inp.click();
  };

  const insertQR = () => setQrDialog({ text: "https://dickinsonhistoricalsociety.org" });
  const commitQR = () => {
    const data = (qrDialog?.text || "").trim();
    if (!data) { setQrDialog(null); return; }
    try {
      const qr = qrcode(0, "M"); qr.addData(data); qr.make();
      const url = qr.createDataURL(5, 8);
      addFloatingImg(url, true);
      setQrDialog(null);
    } catch (e) {
      appAlert("Couldn't generate that QR code: " + (e && e.message ? e.message : String(e)));
    }
  };

  const hasContent = React.useMemo(() => {
    const html = getHtml();
    return !!html.replace(/<[^>]*>/g, "").trim() || /<img/i.test(html);
    // eslint-disable-next-line
  }, [rev]);

  // Toolbar button helper
  const tb = (label, onClick, title, active) => (
    <button type="button" title={title}
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      style={{ minWidth: 28, height: 28, padding: "0 7px", fontSize: 13, border: `1px solid ${T.border}`, borderRadius: 4, background: active ? T.accentSoft || "#dbeafe" : T.surfaceAlt, color: active ? T.accent : T.text, cursor: "pointer", fontWeight: 600, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
      {label}
    </button>
  );
  const tbSep = <span style={{ width: 1, height: 22, background: T.border, margin: "0 4px", flexShrink: 0 }} />;
  const selStyle = { height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, color: T.text, fontSize: 12, padding: "0 4px", cursor: "pointer" };
  const heads = headers || [];
  const headerHTML = headerHTMLFor && headerId ? (headerHTMLFor({ headerId }) || "") : "";

  // Page-break bands. Drawn at each sheet boundary as an opaque canvas-coloured
  // strip so the sheets read as separate pieces of paper with space between them,
  // instead of one endless scroll with a hairline through it.
  const PAGE_GAP = 26;
  const pageBreaks = [];
  for (let p = 1; p < pages; p++) pageBreaks.push(p * PAGE_H);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", background: T.bg || T.surface, overflow: "hidden" }}>
      {/* ── Top meta bar ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0, flexWrap: "wrap" }}>
        <button onMouseDown={(e) => { e.preventDefault(); const changed = (baseRef.current !== null && getHtml() !== baseRef.current) || name !== (initial?.name || "") || kind !== (initial?.kind || "letter") || headerId !== initialHeaderId.current; if (!changed) { onCancel(); return; } appConfirm("Leave without saving? Your changes to this template will be lost.").then((ok) => { if (ok) onCancel(); }); }} style={{ ...btn(T, "secondary"), padding: "5px 12px", fontSize: 12 }}>← Back</button>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name…"
          style={{ flex: "1 1 180px", minWidth: 120, height: 30, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, color: T.text, padding: "0 10px", fontSize: 13.5, outline: "none" }} />
        {heads.length > 0 && (
          <select value={headerId} onChange={(e) => setHeaderId(e.target.value)} style={{ ...selStyle, minWidth: 120 }}>
            <option value="none">No letterhead</option>
            {heads.map((h) => <option key={h.id} value={h.id}>{h.name}{h.isDefault ? " ✓" : ""}</option>)}
          </select>
        )}
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={selStyle}>
          <option value="letter">Letter</option>
          <option value="invoice">Invoice</option>
        </select>
        <span style={{ fontSize: 12, color: pages > 1 ? T.orange || "#f59e0b" : T.textMuted, fontWeight: 600, marginLeft: 4 }}>
          {pages} page{pages === 1 ? "" : "s"}
        </span>
        <button
          onMouseDown={(e) => { e.preventDefault(); const html = getHtml(); onSave({ id: initial?.id || "lt" + Date.now(), name: name.trim() || "Untitled letter", kind, headerId, body: html }); }}
          disabled={!hasContent}
          style={{ ...btn(T), padding: "5px 16px", fontSize: 12, opacity: hasContent ? 1 : 0.5 }}>
          Save template
        </button>
      </div>

      {/* ── Word-style toolbar ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "6px 12px", borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0, flexWrap: "wrap", rowGap: 4 }}>
        {/* Style / Font / Size */}
        <select onChange={(e) => { exec("formatBlock", e.target.value); e.target.value = ""; }} defaultValue="" title="Paragraph style" style={selStyle}>
          <option value="" disabled>Style</option>
          <option value="P">Normal</option>
          <option value="H1">Heading 1</option>
          <option value="H2">Heading 2</option>
          <option value="H3">Heading 3</option>
          <option value="BLOCKQUOTE">Quote</option>
        </select>
        <select onChange={(e) => { exec("fontName", e.target.value); e.target.value = ""; }} defaultValue="" title="Font" style={selStyle}>
          <option value="" disabled>Font</option>
          {["Georgia", "Times New Roman", "Arial", "Helvetica", "Courier New", "Verdana", "Palatino"].map((f) => <option key={f} value={f}>{f}</option>)}
        </select>
        <select onChange={(e) => { exec("fontSize", e.target.value); e.target.value = ""; }} defaultValue="" title="Size" style={selStyle}>
          <option value="" disabled>Size</option>
          <option value="1">8pt</option><option value="2">10pt</option><option value="3">12pt</option>
          <option value="4">14pt</option><option value="5">18pt</option><option value="6">24pt</option><option value="7">36pt</option>
        </select>
        {tbSep}
        {tb(<b>B</b>, () => exec("bold"), "Bold (Ctrl+B)")}
        {tb(<i>I</i>, () => exec("italic"), "Italic (Ctrl+I)")}
        {tb(<u>U</u>, () => exec("underline"), "Underline (Ctrl+U)")}
        {tb(<s>S</s>, () => exec("strikeThrough"), "Strikethrough")}
        <label title="Text color" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, cursor: "pointer", fontSize: 13, color: T.text, position: "relative" }}>
          <span>A</span><span style={{ position: "absolute", bottom: 3, left: 4, right: 4, height: 3, background: "currentColor", borderRadius: 1 }} />
          <input type="color" onMouseDown={(e) => e.stopPropagation()} onChange={(e) => exec("foreColor", e.target.value)} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
        </label>
        <label title="Highlight" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 28, height: 28, border: `1px solid ${T.border}`, borderRadius: 4, background: T.surfaceAlt, cursor: "pointer", fontSize: 13 }}>
          🖍<input type="color" onMouseDown={(e) => e.stopPropagation()} onChange={(e) => exec("hiliteColor", e.target.value)} style={{ width: 0, height: 0, opacity: 0, position: "absolute" }} />
        </label>
        {tbSep}
        {tb("≡←", () => exec("justifyLeft"), "Align left")}
        {tb("≡", () => exec("justifyCenter"), "Center")}
        {tb("≡→", () => exec("justifyRight"), "Align right")}
        {tb("⇔", () => exec("justifyFull"), "Justify")}
        {tbSep}
        {tb("• —", () => exec("insertUnorderedList"), "Bullet list")}
        {tb("1. —", () => exec("insertOrderedList"), "Numbered list")}
        {tb("⇥", () => exec("indent"), "Indent")}
        {tb("⇤", () => exec("outdent"), "Outdent")}
        {tbSep}
        {tb("🔗", insertLink, "Insert hyperlink")}
        {tb("🖼", insertImage, "Insert photo")}
        {tb("▦ QR", insertQR, "Insert QR code")}
        {tbSep}
        {tbSep}
        {tb("✕ Clear", () => exec("removeFormat"), "Remove formatting")}
        {tb("— HR", () => exec("insertHorizontalRule"), "Insert horizontal rule")}
      </div>

      {/* ── Merge fields row ── */}
      <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "5px 12px", borderBottom: `1px solid ${T.border}`, background: T.accentSoft || "#eff6ff", flexShrink: 0, flexWrap: "wrap", rowGap: 4 }}>
        <span style={{ fontSize: 11, color: T.accent || "#1d4ed8", fontWeight: 700, marginRight: 4, whiteSpace: "nowrap" }}>INSERT FIELD:</span>
        {[...LETTER_FIELDS, ...(((mergeOpts && mergeOpts.customFields) || []).map((cf) => ({ key: customKey(cf.label), label: cf.label })))].map((f) => (
          <button key={f.key} type="button"
            onMouseDown={(e) => { e.preventDefault(); insertField(f.key); }}
            title={`Insert {${f.key}}`}
            style={{ height: 24, padding: "0 8px", fontSize: 11.5, border: `1px solid ${T.accent || "#1d4ed8"}44`, borderRadius: 4, background: "#fff", color: T.accent || "#1d4ed8", cursor: "pointer", fontFamily: "monospace", whiteSpace: "nowrap" }}>
            {"{" + f.key + "}"}
          </button>
        ))}
      </div>

      {/* ── Page canvas area ── */}
      <div style={{ flex: 1, overflowY: "auto", background: "#cbd5e1", padding: "24px 0" }}
        onClick={(e) => {
          setFieldOpen(false);
          const wrap = e.target.closest("[data-imgwrap]");
          if (wrap && edRef.current && edRef.current.contains(wrap)) {
            e.preventDefault();
            setSelImg(wrap); selImgRef.current = wrap;
            edRef.current.querySelectorAll("[data-imgwrap]").forEach((w) => w.style.outline = "none");
            wrap.style.outline = "2px solid #3b82f6";
          } else if (!e.target.closest("[data-fltimg]")) {
            if (selImgRef.current) { selImgRef.current.style.outline = "none"; selImgRef.current = null; }
            setSelImg(null);
            if (!e.target.closest("[data-fltimg]")) setSelFlt(null);
          }
        }}>
        <div ref={canvasRef} style={{ position: "relative", width: 816, margin: "0 auto" }}>
          {/* Single unified white page */}
          <div ref={pageWrapRef} style={{ background: "#fff", boxShadow: "0 1px 4px rgba(0,0,0,.12)", borderRadius: 6, overflow: "visible", boxSizing: "border-box", position: "relative" }}>
            <style dangerouslySetInnerHTML={{ __html: LH_CSS + LETTER_BODY_CSS }} />
            {headerHTML && (
              <div ref={lhRef} style={{ padding: "48px 72px 0" }}
                dangerouslySetInnerHTML={{ __html: `<style>${LH_CSS}</style>${safeHTML(headerHTML)}` }} />
            )}
            <div ref={edRef}
              className="lbody"
              contentEditable suppressContentEditableWarning
              onKeyUp={saveSel} onMouseUp={saveSel}
              onInput={() => { schedulePreview(); saveSel(); }}
              onBlur={saveSel}
              onDragOver={(e) => e.preventDefault()}
              style={{
                minHeight: Math.max(160, PAGE_H - lhH),
                padding: headerHTML ? "10px 72px 48px" : "48px 72px",
                fontSize: 14, lineHeight: 1.75, color: "#1e293b",
                outline: "none", fontFamily: "Georgia, serif",
              }} />

            {/* ── Floating images overlay — absolutely positioned on the page ── */}
            {floatingImgs.map((fi) => {
              const isSel = selFlt === fi.id;
              return (
                <div key={fi.id} data-fltimg="1"
                  onMouseDown={(e) => onFltMouseDown(e, fi.id, "drag")}
                  style={{
                    position: "absolute", left: fi.x, top: fi.y,
                    width: fi.w, height: fi.h,
                    cursor: "move", userSelect: "none",
                    outline: isSel ? "2px solid #3b82f6" : "1px dashed #94a3b8",
                    borderRadius: 3, zIndex: 20,
                  }}>
                  <img src={fi.src} alt={fi.isQr ? "QR code" : "image"}
                    style={{ width: "100%", height: "100%", objectFit: "contain", display: "block", pointerEvents: "none" }} />
                  {/* Resize handle */}
                  <div
                    onMouseDown={(e) => { e.stopPropagation(); onFltMouseDown(e, fi.id, "resize"); }}
                    style={{ position: "absolute", right: -6, bottom: -6, width: 14, height: 14, background: "#3b82f6", borderRadius: 3, cursor: "se-resize", zIndex: 21 }} />
                  {/* Selection toolbar */}
                  {isSel && (
                    <div style={{ position: "absolute", top: -40, left: 0, background: "#fff", border: "1px solid #3b82f6", borderRadius: 5, boxShadow: "0 2px 8px rgba(0,0,0,.18)", padding: "4px 8px", display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", zIndex: 30 }}
                      onMouseDown={(e) => e.stopPropagation()}>
                      <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>SIZE:</span>
                      {[["S", 80], ["M", 140], ["L", 240], ["XL", 380]].map(([lbl, sz]) => (
                        <button key={lbl} type="button"
                          onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setFloatingImgs((prev) => prev.map((f) => f.id === fi.id ? { ...f, w: sz, h: sz } : f)); }}
                          style={{ padding: "2px 7px", fontSize: 11, border: "1px solid #cbd5e1", borderRadius: 3, background: "#f8fafc", cursor: "pointer" }}>{lbl}</button>
                      ))}
                      <span style={{ width: 1, height: 16, background: "#e2e8f0" }} />
                      <button type="button"
                        onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); setFloatingImgs((prev) => prev.filter((f) => f.id !== fi.id)); setSelFlt(null); }}
                        style={{ padding: "2px 7px", fontSize: 11, border: "1px solid #fca5a5", borderRadius: 3, background: "#fff", color: "#ef4444", cursor: "pointer" }}>✕ Delete</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Inline image selection toolbar (for text-flow images) */}
          {selImg && (() => {
            const setFloat = (dir) => {
              const w = selImgRef.current; if (!w) return;
              w.dataset.float = dir;
              if (dir === "none") w.style.cssText = `display:block;margin:8px auto;clear:both;resize:both;overflow:hidden;min-width:40px;min-height:40px;cursor:pointer;outline:2px solid #3b82f6;width:${w.offsetWidth}px;`;
              else { const mg = dir === "left" ? "4px 14px 4px 0" : "4px 0 4px 14px"; w.style.cssText = `float:${dir};margin:${mg};resize:both;overflow:hidden;display:inline-block;min-width:40px;min-height:40px;cursor:pointer;outline:2px solid #3b82f6;width:${w.offsetWidth}px;`; }
              schedulePreview();
            };
            const deleteImg = () => { const w = selImgRef.current; if (w && w.parentNode) w.parentNode.removeChild(w); setSelImg(null); selImgRef.current = null; schedulePreview(); };
            const cur = selImg.dataset.float || "left";
            const btnS = (active) => ({ padding: "3px 9px", fontSize: 12, border: `1px solid ${active ? "#3b82f6" : "#cbd5e1"}`, borderRadius: 4, background: active ? "#3b82f6" : "#fff", color: active ? "#fff" : "#1e293b", cursor: "pointer" });
            return (
              <div style={{ position: "absolute", top: 4, left: 0, zIndex: 50, background: "#fff", border: "1px solid #3b82f6", borderRadius: 6, boxShadow: "0 2px 10px rgba(0,0,0,.2)", padding: "5px 8px", display: "flex", alignItems: "center", gap: 6, pointerEvents: "all" }}>
                <span style={{ fontSize: 11, color: "#64748b", fontWeight: 700 }}>WRAP:</span>
                <button type="button" style={btnS(cur === "left")} onMouseDown={(e) => { e.preventDefault(); setFloat("left"); }}>← Left</button>
                <button type="button" style={btnS(cur === "none")} onMouseDown={(e) => { e.preventDefault(); setFloat("none"); }}>Center</button>
                <button type="button" style={btnS(cur === "right")} onMouseDown={(e) => { e.preventDefault(); setFloat("right"); }}>Right →</button>
                <span style={{ width: 1, height: 18, background: "#e2e8f0" }} />
                <button type="button" style={{ ...btnS(false), color: "#ef4444", borderColor: "#ef4444" }} onMouseDown={(e) => { e.preventDefault(); deleteImg(); }}>✕ Delete</button>
              </div>
            );
          })()}

          {/* Page-break bands — visible space between sheets */}
          {pageBreaks.map((y, i) => (
            <div key={y} aria-hidden="true"
              style={{
                position: "absolute", left: -12, right: -12, top: y, height: PAGE_GAP,
                background: "#cbd5e1", pointerEvents: "none", zIndex: 12,
                borderTop: "1px solid rgba(15,23,42,.18)", borderBottom: "1px solid rgba(15,23,42,.18)",
                boxShadow: "inset 0 6px 8px -8px rgba(15,23,42,.55), inset 0 -6px 8px -8px rgba(15,23,42,.55)",
                display: "flex", alignItems: "center", justifyContent: "space-between",
                padding: "0 14px", boxSizing: "border-box",
              }}>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", letterSpacing: ".04em" }}>END OF PAGE {i + 1}</span>
              <span style={{ fontSize: 10, fontWeight: 700, color: "#475569", letterSpacing: ".04em" }}>PAGE {i + 2} STARTS</span>
            </div>
          ))}
        </div>
        <div style={{ textAlign: "center", marginTop: 12, fontSize: 12, color: "#64748b" }}>
          {pages === 1 ? "1 page" : `${pages} pages — each recipient prints on their own page(s)`}
          {floatingImgs.length > 0 && <span style={{ marginLeft: 10, color: "#f59e0b" }}>⚠️ {floatingImgs.length} floating image{floatingImgs.length > 1 ? "s" : ""} — positions are approximate on print</span>}
        </div>
      </div>

      {/* ── QR dialog ── */}
      {qrDialog && (
        <div onClick={() => setQrDialog(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Insert QR code</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>Enter a URL or any short text. The QR code is generated offline and dropped into the letter. You can drag it to reposition it.</p>
            <input autoFocus value={qrDialog.text} onChange={(e) => setQrDialog({ text: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") commitQR(); if (e.key === "Escape") setQrDialog(null); }}
              placeholder="https://…"
              style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none", marginBottom: 16 }} />
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setQrDialog(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitQR} disabled={!qrDialog.text.trim()} style={{ ...btn(T), opacity: qrDialog.text.trim() ? 1 : 0.5 }}>Insert QR</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Link dialog ── */}
      {linkDialog && (
        <div onClick={() => setLinkDialog(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: "0 8px 24px rgba(0,0,0,.4)", padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14 }}>Insert hyperlink</div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>URL</label>
              <input autoFocus value={linkDialog.url} onChange={(e) => setLinkDialog((d) => ({ ...d, url: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") commitLink(); if (e.key === "Escape") setLinkDialog(null); }}
                placeholder="https://…"
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none" }} />
            </div>
            <div style={{ marginBottom: 16 }}>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Display text (leave blank to show URL)</label>
              <input value={linkDialog.text} onChange={(e) => setLinkDialog((d) => ({ ...d, text: e.target.value }))}
                placeholder="Click here"
                style={{ width: "100%", boxSizing: "border-box", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", fontSize: 13, color: T.text, outline: "none" }} />
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setLinkDialog(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={commitLink} disabled={!linkDialog.url.trim()} style={{ ...btn(T), opacity: linkDialog.url.trim() ? 1 : 0.5 }}>Insert link</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
// ── template manager (lives in Settings; edits the shared template list) ──
function LetterTemplates({ T, templates, setTemplates }) {
  const [editing, setEditing] = React.useState(null);
  const save = (tpl) => {
    setTemplates((prev) => prev.some((t) => t.id === tpl.id) ? prev.map((t) => t.id === tpl.id ? tpl : t) : [...prev, tpl]);
    setEditing(null);
  };
  const remove = (id) => { appConfirm("Delete this letter template?").then((ok) => { if (ok) setTemplates((prev) => prev.filter((t) => t.id !== id)); }); };
  const duplicate = (t) => {
    const copy = { ...t, id: "lt" + Date.now() + Math.random().toString(36).slice(2, 5), name: t.name + " (Copy)" };
    setTemplates((prev) => [...prev, copy]);
  };
  if (editing) return <LetterEditor T={T} initial={editing.id ? editing : null} onSave={save} onCancel={() => setEditing(null)} />;
  return (
    <Panel T={T} title="Letter templates" head={<button onClick={() => setEditing({})} style={btn(T)}>+ New template</button>}>
      <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>Write reusable letters with fields like the recipient's name that fill in automatically. These are available in Mailings (mail-merge to a group) and on each contact (print one letter for that person).</p>
      {(templates || []).length === 0 ? (
        <div style={{ fontSize: 13.5, color: T.textMuted, padding: "10px 0" }}>No templates yet. Create one to get started.</div>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>{["Template", "Preview", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>
            {templates.map((t) => (
              <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                <Td T={T} name>{t.name}</Td>
                <Td T={T}><span style={{ color: T.textMuted }}>{bodySnippet(t.body, 60)}</span></Td>
                <Td T={T}>
                  <button onClick={() => setEditing(t)} style={linkBtn(T)}>Edit</button>
                  <button onClick={() => duplicate(t)} style={{ ...linkBtn(T), marginLeft: 12 }}>Duplicate</button>
                  <button onClick={() => remove(t.id)} style={{ ...linkBtn(T), color: T.red, marginLeft: 12 }}>Delete</button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

// ── exports ──
export { Letters, LetterheadManager, BatchEmail, EmailStepper, LetterGenerate, LetterEditor, LetterTemplates };
