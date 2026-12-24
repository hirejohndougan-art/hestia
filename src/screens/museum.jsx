import { Field, HestiaCtx, Page, Panel, Td, Th, Badge, MemberSearch, Select, Tabs } from "../ui/primitives.jsx";
import { Chips, Empty } from "../ui/blocks.jsx";
import { HELP, RESEARCH_STATUSES } from "../lib/help.js";
import { ORG_NAME, appAlert, appConfirm } from "../lib/runtime.js";
import React, { useState } from "react";
import { btn, linkBtn, tiny } from "../ui/style.jsx";
import { escHtml, fmtAnyDate, money, todayISO } from "../lib/format.js";
import { fiscalYearRange, fiscalYearOf, isLifetime } from "../lib/dues.js";
import { printHTML } from "../lib/receipts.js";
import { visitorTotal } from "../lib/giving.js";
import { fullName, findByMemberNo } from "../lib/contacts.js";
import { levelLabel } from "../lib/giving.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// ── Visitor sign-in sheet (0.9.105) ──
// A printable sheet for the front desk that collects everything the Visitor Log records (the date,
// adults / children / seniors in each party, a school or tour group and its size, member visits by
// member #, notes) plus what turns a visitor into a member: name, email, phone, ZIP, first visit,
// and boxes for membership information, the newsletter and volunteering. The bottom of the sheet
// invites them to join, with the levels and dues from Settings. "Enter a sign-in sheet" below types
// a filled-in sheet back into Hestia. In "Supporter" wording the printed sheet says supporter.
function visitorSheetHTML({ org, levels, message, rows }) {
  const e = escHtml;
  const n = Math.max(6, Math.min(30, Number(rows) || 14));
  const cols = [["Name", "17%"], ["Email", "18%"], ["Phone", "10%"], ["ZIP", "6%"], ["Adults", "5%"], ["Children", "5.5%"], ["Seniors", "5%"], ["First visit?", "6%"], ["Member #<br><span>if a member</span>", "7.5%"], ["Send me membership info", "6.5%"], ["Email newsletter", "6.5%"], ["I\u2019d like to volunteer", "7%"]];
  const box = '<span class="bx"></span>';
  const body = Array.from({ length: n }, () => `<tr>${cols.map((c, i) => `<td>${i >= 9 || i === 7 ? box : ""}</td>`).join("")}</tr>`).join("");
  const lv = (levels || []).filter((l) => l && l.name && Number(l.dues) > 0);
  const join = lv.length ? `<div class="join"><div class="jt">Become a member today</div>${message ? `<div class="jm">${e(message)}</div>` : ""}<div class="lv">${lv.map((l) => `<span><b>${e(l.name)}</b> ${money(l.dues).replace(/\.00$/, "")}${l.term ? " / " + e(String(l.term).replace(/^1 /, "")) : ""}</span>`).join("")}</div><div class="jm">Ask at the front desk, or tick \u201cSend me membership info\u201d and we\u2019ll be in touch.</div></div>` : "";
  return `<div class="label-sheet"><style>
    @page{size:11in 8.5in;margin:0.4in}
    html,body{margin:0;padding:0}
    .vs{font-family:Arial,Helvetica,sans-serif;color:#111;width:10.2in}
    .vs h1{font-size:20px;margin:0}
    .vs .top{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;margin-bottom:8px}
    .vs .sub{font-size:12px;color:#444;margin-top:2px}
    .vs .fill{font-size:12px;white-space:nowrap}
    .vs .fill i{display:inline-block;border-bottom:1px solid #333;min-width:1.4in;height:14px;font-style:normal}
    .vs table{width:100%;border-collapse:collapse;table-layout:fixed}
    .vs th{font-size:9.5px;line-height:1.15;text-align:center;border:1px solid #333;background:#eee;padding:3px 2px;font-weight:700}
    .vs th span{font-weight:400;font-size:8.5px}
    .vs td{border:1px solid #333;height:27px;text-align:center;vertical-align:middle}
    .vs .bx{display:inline-block;width:11px;height:11px;border:1.3px solid #333}
    .vs .grp{display:flex;gap:18px;margin:8px 0 0;font-size:12px;flex-wrap:wrap}
    .vs .join{margin-top:10px;border:2px solid #333;border-radius:6px;padding:8px 12px}
    .vs .jt{font-size:15px;font-weight:800}
    .vs .jm{font-size:11.5px;color:#333;margin-top:3px}
    .vs .lv{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12px;margin-top:5px}
    .vs .staff{font-size:10px;color:#555;margin-top:6px}
  </style><div class="vs">
    <div class="top"><div><h1>Welcome to ${e(org || "our museum")}!</h1><div class="sub">Please sign in. Your information stays with us and is never sold or shared.</div></div>
      <div class="fill">Date: <i></i></div></div>
    <table><thead><tr>${cols.map(([h, w]) => `<th style="width:${w}">${h}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>
    <div class="grp"><span class="fill">School / tour group: <i style="min-width:2.6in"></i></span><span class="fill">Group size: <i style="min-width:0.7in"></i></span><span class="fill">How did you hear about us? <i style="min-width:2.4in"></i></span></div>
    ${join}
    <div class="staff">Staff: Notes <span style="display:inline-block;border-bottom:1px solid #777;width:6.5in"></span></div>
  </div></div>`;
}

function VisitorLog({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const log = (ctx.visitorLog || []).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const blank = { date: todayISO(), adults: "", children: "", seniors: "", groupName: "", groupSize: "", notes: "" };
  const [f, setF] = useState(blank);
  const set = (k, v) => setF((p) => ({ ...p, [k]: k === "date" || k === "groupName" || k === "notes" ? v : v.replace(/[^0-9]/g, "") }));
  const n = (x) => Number(x) || 0;
  const entryTotal = visitorTotal(f);
  const save = async () => {
    if (!f.date || entryTotal <= 0) { appAlert("Enter the date and at least one visitor."); return; }
    // Group size is ADDED to adults/children/seniors. Entering the same students in both doubles them.
    if (n(f.groupSize) > 0 && (n(f.adults) + n(f.children) + n(f.seniors)) > 0) {
      const ok = await appConfirm(`This counts ${n(f.adults) + n(f.children) + n(f.seniors)} individual visitor(s) PLUS a group of ${n(f.groupSize)} — ${entryTotal} in all. If the group's people are already in Adults/Children/Seniors, Cancel and clear one of them so they aren't counted twice.`);
      if (!ok) return;
    }
    ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), ...f, adults: n(f.adults), children: n(f.children), seniors: n(f.seniors), groupSize: n(f.groupSize) }, ...(prev || [])]);
    setF({ ...blank, date: f.date });
  };
  // Member visits: look up by number (card scan) or name; counted as adults in the day's totals
  const [mScan, setMScan] = useState(""); const [mId, setMId] = useState(""); const [mParty, setMParty] = useState("");
  const addMemberVisit = () => {
    const m = (ctx.contacts || []).find((c) => c.id === mId); if (!m) return;
    const n = Math.max(1, Number(mParty) || 1);
    ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), date: f.date || todayISO(), adults: n, children: 0, seniors: 0, groupName: "", groupSize: 0, notes: `Member visit: ${fullName(m)}`, memberId: m.id }, ...(prev || [])]);
    setMId(""); setMParty("");
  };
  const remove = async (v) => { if (await appConfirm(`Delete the ${fmtAnyDate(v.date)} entry (${visitorTotal(v)} visitors)?`)) ctx.setVisitorLog((prev) => prev.filter((x) => x.id !== v.id)); };
  const fy = fiscalYearRange(0); const lfy = fiscalYearRange(-1);
  const sumRange = (r) => (ctx.visitorLog || []).filter((v) => v.date >= r.from && v.date <= r.to).reduce((a, v) => a + visitorTotal(v), 0);
  const monthKey = (d) => (d || "").slice(0, 7);
  const months = Array.from(new Set(log.map((v) => monthKey(v.date)))).slice(0, 12);
  // the front desk's + and − buttons keep one entry per day of their own ("Front desk"), next to groups and sign-ins
  const [more, setMore] = useState(false); const [sheet, setSheet] = useState(false);
  const day = f.date || todayISO();
  const desk = (list) => (list || []).find((v) => v.desk && v.date === day);
  const deskCount = (k) => Number((desk(ctx.visitorLog) || {})[k]) || 0;
  const onDay = (ctx.visitorLog || []).filter((v) => v.date === day);
  const dayCount = (k) => onDay.reduce((a, v) => a + (Number(v[k]) || 0), 0);
  const dayTotal = onDay.reduce((a, v) => a + visitorTotal(v), 0);
  const step = (k, by) => ctx.setVisitorLog((prev) => {
    const list = prev || []; const d = desk(list);
    if (!d) return by > 0 ? [{ id: "vis" + Date.now(), date: day, adults: 0, children: 0, seniors: 0, groupName: "", groupSize: 0, notes: "Front desk", desk: true, [k]: by }, ...list] : list;
    const next = { ...d, [k]: Math.max(0, (Number(d[k]) || 0) + by) };
    return visitorTotal(next) > 0 ? list.map((v) => (v.id === d.id ? next : v)) : list.filter((v) => v.id !== d.id); // back to nothing: no empty entry left behind
  });
  const print = () => printHTML("Visitor log", `<h1>Museum visitors</h1><div class="sub">${escHtml(ORG_NAME || "")} · ${fy.label}: ${sumRange(fy)} visitors · table: the ${months.length} most recent month${months.length === 1 ? "" : "s"} with visits</div>
    <table><thead><tr><th>Month</th><th style="text-align:right">Adults</th><th style="text-align:right">Children</th><th style="text-align:right">Seniors</th><th style="text-align:right">Group visitors</th><th style="text-align:right">Total</th></tr></thead><tbody>
    ${months.map((m) => { const vs = log.filter((v) => monthKey(v.date) === m); const s = (k) => vs.reduce((a, v) => a + (Number(v[k]) || 0), 0); return `<tr><td>${m}</td><td style="text-align:right">${s("adults")}</td><td style="text-align:right">${s("children")}</td><td style="text-align:right">${s("seniors")}</td><td style="text-align:right">${s("groupSize")}</td><td style="text-align:right">${vs.reduce((a, v) => a + visitorTotal(v), 0)}</td></tr>`; }).join("")}</tbody></table>`);
  // ── sign-in sheet: print a blank one, and type a filled-in one back in ──
  const org = (ctx.orgInfo && ctx.orgInfo.name) || ORG_NAME || "";
  const sheetMsg = (ctx.orgInfo && typeof ctx.orgInfo.visitorSheetMsg === "string") ? ctx.orgInfo.visitorSheetMsg : "Members keep the museum open and the collection cared for.";
  const [sheetRows, setSheetRows] = useState("14");
  const printSheet = () => printHTML("Visitor sign-in sheet", visitorSheetHTML({ org, levels: ctx.levels, message: sheetMsg, rows: sheetRows }));
  const blankRow = { name: "", email: "", phone: "", zip: "", adults: "", children: "", seniors: "", firstVisit: false, memberNo: "", wantsInfo: false, newsletter: false, volunteer: false, heard: "" };
  const [row, setRow] = useState(blankRow);
  const setR = (k, v) => setRow((p) => ({ ...p, [k]: v }));
  const [entered, setEntered] = useState([]); // what this sheet added, newest first
  const PROSPECT = "Membership prospect";
  // The name on the sheet is this contact: full name, first name alone, "goes by" name, or with a middle
  // initial. Someone else who shares the email (a wife using her husband's) isn't, nor is a Jr. his father.
  const sameNamed = (c, name) => {
    const words = (s) => String(s || "").toLowerCase().replace(/[.,]/g, " ").split(/\s+/).filter(Boolean);
    const w = words(name); const has = (part) => words(part).length > 0 && words(part).every((x) => w.includes(x));
    if (fullName(c).trim().toLowerCase() === name.toLowerCase()) return true;
    const sons = ["jr", "sr", "ii", "iii", "iv"]; const known = [...words(c.last), ...words(c.suffix)];
    if (w.some((x) => sons.includes(x) && !known.includes(x))) return false;
    return (has(c.first) || has(c.preferred)) && (w.length === 1 || !c.last || has(c.last));
  };
  const addFromSheet = () => {
    const name = row.name.trim(); const email = row.email.trim();
    const party = (Number(row.adults) || 0) + (Number(row.children) || 0) + (Number(row.seniors) || 0);
    if (!name && !email && !row.memberNo.trim()) { appAlert("Enter at least a name, an email, or a member number."); return; }
    const contacts = ctx.contacts || [];
    // the person: their member # first, then email, then the exact name
    let who = row.memberNo.trim() ? findByMemberNo(contacts, row.memberNo.trim()) : null;
    // (a couple often shares one email: only the one with the name on the sheet, or a new contact)
    let sharedWith = null;
    if (!who && email) { const same = contacts.filter((c) => !c.deceased && String(c.email || "").trim().toLowerCase() === email.toLowerCase()); who = same.find((c) => fullName(c).trim().toLowerCase() === name.toLowerCase()) || same.find((c) => !name || sameNamed(c, name)) || null; sharedWith = who ? null : same[0] || null; }
    if (!who && name) { const same = contacts.filter((c) => !c.deceased && fullName(c).trim().toLowerCase() === name.toLowerCase()); if (same.length === 1) who = same[0]; }
    const tags = ["Visitor", ...(row.wantsInfo ? [PROSPECT] : []), ...(row.newsletter ? ["Newsletter"] : []), ...(row.volunteer ? ["Volunteer"] : [])];
    const note = [row.firstVisit ? `First visit ${fmtAnyDate(f.date)}` : `Visited ${fmtAnyDate(f.date)}`, row.heard.trim() ? `heard about us: ${row.heard.trim()}` : ""].filter(Boolean).join("; ");
    let id; let isNew = false;
    if (who) {
      id = who.id;
      ctx.setContacts((prev) => prev.map((c) => c.id !== who.id ? c : {
        ...c, tags: Array.from(new Set([...(c.tags || []), ...tags])),
        email: c.email || email, cell: c.cell || row.phone.trim(), zip: c.zip || row.zip.trim(),
        ...(row.volunteer && !(c.vol && c.vol.status) ? { vol: { ...(c.vol || {}), status: "Prospective" } } : {}),
        notes: [c.notes, note].filter(Boolean).join("\n"),
      }));
    } else {
      isNew = true; id = "c" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
      const parts = name.split(/\s+/); const last = parts.length > 1 ? parts.pop() : ""; const first = parts.join(" ");
      ctx.setContacts((prev) => [...prev, { id, first: first || name, last, org: "", type: "Individual", email, altEmail: "", cell: row.phone.trim(), work: "", landline: "", family: [], addr1: "", addr2: "", city: "", state: "", zip: row.zip.trim(),
        tags, level: "", status: "", joined: "", renews: "", commPref: email ? "Email" : "Mail", emailOptOut: false, notes: note, ...(row.volunteer ? { vol: { status: "Prospective" } } : {}) }]);
    }
    if (ctx.setContactTags) ctx.setContactTags((prev) => Array.from(new Set([...(prev || []), ...tags])));
    const isMember = !!(who && who.level);
    if (party > 0) ctx.setVisitorLog((prev) => [{ id: "vis" + Date.now(), date: f.date || todayISO(), adults: Number(row.adults) || 0, children: Number(row.children) || 0, seniors: Number(row.seniors) || 0, groupName: "", groupSize: 0,
      notes: `${isMember ? "Member visit" : "Sign-in"}: ${name || (who && fullName(who)) || email}`, ...(isMember ? { memberId: id } : { contactId: id }) }, ...(prev || [])]);
    setEntered((prev) => [{ key: id + Date.now(), text: `${name || (who && fullName(who)) || email} \u2014 ${isNew ? `new contact${sharedWith ? ` (${fullName(sharedWith)} has the same email)` : ""}` : "matched an existing contact"}${who && name && fullName(who).trim().toLowerCase() !== name.toLowerCase() ? ` (${fullName(who)})` : ""}${row.wantsInfo ? ", on the \u201c" + PROSPECT + "\u201d list" : ""}${party ? `, ${party} visitor${party === 1 ? "" : "s"} counted` : ", no visitors counted (no party size)"}` }, ...prev].slice(0, 12));
    setRow(blankRow);
  };
  const prospects = (ctx.contacts || []).filter((c) => !c.deceased && !c.level && (c.tags || []).includes(PROSPECT)).length;
  const chk = (k, label) => <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 14, color: T.text, cursor: "pointer" }}><input type="checkbox" checked={!!row[k]} onChange={(e) => setR(k, e.target.checked)} />{label}</label>;

  return (
    <MuseumPage T={T} tab="visitors" help={HELP.visitors} sub={`${sumRange(fy)} visitor${sumRange(fy) === 1 ? "" : "s"} this year (${fy.label})${sumRange(lfy) ? `, ${sumRange(lfy)} last year` : ""}`}
      action={<><button onClick={print} style={btn(T, "secondary")}>Print summary</button><button onClick={printSheet} style={btn(T, "secondary")}>Print sign-in sheet</button></>}>
      <Panel T={T} title={f.date === todayISO() ? "Today\u2019s visitors" : `Visitors on ${fmtAnyDate(f.date)}`} head={<span style={{ fontSize: 14.5, color: T.textMuted }}>{dayTotal} counted</span>}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 14, maxWidth: 760 }}>
          {[["adults", "Adults", "adult"], ["children", "Children", "child"], ["seniors", "Seniors", "senior"]].map(([k, l, one]) => { const c = dayCount(k); return (
            <div key={k} style={{ border: `1px solid ${T.borderMid}`, borderRadius: T.radiusLg, padding: 14, textAlign: "center" }}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>{l}</div>
              <div data-count={k} style={{ fontFamily: T.fontDisplay, fontSize: 38, fontWeight: 800, lineHeight: 1.3 }}>{c}</div>
              <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
                <button onClick={() => step(k, -1)} disabled={!deskCount(k)} aria-label={`One fewer ${one}`} style={{ ...btn(T, "secondary"), width: 52, padding: 0, height: 42, fontSize: 20, opacity: deskCount(k) ? 1 : 0.4 }}>{"\u2212"}</button>
                <button onClick={() => step(k, 1)} aria-label={`One more ${one}`} style={{ ...btn(T), width: 52, padding: 0, height: 42, fontSize: 20 }}>+</button>
              </div>
            </div>); })}
        </div>
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)} style={{ ...btn(T, "secondary"), marginTop: 16 }}>{more ? "\u25be" : "\u25b8"} Group, note or another day</button>
        {more && <div style={{ marginTop: 14 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 160px" }}><Field T={T} label="Date" value={f.date} onChange={(v) => set("date", v)} type="date" /></div>
          {[["adults", "Adults"], ["children", "Children"], ["seniors", "Seniors"]].map(([k, l]) => <div key={k} style={{ flex: "0 0 100px" }}><Field T={T} label={l} value={f[k]} onChange={(v) => set(k, v)} placeholder="0" /></div>)}
          <div style={{ flex: "1 1 180px" }}><Field T={T} label="School / tour group (optional)" value={f.groupName} onChange={(v) => set("groupName", v)} placeholder="e.g. Dickinson ISD 4th grade" /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Group size" value={f.groupSize} onChange={(v) => set("groupSize", v)} placeholder="0" /></div>
        </div>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginTop: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}><Field T={T} label="Notes (optional)" value={f.notes} onChange={(v) => set("notes", v)} placeholder="e.g. Heritage Day open house" /></div>
          <button onClick={save} style={btn(T)}>Add {entryTotal > 0 ? entryTotal + " visitor" + (entryTotal === 1 ? "" : "s") : ""}</button>
        </div>
        <p style={tiny(T)}>Group size is added to the other counts, so record a school group as its size or under Adults and Children, not both.</p>
        </div>}
      </Panel>
      <Panel T={T} title="Member visit">
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 200px" }}><Field T={T} label="Member # or scan card" value={mScan} onChange={setMScan} placeholder="then press Enter" onKeyDown={(e) => { if (e.key === "Enter") { const hit = findByMemberNo(ctx.contacts, mScan); if (hit) { setMId(hit.id); setMScan(""); } else if (mScan.trim()) appAlert(`No member has number ${mScan.trim()}.`); } }} /></div>
          <div style={{ flex: "1 1 240px" }}><label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>or find by name</label><MemberSearch T={T} contacts={(ctx.contacts || []).filter((c) => c.level && !c.deceased)} value={mId} onPick={setMId} /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Party size" value={mParty} onChange={(v) => setMParty(v.replace(/[^0-9]/g, ""))} placeholder="1" /></div>
          <button onClick={addMemberVisit} disabled={!mId} style={{ ...btn(T), opacity: mId ? 1 : 0.5 }}>Record visit</button>
        </div>
        {mId && (() => { const m = (ctx.contacts || []).find((c) => c.id === mId); if (!m) return null; const current = m.status === "active" || isLifetime(m); return <p style={{ fontSize: 14, margin: "8px 0 0", color: current ? T.green : T.orange }}>{current ? "\u2713 Current member" : `Membership ${m.status || "not current"}`}{m.renews && m.status !== "lifetime" ? ` \u00b7 valid through ${fmtAnyDate(m.renews)}` : ""}{m.level ? ` \u00b7 ${m.level}` : ""}</p>; })()}
        <p style={tiny(T)}>Counts in the day{"\u2019"}s totals like any other entry, and shows on the member{"\u2019"}s record {"\u2014"} handy for seeing whether members use their membership.</p>
      </Panel>
      <button type="button" aria-expanded={sheet} onClick={() => setSheet(!sheet)} style={{ ...btn(T, "secondary"), marginBottom: 16 }}>{sheet ? "\u25be" : "\u25b8"} Type in a filled sign-in sheet, or change the blank one</button>
      {sheet && <>
      <Panel T={T} title="Blank sign-in sheet">
        <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>A landscape sheet for the front desk: name, email, phone, ZIP, how many adults, children and seniors, first visit, member #, and boxes for membership information, the newsletter and volunteering — plus the school or tour group, how they heard about you, a staff notes line, and an invitation to join with your levels and dues.</p>
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 360px" }}><Field T={T} label="Message under “Become a member today”" value={sheetMsg} onChange={(v) => ctx.setOrgInfo && ctx.setOrgInfo({ ...(ctx.orgInfo || {}), visitorSheetMsg: v })} /></div>
          <div style={{ flex: "0 0 110px" }}><Field T={T} label="Lines" value={sheetRows} onChange={(v) => setSheetRows(v.replace(/[^0-9]/g, ""))} /></div>
          <button onClick={printSheet} style={btn(T)}>Print sign-in sheet</button>
        </div>
      </Panel>

      <Panel T={T} title="Enter a sign-in sheet" head={prospects ? <Badge T={T} tone={T.accent}>{prospects} membership prospect{prospects === 1 ? "" : "s"}</Badge> : null}>
        <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Type in one line of a filled-in sheet at a time (the date above is used). Each person is matched to an existing contact by member #, email or exact name, or added as a new contact on the “Visitor” list; their party is counted in the day{"’"}s visitors.</p>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Name" value={row.name} onChange={(v) => setR("name", v)} /></div>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="Email" value={row.email} onChange={(v) => setR("email", v)} /></div>
          <div style={{ flex: "0 0 140px" }}><Field T={T} label="Phone" value={row.phone} onChange={(v) => setR("phone", v)} /></div>
          <div style={{ flex: "0 0 90px" }}><Field T={T} label="ZIP" value={row.zip} onChange={(v) => setR("zip", v)} /></div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10, alignItems: "flex-end" }}>
          {[["adults", "Adults"], ["children", "Children"], ["seniors", "Seniors"]].map(([k, l]) => <div key={k} style={{ flex: "0 0 90px" }}><Field T={T} label={l} value={row[k]} onChange={(v) => setR(k, v.replace(/[^0-9]/g, ""))} placeholder="0" /></div>)}
          <div style={{ flex: "0 0 140px" }}><Field T={T} label="Member # (if a member)" value={row.memberNo} onChange={(v) => setR("memberNo", v)} /></div>
          <div style={{ flex: "1 1 200px" }}><Field T={T} label="How they heard about us" value={row.heard} onChange={(v) => setR("heard", v)} /></div>
        </div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginTop: 12, alignItems: "center" }}>
          {chk("firstVisit", "First visit")}{chk("wantsInfo", "Send me membership info")}{chk("newsletter", "Email newsletter")}{chk("volunteer", "I’d like to volunteer")}
          <button onClick={addFromSheet} style={{ ...btn(T), marginLeft: "auto" }}>Add this line</button>
        </div>
        {entered.length > 0 && <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: 14, color: T.textMuted, lineHeight: 1.6 }}>{entered.map((x) => <li key={x.key}>{x.text}</li>)}</ul>}
        <p style={tiny(T)}>Ticked boxes put people on lists you can mail: “{PROSPECT}” (send them a membership letter from Mail & print, choosing that list), “Newsletter”, and “Volunteer” (they appear as prospective volunteers on the Volunteers page). Anyone already a member is recorded as a member visit.</p>
      </Panel>

      </>}

      <Panel T={T} title="Recent entries">
        {log.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No visitors recorded yet.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr>{["Date", "Adults", "Children", "Seniors", "Group", "Total", "Notes", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{log.slice(0, 60).map((v) => (<tr key={v.id} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{fmtAnyDate(v.date)}</Td><Td T={T}>{v.adults || ""}</Td><Td T={T}>{v.children || ""}</Td><Td T={T}>{v.seniors || ""}</Td><Td T={T}>{v.groupName ? `${v.groupName} (${v.groupSize || 0})` : (v.groupSize || "")}</Td><Td T={T}><strong>{visitorTotal(v)}</strong></Td><Td T={T}>{v.notes || ""}</Td><Td T={T}><button onClick={() => remove(v)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></Td></tr>))}</tbody>
          </table>)}
      </Panel>
    </MuseumPage>
  );
}
// ── One front desk page, three tabs (0.9.122) ──
function MuseumPage({ T, tab, children, ...rest }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const open = (ctx.researchRequests || []).filter((r) => !["Answered", "Closed"].includes(r.status)).length;
  return (
    <Page T={T} title="Museum" {...rest}>
      <Tabs T={T} label="Museum" value={tab} onChange={(id) => ctx.setPage && ctx.setPage(id)} tabs={[{ id: "visitors", label: "Visitors" }, { id: "research", label: "Research requests", count: open || "" }, { id: "objects", label: "Donated objects" }]} />
      {children}
    </Page>
  );
}
function ResearchRequests({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const list = ctx.researchRequests || [];
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState("Open");
  const blank = () => ({ id: "rr" + Date.now(), received: todayISO(), requester: "", contactId: "", email: "", phone: "", topic: "", details: "", status: "New", assignedTo: "", fee: "", feePaid: false, answer: "", answeredOn: "" });
  const shown = list.filter((r) => filter === "All" ? true : filter === "Open" ? !["Answered", "Closed"].includes(r.status) : r.status === filter).sort((a, b) => (b.received || "").localeCompare(a.received || ""));
  if (editing) {
    const r = editing; const set = (k, v) => setEditing((p) => ({ ...p, [k]: v }));
    const save = () => {
      if (!(r.requester || "").trim() || !(r.topic || "").trim()) { appAlert("Enter who asked and what they’re looking for."); return; }
      const rec = { ...r, answeredOn: r.status === "Answered" && !r.answeredOn ? todayISO() : r.answeredOn };
      ctx.setResearchRequests((prev) => (prev || []).some((x) => x.id === rec.id) ? prev.map((x) => x.id === rec.id ? rec : x) : [rec, ...(prev || [])]);
      setEditing(null);
    };
    const del = async () => { if (await appConfirm("Delete this research request?")) { ctx.setResearchRequests((prev) => prev.filter((x) => x.id !== r.id)); setEditing(null); } };
    return (
      <Page T={T} title={list.some((x) => x.id === r.id) ? "Research request" : "New research request"} back={() => setEditing(null)}
        action={<>{list.some((x) => x.id === r.id) && <button onClick={del} style={{ ...btn(T, "secondary"), color: T.red }}>Delete</button>}<button onClick={() => setEditing(null)} style={btn(T, "secondary")}>Cancel</button><button onClick={save} style={btn(T)}>Save</button></>}>
        <Panel T={T} title="Who’s asking">
          <div style={{ marginBottom: 10 }}><label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Existing contact (optional)</label>
            <MemberSearch T={T} contacts={ctx.contacts || []} value={r.contactId} onPick={(id) => { const c = (ctx.contacts || []).find((x) => x.id === id); setEditing((p) => ({ ...p, contactId: id, ...(c ? { requester: fullName(c), email: c.email || p.email, phone: c.cell || c.work || c.landline || p.phone } : {}) })); }} /></div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Field T={T} label="Name" value={r.requester} onChange={(v) => set("requester", v)} />
            <Field T={T} label="Email" value={r.email} onChange={(v) => set("email", v)} />
            <Field T={T} label="Phone" value={r.phone} onChange={(v) => set("phone", v)} />
          </div>
        </Panel>
        <Panel T={T} title="The request">
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <Field T={T} label="Received" value={r.received} onChange={(v) => set("received", v)} type="date" />
            <Select T={T} label="Status" value={r.status} onChange={(v) => set("status", v)} options={RESEARCH_STATUSES} />
            <Field T={T} label="Assigned to" value={r.assignedTo} onChange={(v) => set("assignedTo", v)} placeholder="volunteer or staff" />
          </div>
          <div style={{ marginBottom: 10 }}><Field T={T} label="Topic" value={r.topic} onChange={(v) => set("topic", v)} placeholder="e.g. Family of Johann Mueller, Dickinson, 1890s" /></div>
          <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Details</label>
          <textarea value={r.details} onChange={(e) => set("details", e.target.value)} rows={4} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, fontFamily: T.fontBody }} />
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap", marginTop: 10 }}>
            <div style={{ flex: "0 0 140px" }}><Field T={T} label="Research fee ($)" value={String(r.fee || "")} onChange={(v) => set("fee", v.replace(/[^0-9.]/g, ""))} placeholder="0" /></div>
            <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, paddingBottom: 9 }}><input type="checkbox" checked={!!r.feePaid} onChange={(e) => set("feePaid", e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />Fee paid</label>
          </div>
          <p style={tiny(T)}>Ticking “Fee paid” only notes it here. To count the money in your reports, record it as a payment or gift too.</p>
        </Panel>
        <Panel T={T} title="What we found">
          <textarea value={r.answer} onChange={(e) => set("answer", e.target.value)} rows={4} placeholder="Sources checked, what was sent, follow-ups" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, fontFamily: T.fontBody }} />
        </Panel>
      </Page>
    );
  }
  const open = list.filter((r) => !["Answered", "Closed"].includes(r.status)).length;
  return (
    <MuseumPage T={T} tab="research" help={HELP.research} sub={list.length ? [`${open} open`, `${list.filter((r) => r.status === "Answered" && fiscalYearOf(r.answeredOn) === fiscalYearRange(0).year).length} answered this year`].join(" \u00b7 ") : undefined} action={list.length > 0 && <button onClick={() => setEditing(blank())} style={btn(T)}>New request</button>}>
      {list.length === 0 ? <Empty T={T} title="No research requests yet" action="Add a request" onAction={() => setEditing(blank())}>When someone asks about a family, a house or a photo, keep the question and your answer here.</Empty> : <>
      <div style={{ marginBottom: 14 }}><Chips T={T} label="Show" value={filter} onChange={setFilter} options={[{ id: "Open", label: "Open", n: open }, { id: "All", label: "All", n: list.length }, ...RESEARCH_STATUSES.filter((x) => list.some((r) => r.status === x)).map((x) => ({ id: x, label: x, n: list.filter((r) => r.status === x).length }))]} /></div>
      <Panel T={T} pad={6}>
        {shown.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 12 }}>No requests here.</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr>{["Received", "From", "Topic", "Status", "Assigned", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{shown.map((r) => (<tr key={r.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => setEditing({ ...r })}>
              <Td T={T}>{fmtAnyDate(r.received)}</Td><Td T={T} name>{r.requester}</Td><Td T={T}>{r.topic}</Td><Td T={T}><Badge T={T} tone={["Answered", "Closed"].includes(r.status) ? T.green : r.status === "New" ? T.orange : T.accent}>{r.status}</Badge></Td><Td T={T}>{r.assignedTo || ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
          </table>)}
      </Panel>
      </>}
    </MuseumPage>
  );
}

// ── exports ──

// ════ OBJECT DONATIONS (Museum → Object donations, build list 78, after 0.9.116) ════
// The donor side of objects given to the collection: in-kind gifts marked "A museum object" on the
// gift form. Cataloguing the object itself stays in the collections system; this list is for thanking
// donors and making sure each gift has an accession number and a signed deed of gift.
function ObjectDonations({ T }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const [show, setShow] = useState("all"); // all | nodeed | noacc
  const all = (ctx.donations || []).filter((d) => d && d.museumObject).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const list = all.filter((d) => show === "nodeed" ? !d.deedDate : show === "noacc" ? !String(d.accession || "").trim() : true);
  const donorOf = (d) => { const c = d.contactId && (ctx.contacts || []).find((x) => x.id === d.contactId); return c ? fullName(c) : (d.contact || "Anonymous"); };
  const missingDeed = all.filter((d) => !d.deedDate).length, missingAcc = all.filter((d) => !String(d.accession || "").trim()).length;
  return (
    <MuseumPage T={T} tab="objects" help={HELP.objects} action={<button onClick={() => ctx.goWith && ctx.goWith("giving", { record: true, kind: "object" })} style={btn(T)}>Record a donated object</button>}>
      {all.length === 0 ? <Empty T={T} title="No donated objects yet">When someone gives the museum a photograph, a letter or an artifact, record it here to track the deed of gift and the accession number.</Empty> : <>
      <div style={{ marginBottom: 14 }}><Chips T={T} label="Show" value={show} onChange={setShow} options={[{ id: "all", label: "All", n: all.length }, { id: "nodeed", label: "No signed deed", n: missingDeed }, { id: "noacc", label: "No accession number", n: missingAcc }]} /></div>
      <Panel T={T} title={show === "nodeed" ? "Waiting for a signed deed of gift" : show === "noacc" ? "Waiting for an accession number" : "All object gifts"}>
        {list.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>{all.length ? "Nothing waiting." : "No object gifts recorded yet."}</p> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr>{["Received", "Donor", "What was given", "Accession #", "Deed of gift", "Thanked", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{list.map((d) => (
              <tr key={d.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                <Td T={T}>{fmtAnyDate(d.date)}</Td>
                <Td T={T} name>{donorOf(d)}</Td>
                <Td T={T}><span style={{ whiteSpace: "pre-line" }}>{d.desc || ""}</span></Td>
                <Td T={T}>{d.accession || <Badge T={T} tone={T.orange}>none yet</Badge>}</Td>
                <Td T={T}>{d.deedDate ? fmtAnyDate(d.deedDate) : <Badge T={T} tone={T.orange}>not signed</Badge>}</Td>
                <Td T={T}>{d.ack ? "Yes" : "No"}</Td>
                <Td T={T}>{d.contactId && ctx.openContact ? <button onClick={() => ctx.openContact(d.contactId)} style={linkBtn(T)}>Donor</button> : null}</Td>
              </tr>))}</tbody>
          </table>)}
        <p style={{ ...tiny(T), marginTop: 8 }}>To add an accession number or the deed date, edit the gift on the Giving page. Receipts for donated objects state the donor{"\u2019"}s own value estimate; the society doesn{"\u2019"}t appraise.</p>
      </Panel>
      </>}
    </MuseumPage>
  );
}

export { ObjectDonations, VisitorLog, ResearchRequests };
