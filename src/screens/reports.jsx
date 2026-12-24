import { Panel, HestiaCtx, Page, Select, Badge, Td, Th, Stat, Field } from "../ui/primitives.jsx";
import { btn, linkBtn, tiny, statRow } from "../ui/style.jsx";
import { dayStart, money, todayISO, toISODate, fmtDate, escHtml, fmtAnyDate } from "../lib/format.js";
import { fullName, displayName, byLastName, hasMailingAddress, committeeName, teamMemberName, bgCheckState, addrLine1, addrLine2, addrCity, addrState, addrZip, donationBelongsTo } from "../lib/contacts.js";
import { printHTML } from "../lib/receipts.js";
import { sortReportHTML, defaultSort, compareNames, listName, markSortHeaders, sortForColumn, markRecordLinks } from "../lib/tablesort.js";
import { ChevronDown } from "lucide-react";
import React, { useState } from "react";
import { SortTable } from "../ui/sorttable.jsx";
import { useRemembered } from "../ui/remember.js";
import { barChart, hbarChart, pieChart, compareChart, monthBuckets } from "../lib/charts.js";
import { isInkind, visitorTotal, seedGivingTiers, tierFor, INCOME_CATS, incomeRows, isCashOrCheck, fundCode, duesAwaitingThanks, isNoncashPay, isCashDues } from "../lib/giving.js";
import { SalesRecords } from "./pos.jsx";
import { VolHoursReport } from "./volunteers.jsx";
import { appConfirm, LEVELS, ORG_NAME, appAlert, OPEN_RECORD } from "../lib/runtime.js";
import { PRIORITIES } from "../lib/calendar.js";
import { DEFAULT_GRANT_CONFIG, grantPrintHTML, grantStructure } from "../lib/grants.js";
import { HELP } from "../lib/help.js";
import { duesForContact, fiscalStartMonth, fiscalYearRange, fiscalYearOf, isLifetime } from "../lib/dues.js";
import { csvCell, downloadText, safeHTML } from "../lib/print.js";
import { pledgesOf, isOpen, pledgeStatus } from "../lib/pledges.js";
import { graceDays as orgGraceDays, LAPSE_REASONS, membershipActivity, renewalRates, rebuildTerms, welcomeList } from "../lib/terms.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
const E = escHtml;
const num = (v) => Number(v) || 0;
// one key per donor: the contact link when there is one, else the name text
const donorKey = (d) => d.contactId ? "id:" + d.contactId : (d.contact || "").trim() ? "name:" + d.contact.trim().toLowerCase() : "";
const isAnon = (d) => !!d.anonymous || !(d.contact || "").trim() || d.contact === "Anonymous";
// ════ SALES RECORDS (historical completed sales, searchable, reprintable) ════
// ════ RECORDS & REPORTS (POS sales records + printable reports, tabbed) ════
// Reverse a register sale. Sales from 0.9.91 on record dues and gifts separately (lines carry
// lineKind), so the refund reverses each part the same way: shop part and dues as negative
// payments, and the gift itself goes to Recently deleted (it was the income record). Older
// sales were one "Shop sale" payment and are reversed as one, as before.
function reverseSale(s, reason, { setSalesHistory, addPayment, setStock, onCashRefund, ctx }) {
  if (!s || s.refunded) return;
  if (setSalesHistory) setSalesHistory((h) => h.map((x) => x.id === s.id && (x.iso || "") === (s.iso || "") ? { ...x, refunded: true, refundReason: reason || "", refundedAt: new Date().toISOString() } : x)); // id alone isn't unique in older data
  const why = reason ? " (" + reason + ")" : "";
  const base = { type: s.tender || "Cash", ref: "", date: todayISO(), refund: true, saleId: s.id, saleIso: s.iso || "" };
  const kinded = (s.lines || []).filter((l) => l.lineKind);
  let other = 0;
  if (addPayment) kinded.forEach((l) => {
    const amt = Number(l.ext) || 0; other += amt;
    // refunded to whoever paid them (it said "Walk-in" unless a member was attached to the sale)
    const paid = l.lineKind === "dues" && ((ctx && ctx.payments) || []).find((p) => p.saleId === s.id && p.src === "dues" && !p.refund && (!l.contactId || (p.forContact || p.contact) === l.contactId));
    if (l.lineKind === "dues") addPayment({ ...base, who: (paid && paid.who) || s.member || "Walk-in", contact: (paid && paid.contact) || l.contactId || undefined, ...(paid && paid.forContact ? { forContact: paid.forContact } : {}), what: `Refund — ${l.name} (sale ${s.id})${why}`, amt: -amt, src: "dues" });
  });
  const gifts = kinded.filter((l) => l.lineKind === "donation");
  if (gifts.length && ctx && ctx.setDonations) {
    const mine = (ctx.donations || []).filter((d) => d.saleId === s.id);
    mine.forEach((d) => { if (ctx.binPut) ctx.binPut({ kind: "donation", label: `${money(d.amount)} gift from ${d.contact || "Anonymous"} (refunded with sale ${s.id})`, record: d }); });
    if (mine.length) ctx.setDonations((prev) => prev.filter((d) => d.saleId !== s.id));
  }
  if (addPayment) { const shop = Math.round(((Number(s.total) || 0) - other) * 100) / 100; if (shop) addPayment({ ...base, who: s.member || "Walk-in", what: `Refund — sale ${s.id}${why}`, amt: -shop, src: "sale" }); }
  // cash given back while the drawer is open comes out of the drawer's expected cash (it didn't before)
  if (onCashRefund && (s.tenderId === "cash" || (!s.tenderId && /^cash$/i.test(s.tender || "")))) onCashRefund({ saleId: s.id, amount: Number(s.total) || 0, reason: reason || "", iso: new Date().toISOString() });
  // restock any catalog items from the sale
  if (setStock) setStock((st) => st.map((p) => { const back = (s.lines || []).filter((l) => l.kind !== "nonsale" && ((l.productId || l.id) === p.id || (!l.productId && l.name === p.name))).reduce((a, l) => a + (Number(l.qty) || 0), 0); return back && typeof p.stock === "number" ? { ...p, stock: p.stock + back } : p; }));
}
function RecordsReports({ T, salesHistory, setSalesHistory, addPayment, onCashRefund, stock, setStock, contacts, donations, payments, levels, inventory, drawerHistory, contactTags, initialTab, focused }) {
  const [tab, setTab] = useState(initialTab || "posreports");
  // When opened as a focused report (Financial under Fundraising, Contact under
  // People), show only that report and hide the tab switcher — the nav is the
  // switcher now. The full "Records & Reports" page (Office) keeps all tabs.
  const tabBar = focused ? null : (
    <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
      <button onClick={() => setTab("posreports")} style={btn(T, tab === "posreports" ? "primary" : "secondary")}>POS Reports</button>
      <button onClick={() => setTab("financial")} style={btn(T, tab === "financial" ? "primary" : "secondary")}>Financial reports</button>
      <button onClick={() => setTab("contact")} style={btn(T, tab === "contact" ? "primary" : "secondary")}>Contact reports</button>
    </div>
  );
  // refund a sale: mark it refunded, add a reversing (negative) payment, restock items
  const refundCtx = React.useContext(HestiaCtx) || {};
  const refundSale = (s, reason) => reverseSale(s, reason, { setSalesHistory, addPayment, setStock, onCashRefund, ctx: refundCtx });
  if (tab === "posreports") return <SalesRecords T={T} salesHistory={salesHistory} onRefund={refundSale} tabs={tabBar} />;
  return <Reports T={T} contacts={contacts} donations={donations} stock={stock} payments={payments} levels={levels} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} category={tab} tabs={tabBar} />;
}
// A–Z for labels (tasks, funders, appeals): case-insensitive, numbers in number order.
const byText = (a, b) => String(a || "").localeCompare(String(b || ""), undefined, { numeric: true, sensitivity: "base" });
// ════ REPORTS ════
// ── Reports Center ───────────────────────────────────────────────────────────
// One home for every report in Hestia. A left rail picks a family; the existing
// report engines render on the right (Reports for membership/contact + financial,
// SalesRecords for POS, VolHoursReport for volunteer hours) plus two lightweight
// report views defined below (Tasks, Grants). Nothing about the individual
// reports changed — this only gathers them.
// ── Annual Report: one-page board-ready summary of a year's activity ──
// ── Board Packet: meeting-prep printout ──
// Charts on the Board Packet and the Annual Report (0.9.116, build list 41). Money in
// by month (dues and cash gifts stacked), active members by level, renewals coming due.
const ymKey = (d) => (toISODate(d) || "").slice(0, 7);
function moneyInChart({ donations, payments, startISO, months, title, sub }) {
  const ms = monthBuckets({ startISO, months });
  return barChart({ title, sub, isMoney: true, series: [{ name: "Dues" }, { name: "Cash gifts" }],
    data: ms.map((m) => ({ label: m.label, values: [
      (payments || []).filter((p) => isCashDues(p) && ymKey(p.date) === m.key).reduce((a, p) => a + num(p.amt), 0),
      (donations || []).filter((d) => !isInkind(d) && ymKey(d.date) === m.key).reduce((a, d) => a + num(d.amount), 0)] })) });
}
function membersByLevelChart(members, levels, title) {
  const act = members.filter((c) => c.status === "active" || isLifetime(c));
  const names = Array.from(new Set([...(levels || []).map((l) => l.name), ...act.map((c) => c.level)]));
  return pieChart({ title: title || "Active members by level", data: names.map((n) => ({ label: n, value: act.filter((c) => c.level === n).length })) });
}
function BoardPacket({ T, contacts, donations, payments, volHours, events, grants, tasks, orgName }) {
  const bctx = React.useContext(HestiaCtx) || {};
  const [meetingDate, setMeetingDate] = useState(todayISO());
  const members = contacts.filter((c) => c.level && !c.deceased);
  const due = members.filter((c) => !c.familyOf && !isLifetime(c) && (c.status === "due" || c.status === "lapsed")).sort(byLastName);
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const upcoming = (events || []).filter((e) => { const d = dayStart(e.date); return d && d >= now; }).sort((a, b) => (dayStart(a.date) || 0) - (dayStart(b.date) || 0)).slice(0, 10);
  const openTasks = (tasks || []).filter((t) => !t.done).sort((a, b) => (a.due || "z").localeCompare(b.due || "z")).slice(0, 15);
  const mo = todayISO().slice(0, 7); // local month (toISOString is UTC: the last evening of a month read as next month)
  const inMo = (raw) => (toISODate(raw) || "").startsWith(mo); // older records store "Aug 12, 2026"-style dates
  const monthDonations = (donations || []).filter((d) => inMo(d.date) && !isInkind(d)).reduce((a, d) => a + num(d.amount), 0);
  const monthDues = (payments || []).filter((p) => isCashDues(p) && inMo(p.date)).reduce((a, p) => a + num(p.amt), 0);
  const activeGrants = (grants || []).filter((g) => g.stage && !(grantStructure(g, DEFAULT_GRANT_CONFIG).closedStages || ["Declined", "Closed"]).includes(g.stage)).sort((a, b) => byText(a.funder, b.funder) || byText(a.program, b.program));
  const printIt = () => {
    const row = (k, v) => '<div class="row"><span class="k">' + k + '</span><span>' + v + '</span></div>';
    const section = (title, content) => '<h2 style="font-size:14px;margin:18px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px">' + title + '</h2>' + content;
    printHTML("Board Packet — " + meetingDate,
      '<h1>' + E(orgName || "Board Meeting") + '</h1>' +
      '<div class="sub">Meeting packet prepared ' + new Date().toLocaleDateString() + ' for ' + meetingDate + '</div>' +
      section("Membership", row("Total members", members.length) + row("Renewals due/lapsed", due.length) + (() => { const fy = fiscalYearRange(0); const a = membershipActivity(contacts, fy.from, fy.to); const rr = renewalRates(contacts, fiscalYearRange(-1).from, fiscalYearRange(-1).to); return (contacts || []).some((c) => (c.terms || []).length) ? row(`New / renewed / rejoined (${fy.label})`, `${a.new.length} / ${a.renewal.length + a.upgrade.length + a.downgrade.length} / ${a.rejoin.length}`) + row(`Lapsed (${fy.label})`, a.lapsed.length) + (rr.overall.due ? row(`Renewal rate (${fiscalYearRange(-1).label})`, `${rr.overallPct}%${rr.firstPct !== null ? ` \u00b7 first-year ${rr.firstPct}%` : ""}`) : "") : ""; })() + (due.length ? '<div style="font-size:12px;margin-top:6px">' + due.slice(0, 10).map((c) => E(listName(c)) + " (" + E(c.status) + ", renews " + (c.renews ? fmtDate(c.renews) : "—") + ")").join("<br>") + (due.length > 10 ? "<br>… and " + (due.length - 10) + " more" : "") + '</div>' : "")) +
      (() => { const t0 = dayStart(todayISO()); const ms = monthBuckets({ startISO: todayISO(), months: 6 });
        const counts = ms.map((m) => ({ label: m.label, values: [members.filter((c) => !c.familyOf && !isLifetime(c) && ymKey(c.renews) === m.key && dayStart(c.renews) >= t0).length] }));
        return '<div style="display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start">' + membersByLevelChart(members, bctx.levels) + barChart({ title: "Renewals coming due, next 6 months", data: counts, series: [{ name: "Renewals" }], height: 150 }) + '</div>'; })() +
      section("Finances (this month)", row("Dues collected", money(monthDues)) + row("Cash donations received", money(monthDonations)) +
        (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 11); return moneyInChart({ donations, payments, startISO: todayISO(d), months: 12, title: "Money in, last 12 months", sub: "Dues and cash gifts; donated items not included" }); })()) +
      section("Upcoming Events", upcoming.length ? upcoming.map((e) => '<div style="font-size:12px;margin:3px 0">' + (e.date ? fmtDate(e.date) : "") + " — " + E(e.name || e.title || "") + " (" + (e.regs || []).length + " registered)</div>").join("") : '<div style="font-size:12px;color:#64748b">None scheduled.</div>') +
      section("Open Tasks", openTasks.length ? '<table style="width:100%;font-size:12px"><thead><tr><th style="text-align:left">Task</th><th>Due</th><th>Priority</th></tr></thead><tbody>' + openTasks.map((t) => '<tr><td>' + E(t.title || "") + '</td><td>' + (t.due ? fmtDate(t.due) : "—") + '</td><td>' + E(t.priority || "normal") + '</td></tr>').join("") + '</tbody></table>' : '<div style="font-size:12px;color:#64748b">All tasks complete.</div>') +
      (activeGrants.length ? section("Active Grants", activeGrants.map((g) => '<div style="font-size:12px;margin:3px 0">' + E(g.funder || "") + " — " + E(g.stage || "") + (g.amountAwarded ? " (" + money(g.amountAwarded) + ")" : "") + '</div>').join("")) : "")
    );
  };
  return (
    <Panel T={T} title="Board Packet">
      <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.6, margin: "0 0 12px" }}>Generate a printable meeting-prep packet: membership status, finances, upcoming events, open tasks, and active grants.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
        <div style={{ flex: "0 0 auto" }}><label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Meeting date</label><input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} style={{ border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text }} /></div>
        <button onClick={printIt} style={btn(T)}>Print packet</button>
      </div>
    </Panel>
  );
}
function AnnualReport({ T, contacts, donations, payments, volHours, events, grants, orgName, year }) {
  const ctx = React.useContext(HestiaCtx);
  const [selectedYear, setSelectedYear] = useState(year || new Date().getFullYear());
  const yr = selectedYear;
  // normalize first: older records stored "Aug 12, 2026"-style dates
  const inYear = (d) => (toISODate(d) || d || "").startsWith(String(yr));
  const members = contacts.filter((c) => c.level && !c.deceased);
  const active = members.filter((c) => c.status === "active" || isLifetime(c)).length;
  const newMembers = members.filter((c) => inYear(c.joined)).length;
  const lapsed = members.filter((c) => c.status === "lapsed" && !isLifetime(c)).length;
  const totalDonations = (donations || []).filter((d) => inYear(d.date) && !isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindTotal = (donations || []).filter((d) => inYear(d.date) && isInkind(d)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const inkindCount = (donations || []).filter((d) => inYear(d.date) && isInkind(d)).length;
  const visitors = (ctx.visitorLog || []).filter((v) => inYear(v.date)).reduce((a, v) => a + visitorTotal(v), 0);
  const groupVisits = (ctx.visitorLog || []).filter((v) => inYear(v.date) && v.groupName).length;
  const researchAnswered = (ctx.researchRequests || []).filter((r) => inYear(r.answeredOn) || (r.status === "Answered" && inYear(r.received))).length;
  const donorCount = new Set((donations || []).filter((d) => inYear(d.date) && !isAnon(d)).map(donorKey)).size + ((donations || []).some((d) => inYear(d.date) && isAnon(d)) ? 1 : 0); // anonymous gifts count as one donor at most
  const totalDues = (payments || []).filter((p) => isCashDues(p) && inYear(p.date)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
  const volTotal = (volHours || []).filter((h) => inYear(h.date)).reduce((a, h) => a + (Number(h.hours) || 0), 0);
  const volCount = new Set((volHours || []).filter((h) => inYear(h.date)).map((h) => h.volId || h.volunteerId)).size; // hours are keyed volId (was reading a field that doesn't exist)
  const eventCount = (events || []).filter((e) => inYear(e.date)).length;
  const eventAttendees = (events || []).filter((e) => inYear(e.date)).reduce((a, e) => a + (e.regs || []).filter((r) => r.attended).length, 0);
  const grantTotal = (grants || []).filter((g) => g.amountAwarded > 0).reduce((a, g) => a + g.amountAwarded, 0);
  const row = (k, v) => '<div class="row"><span class="k">' + k + '</span><span>' + v + '</span></div>';
  const section = (title, rows) => '<h2 style="font-size:15px;margin:18px 0 6px;border-bottom:1px solid #e2e8f0;padding-bottom:4px">' + title + '</h2>' + rows;
  const printIt = () => printHTML("Annual Report " + yr, '' +
    '<h1>' + E(orgName || "Annual Report") + '</h1>' +
    '<div class="sub">Year in Review — ' + yr + '</div>' +
    section("Membership", row("Total members", members.length) + row("Active / lifetime", active) + row("New this year", newMembers) + row("Lapsed", lapsed) + row("Dues collected", money(totalDues)) + membersByLevelChart(members, ctx.levels, "Active members by level (today)")) +
    section("Fundraising", row("Cash donations received", money(totalDonations)) + row("Unique donors", donorCount) + (inkindCount ? row("In-kind gifts (donor-estimated value)", inkindCount + " · " + money(inkindTotal)) : "") + row("Grants awarded (all time)", money(grantTotal)) +
      moneyInChart({ donations, payments, startISO: yr + "-01-01", months: 12, title: "Money in by month, " + yr, sub: "Dues and cash gifts; donated items not included" })) +
    ((visitors || researchAnswered) ? section("Museum", (visitors ? row("Visitors", visitors) + row("School / tour group visits", groupVisits) : "") + (researchAnswered ? row("Research requests answered", researchAnswered) : "")) : "") +
    section("Volunteers", row("Volunteer hours logged", volTotal.toFixed(1)) + row("Active volunteers", volCount)) +
    section("Events", row("Events held", eventCount) + row("Total attendees", eventAttendees)) +
    section("Total Revenue", row("Dues + donations", money(totalDues + totalDonations)))
  );
  const years = [];
  for (let y = new Date().getFullYear(); y >= new Date().getFullYear() - 5; y--) years.push(y);
  return (
    <Panel T={T} title="Annual Report">
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14 }}>
        <select value={selectedYear} onChange={(e) => setSelectedYear(Number(e.target.value))} style={{ border: "1px solid " + T.border, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 12px", fontSize: 14, color: T.text }}>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button onClick={printIt} style={btn(T)}>Print {selectedYear} report</button>
      </div>
      <div style={{ fontSize: 14, color: T.textMuted }}>
        <p>Generates a printable one-page summary of membership, giving, volunteer hours, events, and grants for the selected year.</p>
      </div>
    </Panel>
  );
}
// ── Every report, in one list (0.9.122) ──
// [category, report id]; no id means the category is one screen of its own. "Used most" repeats a few on top.
const REPORT_NAMES = {
  memroster: "Member list", due: "Members who owe dues", lapsed: "Lapsed members (win-back)", nonmembers: "Non-members", duespaid: "Who has paid dues", mem: "Member counts by level",
  memactivity: "New, renewed and lapsed members", renewalrate: "Renewal rate", welcome: "Welcome calls to make",
  donors: "Giving by donor", acksneeded: "Gifts not yet thanked", givingtiers: "Donors by giving level", appeals: "Giving by appeal",
  retention: "Donors who stopped giving", pledges: "Pledges and balances", tributes: "Gifts in honor or memory", planned: "Planned gifts (bequests)",
  contactroster: "Everyone, with addresses", listmailing: "Mailing list addresses", lists: "How many are on each list", unreachable: "People mail can\u2019t reach",
  badaddress: "Bad addresses", statusreview: "Membership statuses to fix", bgchecks: "Volunteer background checks", termrebuild: "Rebuild membership history",
  treasurer: "Treasurer\u2019s report", yoy: "Year over year", compare: "Compare two periods", payments: "Money in, by payment type",
  ledger: "Every payment", donsdues: "Dues and donations", giving: "Donations", dues: "Dues payments received",
  sales: "Shop sales", salestax: "Sales tax collected", drawer: "Cash drawer close-outs",
  deposits: "Bank deposits", acctexport: "Export for QuickBooks (CSV)",
};
const SCREEN_NAMES = { board: "Board packet", annual: "Annual report", pos: "Sales records and refunds", volunteers: "Volunteer hours", tasks: "Task lists", grants: "Grants" };
const C = (ids) => ids.map((id) => ["contact", id]); const F = (ids) => ids.map((id) => ["financial", id]);
const REPORT_LIST = [
  ["Used most", [["financial", "treasurer"], ["board"], ["annual"], ["contact", "memroster"], ["contact", "duespaid"]]],
  ["Members", C(["memroster", "due", "duespaid", "lapsed", "mem", "memactivity", "renewalrate", "welcome"])],
  ["Donors and gifts", C(["donors", "acksneeded", "givingtiers", "appeals", "retention", "pledges", "tributes", "planned"])],
  ["Money", F(["treasurer", "yoy", "compare", "payments", "ledger", "donsdues", "giving", "dues", "deposits", "acctexport"])],
  ["Shop", [...F(["sales", "salestax", "drawer"]), ["pos"]]],
  ["Lists and mailing", C(["contactroster", "nonmembers", "listmailing", "lists", "unreachable"])],
  ["Volunteers, tasks and grants", [["volunteers"], ["tasks"], ["grants"]]],
  ["Records to fix", C(["badaddress", "statusreview", "bgchecks", "termrebuild"])],
];
const reportName = ([cat, id]) => (id ? REPORT_NAMES[id] || id : SCREEN_NAMES[cat]);
const LAST_LINK = { is: "" };
function ReportsCenter({ T, intent, salesHistory, setSalesHistory, addPayment, onCashRefund, stock, setStock, contacts, saveContact, donations, payments, levels, givingTiers, inventory, drawerHistory, contactTags, tasks, committees, volHours, grants, grantConfig, initialCat, events, orgInfo, startBatchEmail }) {
  // the page opens where it was left, on the kind a link asked for, or on the Treasurer's report
  const firstOf = (c) => (c === "contact" ? ["contact", "memroster"] : c === "financial" ? ["financial", "treasurer"] : [c]);
  const [cur, setCur] = useRemembered("reports:open", ["financial", "treasurer"]);
  const cat = cur[0];
  // a link here (a Dashboard button, Claude) picks the report once; coming back from a person's page keeps yours
  const link = `${initialCat || ""}:${(intent && intent.at) || ""}`;
  React.useEffect(() => { if (!initialCat || LAST_LINK.is === link) return; LAST_LINK.is = link; if (intent && intent.report) setCur([initialCat, intent.report]); else if (initialCat !== cat) setCur(firstOf(initialCat)); }, [link]);
  const [q, setQ] = useState("");
  const [openGroups, setOpenGroups] = useRemembered("reports:groups", ["Used most"]);
  const same = (r) => r[0] === cur[0] && (r[1] || "") === (cur[1] || "");
  const flip = (g) => setOpenGroups((p) => (p.includes(g) ? p.filter((x) => x !== g) : [...p, g]));

  // refund handler is owned here so SalesRecords can reverse a sale (same logic
  // the old RecordsReports wrapper used).
  const refundCtx = React.useContext(HestiaCtx) || {};
  const refundSale = (s, reason) => reverseSale(s, reason, { setSalesHistory, addPayment, setStock, onCashRefund, ctx: refundCtx });

  // volunteer-hours report wants the same helpers the Volunteers page builds.
  const volunteers = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !c.deceased).map((c) => ({ id: c.id, name: fullName(c), status: (c.vol && c.vol.status) || "Active" })).sort((a, b) => compareNames(a.name, b.name) || a.name.localeCompare(b.name));
  // past hours can belong to someone no longer tagged a volunteer: name them from their contact
  const nameFor = (id) => { const v = volunteers.find((x) => x.id === id); if (v) return v.name; const c = (contacts || []).find((x) => x.id === id); return c ? fullName(c) : "Unknown"; };
  const taskTitleFor = (id) => { if (!id) return ""; const t = (tasks || []).find((x) => x.id === id); return t ? t.title : "(deleted task)"; };

  const ql = q.trim().toLowerCase();
  const groups = REPORT_LIST.map(([label, items]) => [label, ql ? (label === "Used most" ? [] : items.filter((r) => `${reportName(r)} ${label}`.toLowerCase().includes(ql))) : items]).filter(([, items]) => items.length);
  return (
    <Page T={T} title="Reports" help={HELP.recordsreports}>
      <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
        <nav aria-label="Reports" data-report-rail style={{ flex: "1 1 250px", maxWidth: 290, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 14, position: "sticky", top: 8, maxHeight: "calc(100vh - 100px)", overflow: "auto", boxSizing: "border-box" }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a report" placeholder="Find a report" style={{ width: "100%", boxSizing: "border-box", border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, background: T.bg, color: T.text, padding: "9px 12px", fontSize: 14.5 }} />
          {groups.length === 0 && <p style={{ fontSize: 14.5, color: T.textMuted, margin: "14px 4px 4px" }}>No report has that in its name.</p>}
          {groups.map(([label, items]) => { const open = !!ql || openGroups.includes(label); return (
            <div key={label} data-report-group={label} style={{ marginTop: 8 }}>
              <button onClick={() => flip(label)} aria-expanded={open} style={{ display: "flex", width: "100%", minHeight: 38, alignItems: "center", justifyContent: "space-between", padding: "0 8px", border: "none", background: "transparent", color: T.text, fontSize: 14.5, fontWeight: 700, textAlign: "left" }}><span>{label}</span><ChevronDown aria-hidden="true" size={16} style={{ transform: open ? "rotate(180deg)" : "none", color: T.textMuted }} /></button>
              {open && items.map((r) => { const on = same(r); return (
                <button key={r.join(":")} {...(r[1] ? { "data-report": r[1] } : { "data-report-cat": r[0] })} onClick={() => setCur(r)} aria-current={on ? "page" : undefined}
                  style={{ display: "block", width: "100%", textAlign: "left", minHeight: 36, padding: "6px 10px", border: "none", borderRadius: T.radiusSm, background: on ? T.accentSoft : "transparent", color: T.text, fontSize: 14.5, fontWeight: on ? 700 : 400 }}>{reportName(r)}</button>); })}
            </div>); })}
        </nav>
        <div style={{ flex: "999 1 520px", minWidth: 0 }}>
          {!cur[1] && <h2 style={{ fontFamily: T.fontDisplay, fontSize: 21, fontWeight: 800, margin: "0 0 12px" }}>{reportName(cur)}</h2>}
          {cat === "contact" && <Reports T={T} contacts={contacts} saveContact={saveContact} donations={donations} stock={stock} payments={payments} levels={levels} givingTiers={givingTiers} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} orgInfo={orgInfo} startBatchEmail={startBatchEmail} category="contact" want={cur[1]} tabs={null} embedded />}          {cat === "financial" && <Reports T={T} contacts={contacts} donations={donations} stock={stock} payments={payments} levels={levels} inventory={inventory} drawerHistory={drawerHistory} salesHistory={salesHistory} contactTags={contactTags} category="financial" want={cur[1]} tabs={null} embedded />}
          {cat === "pos" && <SalesRecords T={T} salesHistory={salesHistory} onRefund={refundSale} tabs={null} embedded />}
          {cat === "volunteers" && <VolHoursReport T={T} volunteers={volunteers} volHours={volHours} tasks={tasks} nameFor={nameFor} taskTitleFor={taskTitleFor} />}
          {cat === "tasks" && <TaskReport T={T} tasks={tasks} contacts={contacts} committees={committees} />}
          {cat === "grants" && <GrantReport T={T} grants={grants} cfg={grantConfig} />}
          {cat === "board" && <BoardPacket T={T} contacts={contacts} donations={donations} payments={payments} volHours={volHours} events={events} grants={grants} tasks={tasks} orgName={(orgInfo || {}).name} />}
          {cat === "annual" && <AnnualReport T={T} contacts={contacts} donations={donations} payments={payments} volHours={volHours} events={events} grants={grants} orgName={(orgInfo || {}).name} />}
        </div>
      </div>
    </Page>
  );
}
// ── Dues Paid report: who has paid membership dues, when, how much, how ───────
// Source of truth is the payments ledger (src:"dues"). Every dues payment carries
// who / contact id / amount / method / date, so we can answer "who has paid for
// <year>" and "who hasn't" directly. Dates are ISO (normalized centrally).
// ── Bad addresses report: everyone currently flagged, so staff can work the list ──
function BadAddressReport({ T, contacts, saveContact }) {
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const flagged = (contacts || []).filter((c) => c.addressBad).slice().sort(byLastName);
  const printReport = () => {
    const body = flagged.map((c) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(listName(c))}</td><td style="padding:5px 6px">${hesc([c.addr1, c.addr2].filter(Boolean).join(" "))}</td><td style="padding:5px 6px">${hesc([c.city, c.state, c.zip].filter(Boolean).join(", "))}</td><td style="padding:5px 6px">${hesc(c.phone1 || c.cell || c.landline || "")}</td><td style="padding:5px 6px">${hesc(c.email || "")}</td></tr>`).join("");
    printHTML("Bad addresses", `<h1 style="margin:0 0 4px">Contacts with a flagged address</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${flagged.length} contact${flagged.length === 1 ? "" : "s"} excluded from mailings until corrected \u00b7 printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Contact</th><th style="padding:5px 6px">Address on file</th><th style="padding:5px 6px">City / State / ZIP</th><th style="padding:5px 6px">Phone</th><th style="padding:5px 6px">Email</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  return (
    <Panel T={T} title={null}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px" }}>Contacts marked with a bad address — from the ✉ button in the Contacts list, or the checkbox on their profile's mailing address. They're skipped by letters, labels, envelopes, and postcards until you uncheck it.</p>
      {flagged.length === 0 ? (
        <p style={{ fontSize: 14, color: T.textDim, textAlign: "center", padding: "20px 0" }}>No one is currently flagged.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 14 }}>
              <th style={{ padding: "6px 8px" }}>Contact</th><th style={{ padding: "6px 8px" }}>Address on file</th><th style={{ padding: "6px 8px" }}>City / State / ZIP</th><th style={{ padding: "6px 8px" }}>Phone</th><th style={{ padding: "6px 8px" }}></th>
            </tr></thead>
            <tbody>
              {flagged.map((c) => (
                <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{listName(c)}</td>
                  <td style={{ padding: "6px 8px" }}>{[c.addr1, c.addr2].filter(Boolean).join(" ")}</td>
                  <td style={{ padding: "6px 8px" }}>{[c.city, c.state, c.zip].filter(Boolean).join(", ")}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.phone1 || c.cell || c.landline || ""}</td>
                  <td style={{ padding: "6px 8px" }}><button onClick={() => saveContact({ ...c, addressBad: false })} style={{ ...linkBtn(T), fontSize: 14 }}>Clear flag</button></td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        </div>
      )}
      <div style={{ marginTop: 14 }}>
        <button onClick={printReport} style={btn(T)} disabled={flagged.length === 0}>Print report</button>
      </div>
    </Panel>
  );
}
function GivingTiersEditor({ T, tiers, setTiers }) {
  const list = (tiers && tiers.length ? tiers : seedGivingTiers);
  const upd = (i, patch) => setTiers(list.map((t, x) => x === i ? { ...t, ...patch } : t));
  const add = () => setTiers([...list, { name: "New level", min: 0 }]);
  const del = (i) => appConfirm(`Remove the \u201c${list[i].name}\u201d giving level? Donors aren't affected \u2014 this only changes how they're grouped in reports.`).then((ok) => { if (ok) setTiers(list.filter((_, x) => x !== i)); });
  const fs = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14.5, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="Giving levels" head={<button onClick={add} style={btn(T, "secondary", "sm")}>+ Add level</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Recognition tiers based on how much someone gives in a year — used by the “Donors by giving level” report for donor walls and annual reports. These are separate from membership levels above, which are about dues.</p>
      <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
        <thead><tr style={{ textAlign: "left", color: T.textMuted, fontSize: 14, borderBottom: `2px solid ${T.border}` }}>
          <th style={{ padding: "6px 8px" }}>Level name</th><th style={{ padding: "6px 8px" }}>Given at least</th><th style={{ padding: "6px 8px", width: 70 }}></th>
        </tr></thead>
        <tbody>
          {list.slice().sort((a, b) => (Number(a.min) || 0) - (Number(b.min) || 0)).map((t) => {
            const i = list.indexOf(t);
            return (
              <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ padding: "6px 8px" }}><input value={t.name} onChange={(e) => upd(i, { name: e.target.value })} style={{ ...fs, width: "100%" }} /></td>
                <td style={{ padding: "6px 8px" }}><input type="number" min="0" value={t.min} onChange={(e) => upd(i, { min: Number(e.target.value) || 0 })} style={{ ...fs, width: 110 }} /></td>
                <td style={{ padding: "6px 8px" }}><button onClick={() => del(i)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></td>
              </tr>
            );
          })}
        </tbody>
      </SortTable>
    </Panel>
  );
}
// ── Donors by giving level ──────────────────────────────────────────────────
// Groups donors by TOTAL given within a year into recognition tiers. Money is
// counted once, to the donor on the gift; anyone soft-credited is listed
// separately so they can be thanked without inflating the totals.
function GivingTiersReport({ T, contacts, donations, givingTiers }) {
  const yearOf = (d) => (toISODate(d.date) || "").slice(0, 4); // older records store "Aug 12, 2026"-style dates
  const years = Array.from(new Set((donations || []).map(yearOf).filter(Boolean))).sort().reverse();
  const [year, setYear] = useRemembered("givingtiers:year", years[0] || String(new Date().getFullYear()));
  const [from, setFrom] = useRemembered("givingtiers:from", ""); const [to, setTo] = useRemembered("givingtiers:to", ""); // year "custom" (0.9.102)
  const periodLabel = year === "custom" ? `${from ? fmtDate(from) : "the start"} to ${to ? fmtDate(to) : "today"}` : year;
  const tiers = (givingTiers && givingTiers.length ? givingTiers : seedGivingTiers).slice().sort((a, b) => (Number(b.min) || 0) - (Number(a.min) || 0));

  const inYear = (donations || []).filter((d) => {
    if (year !== "custom") return yearOf(d) === year;
    const iso = toISODate(d.date); return !!iso && (!from || iso >= from) && (!to || iso <= to);
  });
  // Grouped by the contact link (two people with one name stay apart). Anonymous gifts are
  // never listed by name — this report is for donor walls — they're only counted below.
  const nameOf = new Map(); const totals = new Map(); let anonCount = 0, anonTotal = 0;
  inYear.forEach((d) => {
    if (isAnon(d)) { anonCount++; anonTotal += num(d.amount); return; }
    const k = donorKey(d); const c = d.contactId && (contacts || []).find((x) => x.id === d.contactId);
    if (!nameOf.has(k)) nameOf.set(k, c ? (displayName(c) || fullName(c)) : d.contact.trim());
    totals.set(k, (totals.get(k) || 0) + num(d.amount));
  });
  const softCredits = new Map();
  inYear.forEach((d) => { if (d.softCredit) softCredits.set(d.softCredit, (softCredits.get(d.softCredit) || 0) + (Number(d.amount) || 0)); });

  const grouped = tiers.map((t) => ({
    tier: t,
    donors: Array.from(totals.entries()).filter(([, amt]) => { const f = tierFor(amt, tiers); return f && f.name === t.name; }).map(([k, amt]) => [nameOf.get(k) || k, amt, k]).sort((a, b) => compareNames(a[0], b[0])),
  })).filter((g) => g.donors.length);
  const grandTotal = Array.from(totals.values()).reduce((a, b) => a + b, 0) + anonTotal;
  const belowLowest = Array.from(totals.entries()).filter(([, amt]) => !tierFor(amt, tiers));

  const printIt = () => {
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const body = grouped.map((g) => `<h2 style="margin:18px 0 6px">${esc(g.tier.name)} <span style="font-weight:400;color:#666;font-size:13px">(${money(g.tier.min)}+) \u00b7 ${g.donors.length} donor${g.donors.length === 1 ? "" : "s"}</span></h2><table style="width:100%;border-collapse:collapse;font-size:12.5px">${g.donors.map(([n, amt]) => `<tr style="border-bottom:1px solid #eee"><td style="padding:4px 6px">${esc(n)}</td><td style="padding:4px 6px;text-align:right">${money(amt)}</td></tr>`).join("")}</table>`).join("");
    printHTML(`Donors by giving level ${periodLabel}`, `<h1 style="margin:0 0 4px">Donors by giving level</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${periodLabel} \u00b7 ${totals.size} donor${totals.size === 1 ? "" : "s"} \u00b7 ${money(grandTotal)} total</p>${body}`);
  };

  return (
    <Panel T={T} title={null}>
      <div style={{ display: "flex", gap: 10, marginBottom: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 150px" }}><Select T={T} label="Gifts made in" value={year} onChange={setYear} options={[...(years.length ? years : [year === "custom" ? String(new Date().getFullYear()) : year]).map((y) => ({ value: y, label: y })), { value: "custom", label: "Dates I choose\u2026" }]} w={150} /></div>
        {year === "custom" && <>
          <div style={{ flex: "1 1 150px" }}><Field T={T} label="From" type="date" value={from} onChange={setFrom} w={130} /></div>
          <div style={{ flex: "1 1 150px" }}><Field T={T} label="To" type="date" value={to} onChange={setTo} w={130} /></div>
        </>}
        <div style={{ fontSize: 14, color: T.textMuted, paddingBottom: 8 }}>{totals.size} donor{totals.size === 1 ? "" : "s"} · {money(grandTotal)} total</div>
      </div>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.5 }}>Tiers are set under Settings → Membership Levels. Someone's level here reflects what they gave in {periodLabel} only — it isn't their membership level.</p>
      {grouped.length === 0 ? (
        <p style={{ fontSize: 14, color: T.textDim, textAlign: "center", padding: "20px 0" }}>No donations recorded in {periodLabel}.</p>
      ) : grouped.map((g) => (
        <div key={g.tier.name} style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 6, paddingBottom: 4, borderBottom: `2px solid ${T.border}` }}>
            <span style={{ fontFamily: T.fontDisplay, fontSize: 14.5, fontWeight: 800, color: T.text }}>{g.tier.name}</span>
            <span style={{ fontSize: 14, color: T.textMuted }}>{money(g.tier.min)}+ · {g.donors.length} donor{g.donors.length === 1 ? "" : "s"}</span>
          </div>
          {g.donors.map(([n, amt, k]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "5px 2px", fontSize: 14, borderBottom: `1px solid ${T.border}` }}>
              <span style={{ color: T.text }}>{n}</span><span style={{ color: T.textMuted }}>{money(amt)}</span>
            </div>
          ))}
        </div>
      ))}
      {anonCount > 0 && <p style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{anonCount} anonymous gift{anonCount === 1 ? "" : "s"} ({money(anonTotal)}) {anonCount === 1 ? "is" : "are"} in the total but never listed by name.</p>}
      {belowLowest.length > 0 && (
        <p style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{belowLowest.length} donor{belowLowest.length === 1 ? "" : "s"} gave below the lowest tier and {belowLowest.length === 1 ? "isn't" : "aren't"} listed above.</p>
      )}
      {softCredits.size > 0 && (
        <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: T.text, marginBottom: 6 }}>Soft credits</div>
          <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.5 }}>Recognized for bringing in a gift. These amounts are already counted under the actual donor above — they are not added to the total.</p>
          {Array.from(softCredits.entries()).sort((a, b) => compareNames(a[0], b[0])).map(([n, amt]) => (
            <div key={n} style={{ display: "flex", justifyContent: "space-between", padding: "4px 2px", fontSize: 14 }}>
              <span style={{ color: T.text }}>{n}</span><span style={{ color: T.textMuted }}>{money(amt)} influenced</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ marginTop: 14 }}><button onClick={printIt} disabled={!grouped.length} style={{ ...btn(T), opacity: grouped.length ? 1 : 0.5 }}>Print report</button></div>
    </Panel>
  );
}
// ── Membership status review ────────────────────────────────────────────────
// Hestia never changes a member's status on its own — a renewal date passing
// doesn't silently flip someone to "lapsed", because that's a judgement call
// (they may have paid by cash at an event, or be on an informal grace period).
// Instead this finds every member whose status disagrees with their renewal
// date and lets you apply the change yourself, individually or in bulk. That
// keeps the data honest without the app making membership decisions for you.
// ── Welcome calls: log the call (or mark welcomed another way) right from the list ──
function WelcomeCalls({ T, contacts, donations, saveContact }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const rows = welcomeList(contacts, donations).sort((a, b) => byLastName(a.c, b.c));
  const log = (c, type, note) => saveContact({ ...c, commLog: [{ date: todayISO(), type, note }, ...(c.commLog || [])] });
  const phone = (c) => c.cell || c.landline || c.work || "";
  return (
    <Panel T={T} title={null} head={<Badge T={T} tone={rows.length ? T.accent : undefined}>{rows.length}</Badge>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>A short thank-you call to a first-time donor or a new member is the single best way to see them again next year. Logging the call (or marking them welcomed another way) takes them off this list and off the Dashboard. It also appears on their communication log.</p>
      {rows.length === 0 ? <p style={{ fontSize: 14, color: T.textDim }}>Everyone new has been welcomed.</p> : (
        <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr>{["Name", "Why", "Date", "Amount", "Phone", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map(({ c, why, date, amount }) => (
            <tr key={c.id + why} style={{ borderBottom: `1px solid ${T.border}` }}>
              <Td T={T} name><button onClick={() => ctx.openContact && ctx.openContact(c.id)} style={{ background: "none", border: "none", padding: 0, color: T.text, fontWeight: 600, cursor: "pointer", fontSize: 14 }}>{listName(c)}</button></Td>
              <Td T={T}>{why}</Td><Td T={T}>{fmtAnyDate(date)}</Td><Td T={T}>{amount ? money(amount) : ""}</Td><Td T={T}>{phone(c) || <span style={{ color: T.textDim }}>no phone</span>}</Td>
              <Td T={T}><span style={{ display: "flex", gap: 8 }}><button onClick={() => log(c, "call", "Welcome call")} style={btn(T, "secondary", "sm")}>Log call</button><button onClick={() => log(c, "note", "Welcomed (not by phone)")} style={linkBtn(T)}>Welcomed another way</button></span></Td>
            </tr>))}</tbody>
        </SortTable>)}
    </Panel>
  );
}
// ── Membership history (rebuild): propose terms from past dues payments; save only on approval ──
function TermRebuild({ T, contacts, payments, levels, saveContact }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const [saved, setSaved] = useState(0);
  const plan = React.useMemo(() => rebuildTerms(contacts, payments, { levels, orgInfo: ctx.orgInfo }), [contacts, payments, levels, ctx.orgInfo]);
  const total = plan.reduce((a, x) => a + x.terms.length, 0);
  const unknown = plan.reduce((a, x) => a + x.terms.filter((t) => t.kind === "unknown").length, 0);
  const kindLabel = { new: "New", renewal: "Renewal", rejoin: "Rejoin", upgrade: "Upgrade", downgrade: "Downgrade", unknown: "Unknown" };
  const save = () => appConfirm(`Add ${total} rebuilt membership term${total === 1 ? "" : "s"} to ${plan.length} member${plan.length === 1 ? "" : "s"}?\n\nEach is marked \u201crebuilt\u201d so it\u2019s never confused with a membership you recorded. Statuses, dates and payments are not changed.`).then((ok) => {
    if (!ok) return;
    plan.forEach(({ c, terms }) => { const real = (c.terms || []).filter((t) => !t.reconstructed); saveContact({ ...c, terms: [...terms, ...real].sort((a, b) => String(a.start || "").localeCompare(String(b.start || ""))) }); });
    setSaved(total);
  });
  return (
    <Panel T={T} title={null}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>From now on Hestia records a membership term each time you record or renew a membership. This fills in the years before that from each member{"\u2019"}s past dues payments: one term per payment, its level from the payment description, and whether it was a renewal, rejoin or upgrade from the gaps between them. A first payment within 45 days of the member{"\u2019"}s join date counts as their joining; otherwise it{"\u2019"}s marked <strong>Unknown</strong> rather than guessed. Nothing is saved until you choose Save.</p>
      {saved ? <p style={{ fontSize: 14, color: T.green }}>Saved {saved} rebuilt term{saved === 1 ? "" : "s"}. The Membership activity and Renewal rate reports now include them.</p>
        : !plan.length ? <p style={{ fontSize: 14, color: T.textDim }}>Nothing to rebuild {"\u2014"} every member either already has a history or has no past dues payments on file.</p>
        : <>
          <p style={{ fontSize: 14, color: T.text, margin: "0 0 10px" }}><strong>{total}</strong> term{total === 1 ? "" : "s"} for <strong>{plan.length}</strong> member{plan.length === 1 ? "" : "s"}{unknown ? ` \u00b7 ${unknown} marked Unknown` : ""}.</p>
          <div style={{ maxHeight: 360, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
            <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr>{["Member", "Paid", "Level", "Kind", "Term", "Amount"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>{plan.slice().sort((a, b) => byLastName(a.c, b.c)).flatMap(({ c, terms }) => terms.map((t, i) => (
                <tr key={c.id + i} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{i === 0 ? listName(c) : ""}</Td><Td T={T}>{fmtAnyDate(t.recorded)}</Td><Td T={T}>{t.level}</Td>
                  <Td T={T}><span style={{ color: t.kind === "unknown" ? T.orange : T.text }}>{kindLabel[t.kind] || t.kind}</span></Td>
                  <Td T={T}>{fmtAnyDate(t.start)} {"\u2013"} {fmtAnyDate(t.end)}</Td><Td T={T}>{money(t.amount)}{t.gift ? " (gift)" : ""}</Td>
                </tr>)))}</tbody>
            </SortTable>
          </div>
          <div style={{ marginTop: 12 }}><button onClick={save} style={btn(T)}>Save {total} rebuilt term{total === 1 ? "" : "s"}</button></div>
        </>}
    </Panel>
  );
}
function StatusReviewReport({ T, contacts, saveContact, levels }) {
  // one grace period for the whole app (Settings → Membership Levels); changing it here changes it there
  const sctx = React.useContext(HestiaCtx) || {};
  const graceDays = orgGraceDays(sctx.orgInfo);
  const setGraceDays = (n) => sctx.setOrgInfo && sctx.setOrgInfo({ ...(sctx.orgInfo || {}), graceDays: n });
  const [picked, setPicked] = useState({});
  const [reasons, setReasons] = useState({}); // optional lapse reasons, by contact id
  const today0 = dayStart(todayISO());
  const dayDiff = (iso) => { const d = dayStart(iso); return d ? Math.round((d - today0) / 864e5) : null; };

  const suggestions = (contacts || []).filter((c) => c.level && !isLifetime(c) && !c.deceased && !c.familyOf).map((c) => { // covered family members follow their primary
    const dd = dayDiff(c.renews);
    if (dd == null) return null;
    let should = null;
    if (dd < -graceDays) should = "lapsed";
    else if (dd <= 0) should = "due";
    else should = "active";
    // Only surface a real disagreement, and never downgrade someone who was
    // just marked active manually with a future date (that's already correct).
    if (should === c.status) return null;
    // Don't nag to move active -> active, or to "promote" a lapsed member whose
    // renewal is in the future (that's a renewal someone recorded; leave it).
    if (should === "active" && c.status !== "due" && c.status !== "lapsed") return null;
    return { c, should, dd };
  }).filter(Boolean).sort((a, b) => byLastName(a.c, b.c));

  const label = { active: "Active", due: "Due", lapsed: "Lapsed" };
  const toneOf = (st) => st === "lapsed" ? (T.red || "#dc2626") : st === "due" ? (T.orange || "#c2410c") : (T.green || "#16a34a");
  const allPicked = suggestions.length > 0 && suggestions.every((sg) => picked[sg.c.id]);
  const pickedCount = suggestions.filter((sg) => picked[sg.c.id]).length;

  const applySelected = () => {
    const list = suggestions.filter((sg) => picked[sg.c.id]);
    if (!list.length) return;
    appConfirm(`Update ${list.length} member${list.length === 1 ? "" : "s"} to match their renewal dates?\n\nThis only changes their status \u2014 no dates, dues, or payment records are touched.`).then((ok) => {
      if (!ok) return;
      list.forEach((sg) => saveContact({ ...sg.c, status: sg.should, ...(sg.should === "lapsed" && reasons[sg.c.id] ? { lapseReason: { reason: reasons[sg.c.id], date: todayISO() } } : {}) }));
      setPicked({}); setReasons({});
    });
  };

  // Contacts with a status but no level (0.9.115). Older Hestia gave every new
  // contact "active", so volunteers and connections counted as members.
  const noLevel = (contacts || []).filter((c) => !c.level && !c.familyOf && c.status).sort(byLastName);
  const [clearPick, setClearPick] = useState({});
  const clearCount = noLevel.filter((c) => clearPick[c.id]).length;
  const clearSelected = () => {
    const list = noLevel.filter((c) => clearPick[c.id]);
    if (!list.length) return;
    appConfirm(`Clear the status on ${list.length} contact${list.length === 1 ? "" : "s"} with no membership level?\n\nThey stay in Contacts; only the status is removed, so they stop counting as members. To make someone a member instead, open them and pick a level.`).then((ok) => {
      if (!ok) return;
      list.forEach((c) => saveContact({ ...c, status: "" }));
      setClearPick({});
    });
  };
  const noLevelPanel = noLevel.length > 0 && (
    <div style={{ marginTop: 22, paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
      <div style={{ fontSize: 15, fontWeight: 700, color: T.text, marginBottom: 4 }}>Status but no membership level ({noLevel.length})</div>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.55 }}>A status only means something with a level. These contacts have one without a level, so some counts treat them as members. Clear the status, or open the contact and pick a level if they really are a member.</p>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 14, color: T.textMuted }}>{clearCount ? `${clearCount} selected` : ""}</span>
        <button onClick={() => setClearPick(clearCount === noLevel.length ? {} : Object.fromEntries(noLevel.map((c) => [c.id, true])))} style={linkBtn(T)}>{clearCount === noLevel.length ? "Clear selection" : "Select all"}</button>
      </div>
      <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr>{["", "Contact", "Type", "Status now", "Tags"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
        <tbody>{noLevel.map((c) => (
          <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
            <Td T={T}><input type="checkbox" aria-label={`Select ${listName(c)}`} checked={!!clearPick[c.id]} onChange={(e) => setClearPick((p) => ({ ...p, [c.id]: e.target.checked }))} style={{ width: 15, height: 15, accentColor: T.accent }} /></Td>
            <Td T={T} name>{listName(c)}</Td><Td T={T}>{c.type || ""}</Td><Td T={T}>{c.status}</Td><Td T={T}>{(c.tags || []).join(", ")}</Td>
          </tr>))}</tbody>
      </SortTable>
      <div style={{ marginTop: 12 }}><button onClick={clearSelected} disabled={!clearCount} style={{ ...btn(T, "secondary"), opacity: clearCount ? 1 : 0.5 }}>Clear status on {clearCount || ""} selected</button></div>
    </div>
  );

  return (
    <Panel T={T} title={null}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>
        Hestia doesn't change anyone's status automatically — a renewal date passing could mean they lapsed, or just that they paid in person and it hasn't been recorded. This shows where a status and a renewal date disagree so you can decide.
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", marginBottom: 14, flexWrap: "wrap" }}>
        <div>
          <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Grace period</label>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <input type="number" min="0" max="365" value={graceDays} onChange={(e) => setGraceDays(Math.max(0, Number(e.target.value) || 0))} style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14.5, color: T.text, outline: "none" }} />
            <span style={{ fontSize: 14, color: T.textMuted }}>days past renewal before counting someone lapsed (the same setting is under Settings {"\u2192"} Membership Levels, and decides renewal vs. rejoin)</span>
          </div>
        </div>
      </div>

      {suggestions.length === 0 ? (
        <p style={{ fontSize: 14, color: T.textDim, textAlign: "center", padding: "20px 0" }}>Every member's status matches their renewal date. Nothing to review.</p>
      ) : (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, flexWrap: "wrap", gap: 10 }}>
            <span style={{ fontSize: 14, color: T.textMuted }}><b style={{ color: T.text }}>{suggestions.length}</b> need review{pickedCount ? ` \u00b7 ${pickedCount} selected` : ""}</span>
            <button onClick={() => setPicked(allPicked ? {} : Object.fromEntries(suggestions.map((sg) => [sg.c.id, true])))} style={linkBtn(T)}>{allPicked ? "Clear selection" : "Select all"}</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 14 }}>
                <th style={{ padding: "6px 8px", width: 30 }}></th>
                <th style={{ padding: "6px 8px" }}>Member</th><th style={{ padding: "6px 8px" }}>Level</th>
                <th style={{ padding: "6px 8px" }}>Renewal</th><th style={{ padding: "6px 8px" }}>Now</th><th style={{ padding: "6px 8px" }}>Suggested</th><th style={{ padding: "6px 8px" }}>Why they lapsed (optional)</th>
              </tr></thead>
              <tbody>
                {suggestions.map(({ c, should, dd }) => (
                  <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <td style={{ padding: "6px 8px" }}><input type="checkbox" checked={!!picked[c.id]} onChange={(e) => setPicked((p) => ({ ...p, [c.id]: e.target.checked }))} style={{ width: 15, height: 15, accentColor: T.accent }} /></td>
                    <td style={{ padding: "6px 8px", fontWeight: 600 }}>{listName(c)}</td>
                    <td style={{ padding: "6px 8px" }}>{c.level}</td>
                    <td style={{ padding: "6px 8px", color: T.textMuted }}>{fmtDate(c.renews) || "\u2014"}{dd != null && <span style={{ marginLeft: 6, fontSize: 14 }}>({dd < 0 ? `${-dd}d ago` : `in ${dd}d`})</span>}</td>
                    <td style={{ padding: "6px 8px", color: toneOf(c.status) }}>{label[c.status] || c.status}</td>
                    <td style={{ padding: "6px 8px", fontWeight: 700, color: toneOf(should) }}>{label[should]}</td>
                    <td style={{ padding: "6px 8px" }}>{should === "lapsed" ? <select aria-label={`Why ${listName(c)} lapsed`} value={reasons[c.id] || ""} onChange={(e) => setReasons((x) => ({ ...x, [c.id]: e.target.value }))} style={{ border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "4px 6px", fontSize: 14, color: T.text }}><option value="">Not known</option>{LAPSE_REASONS.map((x) => <option key={x}>{x}</option>)}</select> : null}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
          </div>
          <div style={{ marginTop: 14 }}>
            <button onClick={applySelected} disabled={!pickedCount} style={{ ...btn(T), opacity: pickedCount ? 1 : 0.5 }}>Update {pickedCount || ""} selected</button>
          </div>
        </>
      )}
      {noLevelPanel}
    </Panel>
  );
}
// ── Unreachable by mail: everyone a mailing would miss, split by whether email can reach them ──
function UnreachableByMailReport({ T, contacts, startBatchEmail }) {
  const [scope, setScope] = useState("members"); // members | all
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pool = (contacts || []).filter((c) => !c.deceased && (scope === "all" || !!c.level));
  const missed = pool.filter((c) => !hasMailingAddress(c)).slice().sort(byLastName);
  const withEmail = missed.filter((c) => !!(c.email || "").trim());
  const noWayToReach = missed.filter((c) => !(c.email || "").trim());

  const printReport = () => {
    const row = (c) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(listName(c))}</td><td style="padding:5px 6px">${hesc(c.level || "")}</td><td style="padding:5px 6px">${c.addressBad ? "Address flagged bad" : "No address on file"}</td><td style="padding:5px 6px">${hesc(c.email || "")}</td><td style="padding:5px 6px">${hesc(c.cell || c.work || c.landline || "")}</td></tr>`;
    printHTML("Unreachable by mail", `<h1 style="margin:0 0 4px">Contacts a mailing can't reach</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${scope === "members" ? "Members only" : "All contacts"} · ${missed.length} total · ${withEmail.length} reachable by email · ${noWayToReach.length} reachable by neither · printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Contact</th><th style="padding:5px 6px">Level</th><th style="padding:5px 6px">Why excluded</th><th style="padding:5px 6px">Email</th><th style="padding:5px 6px">Phone</th></tr></thead><tbody>${missed.map(row).join("")}</tbody></table>`);
  };

  return (
    <Panel T={T} title={null}>
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        <Select T={T} label="Scope" value={scope} onChange={setScope} options={[{ value: "members", label: "Members only" }, { value: "all", label: "All contacts" }]} w={170} />
      </div>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 12px" }}>Anyone with no street address on file, or one flagged bad, so every letter, label, envelope, and postcard mailing skips them automatically.</p>
      <div style={{ display: "flex", gap: 14, marginBottom: 14, fontSize: 14, color: T.textMuted, flexWrap: "wrap" }}>
        <span><b style={{ color: T.text }}>{missed.length}</b> can't be reached by mail</span>
        <span><b style={{ color: T.accent }}>{withEmail.length}</b> reachable by email instead</span>
        {noWayToReach.length > 0 && <span><b style={{ color: T.red }}>{noWayToReach.length}</b> reachable by neither — needs a phone call or updated info</span>}
      </div>
      {missed.length === 0 ? (
        <p style={{ fontSize: 14, color: T.textDim, textAlign: "center", padding: "20px 0" }}>Everyone in this scope has a usable mailing address.</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 14 }}>
              <th style={{ padding: "6px 8px" }}>Contact</th><th style={{ padding: "6px 8px" }}>Level</th><th style={{ padding: "6px 8px" }}>Why excluded</th><th style={{ padding: "6px 8px" }}>Email</th><th style={{ padding: "6px 8px" }}>Phone</th>
            </tr></thead>
            <tbody>
              {missed.map((c) => (
                <tr key={c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{listName(c)}</td>
                  <td style={{ padding: "6px 8px" }}>{c.level || ""}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.addressBad ? "Address flagged bad" : "No address on file"}</td>
                  <td style={{ padding: "6px 8px" }}>{c.email || <span style={{ color: T.red }}>none</span>}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{c.cell || c.work || c.landline || ""}</td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        </div>
      )}
      <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
        <button onClick={printReport} style={btn(T)} disabled={missed.length === 0}>Print report</button>
        <button onClick={() => startBatchEmail && startBatchEmail(withEmail.map((c) => c.id), `Unreachable by mail (${withEmail.length})`)} style={btn(T, "secondary")} disabled={withEmail.length === 0}>Email these {withEmail.length}</button>
      </div>
    </Panel>
  );
}
function DuesPaidReport({ T, contacts, payments, levels, orgName }) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useRemembered("duespaid:year", String(thisYear));
  const [mode, setMode] = useRemembered("duespaid:mode", "paid"); // paid | unpaid | all
  const [level, setLevel] = useRemembered("duespaid:level", "");
  const sortBy = "name"; // on screen, click a column heading to sort (0.9.102 replaced the Sort by box)
  const [from, setFrom] = useRemembered("duespaid:from", ""); const [to, setTo] = useRemembered("duespaid:to", ""); // year "custom": any date range
  const hesc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const members = (contacts || []).filter((c) => c.level && c.level !== "None" && !c.deceased && !c.familyOf); // family members covered by someone else's family membership pay through the primary; anyone else with a membership level (individuals and organizations); not the deceased
  const dues = (payments || []).filter((p) => p.src === "dues" && num(p.amt) !== 0);
  const inYear = (p) => {
    const iso = toISODate(p.date);
    if (year === "all") return !!iso;
    if (year === "custom") return !!iso && (!from || iso >= from) && (!to || iso <= to);
    return (iso || "").startsWith(year + "-");
  };
  const yearDues = dues.filter(inYear);

  // per contact within the chosen year (by contact id, else by name): everything paid, less refunds,
  // with the date and method of the latest payment. It used to keep only the latest payment, so two
  // installments (or "Any time") came up short, and refunded dues still counted as paid.
  const paidMap = new Map();
  yearDues.forEach((p) => {
    // a gift membership is paid by the giver (contact) FOR the member (forContact): credit the member
    const key = p.forContact || p.contact || ("name:" + (p.who || "").trim().toLowerCase());
    const prev = paidMap.get(key);
    const iso = toISODate(p.date) || "";
    const sum = { amt: Math.round((num(p.amt) + (prev ? prev.amt : 0)) * 100) / 100, cash: (isNoncashPay(p) ? 0 : num(p.amt)) + (prev ? prev.cash : 0), n: (num(p.amt) > 0 ? 1 : 0) + (prev ? prev.n : 0) };
    paidMap.set(key, num(p.amt) > 0 && (!prev || iso > prev.iso) ? { iso, type: p.type, what: p.what, ref: p.checkNumber || p.ref || p.note, id: p.id, who: p.who, ...sum } : { iso: "", ...(prev || {}), ...sum });
  });
  [...paidMap].forEach(([k, v]) => { if (!(v.amt > 0)) paidMap.delete(k); }); // all of it refunded
  const amtText = (pay) => money(pay.amt) + (pay.n > 1 ? ` (${pay.n} payments)` : "");
  const paymentFor = (c) => paidMap.get(c.id) || paidMap.get("name:" + fullName(c).trim().toLowerCase()) || null;

  const rows = members
    .filter((c) => !level || c.level === level)
    .map((c) => ({ c, pay: paymentFor(c) }))
    .filter((r) => mode === "all" ? true : mode === "paid" ? !!r.pay : !r.pay && !isLifetime(r.c)) // lifetime members never owe dues
    .sort((a, b) => {
      if (sortBy === "date") return ((b.pay && b.pay.iso) || "").localeCompare((a.pay && a.pay.iso) || "");
      if (sortBy === "amount") return ((b.pay && b.pay.amt) || 0) - ((a.pay && a.pay.amt) || 0);
      return byLastName(a.c, b.c);
    });
  const totalPaid = rows.reduce((a, r) => a + ((r.pay && r.pay.cash) || 0), 0); // money; dues met in-kind aren't received
  const paidCount = members.filter((c) => (!level || c.level === level) && paymentFor(c)).length;
  const unpaidCount = members.filter((c) => (!level || c.level === level) && !paymentFor(c) && !isLifetime(c)).length;

  const yearOpts = (() => {
    const ys = new Set([String(thisYear)]);
    dues.forEach((p) => { const iso = toISODate(p.date); if (iso) ys.add(iso.slice(0, 4)); });
    return Array.from(ys).sort().reverse();
  })();
  const levelOpts = Array.from(new Set(members.map((c) => c.level).filter(Boolean))).sort();
  const yearLabel = year === "all" ? "all years" : year === "custom" ? `${from ? fmtDate(from) : "the start"} to ${to ? fmtDate(to) : "today"}` : year;
  const modeLabel = mode === "paid" ? "Members who have paid" : mode === "unpaid" ? "Members who have NOT paid" : "All members";
  const printReport = () => {
    const body = rows.map((r) => `<tr style="border-bottom:1px solid #eee"><td style="padding:5px 6px">${hesc(listName(r.c))}</td><td style="padding:5px 6px">${hesc(r.c.level || "")}</td><td style="padding:5px 6px">${r.pay ? hesc(fmtDate(r.pay.iso)) : '<span style="color:#b91c1c">— not paid</span>'}</td><td style="padding:5px 6px;text-align:right">${r.pay ? hesc(amtText(r.pay)) : ""}</td><td style="padding:5px 6px">${r.pay ? hesc(r.pay.type || "") : ""}</td><td style="padding:5px 6px;color:#666">${r.pay && r.pay.ref ? hesc(r.pay.ref) : ""}</td></tr>`).join("");
    printHTML(`Dues paid — ${yearLabel}`, `<h1 style="margin:0 0 4px">Membership dues — ${hesc(modeLabel)}</h1><p style="color:#666;font-size:13px;margin:0 0 12px">${hesc(orgName || "")}${orgName ? " · " : ""}${hesc(yearLabel)}${level ? " · " + hesc(level) : ""} · ${rows.length} member${rows.length === 1 ? "" : "s"}${mode !== "unpaid" ? " · " + hesc(money(totalPaid)) + " received" : ""} · printed ${hesc(fmtDate(todayISO()))}</p><table style="width:100%;border-collapse:collapse;font-size:12.5px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th style="padding:5px 6px">Member</th><th style="padding:5px 6px">Level</th><th style="padding:5px 6px">Paid on</th><th style="padding:5px 6px;text-align:right">Amount</th><th style="padding:5px 6px">Method</th><th style="padding:5px 6px">Ref</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  const exportCSV = () => {
    const q = csvCell; // the shared cell writer: a name or reference starting with = + - @ can't run as a formula in Excel
    const lines = [["Member", "Level", "Paid on", "Amount", "Method", "Ref", "Email"].map(q).join(",")];
    rows.forEach((r) => lines.push([fullName(r.c), r.c.level || "", r.pay ? r.pay.iso : "", r.pay ? r.pay.amt : "", r.pay ? r.pay.type || "" : "", r.pay ? r.pay.ref || "" : "", r.c.email || ""].map(q).join(",")));
    const blob = new Blob([lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `dues-${mode}-${year}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div>
      <Panel T={T} title={null}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 220px" }}><Select T={T} label="Show" value={mode} onChange={setMode} options={[{ value: "paid", label: "Members who have paid" }, { value: "unpaid", label: "Members who have NOT paid" }, { value: "all", label: "All members" }]} w={230} /></div>
          <div style={{ flex: "1 1 150px" }}><Select T={T} label="Paid during" value={year} onChange={setYear} options={[...yearOpts.map((y) => ({ value: y, label: y })), { value: "custom", label: "Dates I choose\u2026" }, { value: "all", label: "Any time" }]} w={150} /></div>
          {year === "custom" && <>
            <div style={{ flex: "1 1 150px" }}><Field T={T} label="From" type="date" value={from} onChange={setFrom} w={150} /></div>
            <div style={{ flex: "1 1 150px" }}><Field T={T} label="To" type="date" value={to} onChange={setTo} w={150} /></div>
          </>}
          <div style={{ flex: "1 1 160px" }}><Select T={T} label="Level" value={level} onChange={setLevel} options={[{ value: "", label: "All levels" }, ...levelOpts.map((l) => ({ value: l, label: l }))]} w={170} /></div>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 12, fontSize: 14, color: T.textMuted, flexWrap: "wrap" }}>
          <span><b style={{ color: T.green }}>{paidCount}</b> paid</span>
          <span><b style={{ color: T.red }}>{unpaidCount}</b> not paid</span>
          <span>{yearLabel}{level ? " · " + level : ""}</span>
          {mode !== "unpaid" && <span><b style={{ color: T.text }}>{money(totalPaid)}</b> received</span>}
        </div>
        <div style={{ marginTop: 12, overflowX: "auto" }}>
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr style={{ textAlign: "left", borderBottom: `2px solid ${T.border}`, color: T.textMuted, fontSize: 14 }}>
              <th style={{ padding: "6px 8px" }}>Member</th><th style={{ padding: "6px 8px" }}>Level</th><th style={{ padding: "6px 8px" }}>Paid on</th><th style={{ padding: "6px 8px", textAlign: "right" }}>Amount</th><th style={{ padding: "6px 8px" }}>Method</th><th style={{ padding: "6px 8px" }}>Ref</th>
            </tr></thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} style={{ padding: 16, color: T.textDim, textAlign: "center" }}>No members match.</td></tr>}
              {rows.map((r) => (
                <tr key={r.c.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <td style={{ padding: "6px 8px", fontWeight: 600 }}>{listName(r.c)}</td>
                  <td style={{ padding: "6px 8px" }}>{r.c.level || ""}</td>
                  <td style={{ padding: "6px 8px", color: r.pay ? T.text : T.red }}>{r.pay ? fmtDate(r.pay.iso) : "— not paid"}</td>
                  <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.pay ? amtText(r.pay) : ""}</td>
                  <td style={{ padding: "6px 8px" }}>{r.pay ? r.pay.type || "" : ""}</td>
                  <td style={{ padding: "6px 8px", color: T.textMuted }}>{r.pay && r.pay.ref ? r.pay.ref : ""}</td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        </div>
        <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
          <button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button>
          <button onClick={exportCSV} style={btn(T, "secondary")} disabled={rows.length === 0}>Export CSV</button>
        </div>
        <p style={tiny(T)}>Built from the payments ledger — every dues payment is recorded with the date, amount, and method at the moment it is entered. "Not paid" means no dues payment is on record for the chosen period. Click a column heading to sort.</p>
      </Panel>
    </div>
  );
}
// ── Task report (moved out of the Tasks page) ────────────────────────────────
function TaskReport({ T, tasks, contacts, committees }) {
  const [status, setStatus] = useState("open");      // open | done | all
  const [pri, setPri] = useState("All");
  const [person, setPerson] = useState("");
  const [committee, setCommittee] = useState("");
  const assignable = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer")).sort(byLastName);
  // older committee tasks stored the assignee's NAME instead of the contact id: resolve either
  const aid = (v) => { if (!v) return ""; if ((contacts || []).some((c) => c.id === v)) return v; const c = (contacts || []).find((x) => fullName(x) === v); return c ? c.id : v; };
  const assignedLabel = (t) => t.assignedTo ? (teamMemberName(contacts, aid(t.assignedTo)) || t.assignedTo) : t.assignedToCommittee ? committeeName(committees, t.assignedToCommittee) : "Unassigned";
  const rows = (tasks || []).filter((t) => {
    if (status === "open" && t.done) return false;
    if (status === "done" && !t.done) return false;
    if (pri !== "All" && t.priority !== pri) return false;
    if (person && aid(t.assignedTo) !== person) return false;
    if (committee && t.assignedToCommittee !== committee) return false;
    return true;
  }).sort((a, b) => byText(a.title, b.title) || (a.due || "9999").localeCompare(b.due || "9999"));
  const parts = [status === "done" ? "Completed" : status === "all" ? "All" : "Open", pri !== "All" ? pri + " priority" : "", person ? teamMemberName(contacts, person) : "", committee ? committeeName(committees, committee) : ""].filter(Boolean).join(" · ");
  const printReport = () => {
    const body = rows.map((t) => `<tr${t.done ? ' style="opacity:.55"' : ""}><td><strong>${E(t.title)}</strong>${t.description ? `<br><span style="color:#888;font-size:12px">${E(t.description)}</span>` : ""}</td><td>${E(t.priority)}</td><td>${t.due ? fmtDate(t.due) : "—"}</td><td>${E(assignedLabel(t))}</td><td>${t.done ? "✓ Done" : "Pending"}</td></tr>`).join("");
    printHTML(`Task report — ${parts}`, `<h1>Task report</h1><p style="color:#666;font-size:13px">${parts} · ${rows.length} task${rows.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Task</th><th>Priority</th><th>Due</th><th>Assigned</th><th>Status</th></tr></thead><tbody>${body}</tbody></table>`);
  };
  const sel = { border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", boxSizing: "border-box", width: "100%" };
  const lbl = (t) => <label style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>{t}</label>;
  return (
    <>
      <Panel T={T} title="Report options">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 140px" }}>{lbl("Show")}<select value={status} onChange={(e) => setStatus(e.target.value)} style={sel}><option value="open">Open tasks</option><option value="done">Completed tasks</option><option value="all">All tasks</option></select></div>
          <div style={{ flex: "1 1 140px" }}>{lbl("Priority")}<select value={pri} onChange={(e) => setPri(e.target.value)} style={sel}>{["All", ...PRIORITIES].map((p) => <option key={p}>{p}</option>)}</select></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Assigned to")}<select value={person} onChange={(e) => setPerson(e.target.value)} style={sel}><option value="">Anyone</option>{assignable.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></div>
          <div style={{ flex: "1 1 170px" }}>{lbl("Committee")}<select value={committee} onChange={(e) => setCommittee(e.target.value)} style={sel}><option value="">Any committee</option>{(committees || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        </div>
        <div style={{ marginTop: 14 }}><button onClick={printReport} style={btn(T)} disabled={rows.length === 0}>Print report</button></div>
      </Panel>
      <Panel T={T} title={`Tasks — ${parts}`} head={<Badge T={T} tone={T.accent}>{rows.length}</Badge>}>
        {rows.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No tasks match these filters.</p> : (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["Task", "Priority", "Due", "Assigned", "Status"].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.id} style={{ borderBottom: `1px solid ${T.border}`, opacity: t.done ? 0.6 : 1 }}>
                  <Td T={T} name>{t.title}</Td><Td T={T}>{t.priority}</Td><Td T={T}>{t.due ? fmtDate(t.due) : "—"}</Td><Td T={T}>{assignedLabel(t)}</Td><Td T={T}>{t.done ? "✓ Done" : "Pending"}</Td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        )}
      </Panel>
    </>
  );
}
// ── Grant report: portfolio summary + per-grant detail print ─────────────────
function GrantReport({ T, grants, cfg }) {
  const gs = grants || [];
  const C = cfg || DEFAULT_GRANT_CONFIG;
  const requested = gs.reduce((a, g) => a + (Number(g.amount) || 0), 0);
  const awarded = gs.reduce((a, g) => a + (Number(g.amountAwarded) || 0), 0);
  const awardedCount = gs.filter((g) => (Number(g.amountAwarded) || 0) > 0).length;
  const printSummary = () => {
    const body = gs.slice().sort((a, b) => byText(a.funder, b.funder) || byText(a.program, b.program)).map((g) => `<tr><td><strong>${E(g.funder || "—")}</strong>${g.program ? `<br><span style="color:#888;font-size:12px">${E(g.program)}</span>` : ""}</td><td>${E(g.stage || "—")}</td><td style="text-align:right">${g.amount > 0 ? money(g.amount) : "—"}</td><td style="text-align:right">${g.amountAwarded > 0 ? money(g.amountAwarded) : "—"}</td></tr>`).join("");
    printHTML("Grants portfolio", `<h1>Grants portfolio</h1><p style="color:#666;font-size:13px">${gs.length} grant${gs.length === 1 ? "" : "s"} · ${fmtDate(todayISO())}</p><table style="width:100%;border-collapse:collapse;margin-top:14px"><thead><tr style="text-align:left;border-bottom:2px solid #ccc"><th>Funder</th><th>Stage</th><th style="text-align:right">Requested</th><th style="text-align:right">Awarded</th></tr></thead><tbody>${body}</tbody><tfoot><tr style="border-top:2px solid #ccc"><td colspan="2"><strong>Total</strong></td><td style="text-align:right"><strong>${money(requested)}</strong></td><td style="text-align:right"><strong>${money(awarded)}</strong></td></tr></tfoot></table>`);
  };
  const printOne = (g) => printHTML(`Grant — ${g.funder}`, grantPrintHTML(g, C));
  return (
    <>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={gs.length} l="Grants tracked" />
        <Stat T={T} n={money(requested)} l="Total requested" tone={T.accent} />
        <Stat T={T} n={money(awarded)} l="Total awarded" tone={awarded > 0 ? T.green : undefined} />
        <Stat T={T} n={awardedCount} l="Awarded" />
      </div>
      <Panel T={T} title="Portfolio" head={gs.length > 0 ? <button onClick={printSummary} style={btn(T, "secondary", "sm")}>Print summary</button> : null}>
        {gs.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No grants tracked yet. Add one on the Grants page.</p> : (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
            <thead><tr>{["Funder", "Program", "Stage", "Requested", "Awarded", ""].map((x) => <Th key={x} T={T}>{x}</Th>)}</tr></thead>
            <tbody>
              {gs.slice().sort((a, b) => byText(a.funder, b.funder) || byText(a.program, b.program)).map((g) => (
                <tr key={g.id} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{g.funder || "—"}</Td>
                  <Td T={T}>{g.program || "—"}</Td>
                  <Td T={T}>{g.stage || "—"}</Td>
                  <Td T={T}>{g.amount > 0 ? money(g.amount) : "—"}</Td>
                  <Td T={T}>{g.amountAwarded > 0 ? money(g.amountAwarded) : "—"}</Td>
                  <Td T={T}><button onClick={() => printOne(g)} style={{ ...linkBtn(T) }}>Print</button></Td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        )}
      </Panel>
    </>
  );
}
function Reports({ T, contacts, saveContact, donations, stock, payments, levels, givingTiers, inventory, drawerHistory, salesHistory, contactTags, orgInfo, startBatchEmail, category, want, tabs, embedded }) {
  const cs = contacts || []; const ds = donations || [];
  const LV = (levels && levels.length ? levels : LEVELS);
  const allLists = contactTags || [];
  // Remembered while Hestia is open (0.9.104): open a person from a report, come back, and the
  // report, its filters and its order are as you left them.
  const rkey = (name) => `reports:${category}:${name}`;
  const [listFilter, setListFilter] = useRemembered(rkey("list"), "All lists"); // for contact reports
  const [rosterNeedsAddress, setRosterNeedsAddress] = useRemembered(rkey("rosterAddr"), false); // Membership roster: leave out members with no street address
  // ── Custom filters ──
  const [filterFrom, setFilterFrom] = useRemembered(rkey("from"), "");  // YYYY-MM-DD
  const [filterTo, setFilterTo]     = useRemembered(rkey("to"), "");
  const [filterLevel, setFilterLevel] = useRemembered(rkey("level"), "All");
  const [filterStatus, setFilterStatus] = useRemembered(rkey("status"), "All");
  const filtersActive = filterFrom || filterTo || filterLevel !== "All" || filterStatus !== "All";
  // ── chart helpers (0.9.116, build list 37–40) ──
  const ymOf = (d) => (toISODate(d) || "").slice(0, 7);
  // Months to chart: the date filter's span (up to 24 months), else the last 12 months.
  const chartMonths = () => {
    const end = filterTo || todayISO();
    if (filterFrom) { const a = new Date(filterFrom + "T00:00:00"), b = new Date(end + "T00:00:00"); const n = Math.min(24, Math.max(1, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth() + 1)); return monthBuckets({ startISO: filterFrom, months: n }); }
    const s0 = new Date(end + "T00:00:00"); s0.setDate(1); s0.setMonth(s0.getMonth() - 11);
    return monthBuckets({ startISO: todayISO(s0), months: 12 });
  };
  // The level a payment was for: named in the payment ("Patron membership dues"), else the member's level.
  // (It went by the payer's level today, so an upgrade moved last year's dues to the new level, and a
  // gift membership counted under the giver's level.)
  const levelNames = LV.map((l) => l.name).filter(Boolean).sort((a, b) => b.length - a.length);
  const levelOfPayment = (p) => { const what = String(p.what || "").replace(/^Refund \u2014 /, "").toLowerCase(); const named = levelNames.find((n) => what.startsWith(n.toLowerCase() + " ")); if (named) return named;
    const c = (p.forContact || p.contact) && cs.find((x) => x.id === (p.forContact || p.contact)); return (c && c.level) || String(p.what || "").replace(/ membership dues$/i, "") || "Other"; };
  const clearFilters = () => { setFilterFrom(""); setFilterTo(""); setFilterLevel("All"); setFilterStatus("All"); };
  // date-range predicate (works on any YYYY-MM-DD string)
  const inDateRange = (raw) => {
    // Normalize before comparing: legacy records stored "Aug 12, 2026" or even
    // "Aug 12" (no year), and a string compare against ISO filters excluded
    // them from every filtered report. Undecidable dates are included, matching
    // how records with no date at all are treated.
    if (!raw) return true;
    const iso = toISODate(raw);
    if (!iso) return true;
    if (filterFrom && iso < filterFrom) return false;
    if (filterTo   && iso > filterTo)   return false;
    return true;
  };
  const inList = (c) => listFilter === "All lists" || (c.tags || []).includes(listFilter);
  const mem = cs.filter((c) => c.level && !c.deceased); // the deceased aren't members due, on rosters, or in counts
  const memActive = mem.filter((c) => c.status === "active" || isLifetime(c)).length;
  const memLapsed = mem.filter((c) => c.status === "lapsed").length;
  const memSoon = (() => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getTime() + 30 * 864e5); return mem.filter((c) => { const r = dayStart(c.renews); return r && r >= t0 && r <= in30; }).length; })();
  const countByLevel = (name) => mem.filter((c) => c.level === name).length;
  const duesFor = (level) => { const l = LV.find((x) => x.name === level); return l ? l.dues : 0; };
  const dueMembers = mem.filter((c) => !c.familyOf && (c.status === "due" || c.status === "lapsed")); // covered family members owe nothing themselves
  const dueTotal = dueMembers.reduce((a, c) => a + duesForContact(c, LV), 0);
  // Filtered member subset for custom-filter reports
  const filteredMem = mem.filter((c) => {
    if (filterLevel !== "All" && c.level !== filterLevel) return false;
    if (filterStatus !== "All" && (filterStatus === "lifetime" ? !isLifetime(c) : c.status !== filterStatus || (filterStatus !== "active" && isLifetime(c)))) return false; // lifetime comes from the level, not just the status
    if (filterFrom && c.renews && c.renews < filterFrom) return false;
    if (filterTo   && c.renews && c.renews > filterTo)   return false;
    return true;
  });
  // Filtered donations
  const filteredDs = ds.filter((d) => inDateRange(d.date));
  // Filtered dues payments
  const allDuesPayments = (payments || []).filter((p) => p.src === "dues");
  const filteredDues = allDuesPayments.filter((p) => inDateRange(p.date));
  const reports = [
    { id: "mem", cat: "contact", icon: "🎟️", title: "Membership summary", desc: "Active, lapsed, and lifetime counts by level, plus who's paid and how much has come in. Apply level/status/date filters above to scope.", build: () => {
      const rows = filteredMem; const filterNote = filtersActive ? ` (filtered)` : "";
      const memberOf = (p) => p.forContact || p.contact; // a gift membership counts for the member, not the giver
      // Dues actually PAID — cross-referenced against filteredMem so this respects
      // the same level/status filters as the rest of this report, not just dates.
      const filteredMemIds = new Set(rows.map((c) => c.id));
      const filteredMemNames = new Set(rows.map((c) => fullName(c)));
      const paidDuesRows = filteredDues.filter((p) => isCashDues(p) && (memberOf(p) ? filteredMemIds.has(memberOf(p)) : filteredMemNames.has(p.who)));
      const paidBy = new Map(); paidDuesRows.forEach((p) => { const k = memberOf(p) || p.who; paidBy.set(k, (paidBy.get(k) || 0) + num(p.amt)); });
      const paidCount = [...paidBy.values()].filter((v) => v > 0.004).length; // not someone whose dues were refunded
      const paidTotal = paidDuesRows.reduce((a, p) => a + num(p.amt), 0);
      const dateNote = (filterFrom || filterTo) ? ` from ${filterFrom || "the start"} to ${filterTo || "now"}` : " (all time — set a date range above to scope to a year)";
      return `
      <h1>Member counts by level</h1><div class="sub">As of ${new Date().toLocaleDateString()}${filterNote}</div>
      ${(() => { const act = rows.filter((c) => c.status === "active" || isLifetime(c));
        const byLevel = LV.map((l, i) => ({ label: l.name, value: act.filter((c) => c.level === l.name).length })).concat([{ label: "Level not in Settings", value: act.filter((c) => !LV.some((l) => l.name === c.level)).length }]);
        const noLevel = cs.filter((c) => !c.level && !c.familyOf && !c.deceased && c.status).length;
        const t0 = dayStart(todayISO()); const buckets = monthBuckets({ startISO: todayISO(), months: 12 });
        const renew = buckets.map((b) => ({ label: b.label, values: [rows.filter((c) => !c.familyOf && !isLifetime(c) && ymOf(c.renews) === b.key && dayStart(c.renews) >= t0).length] }));
        return `<div style="display:flex;gap:28px;flex-wrap:wrap;align-items:flex-start">
        ${pieChart({ title: "Active members by level", sub: "Current and lifetime members, covered family members included", data: byLevel })}
        ${hbarChart({ title: "Where members stand", data: [
          { label: "Current (paid)", value: rows.filter((c) => c.status === "active" && !isLifetime(c)).length },
          { label: "Lifetime", value: rows.filter((c) => isLifetime(c)).length },
          { label: "Renewal due", value: rows.filter((c) => c.status === "due" && !isLifetime(c)).length, color: "#b45309" },
          { label: "Lapsed", value: rows.filter((c) => c.status === "lapsed" && !isLifetime(c)).length, color: "#be123c" },
          ...(noLevel ? [{ label: "Status but no level", value: noLevel, color: "#6b7280", note: "(fix in status review)" }] : []) ] })}</div>
        ${barChart({ title: "Renewals coming due, next 12 months", sub: "Primary members only; covered family members renew with them", data: renew, series: [{ name: "Renewals" }] })}`; })()}
      <table><thead><tr><th>Level</th><th>Members</th><th>Dues</th></tr></thead><tbody>
      ${LV.map(l => `<tr><td>${E(l.name)}</td><td>${rows.filter(c=>c.level===l.name).length}</td><td>${money(l.dues)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row"><span class="k">Active</span><span>${rows.filter(c=>c.status==="active"||isLifetime(c)).length}</span></div>
      <div class="row"><span class="k">Renewal due</span><span>${rows.filter(c=>c.status==="due"&&!isLifetime(c)).length}</span></div>
      <div class="row"><span class="k">Lapsed</span><span>${rows.filter(c=>c.status==="lapsed"&&!isLifetime(c)).length}</span></div>
      <div class="row tot"><span>Total matched</span><span>${rows.length}</span></div>
      <h1 style="margin-top:22px">Dues paid</h1><div class="sub">Payments recorded${dateNote}${filterNote}</div>
      <div class="row"><span class="k">Members who have paid</span><span>${paidCount}</span></div>
      <div class="row tot"><span>Total collected</span><span>${money(paidTotal)}</span></div>`; } },
    // These two are interactive tools (filters, CSV export, a live "clear flag"
    // action), not print-only HTML like the rest — `special` tells the render
    // panel below to mount the real component instead of running build().
    { id: "duespaid", cat: "contact", icon: "✅", title: "Dues paid", desc: "Who has paid membership dues, when, how much, and who has not — filter by year and level, print or export CSV.", special: "duespaid" },
    { id: "badaddress", cat: "contact", icon: "✉️", title: "Bad addresses", desc: "Contacts flagged with an undeliverable address — excluded from letters, labels, envelopes, and postcards until fixed.", special: "badaddress" },
    { id: "unreachable", cat: "contact", icon: "📭", title: "Unreachable by mail", desc: "Everyone a mailing would skip — no address or a flagged bad one — split by whether email can still reach them.", special: "unreachable" },
    { id: "statusreview", cat: "contact", icon: "🔁", title: "Membership status review", desc: "Members whose renewal date has passed but whose status doesn't match, and contacts with a status but no level — review and fix them in one pass.", special: "statusreview" },
    { id: "givingtiers", cat: "contact", icon: "🏅", title: "Donors by giving level", desc: "Everyone who gave in a year, grouped into recognition tiers — for donor walls, annual reports, and thank-you segmentation.", special: "givingtiers" },
    { id: "due", cat: "contact", icon: "💰", title: "Members due", desc: "Everyone who owes dues — status \"due\" or \"lapsed\" — with the amount owed, contact details, and total outstanding.", build: () => {
      // Matches how every other part of the app treats "owes dues": due AND
      // lapsed together (dashboard count, amount_due field, mail-merge group).
      // This report used to check only "due", silently dropping anyone who had
      // since drifted to "lapsed" — including people who were mailed an invoice
      // and never paid it, which made the list look almost empty over time.
      const rows = filteredMem.filter((c) => !c.familyOf && !isLifetime(c) && (c.status === "due" || c.status === "lapsed"));
      const tot = rows.reduce((a,c)=>a+duesForContact(c, LV),0);
      return `
      <h1>Members who owe dues</h1><div class="sub">${rows.length} member${rows.length===1?"":"s"} owe dues (due or lapsed), as of ${new Date().toLocaleDateString()}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">No members currently owe dues.</p>`:`
      <table><thead><tr><th>Member</th><th>Level</th><th>Status</th><th>Email</th><th>Phone</th><th>Dues owed</th></tr></thead><tbody>
      ${rows.map(c=>`<tr><td>${E(fullName(c))}</td><td>${E(c.level)}</td><td>${c.status==="lapsed"?"Lapsed":"Due"}</td><td>${E(c.email||"—")}</td><td>${E(c.cell||c.work||c.landline||"—")}</td><td>${money(duesForContact(c, LV))}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Total outstanding</span><span>${money(tot)}</span></div>`}`; } },
    { id: "memactivity", cat: "contact", icon: "\u{1F4C8}", title: "Membership activity", desc: "New members, renewals, rejoins, upgrades, downgrades and lapses for a period \u2014 from the membership history Hestia records each time a membership is recorded or renewed. Uses the date filters (default: this fiscal year).", build: () => {
      const fy = fiscalYearRange(0); const from = filterFrom || fy.from, to = filterTo || fy.to;
      const a = membershipActivity(cs, from, to, { orgInfo: (orgInfo || {}) });
      const rowsOf = (k, label) => `<tr><td>${label}</td><td>${a[k].length}</td></tr>`;
      const detail = [["new", "New"], ["renewal", "Renewed"], ["upgrade", "Upgraded"], ["downgrade", "Downgraded"], ["rejoin", "Rejoined"], ["unknown", "Rebuilt from old records (kind unknown)"]]
        .flatMap(([k, label]) => a[k].map(({ c, t }) => `<tr><td>${E(fullName(c))}</td><td>${label}</td><td>${E(t.level || "")}</td><td>${fmtAnyDate(t.recorded || t.start)}</td><td>${E(t.tender || "")}</td></tr>`))
        .concat(a.lapsed.map((c) => `<tr><td>${E(fullName(c))}</td><td>Lapsed</td><td>${E(c.level || "")}</td><td>${fmtAnyDate(c.renews)}</td><td>${E(c.lapseReason ? c.lapseReason.reason : "")}</td></tr>`)).join("");
      const noHistory = cs.filter((c) => c.level && !c.familyOf && !(c.terms || []).length).length;
      return `<h1>New, renewed and lapsed members</h1><div class="sub">${fmtAnyDate(from)} \u2013 ${fmtAnyDate(to)}</div>
      <table><thead><tr><th>Category</th><th>Members</th></tr></thead><tbody>
      ${rowsOf("new", "New members")}${rowsOf("renewal", "Renewed")}${rowsOf("upgrade", "Upgraded")}${rowsOf("downgrade", "Downgraded")}${rowsOf("rejoin", "Rejoined after lapsing")}<tr><td>Lapsed (grace period ended)</td><td>${a.lapsed.length}</td></tr>${a.unknown.length ? rowsOf("unknown", "Rebuilt from old records") : ""}
      </tbody></table>
      ${detail ? `<h2 style="font-size:15px;margin-top:18px">Who</h2><table><thead><tr><th>Member</th><th>What happened</th><th>Level</th><th>Date</th><th>How paid / reason</th></tr></thead><tbody>${detail}</tbody></table>` : ""}
      ${noHistory ? `<p style="font-size:12px;color:#64748b;margin-top:12px">${noHistory} member${noHistory === 1 ? " has" : "s have"} no membership history yet. Run \u201cMembership history (rebuild)\u201d to fill it in from past dues payments.</p>` : ""}`; } },
    { id: "renewalrate", cat: "contact", icon: "\u{1F501}", title: "Renewal rate", desc: "Of the paid memberships that came up for renewal in a period, how many renewed \u2014 first-year members and longer-standing members side by side. Complimentary, free-period and in-kind memberships are left out. Uses the date filters (default: last fiscal year).", build: () => {
      const fy = fiscalYearRange(-1); const from = filterFrom || fy.from, to = filterTo || fy.to;
      const r = renewalRates(cs, from, to, { orgInfo: (orgInfo || {}) });
      const pct = (x) => x === null ? "\u2014" : x + "%";
      const missed = [...r.first.list.map((x) => ({ ...x, f: true })), ...r.later.list];
      const reasons = {}; missed.forEach(({ c }) => { const k = c.lapseReason ? c.lapseReason.reason : "Not recorded"; reasons[k] = (reasons[k] || 0) + 1; });
      return `<h1>Renewal rate</h1><div class="sub">Memberships that came up for renewal ${fmtAnyDate(from)} \u2013 ${fmtAnyDate(to)}</div>
      <table><thead><tr><th>Group</th><th>Came up</th><th>Renewed</th><th>Rate</th></tr></thead><tbody>
      <tr><td>First-year members</td><td>${r.first.due}</td><td>${r.first.renewed}</td><td>${pct(r.firstPct)}</td></tr>
      <tr><td>Members of more than a year</td><td>${r.later.due}</td><td>${r.later.renewed}</td><td>${pct(r.laterPct)}</td></tr>
      <tr><td>Total</td><td>${r.overall.due}</td><td>${r.overall.renewed}</td><td>${pct(r.overallPct)}</td></tr>
      </tbody></table>
      ${r.compsLeftOut ? `<p style="font-size:12px;color:#64748b">${r.compsLeftOut} complimentary, free-period or in-kind membership${r.compsLeftOut === 1 ? " was" : "s were"} left out.</p>` : ""}
      ${missed.length ? `<h2 style="font-size:15px;margin-top:18px">Didn\u2019t renew</h2><table><thead><tr><th>Member</th><th>Level</th><th>Renewal date</th><th>First year?</th><th>Reason</th></tr></thead><tbody>${missed.map(({ c, t, f }) => `<tr><td>${E(fullName(c))}</td><td>${E(t.level || "")}</td><td>${fmtAnyDate(t.end)}</td><td>${f ? "Yes" : "No"}</td><td>${E(c.lapseReason ? c.lapseReason.reason : "")}</td></tr>`).join("")}</tbody></table>
      <h2 style="font-size:15px;margin-top:18px">Reasons given</h2><table><thead><tr><th>Reason</th><th>Members</th></tr></thead><tbody>${Object.entries(reasons).map(([k, n]) => `<tr><td>${E(k)}</td><td>${n}</td></tr>`).join("")}</tbody></table>` : ""}
      <p style="font-size:12px;color:#64748b;margin-top:12px">Renewed = paid again by the end of the grace period (Settings \u2192 Membership Levels). Only memberships with a recorded or rebuilt history are counted; a first-year rate needs the member\u2019s joining term on record.</p>`; } },
    { id: "pledges", cat: "contact", icon: "\u{1F91D}", title: "Pledges", desc: "Every pledge with what\u2019s been paid, the balance and the next payment date \u2014 open pledges first. Print it, or use Mail & print, \u201cPledge payments due\u201d, for reminders.", build: () => {
      const rows = []; cs.forEach((c) => pledgesOf(c).forEach((p) => rows.push({ c, p, st: pledgeStatus(p, c, ds, donationBelongsTo) })));
      const open = rows.filter((x) => isOpen(x.p)); const closed = rows.filter((x) => !isOpen(x.p));
      const tot = (list, k) => list.reduce((a, x) => a + (Number(k === "total" ? x.p.total : k === "paid" ? x.st.paid : x.st.balance) || 0), 0);
      const tr = (x) => `<tr><td>${E(fullName(x.c))}</td><td>${money(x.p.amount)} ${E(x.p.frequency === "once" ? "one-time" : x.p.frequency)}</td><td>${x.p.total ? money(x.p.total) : "open-ended"}</td><td>${money(x.st.paid)}</td><td>${x.st.balance !== null ? money(x.st.balance) : "\u2014"}</td><td>${isOpen(x.p) ? (x.st.nextDue ? fmtAnyDate(x.st.nextDue) + (x.st.overdue ? " (overdue)" : "") : "\u2014") : E(x.p.status === "written off" ? "written off" : "complete")}</td><td>${E(x.p.fund || "")}</td></tr>`;
      const table = (list) => `<table><thead><tr><th>Donor</th><th>Pledge</th><th>Total</th><th>Paid</th><th>Balance</th><th>Next payment</th><th>Fund</th></tr></thead><tbody>${list.map(tr).join("")}</tbody></table>`;
      return `<h1>Pledges and balances</h1><div class="sub">${open.length} open \u00b7 ${money(tot(open, "paid"))} paid \u00b7 ${money(tot(open, "balance"))} still to come</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No pledges recorded. Add one from a contact\u2019s Pledges panel.</p>` : (open.length ? `<h2 style="font-size:15px">Open</h2>${table(open)}` : "") + (closed.length ? `<h2 style="font-size:15px;margin-top:18px">Complete or written off</h2>${table(closed)}` : "")}`; } },
    { id: "welcome", cat: "contact", icon: "\u{1F44B}", title: "Welcome calls", desc: "First-time donors and new members from the last 60 days who haven\u2019t had a welcome call yet \u2014 the people most likely to drift away if nobody reaches out.", special: "welcome" },
    { id: "termrebuild", cat: "contact", icon: "\u{1F5C2}\uFE0F", title: "Membership history (rebuild)", desc: "Fill in each member\u2019s membership history from their past dues payments, so renewal rates and activity reports cover earlier years. You review it before anything is saved.", special: "termrebuild" },
    { id: "memroster", cat: "contact", icon: "📋", title: "Membership roster", desc: "Every member with level, status, join date, and renewal date. Use filters to narrow by level or status, or tick \u201cOnly members with an address\u201d.", build: () => {
      const noAddr = rosterNeedsAddress ? filteredMem.filter((c) => !addrLine1(c).trim()).length : 0;
      const rows = rosterNeedsAddress ? filteredMem.filter((c) => addrLine1(c).trim()) : filteredMem;
      const filterNote = (filtersActive ? ` (filtered)` : "") + (noAddr ? ` \u00b7 ${noAddr} without an address left out` : "");
      return `
      <h1>Member list</h1><div class="sub">${rows.length} member${rows.length===1?"":"s"}${filterNote}, as of ${new Date().toLocaleDateString()}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">No members match the current filters.</p>`:`
      <table><thead><tr><th>Member</th><th>Level</th><th>Status</th><th>Since</th><th>Renews</th></tr></thead><tbody>
      ${rows.map(c=>`<tr><td>${E(fullName(c))}</td><td>${E(c.level)}</td><td>${E(c.status)}</td><td>${fmtDate(c.joined)}</td><td>${isLifetime(c)?"—":(fmtDate(c.renews)||"—")}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "acksneeded", cat: "contact", icon: "✉️", title: "Acknowledgments needed", desc: "Every gift that hasn\u2019t been thanked yet, by donor A\u2013Z, with amount, fund, and receipt number \u2014 the week\u2019s thank-you list. Date filters apply.", build: () => {
      const e = escHtml;
      const rows = filteredDs.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").slice().sort((a, b) => (toISODate(a.date) || a.date || "").localeCompare(toISODate(b.date) || b.date || ""));
      const total = rows.reduce((a, d) => a + (Number(d.amount) || 0), 0);
      const oldest = rows[0] ? fmtAnyDate(rows[0].date) : null;
      return `
      <h1>Gifts not yet thanked</h1><div class="sub">${rows.length} gift${rows.length===1?"":"s"} awaiting a thank-you \u00b7 ${money(total)}${oldest ? ` \u00b7 oldest from ${oldest}` : ""}</div>
      ${rows.length===0?`<p style="font-size:14px;color:#64748b">Every gift on file has been acknowledged.</p>`:`
      <table><thead><tr><th>Date</th><th>Donor</th><th>Amount</th><th>Fund</th><th>Receipt</th><th>Tribute</th></tr></thead><tbody>
      ${rows.map((d)=>`<tr><td>${fmtAnyDate(d.date)}</td><td>${e(d.contact)}</td><td style="text-align:right">${money(d.amount)}</td><td>${e(d.fund)}</td><td style="font-family:monospace">${d.receiptNo ? "#" + e(d.receiptNo) : ""}</td><td>${d.tribute ? e((d.tribute === "memory" ? "In memory of " : "In honor of ") + (d.honoree || "")) : ""}</td></tr>`).join("")}
      </tbody></table>
      <p style="font-size:12px;color:#64748b;margin-top:12px">Print acknowledgment letters from each donor\u2019s Giving panel or the Giving page; each one is marked acknowledged as it prints. Anonymous gifts are not listed \u2014 there is no one to thank.</p>`}
      ${(() => { const dr = duesAwaitingThanks(payments).filter((p) => inDateRange(p.date)).slice().sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
        return dr.length ? `<h2 style="margin-top:22px">Dues not yet thanked</h2><div class="sub">${dr.length} payment${dr.length===1?"":"s"} \u00b7 ${money(dr.reduce((a, p) => a + (Number(p.amt) || 0), 0))}</div>
      <table><thead><tr><th>Date</th><th>Member</th><th>For</th><th>Amount</th><th>Receipt</th></tr></thead><tbody>
      ${dr.map((p)=>`<tr><td>${fmtAnyDate(p.date)}</td><td>${e(p.who || "")}</td><td>${e(p.what || "")}</td><td style="text-align:right">${money(Number(p.amt) || 0)}</td><td style="font-family:monospace">${p.receiptNo ? "#" + e(p.receiptNo) : ""}</td></tr>`).join("")}
      </tbody></table><p style="font-size:12px;color:#64748b;margin-top:12px">Print these from Membership \u2192 Dues to thank or the member\u2019s Dues history.</p>` : ""; })()}`; } },
    { id: "tributes", cat: "contact", icon: "🕊️", title: "Tribute gifts", desc: "Gifts made in honor or in memory of someone, grouped by honoree \u2014 for the newsletter, annual report, and notifying families. Date filters apply.", build: () => {
      const e = escHtml;
      const gifts = filteredDs.filter((d) => d.tribute && d.honoree);
      const byHonoree = new Map();
      gifts.forEach((d) => { const k = `${d.tribute}|${d.honoree.trim()}`; if (!byHonoree.has(k)) byHonoree.set(k, { tribute: d.tribute, honoree: d.honoree.trim(), gifts: [] }); byHonoree.get(k).gifts.push(d); });
      const groups = Array.from(byHonoree.values()).sort((a, b) => a.tribute.localeCompare(b.tribute) || a.honoree.localeCompare(b.honoree));
      const total = gifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
      const section = (label, kind) => { const g = groups.filter((x) => x.tribute === kind); if (!g.length) return ""; return `<h2 style="margin:18px 0 6px;font-size:15px">${label}</h2>` + g.map((grp) => `<div style="margin:8px 0 12px"><div style="font-weight:700">${e(grp.honoree)} <span style="font-weight:400;color:#64748b;font-size:12px">\u00b7 ${grp.gifts.length} gift${grp.gifts.length===1?"":"s"} \u00b7 ${money(grp.gifts.reduce((a,d)=>a+(Number(d.amount)||0),0))}</span></div><table style="margin-top:4px"><thead><tr><th>Date</th><th>Given by</th><th>Amount</th><th>Fund</th><th>Notify</th></tr></thead><tbody>${grp.gifts.map((d)=>`<tr><td>${fmtAnyDate(d.date)}</td><td>${d.anonymous ? "<em>Anonymous</em>" : e(listName(d.contact))}</td><td style="text-align:right">${money(d.amount)}</td><td>${e(d.fund)}</td><td>${e(d.notify || "")}</td></tr>`).join("")}</tbody></table></div>`).join(""); };
      return `
      <h1>Gifts in honor or memory</h1><div class="sub">${gifts.length} gift${gifts.length===1?"":"s"} \u00b7 ${groups.length} honoree${groups.length===1?"":"s"} \u00b7 ${money(total)}</div>
      ${gifts.length===0?`<p style="font-size:14px;color:#64748b">No tribute gifts in this period.</p>`:section("In memory of", "memory") + section("In honor of", "honor")}
      <p style="font-size:12px;color:#64748b;margin-top:12px">Gift amounts are shown here for your records; tribute notices sent to families do not disclose amounts.</p>`; } },
    { id: "donors", cat: "contact", icon: "🤝", title: "Donor giving history", desc: "Each donor with their total giving, number of gifts, and acknowledgments outstanding. Date filters apply.", build: () => {
      // grouped by contact link; cash and donated items kept apart; anonymous gifts as one line
      const byDonor = {};
      filteredDs.forEach((d) => { const k = isAnon(d) ? "anon" : donorKey(d); const c = d.contactId && cs.find((x) => x.id === d.contactId);
        if (!byDonor[k]) byDonor[k] = { name: k === "anon" ? "Anonymous" : c ? fullName(c) : d.contact.trim(), total: 0, inkind: 0, count: 0, ackNeeded: 0 };
        const r = byDonor[k]; if (isInkind(d)) r.inkind += num(d.amount); else r.total += num(d.amount); r.count += 1; if (!d.ack && k !== "anon") r.ackNeeded += 1; });
      const donors = Object.values(byDonor).sort((a, b) => b.total - a.total).map((v) => [v.name, v]);
      const cashTot = donors.reduce((a, [, v]) => a + v.total, 0), inkindTot = donors.reduce((a, [, v]) => a + v.inkind, 0);
      const filterNote = (filterFrom || filterTo) ? ` (${filterFrom||"start"} – ${filterTo||"today"})` : "";
      return `
      <h1>Giving by donor</h1><div class="sub">${donors.length} donor${donors.length===1?"":"s"}${filterNote}, ${money(cashTot)} in cash gifts${inkindTot ? ` + ${money(inkindTot)} donated items (donor-estimated)` : ""}</div>
      ${donors.length===0?`<p style="font-size:14px;color:#64748b">No donations in this period.</p>`:`
      <table><thead><tr><th>Donor</th><th>Gifts</th><th>Cash given</th><th>Donated items</th><th>Acks needed</th></tr></thead><tbody>
      ${donors.map(([name,v])=>`<tr><td>${E(name)}</td><td>${v.count}</td><td>${money(v.total)}</td><td>${v.inkind ? money(v.inkind) : "—"}</td><td>${v.ackNeeded||"—"}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "giving", cat: "financial", icon: "🎁", title: "Giving report", desc: "Donations by fund and by month, with acknowledgment status. Use date filters above to scope to a period.", build: () => {
      const rows = filteredDs;
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      return `
      <h1>Donations</h1><div class="sub">${rows.length} gift${rows.length === 1 ? "" : "s"}${rangeNote}, ${money(rows.filter((d) => !isInkind(d)).reduce((a,d)=>a+num(d.amount),0))} in cash gifts</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No donations in this period.</p>` : `
      ${(() => { const ms = chartMonths(); const sum = (list) => list.reduce((a, d) => a + num(d.amount), 0);
        const hasInk = rows.some(isInkind);
        const monthly = barChart({ title: "Gifts by month", sub: filterFrom ? "" : "Last 12 months \u2014 set dates above for another period", isMoney: true,
          data: ms.map((m) => { const g = rows.filter((d) => ymOf(d.date) === m.key); return { label: m.label, values: hasInk ? [sum(g.filter((d) => !isInkind(d))), sum(g.filter(isInkind))] : [sum(g)] }; }),
          series: hasInk ? [{ name: "Cash gifts" }, { name: "Donated items (donor-estimated)" }] : [{ name: "Gifts" }] });
        // per donor, cash only for tiers and the top list; anonymous gifts stay together
        const per = new Map(); rows.forEach((d) => { const k = isAnon(d) ? "Anonymous" : (d.contact || "Unknown"); const v = per.get(k) || { cash: 0, ink: 0 }; if (isInkind(d)) v.ink += num(d.amount); else v.cash += num(d.amount); per.set(k, v); });
        const tiers = (givingTiers && givingTiers.length ? givingTiers : seedGivingTiers).slice().sort((a, b) => (Number(b.min) || 0) - (Number(a.min) || 0));
        const tierRows = tiers.map((t) => { const names = Array.from(per.entries()).filter(([k, v]) => k !== "Anonymous" && v.cash > 0 && (tierFor(v.cash, tiers) || {}).name === t.name); return { label: t.name, value: names.reduce((a, [, v]) => a + v.cash, 0), note: `(${names.length} donor${names.length === 1 ? "" : "s"})` }; }).filter((r) => r.value > 0);
        const top = Array.from(per.entries()).filter(([k]) => k !== "Anonymous").sort((a, b) => (b[1].cash + b[1].ink) - (a[1].cash + a[1].ink)).slice(0, 10)
          .map(([k, v]) => ({ label: k, value: v.cash + v.ink, note: v.ink ? `(${money(v.ink).replace(/\.00$/, "")} in donated items)` : "" }));
        return monthly + `<div style="display:flex;gap:28px;flex-wrap:wrap;align-items:flex-start">`
          + (tierRows.length ? hbarChart({ title: "Gifts by giving level", sub: "Cash gifts in this period, by each donor\u2019s total", isMoney: true, data: tierRows }) : "")
          + hbarChart({ title: "Top donors", sub: hasInk ? "Cash and donated items together; donated items noted" : "", isMoney: true, data: top }) + `</div>`; })()}
      <table><thead><tr><th>Donor</th><th>Amount</th><th>Date</th><th>Fund</th><th>Method</th><th>Ack</th></tr></thead><tbody>
      ${rows.map(d => `<tr><td>${E(isAnon(d) ? "Anonymous" : d.contact)}</td><td>${money(d.amount)}</td><td>${fmtAnyDate(d.date)}</td><td>${E(isInkind(d) ? (d.desc || "Donated items") : (d.fund || "—"))}</td><td>${E(d.method || "—")}</td><td>${d.ack ? "✓" : "—"}</td></tr>`).join("")}
      </tbody></table><div class="row tot"><span>Total cash donations</span><span>${money(rows.filter((d) => !isInkind(d)).reduce((a,d)=>a+num(d.amount),0))}</span></div>
      ${rows.some(isInkind) ? `<div class="row"><span class="k">Donated items (donor-estimated, not cash)</span><span>${money(rows.filter(isInkind).reduce((a,d)=>a+num(d.amount),0))}</span></div>` : ""}`}`;
    } },
    { id: "dues", cat: "financial", icon: "🎟️", title: "Dues collected", desc: "All membership dues payments recorded. Use date filters to scope to a fiscal year.", build: () => {
      const rows = filteredDues;
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      return `
      <h1>Dues payments received</h1><div class="sub">${rows.length} payment${rows.length === 1 ? "" : "s"}${rangeNote}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No dues payments in this period.</p>` : `
      ${(() => { const ms = chartMonths(); const cash = rows.filter(isCashDues); const lv = Array.from(new Set(cash.map(levelOfPayment)));
        const byLv = lv.map((n) => ({ label: n, value: cash.filter((p) => levelOfPayment(p) === n).reduce((a, p) => a + (Number(p.amt) || 0), 0), note: `(${cash.filter((p) => levelOfPayment(p) === n).length})` })).sort((a, b) => b.value - a.value);
        return barChart({ title: "Dues collected by month", sub: filterFrom ? "" : "Last 12 months \u2014 set dates above for another period", isMoney: true, data: ms.map((m) => ({ label: m.label, values: [cash.filter((p) => ymOf(p.date) === m.key).reduce((a, p) => a + (Number(p.amt) || 0), 0)] })), series: [{ name: "Dues" }] })
          + hbarChart({ title: "Dues collected by level", sub: "Number of payments in brackets", isMoney: true, data: byLv }); })()}
      <table><thead><tr><th>Member</th><th>Amount</th><th>Date</th><th>Method</th><th>Notes</th></tr></thead><tbody>
      ${rows.map(p => `<tr><td>${E(p.who || "—")}</td><td>${money(p.amt)}</td><td>${fmtAnyDate(p.date) || "—"}</td><td>${E(p.type || "—")}${isNoncashPay(p) ? " (non-cash)" : ""}</td><td>${E(p.checkNumber || p.ref || p.note || "")}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Total dues collected</span><span>${money(rows.filter(isCashDues).reduce((a,p)=>a+(Number(p.amt)||0),0))}</span></div>
      ${rows.some(isNoncashPay) ? `<div class="row"><span class="k">Dues met in-kind (donor-estimated, not cash)</span><span>${money(rows.filter(isNoncashPay).reduce((a, p) => a + num(p.amt), 0))}</span></div>` : ""}`}`;
    } },
    { id: "donsdues", cat: "financial", icon: "💳", title: "Donations & dues combined", desc: "All income — donations and dues together — in one report. Good for board treasurer review.", build: () => {
      const rangeNote = (filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : "";
      // dues met in-kind are a payment and a matching gift record: listed once, and never as income
      const donRows = filteredDs.filter((d) => !d.duesInkind).map((d) => ({ date: toISODate(d.date) || d.date || "", who: isAnon(d) ? "Anonymous" : d.contact, desc: isInkind(d) ? `Donated items — ${d.desc || ""} (donor-estimated, not cash)` : `Donation — ${d.fund || "General"}`, method: d.method || "—", amt: num(d.amount), kind: isInkind(d) ? "inkind" : "donation" }));
      const duesRows = filteredDues.map((p) => ({ date: toISODate(p.date) || p.date || "", who: p.who || "—", desc: `Dues — ${p.what || "membership"}${isNoncashPay(p) ? " (not cash)" : ""}`, method: p.type || "—", amt: Number(p.amt) || 0, kind: isNoncashPay(p) ? "inkind" : "dues" }));
      const all = [...donRows, ...duesRows].sort((a,b) => (b.date || "").localeCompare(a.date || ""));
      const totDon = donRows.filter((r) => r.kind === "donation").reduce((a,r)=>a+r.amt,0);
      const totInkind = all.filter((r) => r.kind === "inkind").reduce((a,r)=>a+r.amt,0);
      const totDues = duesRows.filter((r) => r.kind === "dues").reduce((a,r)=>a+r.amt,0);
      return `
      <h1>Dues and donations</h1><div class="sub">${all.length} transaction${all.length===1?"":"s"}${rangeNote}</div>
      ${all.length === 0 ? `<p style="font-size:14px;color:#64748b">No transactions in this period.</p>` : `
      <table><thead><tr><th>Date</th><th>Who</th><th>Description</th><th>Method</th><th>Amount</th></tr></thead><tbody>
      ${all.map(r => `<tr${r.kind === "inkind" ? ' style="color:#64748b"' : ""}><td>${fmtAnyDate(r.date)}</td><td>${E(r.who)}</td><td>${E(r.desc)}</td><td>${E(r.method)}</td><td>${money(r.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row"><span class="k">Donations</span><span>${money(totDon)}</span></div>
      <div class="row"><span class="k">Dues</span><span>${money(totDues)}</span></div>
      <div class="row tot"><span>Total income</span><span>${money(totDon+totDues)}</span></div>
      ${totInkind ? `<div class="row"><span class="k">Donated items (not income, not included above)</span><span>${money(totInkind)}</span></div>` : ""}`}`;
    } },
    { id: "sales", cat: "financial", icon: "🧾", title: "Sales report", desc: "Shop sales by payment type.", build: () => {
      const ps = (payments || []).filter((p) => inDateRange(p.date));
      const sales = ps.filter((p) => /^Shop sale/.test(p.what || ""));
      const refunds = ps.filter((p) => /^Refund — sale/.test(p.what || ""));
      const types = Array.from(new Set([...sales, ...refunds].map((p) => p.type || "Other")));
      const byType = (t) => [...sales, ...refunds].filter((p) => (p.type || "Other") === t).reduce((a, p) => a + num(p.amt), 0);
      const tot = [...sales, ...refunds].reduce((a, p) => a + num(p.amt), 0);
      const refTot = refunds.reduce((a, p) => a + num(p.amt), 0);
      return `
      <h1>Shop sales</h1><div class="sub">${sales.length} sale${sales.length === 1 ? "" : "s"}${refunds.length ? `, ${refunds.length} refund${refunds.length === 1 ? "" : "s"}` : ""}${(filterFrom || filterTo) ? ` (${filterFrom || "start"} – ${filterTo || "today"})` : ""}</div>
      ${types.map((t) => `<div class="row"><span class="k">${E(t)}</span><span>${money(byType(t))}</span></div>`).join("")}
      ${refunds.length ? `<div class="row"><span class="k">Refunds (included above)</span><span>${money(refTot)}</span></div>` : ""}
      <div class="row tot"><span>Net sales</span><span>${money(tot)}</span></div>`; } },
    { id: "salestax", cat: "financial", icon: "🧾", title: "Sales tax collected", desc: "Tax collected on shop sales, for filing. Taxable vs exempt sales and tax owed.", build: () => {
      // filing needs a period: the date filters apply. A refunded sale's tax went back to the
      // customer, so refunded sales are left out of every figure here.
      const inRange = (salesHistory || []).filter((s) => inDateRange(s.iso ? todayISO(new Date(s.iso)) : s.date)); // the day here, not UTC: an evening sale on Aug 31 isn't September's
      const refundedN = inRange.filter((s) => s.refunded).length;
      const sh = inRange.filter((s) => !s.refunded);
      const taxedSales = sh.filter((s) => s.taxed && (s.tax || 0) > 0);
      const taxTotal = sh.reduce((a, s) => a + (s.tax || 0), 0);
      // Worked out as the register did: dues and gifts aren't sales, tax-exempt items aren't taxable
      // even in a taxed sale, and a discount is spread over the shop items. (Was: the whole subtotal.)
      const parts = sh.map((s) => {
        const ls = s.lines || []; const sum = (f) => ls.filter(f).reduce((a, l) => a + num(l.ext), 0);
        const other = sum((l) => l.kind === "nonsale"); const shop = ls.length ? sum((l) => l.kind !== "nonsale") : num(s.subtotal);
        const net = Math.max(0, shop - num(s.discountAmt));
        const taxable = s.taxed && shop > 0 ? net * (shop - sum((l) => l.kind !== "nonsale" && l.taxExempt)) / shop : 0;
        return { other, taxable, exempt: net - taxable };
      });
      const total = (k) => parts.reduce((a, x) => a + x[k], 0);
      const taxableTotal = total("taxable"), exemptTotal = total("exempt"), otherTotal = total("other");
      const grossTotal = sh.reduce((a, s) => a + (s.total || 0), 0);
      return `
      <h1>Sales tax collected</h1><div class="sub">${sh.length} sale${sh.length === 1 ? "" : "s"}, ${(filterFrom || filterTo) ? `${filterFrom ? fmtAnyDate(filterFrom) : "the beginning"} – ${filterTo ? fmtAnyDate(filterTo) : "today"}` : "all time — set a date range above for a filing period"}${refundedN ? ` · ${refundedN} refunded sale${refundedN === 1 ? "" : "s"} excluded` : ""}</div>
      <div class="row"><span class="k">Taxable sales (net of discounts)</span><span>${money(taxableTotal)}</span></div>
      <div class="row"><span class="k">Tax-exempt / untaxed sales</span><span>${money(exemptTotal)}</span></div>
      ${otherTotal ? `<div class="row"><span class="k">Dues and donations taken at the register (not sales)</span><span>${money(otherTotal)}</span></div>` : ""}
      <div class="row"><span class="k">${otherTotal ? "Register total (incl. tax, dues and donations)" : "Gross sales (incl. tax)"}</span><span>${money(grossTotal)}</span></div>
      <div class="row tot"><span>Sales tax collected</span><span>${money(taxTotal)}</span></div>
      <p style="font-size:12px;color:#64748b;margin-top:14px">${taxedSales.length} taxed sale${taxedSales.length === 1 ? "" : "s"}. Remit collected tax to your taxing authority per your filing schedule. Verify against your own records before filing.</p>`; } },
    { id: "drawer", cat: "financial", icon: "💵", title: "Cash drawer history", desc: "Opening tills, closing counts, and over/short by day.", build: () => {
      const dh = (drawerHistory || []).filter((d) => inDateRange(d.date)); // date range (0.9.102)
      if (dh.length === 0) return `<h1>Cash drawer close-outs</h1><div class="sub">No close-outs recorded yet</div>
        <p style="font-size:13px;color:#64748b">Close a drawer at the register (Point of Sale, then Close drawer) and each close-out is saved here with its over/short.</p>`;
      return `<h1>Cash drawer close-outs</h1><div class="sub">${dh.length} close-out${dh.length === 1 ? "" : "s"}</div>
        <table><thead><tr><th>Date</th><th>Opening</th><th>Cash sales</th><th>Expected</th><th>Counted</th><th>Over / short</th></tr></thead><tbody>
        ${dh.map(d => `<tr><td>${d.date} ${d.time || ""}</td><td>${money(d.till)}</td><td>${money(d.cashSales)}</td><td>${money(d.expected)}</td><td>${money(d.counted)}</td><td style="color:${d.variance < 0 ? "#dc2626" : d.variance > 0 ? "#d97706" : "#16a34a"}">${d.variance >= 0 ? "+" : ""}${money(d.variance)}</td></tr>`).join("")}
        </tbody></table>`;
    } },
    { id: "contactroster", cat: "contact", icon: "🗂️", title: "Contact roster", desc: "Full contact list with addresses and lists, for mailing or backup. Use the list filter to narrow to one list.", build: () => {
      const rows = cs.filter(inList);
      return `
      <h1>Everyone, with addresses${listFilter === "All lists" ? "" : " — " + E(listFilter)}</h1><div class="sub">${rows.length} contact${rows.length === 1 ? "" : "s"}${listFilter === "All lists" ? "" : ` on the ${E(listFilter)} list`}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No contacts${listFilter === "All lists" ? "" : " on this list"}.</p>` : `
      <table><thead><tr><th>Name</th><th>Email</th><th>City</th><th>Lists</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td>${E(fullName(c))}</td><td>${E(c.email || "—")}</td><td>${E([addrCity(c), addrState(c)].filter(Boolean).join(", "))}</td><td>${E((c.tags || []).join(", ") || "—")}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    // ── Lapsed members, for win-back (0.9.115, build list 70) ──
    // Everyone with a level whose status is lapsed, or whose renewal date is past the grace
    // period. Imported lapsed members with no renewal date are included (the Renewal run
    // can't see them). Date filters apply to the date they lapsed.
    { id: "lapsed", cat: "contact", icon: "\u21A9\uFE0F", title: "Lapsed members (win-back)", desc: "Members who didn\u2019t renew: when they lapsed, last level and dues, years as a member, total giving, and whether they\u2019ve given since.", build: () => {
      const grace = orgGraceDays(orgInfo); const t0 = dayStart(todayISO());
      const duesOf = (c) => (payments || []).filter((p) => p.src === "dues" && (p.contact === c.id || p.forContact === c.id)).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      const giftsOf = (c) => ds.filter((d) => donationBelongsTo(d, c));
      const rows = mem.filter((c) => !c.familyOf && !isLifetime(c)).map((c) => {
        const r = dayStart(c.renews); const pastGrace = r && Math.round((t0 - r) / 864e5) > grace;
        if (c.status !== "lapsed" && !pastGrace) return null;
        const dues = duesOf(c); const last = dues[0];
        const since = c.renews || (c.lapseReason && c.lapseReason.date) || (last && (() => { const d = dayStart(last.date); if (!d) return ""; d.setFullYear(d.getFullYear() + 1); return todayISO(d); })()) || "";
        const gifts = giftsOf(c); const total = gifts.reduce((a, d) => a + (Number(d.amount) || 0), 0);
        const after = since ? gifts.filter((d) => (toISODate(d.date) || "") > since) : [];
        const sinceD = dayStart(since); const joinD = dayStart(c.joined);
        const yrs = sinceD && joinD && sinceD > joinD ? Math.max(1, Math.round((sinceD - joinD) / (365.25 * 864e5))) : null;
        const gone = sinceD ? (t0 - sinceD) / (365.25 * 864e5) : null;
        const band = gone == null ? "Unknown" : gone < 1 ? "Under 1 year" : gone < 2 ? "1\u20132 years" : gone < 5 ? "2\u20135 years" : "5+ years";
        return { c, since, last, total, after: after.reduce((a, d) => a + (Number(d.amount) || 0), 0), yrs, band };
      }).filter(Boolean).filter((x) => inDateRange(x.since)).filter((x) => filterLevel === "All" || x.c.level === filterLevel)
        .sort((a, b) => String(b.since || "").localeCompare(String(a.since || "")) || byLastName(a.c, b.c));
      const bands = ["Under 1 year", "1\u20132 years", "2\u20135 years", "5+ years", "Unknown"].map((b) => [b, rows.filter((x) => x.band === b).length]).filter(([, n]) => n);
      const gaveSince = rows.filter((x) => x.after > 0).length;
      return `
      <h1>Lapsed members</h1><div class="sub">${rows.length} member${rows.length === 1 ? "" : "s"} to win back${bands.length ? " \u00b7 lapsed " + bands.map(([b, n]) => `${b.toLowerCase()}: ${n}`).join(", ") : ""}${gaveSince ? ` \u00b7 ${gaveSince} still gave after lapsing` : ""}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No lapsed members${filtersActive ? " match these filters" : ""}.</p>` : `
      <table><thead><tr><th>Name</th><th>Last level</th><th>Lapsed</th><th>Years a member</th><th>Last dues</th><th>Total giving</th><th>Gave since</th><th>Why</th><th>Email / phone</th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td>${E(fullName(x.c))}</td><td>${E(x.c.level)}</td><td>${x.since ? fmtAnyDate(x.since) : "\u2014"}<div style="font-size:11px;color:#64748b">${E(x.band)}</div></td><td>${x.yrs || "\u2014"}</td><td>${x.last ? money(Number(x.last.amt) || 0) + " \u00b7 " + fmtAnyDate(x.last.date) : "\u2014"}</td><td style="text-align:right">${x.total ? money(x.total) : "\u2014"}</td><td style="text-align:right">${x.after ? `<strong>${money(x.after)}</strong>` : ""}</td><td>${E((x.c.lapseReason && x.c.lapseReason.reason) || "")}</td><td>${E(x.c.email || "")}${x.c.email && (x.c.cell || x.c.landline) ? "<br>" : ""}${E(x.c.cell || x.c.landline || "")}</td></tr>`).join("")}
      </tbody></table>
      <p style="font-size:12px;color:#64748b;margin-top:12px">\u201cGave since\u201d = donations after they lapsed: they still care, so they\u2019re the likeliest to rejoin. Members whose renewal date is past the ${grace}-day grace period are listed even if their status hasn\u2019t been changed yet (Membership status review). Covered family members and lifetime members are left out. Write to them from Letters (Saved selections \u2192 status Lapsed).</p>`}`; } },
    // ── Non-members (0.9.115, build list 44) ──
    { id: "nonmembers", cat: "contact", icon: "\u{1F465}", title: "Non-members", desc: "Contacts with no membership level \u2014 volunteers, donors, connections, organizations \u2014 with giving and whether they ever paid dues. The list filter narrows to one list.", build: () => {
      const yearAgo = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return todayISO(d); })();
      const added = (c) => c.added || (/^c(\d{13})/.exec(c.id || "") ? todayISO(new Date(Number(/^c(\d{13})/.exec(c.id)[1]))) : "");
      const rows = cs.filter((c) => !c.level && !c.deceased && !c.familyOf).filter(inList).map((c) => {
        const gifts = ds.filter((d) => donationBelongsTo(d, c));
        return { c, total: gifts.reduce((a, d) => a + (Number(d.amount) || 0), 0), recent: gifts.some((d) => (toISODate(d.date) || "") >= yearAgo), everDues: (payments || []).some((p) => p.src === "dues" && (p.contact === c.id || p.forContact === c.id)) };
      }).sort((a, b) => byLastName(a.c, b.c));
      const table = (list) => `<table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>City</th><th>Lists</th><th>Added</th><th>Total giving</th><th>Invite to join?</th><th>Notes</th></tr></thead><tbody>
      ${list.map((x) => `<tr><td>${E(fullName(x.c))}</td><td>${E(x.c.email || "")}</td><td>${E(x.c.cell || x.c.landline || x.c.work || "")}</td><td>${E([addrCity(x.c), addrState(x.c)].filter(Boolean).join(", "))}</td><td>${E((x.c.tags || []).join(", "))}</td><td>${added(x.c) ? fmtAnyDate(added(x.c)) : ""}</td><td style="text-align:right">${x.total ? money(x.total) : "\u2014"}</td><td>${[x.recent ? "gave in last 12 months" : "", x.everDues ? "paid dues before" : ""].filter(Boolean).join("; ")}</td><td>${E(String(x.c.notes || "").slice(0, 80))}${String(x.c.notes || "").length > 80 ? "\u2026" : ""}</td></tr>`).join("")}
      </tbody></table>`;
      const people = rows.filter((x) => x.c.type !== "Organization"); const orgs = rows.filter((x) => x.c.type === "Organization");
      const lapsedDues = rows.filter((x) => x.everDues).length; const recent = rows.filter((x) => x.recent).length;
      return `
      <h1>Non-members${listFilter === "All lists" ? "" : " \u2014 " + E(listFilter)}</h1><div class="sub">${rows.length} contact${rows.length === 1 ? "" : "s"} with no membership level \u00b7 ${people.length} ${people.length === 1 ? "person" : "people"}, ${orgs.length} organization${orgs.length === 1 ? "" : "s"}${recent ? ` \u00b7 ${recent} gave in the last 12 months` : ""}${lapsedDues ? ` \u00b7 ${lapsedDues} paid dues at some point` : ""}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">Everyone${listFilter === "All lists" ? "" : " on this list"} is a member.</p>` : `
      ${people.length ? `<h2>People</h2>${table(people)}` : ""}${orgs.length ? `<h2 style="margin-top:18px">Organizations</h2>${table(orgs)}` : ""}
      <p style="font-size:12px;color:#64748b;margin-top:12px">\u201cGave in the last 12 months\u201d and \u201cever paid dues\u201d are the best people to invite to join. Deceased contacts and family members covered by someone else\u2019s membership are left out.</p>`}`; } },
    { id: "listmailing", cat: "contact", icon: "✉️", title: "List mailing sheet", desc: "Mailing addresses for everyone on the selected list — ready for labels or a mail house.", build: () => {
      const rows = cs.filter(inList).filter(hasMailingAddress).filter((c) => c.commPref !== "No contact").slice().sort(byLastName); // same rule as labels/envelopes: no bad addresses, no deceased
      return `
      <h1>Mailing list addresses${listFilter === "All lists" ? "" : " — " + E(listFilter)}</h1><div class="sub">${rows.length} mailable address${rows.length === 1 ? "" : "es"}${listFilter === "All lists" ? " (all lists)" : ""}</div>
      ${rows.length === 0 ? `<p style="font-size:14px;color:#64748b">No mailable addresses${listFilter === "All lists" ? "" : " on this list"}.</p>` : `
      <table><thead><tr><th>Name</th><th>Address</th><th>City</th><th>State</th><th>ZIP</th></tr></thead><tbody>
      ${rows.map(c => `<tr><td>${E(fullName(c))}</td><td>${E(addrLine1(c))}${addrLine2(c) ? ", " + E(addrLine2(c)) : ""}</td><td>${E(addrCity(c) || "—")}</td><td>${E(addrState(c) || "—")}</td><td>${E(addrZip(c) || "—")}</td></tr>`).join("")}
      </tbody></table>`}`; } },
    { id: "lists", cat: "contact", icon: "🏷️", title: "Lists summary", desc: "Every contact list with how many contacts are on it.", build: () => {
      const counts = allLists.map((t) => ({ name: t, n: cs.filter((c) => (c.tags || []).includes(t)).length }));
      const untagged = cs.filter((c) => !(c.tags || []).length).length;
      return `
      <h1>How many are on each list</h1><div class="sub">${allLists.length} list${allLists.length === 1 ? "" : "s"} · ${cs.length} total contact${cs.length === 1 ? "" : "s"}</div>
      ${allLists.length === 0 ? `<p style="font-size:14px;color:#64748b">No lists defined yet. Add lists under Contacts → Manage lists.</p>` : `
      <table><thead><tr><th>List</th><th>Contacts</th></tr></thead><tbody>
      ${counts.map(c => `<tr><td>${E(c.name)}</td><td>${c.n}</td></tr>`).join("")}
      </tbody></table>`}
      <div class="row"><span class="k">Contacts on no list</span><span>${untagged}</span></div>`; } },
    { id: "ledger", cat: "financial", icon: "📒", title: "Payments ledger", desc: "Every payment line by line: dues, donations, and shop sales, with date, who, type, and amount.", build: () => {
      const ps = (payments || []).filter((p) => inDateRange(p.date)); // date range (0.9.102)
      const cashReceived = ps.filter((p) => !isNoncashPay(p)).reduce((a, p) => a + num(p.amt), 0);
      const inkind = ps.filter(isNoncashPay).reduce((a, p) => a + num(p.amt), 0);
      return `
      <h1>Every payment</h1><div class="sub">${ps.length} payment${ps.length === 1 ? "" : "s"}${(filterFrom || filterTo) ? `, ${filterFrom ? fmtAnyDate(filterFrom) : "the start"} to ${filterTo ? fmtAnyDate(filterTo) : "today"}` : `, as of ${new Date().toLocaleDateString()}`}</div>
      ${ps.length === 0 ? `<p style="font-size:14px;color:#64748b">No payments recorded yet.</p>` : `
      <table><thead><tr><th>Date</th><th>From</th><th>For</th><th>Type</th><th>Reference</th><th>Amount</th></tr></thead><tbody>
      ${ps.map(p => `<tr><td>${fmtAnyDate(p.date)}</td><td>${E(p.who)}</td><td>${E(p.what)}</td><td>${E(p.type)}${isNoncashPay(p) ? " (non-cash)" : ""}</td><td>${E(p.checkNumber || p.ref || "—")}</td><td>${money(p.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash)</span><span>${money(inkind)}</span></div>` : ""}`}`; } },
    { id: "peopleledger", cat: "financial", icon: "👥", title: "People payments", desc: "Dues and donations from members and donors, line by line (shop sales excluded).", build: () => {
      const ps = (payments || []).filter((p) => p.src === "dues" || p.src === "donation" || (!p.src && p.who !== "Walk-in" && !(p.what || "").startsWith("Shop sale")));
      const cashReceived = ps.filter((p) => !isNoncashPay(p)).reduce((a, p) => a + num(p.amt), 0);
      const inkind = ps.filter(isNoncashPay).reduce((a, p) => a + num(p.amt), 0);
      return `
      <h1>People payments</h1><div class="sub">Dues and donations · ${ps.length} payment${ps.length === 1 ? "" : "s"}</div>
      ${ps.length === 0 ? `<p style="font-size:14px;color:#64748b">No dues or donations recorded yet.</p>` : `
      <table><thead><tr><th>Date</th><th>From</th><th>For</th><th>Type</th><th>Amount</th></tr></thead><tbody>
      ${ps.map(p => `<tr><td>${fmtAnyDate(p.date)}</td><td>${E(p.who)}</td><td>${E(p.what)}</td><td>${E(p.type)}${isNoncashPay(p) ? " (non-cash)" : ""}</td><td>${money(p.amt)}</td></tr>`).join("")}
      </tbody></table>
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash)</span><span>${money(inkind)}</span></div>` : ""}`}`; } },
    { id: "payments", cat: "financial", icon: "💳", title: "Payments by type", desc: "How money came in: cash, credit card, check, and in-kind value.", build: () => {
      const ps = (payments || []).filter((p) => inDateRange(p.date)); // date range (0.9.102)
      const byType = (t) => ps.filter((p) => p.type === t).reduce((a, p) => a + num(p.amt), 0);
      const cashReceived = ps.filter((p) => !isNoncashPay(p)).reduce((a, p) => a + num(p.amt), 0);
      const inkind = ps.filter(isNoncashPay).reduce((a, p) => a + num(p.amt), 0);
      return `
      <h1>Money in, by payment type</h1><div class="sub">${ps.length} payment${ps.length === 1 ? "" : "s"}${(filterFrom || filterTo) ? `, ${filterFrom ? fmtAnyDate(filterFrom) : "the start"} to ${filterTo ? fmtAnyDate(filterTo) : "today"}` : ""}</div>
      <div class="row"><span class="k">Cash</span><span>${money(byType("Cash"))}</span></div>
      <div class="row"><span class="k">Credit card</span><span>${money(byType("Credit card"))}</span></div>
      <div class="row"><span class="k">Check</span><span>${money(byType("Check"))}</span></div>
      ${(() => { const other = ps.filter((p) => !isNoncashPay(p) && !["Cash", "Credit card", "Check"].includes(p.type)).reduce((a, p) => a + num(p.amt), 0); return other ? `<div class="row"><span class="k">Other payment types</span><span>${money(other)}</span></div>` : ""; })()}
      <div class="row tot"><span>Cash received total</span><span>${money(cashReceived)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind value (non-cash, not deposited)</span><span>${money(inkind)}</span></div>` : ""}`; } },
    { id: "treasurer", cat: "financial", icon: "📋", title: "Treasurer's report (income by category)", desc: "Income for the period grouped by dues, donations, event tickets, shop sales, and grants — for board meetings. Uses the date filters (try the fiscal-year buttons).", build: () => {
      const rows = incomeRows(payments, donations).filter((r) => inDateRange(r.date));
      const cash = rows.filter((r) => !r.noncash);
      const sum = (k) => cash.filter((r) => r.cat === k).reduce((a, r) => a + r.amount, 0);
      const inkind = rows.filter((r) => r.noncash).reduce((a, r) => a + r.amount, 0);
      const cashTotal = cash.reduce((a, r) => a + r.amount, 0);
      const period = (filterFrom || filterTo) ? `${filterFrom ? fmtAnyDate(filterFrom) : "the beginning"} – ${filterTo ? fmtAnyDate(filterTo) : "today"}` : "all time";
      return `
      <h1>Treasurer's report</h1><div class="sub">Income by category, ${period}</div>
      <table><thead><tr><th>Category</th><th>Items</th><th style="text-align:right">Amount</th></tr></thead><tbody>
      ${INCOME_CATS.map(([k, label]) => { const n = cash.filter((r) => r.cat === k).length; return n ? `<tr><td>${label}</td><td>${n}</td><td style="text-align:right">${money(sum(k))}</td></tr>` : ""; }).join("")}
      </tbody></table>
      <div class="row tot"><span>Total cash income</span><span>${money(cashTotal)}</span></div>
      ${inkind > 0 ? `<div class="row"><span class="k">In-kind contributions (donated goods, donor-estimated — not cash)</span><span>${money(inkind)}</span></div>` : ""}
      <p style="font-size:12px;color:#64748b;margin-top:14px">Cash income is money received: dues, Giving-page donations, event tickets, shop sales (including gifts rung up at the register), and grants. Refunds are subtracted. In-kind gifts are listed separately and never counted as cash.</p>`; } },
    { id: "deposits", cat: "financial", icon: "🏦", title: "Bank deposits", desc: "Cash and checks not yet deposited; record a deposit and print the slip.", special: "deposits" },
    { id: "acctexport", cat: "financial", icon: "📤", title: "Accounting export (CSV)", desc: "Every income item for QuickBooks or your bookkeeper.", special: "acctexport" },
    { id: "compare", cat: "financial", icon: "↔️", title: "Compare two periods", desc: "Any two date ranges side by side — this fiscal year vs last, a month vs the same month last year, or your own — for members, renewals, dues and giving.", special: "compare" },
    { id: "yoy", cat: "financial", icon: "📈", title: "Year over year", desc: "Giving, dues, events, members, visitors, and volunteer hours, five years side by side.", special: "yoy" },
    { id: "appeals", cat: "contact", icon: "📣", title: "Giving by appeal", desc: "What each letter, event, or campaign raised.", special: "appeals" },
    { id: "retention", cat: "contact", icon: "🔁", title: "Donor retention (LYBUNT / SYBUNT)", desc: "Donors who gave before but haven\u2019t given this year. LYBUNT (Last Year But Unfortunately Not This year) gave last year; SYBUNT (Some Year But Unfortunately Not This year) gave in an earlier year but not since.", special: "retention" },
    { id: "planned", cat: "contact", icon: "🕯️", title: "Planned giving", desc: "Bequests and other estate gifts people have told you about.", special: "planned" },
    { id: "bgchecks", cat: "contact", icon: "🛡️", title: "Volunteer background checks", desc: "Missing, expiring, and expired checks.", special: "bgchecks" },
  ];
  // Plain names that say what you get, and groups for the list on the left (0.9.102:
  // "too many in one dropdown", "names don't say what I get"). People payments is left out:
  // "Dues and donations" lists the same lines and also takes a date range.
  const REPORT_GROUPS = REPORT_LIST.filter((g) => g[0] !== "Used most").map(([label, items]) => [label, items.filter(([c, id]) => c === category && id).map(([, id]) => id)]);
  const HIDDEN_REPORTS = new Set(["peopleledger"]);
  reports.forEach((r) => { if (REPORT_NAMES[r.id]) r.title = REPORT_NAMES[r.id]; });
  const inCat = reports.filter((r) => (category === "contact" ? r.cat === "contact" : r.cat === "financial") && !HIDDEN_REPORTS.has(r.id));
  const grouped = new Set(REPORT_GROUPS.flatMap(([, ids]) => ids));
  const groups = REPORT_GROUPS.map(([label, ids]) => [label, ids.map((id) => inCat.find((r) => r.id === id)).filter(Boolean)])
    .concat([["More", inCat.filter((r) => !grouped.has(r.id))]]).filter(([, rs]) => rs.length);
  const visible = groups.flatMap(([, rs]) => rs);
  const [reportId, setReportIdRaw] = useRemembered(rkey("report"), want || (visible[0] ? visible[0].id : reports[0].id));
  const current = visible.find((r) => r.id === reportId) || visible[0];
  // Which of the shared filters each report actually reads (0.9.101). Before, the
  // whole Filters bar showed on every report, including ones that ignore it and
  // have their own boxes (Dues paid has its own Year and Level), so it looked
  // duplicated and changing it did nothing. "renews" = the dates are renewal dates.
  const FILTER_USE = {
    mem: ["dates", "level", "status"], due: ["renews", "level", "status"], memroster: ["renews", "level", "status"],
    memactivity: ["dates"], renewalrate: ["dates"], acksneeded: ["dates"], tributes: ["dates"], donors: ["dates"],
    giving: ["dates"], dues: ["dates"], donsdues: ["dates"], sales: ["dates"], salestax: ["dates"], treasurer: ["dates"],
    acctexport: ["dates"], appeals: ["dates"], contactroster: ["list"], nonmembers: ["list"], lapsed: ["dates", "level"], listmailing: ["list"],
    ledger: ["dates"], payments: ["dates"], drawer: ["dates"],
  };
  const usesOf = (r) => (r && FILTER_USE[r.id]) || [];
  const uses = usesOf(current);
  const usesDates = uses.includes("dates") || uses.includes("renews");
  // Switching reports keeps a date range only when it means the same thing in the
  // next report, and drops filters the next report can't show (so nothing hidden
  // is still narrowing it).
  const setReportId = (id) => {
    const next = visible.find((r) => r.id === id); const nu = usesOf(next);
    const dateKind = (u) => (u.includes("renews") ? "renews" : u.includes("dates") ? "dates" : null);
    if (dateKind(nu) !== dateKind(uses)) { setFilterFrom(""); setFilterTo(""); }
    if (!nu.includes("level")) setFilterLevel("All");
    if (!nu.includes("status")) setFilterStatus("All");
    if (!nu.includes("list")) setListFilter("All lists");
    setPreviewSort(null);
    setReportIdRaw(id);
  };
  // the list of reports is on the Reports page; it says which one is wanted
  React.useEffect(() => { if (want && want !== reportId && visible.some((r) => r.id === want)) setReportId(want); }, [want]);
  // The printable reports' preview: click a column heading to sort by it (again to reverse);
  // Print opens in the same order. null = the usual order (A–Z by name).
  const [previewSort, setPreviewSort] = useRemembered(rkey("previewSort"), null);
  const previewHTML = (() => {
    if (!current || current.special) return null;
    const raw = current.build(); const sort = previewSort || defaultSort(raw);
    return { raw, sort, sorted: sortReportHTML(raw, sort) };
  })();
  const onPreviewClick = (e) => {
    const th = e.target && e.target.closest ? e.target.closest("th[data-sortcol]") : null;
    if (!th) { // a row naming a contact: open them (0.9.104)
      const tr = e.target && e.target.closest ? e.target.closest("tr[data-open]") : null;
      const m = tr ? /^contact:(.+)$/.exec(tr.getAttribute("data-open") || "") : null;
      if (m && OPEN_RECORD) OPEN_RECORD({ kind: "contact", id: m[1] });
      return;
    }
    if (!previewHTML) return;
    const col = th.getAttribute("data-sortcol"); const cur = previewHTML.sort;
    const same = cur && String(cur.col).toLowerCase() === col.toLowerCase();
    setPreviewSort({ ...sortForColumn(previewHTML.raw, col), dir: same && cur.dir !== "desc" ? "desc" : "asc" });
  };
  const selStyle = { border: `1px solid ${T.border}`, borderRadius: 6, background: T.surfaceAlt, padding: "7px 10px", fontSize: 14, color: T.text, outline: "none" };
  const fLabel = (text) => <div style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>{text}</div>;
  const body = (
    <>
      {tabs}

      <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div style={{ flex: "1 1 520px", minWidth: 0 }}>
      {current && <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 4 }}>
        <h2 style={{ fontFamily: T.fontDisplay, fontSize: 21, fontWeight: 800, margin: 0, flex: "1 1 auto" }}>{current.title}</h2>
        {!current.special && <button onClick={() => previewHTML && printHTML(current.title, previewHTML.raw, undefined, undefined, { sort: previewHTML.sort })} style={btn(T)}>Print</button>}
      </div>}
      {current && <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.5, margin: "0 0 14px", maxWidth: 720 }}>{current.desc}</p>}

      {/* 2. only the filters this report uses */}
      {(uses.length > 0 || (current && current.id === "memroster")) && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: 8, padding: "10px 14px", marginBottom: 14 }}>
          {usesDates && <>
            <div>{fLabel(uses.includes("renews") ? "Renews from" : "From")}<input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} style={selStyle} /></div>
            <div>{fLabel("To")}<input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} style={selStyle} /></div>
            {!uses.includes("renews") && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[0, -1].map((off) => { const fy = fiscalYearRange(off); const on = filterFrom === fy.from && filterTo === fy.to; return (
                <button key={off} onClick={() => { setFilterFrom(fy.from); setFilterTo(fy.to); }} title={`${fmtAnyDate(fy.from)} – ${fmtAnyDate(fy.to)}`} style={btn(T, on ? "primary" : "secondary", "sm")}>{off === 0 ? "This" : "Last"} {fiscalStartMonth() === 1 ? "year" : "fiscal year"} ({fy.label})</button>
              ); })}
            </div>}
          </>}
          {uses.includes("level") && <div>{fLabel("Level")}<select value={filterLevel} onChange={(e) => setFilterLevel(e.target.value)} style={selStyle}>
            <option>All</option>
            {LV.map((l) => <option key={l.name}>{l.name}</option>)}
          </select></div>}
          {uses.includes("status") && <div>{fLabel("Status")}<select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={selStyle}>
            {["All", "active", "due", "lapsed", "lifetime"].map((st) => <option key={st}>{st}</option>)}
          </select></div>}
          {uses.includes("list") && <div>{fLabel("List")}<select value={listFilter} onChange={(e) => setListFilter(e.target.value)} style={selStyle}>
            <option>All lists</option>
            {allLists.map((l) => <option key={l}>{l}</option>)}
          </select></div>}
          {current && current.id === "memroster" && <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 14, color: T.text, cursor: "pointer", paddingBottom: 8 }}><input type="checkbox" checked={rosterNeedsAddress} onChange={(e) => setRosterNeedsAddress(e.target.checked)} />Only members with an address</label>}
          {(filtersActive || listFilter !== "All lists") && <button onClick={() => { clearFilters(); setListFilter("All lists"); }} style={{ ...linkBtn(T), paddingBottom: 9 }}>Clear filters</button>}
        </div>
      )}

      {current && current.special === "duespaid" && <DuesPaidReport T={T} contacts={contacts} payments={payments} levels={levels} orgName={(orgInfo || {}).name} />}
      {current && current.special === "badaddress" && <BadAddressReport T={T} contacts={contacts} saveContact={saveContact} />}
      {current && current.special === "unreachable" && <UnreachableByMailReport T={T} contacts={contacts} startBatchEmail={startBatchEmail} />}
      {current && current.special === "welcome" && <WelcomeCalls T={T} contacts={contacts} donations={donations} saveContact={saveContact} />}
      {current && current.special === "termrebuild" && <TermRebuild T={T} contacts={contacts} payments={payments} levels={levels} saveContact={saveContact} />}
      {current && current.special === "statusreview" && <StatusReviewReport T={T} contacts={contacts} saveContact={saveContact} levels={levels} />}
      {current && current.special === "givingtiers" && <GivingTiersReport T={T} contacts={contacts} donations={donations} givingTiers={givingTiers} />}
      {current && current.special === "deposits" && <BankDeposits T={T} payments={payments} donations={donations} />}
      {current && current.special === "acctexport" && <AccountingExport T={T} payments={payments} donations={donations} inDateRange={inDateRange} filterFrom={filterFrom} filterTo={filterTo} />}
      {current && current.special === "yoy" && <YearOverYearReport T={T} contacts={contacts} donations={donations} payments={payments} />}
      {current && current.special === "compare" && <ComparePeriodsReport T={T} contacts={contacts} donations={donations} payments={payments} />}
      {current && current.special === "appeals" && <AppealsReport T={T} donations={donations} inDateRange={inDateRange} />}
      {current && current.special === "retention" && <RetentionReport T={T} contacts={contacts} donations={donations} />}
      {current && current.special === "planned" && <PlannedGivingReport T={T} contacts={contacts} />}
      {current && current.special === "bgchecks" && <BackgroundChecksReport T={T} contacts={contacts} />}
      {current && !current.special && <Panel T={T}>
        <div style={{ background: "#fff", color: "#1e293b", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "22px 26px", overflow: "auto" }}>
          <div dangerouslySetInnerHTML={{ __html: `<style>
            h1{font-size:20px;margin:0 0 2px;font-weight:800;}
            .sub{color:#64748b;font-size:13px;margin-bottom:14px;}
            table{width:100%;border-collapse:collapse;font-size:13px;margin:8px 0;}
            th{text-align:left;color:#64748b;font-size:11px;text-transform:uppercase;letter-spacing:.4px;border-bottom:1px solid #e2e8f0;padding:6px 8px;}
            td{padding:6px 8px;border-bottom:1px solid #f1f5f9;}
            .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #f1f5f9;font-size:13px;}
            .row .k{color:#64748b;} .tot{font-weight:800;border-bottom:none;border-top:2px solid #e2e8f0;margin-top:4px;}
          </style>${safeHTML(markRecordLinks(markSortHeaders(previewHTML.sorted, previewHTML.sort)))}` }} onClick={onPreviewClick} />
        </div>
        <p style={{ fontSize: 14, color: T.textMuted, margin: "8px 0 0" }}>Click a column heading to sort by it; click again to reverse. Print keeps the order shown. Click a person to open them; Back on their page brings you here again.</p>
      </Panel>}
      </div>
      </div>
    </>
  );
  // Inside Reports (the usual way in) the outer page already has the title and
  // description; the standalone Records & Reports page still draws its own.
  if (embedded) return body;
  return (
    <Page T={T} title="Reports" help={HELP.recordsreports}>
      {body}
    </Page>
  );
}
// ── Bank deposits: group undeposited cash and checks into a deposit, print the slip ──
function BankDeposits({ T, payments, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const deposits = ctx.deposits || [];
  const deposited = new Set(deposits.flatMap((d) => (d.items || []).map((i) => i.kind + ":" + i.id)));
  const pending = incomeRows(payments, donations).filter((r) => !r.noncash && isCashOrCheck(r.method) && r.amount !== 0 && !deposited.has(r.kind + ":" + r.id)).sort((a, b) => compareNames(a.who, b.who) || (a.date || "").localeCompare(b.date || ""));
  // Everything is ticked unless you untick it; new items arrive ticked.
  const [excluded, setExcluded] = useState(() => new Set());
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState("");
  const chosen = pending.filter((r) => !excluded.has(r.kind + ":" + r.id));
  const cash = chosen.filter((r) => /^cash/i.test(r.method)).reduce((a, r) => a + r.amount, 0);
  const checks = chosen.filter((r) => /^check/i.test(r.method));
  const checkTotal = checks.reduce((a, r) => a + r.amount, 0);
  const toggle = (k) => setExcluded((prev) => { const n = new Set(prev); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const printSlip = (dep) => {
    const e = escHtml;
    const ck = (dep.items || []).filter((i) => /^check/i.test(i.method));
    printHTML(`Deposit ${fmtAnyDate(dep.date)}`, `
      <h1>Bank deposit</h1><div class="sub">${e(ORG_NAME || "")} · ${fmtAnyDate(dep.date)}${dep.note ? " · " + e(dep.note) : ""}</div>
      <table><thead><tr><th>Check #</th><th>From</th><th>For</th><th style="text-align:right">Amount</th></tr></thead><tbody>
      ${ck.map((i) => `<tr><td>${e(i.ref || "—")}</td><td>${e(i.who)}</td><td>${e(i.desc)}</td><td style="text-align:right">${money(i.amount)}</td></tr>`).join("") || `<tr><td colspan="4" style="color:#64748b">No checks</td></tr>`}
      </tbody></table>
      <div class="row"><span class="k">Checks (${ck.length})</span><span>${money(dep.checks)}</span></div>
      <div class="row"><span class="k">Cash</span><span>${money(dep.cash)}</span></div>
      <div class="row tot"><span>Total deposit</span><span>${money(dep.total)}</span></div>
      <h2 style="font-size:14px;margin:18px 0 6px">Cash items</h2>
      <table><tbody>${(dep.items || []).filter((i) => /^cash/i.test(i.method)).map((i) => `<tr><td>${fmtAnyDate(i.date)}</td><td>${e(i.who)}</td><td>${e(i.desc)}</td><td style="text-align:right">${money(i.amount)}</td></tr>`).join("")}</tbody></table>`);
  };
  const record = async () => {
    if (!chosen.length) return;
    if (!await appConfirm(`Record a deposit on ${fmtAnyDate(date)}?\n\n${checks.length} check(s): ${money(checkTotal)}\nCash: ${money(cash)}\nTotal: ${money(cash + checkTotal)}\n\nThese items will be marked as deposited.`)) return;
    const dep = { id: "dep" + Date.now(), date, note: note.trim(), createdAt: new Date().toISOString(), cash, checks: checkTotal, total: cash + checkTotal,
      items: chosen.map((r) => ({ kind: r.kind, id: r.id, date: r.date, who: r.who, desc: r.desc, method: r.method, ref: r.ref, amount: r.amount })) };
    ctx.setDeposits((prev) => [dep, ...(prev || [])]);
    ctx.addActivity && ctx.addActivity({ kind: "deposit", who: "", desc: `Recorded bank deposit ${money(dep.total)} on ${dep.date} (${dep.items.length} items)` });
    setNote("");
    printSlip(dep);
  };
  const undo = async (dep) => {
    if (!await appConfirm(`Undo the ${money(dep.total)} deposit from ${fmtAnyDate(dep.date)}? Its ${dep.items.length} items go back to “not yet deposited.” No payments or gifts are changed.`)) return;
    ctx.setDeposits((prev) => prev.filter((d) => d.id !== dep.id));
  };
  return (
    <>
      <Panel T={T} title="Not yet deposited" head={<Badge T={T} tone={pending.length ? T.orange : T.green}>{pending.length} item{pending.length === 1 ? "" : "s"}</Badge>}>
        <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>Cash and checks received (dues, gifts, event tickets, shop sales, grants) that aren’t in a recorded deposit yet. Tick what’s going to the bank, then record it — the slip prints and those items drop off this list. Card and online payments go straight to the bank, so they aren’t listed.</p>
        {pending.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>Everything received in cash or check has been deposited.</p> : (
          <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
            <thead><tr>{["", "Date", "From", "For", "Method", "Check #", "Amount"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{pending.map((r) => { const k = r.kind + ":" + r.id; return (
              <tr key={k} style={{ borderBottom: `1px solid ${T.border}` }}>
                <Td T={T}><input type="checkbox" checked={!excluded.has(k)} onChange={() => toggle(k)} style={{ width: 15, height: 15, accentColor: T.accent }} /></Td>
                <Td T={T}>{fmtAnyDate(r.date)}</Td><Td T={T} name>{listName(r.who)}</Td><Td T={T}>{r.desc}</Td><Td T={T}>{r.method}</Td><Td T={T}>{/^check/i.test(r.method) ? (r.ref || <span style={{ color: T.orange }}>missing</span>) : ""}</Td>
                <Td T={T}>{money(r.amount)}</Td>
              </tr>); })}</tbody>
          </SortTable>
        )}
        {pending.length > 0 && (
          <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap", marginTop: 14 }}>
            <div style={{ flex: "0 0 170px" }}><Field T={T} label="Deposit date" value={date} onChange={setDate} type="date" /></div>
            <div style={{ flex: "1 1 200px" }}><Field T={T} label="Note (optional)" value={note} onChange={setNote} placeholder="e.g. First Bank, slip #" /></div>
            <div style={{ fontSize: 14, color: T.textMuted, paddingBottom: 9 }}>{checks.length} check{checks.length === 1 ? "" : "s"} {money(checkTotal)} · cash {money(cash)} · <strong style={{ color: T.text }}>{money(cash + checkTotal)}</strong></div>
            <button onClick={record} disabled={!chosen.length} style={btn(T)}>Record deposit & print slip</button>
          </div>
        )}
      </Panel>
      <Panel T={T} title="Deposit history">
        {deposits.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No deposits recorded yet.</p> : deposits.map((d) => (
          <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
            <div><div style={{ fontSize: 14.5, fontWeight: 700 }}>{fmtAnyDate(d.date)} · {money(d.total)}</div><div style={{ fontSize: 14, color: T.textMuted }}>{(d.items || []).length} items · checks {money(d.checks)} · cash {money(d.cash)}{d.note ? " · " + d.note : ""}</div></div>
            <div style={{ display: "flex", gap: 10 }}><button onClick={() => printSlip(d)} style={linkBtn(T)}>Print slip</button><button onClick={() => undo(d)} style={{ ...linkBtn(T), color: T.red }}>Undo</button></div>
          </div>
        ))}
      </Panel>
    </>
  );
}
// ── Accounting export: one CSV row per income item, for QuickBooks or a bookkeeper ──
function AccountingExport({ T, payments, donations, inDateRange, filterFrom, filterTo }) {
  const [withInkind, setWithInkind] = useState(false);
  const rows = incomeRows(payments, donations).filter((r) => inDateRange(r.date) && (withInkind || !r.noncash));
  const catLabel = Object.fromEntries(INCOME_CATS);
  const total = rows.filter((r) => !r.noncash).reduce((a, r) => a + r.amount, 0);
  const oi = (React.useContext(HestiaCtx) || {}).orgInfo; // fund account codes (Giving → Funds)
  const download = () => {
    const head = ["Date", "Income category", "Fund", "Account code", "Received from", "Payment method", "Check/ref", "Memo", "Amount", "Non-cash"];
    const lines = [head.join(",")].concat(rows.map((r) => [r.date, catLabel[r.cat] || r.cat, r.fund, r.fund ? fundCode(r.fund, oi) : "", r.who, r.method, r.ref, r.desc, (r.amount || 0).toFixed(2), r.noncash ? "yes" : ""].map(csvCell).join(",")));
    downloadText(`hestia-income-${filterFrom || "start"}-to-${filterTo || todayISO()}.csv`, lines.join("\r\n"), "text/csv");
  };
  return (
    <Panel T={T} title={null}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.55 }}>Every income item in the date range above as a spreadsheet: date, category, fund, who, method, check number, and amount. Open it in Excel, hand it to your bookkeeper, or import it into QuickBooks (map “Income category” to your income accounts). Uses the same rules as the Treasurer’s report, so the totals match.</p>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, marginBottom: 12, cursor: "pointer" }}><input type="checkbox" checked={withInkind} onChange={(e) => setWithInkind(e.target.checked)} style={{ width: 15, height: 15, accentColor: T.accent }} />Include in-kind (donated goods) rows, marked non-cash</label>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={download} disabled={!rows.length} style={btn(T)}>Download CSV ({rows.length} rows)</button>
        <span style={{ fontSize: 14, color: T.textMuted }}>Cash total {money(total)}</span>
      </div>
    </Panel>
  );
}
// ── Giving by appeal ──
function AppealsReport({ T, donations, inDateRange }) {
  const ctx = React.useContext(HestiaCtx);
  const appeals = ctx.appeals || [];
  const gifts = (donations || []).filter((d) => !isInkind(d) && inDateRange(d.date));
  const rows = [...appeals.slice().sort((a, b) => byText(a.name, b.name)).map((a) => ({ a, g: gifts.filter((d) => d.appealId === a.id) })), { a: { id: "", name: "(no appeal recorded)" }, g: gifts.filter((d) => !d.appealId || !appeals.some((a) => a.id === d.appealId)) }];
  const print = () => printHTML("Giving by appeal", `<h1>Giving by appeal</h1><div class="sub">Cash gifts${gifts.length ? "" : " — none in this period"}</div>
    <table><thead><tr><th>Appeal</th><th>Sent</th><th>Gifts</th><th>Donors</th><th style="text-align:right">Raised</th><th style="text-align:right">Cost</th><th style="text-align:right">Net</th></tr></thead><tbody>
    ${rows.map(({ a, g }) => { const raised = g.reduce((s, d) => s + (Number(d.amount) || 0), 0); const cost = Number(a.cost) || 0; return `<tr><td>${escHtml(a.name)}</td><td>${a.date ? fmtAnyDate(a.date) : ""}</td><td>${g.length}</td><td>${new Set(g.map((d) => d.contactId || d.contact)).size}</td><td style="text-align:right">${money(raised)}</td><td style="text-align:right">${cost ? money(cost) : ""}</td><td style="text-align:right">${cost ? money(raised - cost) : ""}</td></tr>`; }).join("")}
    </tbody></table>`);
  return (
    <Panel T={T} title={null} head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px", lineHeight: 1.5 }}>How much each letter, event, or campaign brought in. Add appeals on the Giving page, then pick one when you record a gift. Date filters apply.</p>
      <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr>{["Appeal", "Sent", "Gifts", "Donors", "Raised", "Cost", "Net"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
        <tbody>{rows.map(({ a, g }) => { const raised = g.reduce((s, d) => s + (Number(d.amount) || 0), 0); const cost = Number(a.cost) || 0; return (
          <tr key={a.id || "none"} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{a.name}</Td><Td T={T}>{a.date ? fmtAnyDate(a.date) : ""}</Td><Td T={T}>{g.length}</Td><Td T={T}>{new Set(g.map((d) => d.contactId || d.contact)).size}</Td><Td T={T}>{money(raised)}</Td><Td T={T}>{cost ? money(cost) : ""}</Td><Td T={T}>{cost ? money(raised - cost) : ""}</Td></tr>); })}</tbody>
      </SortTable>
    </Panel>
  );
}
// ── Donor retention: LYBUNT / SYBUNT ──
function RetentionReport({ T, contacts, donations }) {
  const ctx = React.useContext(HestiaCtx);
  const thisFY = fiscalYearRange(0).year;
  const [year, setYear] = useState(thisFY);
  const [listLabel, setListLabel] = useState(""); // was "listName", which hid the listName() name formatter and crashed the tables
  const keyOf = (d) => d.contactId || ("name:" + (d.contact || ""));
  const byDonor = new Map();
  (donations || []).filter((d) => !d.anonymous && d.contact !== "Anonymous").forEach((d) => {
    const fy = fiscalYearOf(toISODate(d.date) || d.date); if (fy === null) return;
    const k = keyOf(d); if (!byDonor.has(k)) byDonor.set(k, { key: k, name: d.contact, contactId: d.contactId || "", years: new Set(), total: 0, last: null });
    const r = byDonor.get(k); r.years.add(fy); r.total += Number(d.amount) || 0;
    const iso = toISODate(d.date) || ""; if (!r.last || iso > r.last.date) r.last = { date: iso, amount: Number(d.amount) || 0 };
  });
  const all = [...byDonor.values()];
  const living = (r) => { const c = r.contactId ? (contacts || []).find((x) => x.id === r.contactId) : null; return !(c && c.deceased); }; // never ask the deceased to give again
  const lybunt = all.filter((r) => r.years.has(year - 1) && !r.years.has(year) && living(r)).sort((a, b) => compareNames(a.name, b.name));
  const sybunt = all.filter((r) => !r.years.has(year) && !r.years.has(year - 1) && [...r.years].some((y) => y < year - 1) && living(r)).sort((a, b) => compareNames(a.name, b.name));
  const lastYearDonors = all.filter((r) => r.years.has(year - 1)).length;
  // the Fundraising Effectiveness Project split: new donors (first gift last year), repeat donors
  // (gave last year and before), and donors recaptured this year after a gap
  const firstYear = (r) => Math.min(...r.years);
  const newLY = all.filter((r) => r.years.has(year - 1) && firstYear(r) === year - 1);
  const repeatLY = all.filter((r) => r.years.has(year - 1) && firstYear(r) < year - 1);
  const keptNew = newLY.filter((r) => r.years.has(year)).length, keptRepeat = repeatLY.filter((r) => r.years.has(year)).length;
  const recaptured = all.filter((r) => r.years.has(year) && !r.years.has(year - 1) && firstYear(r) < year - 1).length;
  const brandNew = all.filter((r) => firstYear(r) === year).length;
  const pctOf = (a, b) => b ? Math.round((a / b) * 100) + "%" : "\u2014";
  const retained = all.filter((r) => r.years.has(year - 1) && r.years.has(year)).length;
  const label = (y) => fiscalStartMonth() === 1 ? String(y) : `FY ${y}–${String(y + 1).slice(2)}`;
  const contactFor = (r) => r.contactId ? (contacts || []).find((c) => c.id === r.contactId) : (contacts || []).find((c) => fullName(c) === r.name);
  const addToList = async (rows, kind) => {
    const name = (listLabel || `${kind} ${label(year)}`).trim();
    const ids = rows.map(contactFor).filter(Boolean).map((c) => c.id);
    if (!ids.length) { appAlert("None of these donors are linked to a contact record."); return; }
    if (!await appConfirm(`Add ${ids.length} contact(s) to the list “${name}”?\n\nUse it in Mail & print to send a renewal appeal. Nothing else about them changes.`)) return;
    ctx.setContacts((prev) => prev.map((c) => ids.includes(c.id) && !(c.tags || []).includes(name) ? { ...c, tags: [...(c.tags || []), name] } : c));
    if (ctx.setContactTags) ctx.setContactTags((prev) => (prev || []).includes(name) ? prev : [...(prev || []), name]);
    appAlert(`Added ${ids.length} contact(s) to “${name}”.`);
  };
  const table = (rows) => rows.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>None.</p> : (
    <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
      <thead><tr>{["Donor", "Last gift", "Amount", "Lifetime", "Years given"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
      <tbody>{rows.map((r) => (<tr key={r.key} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{listName(r.name)}</Td><Td T={T}>{r.last ? fmtAnyDate(r.last.date) : ""}</Td><Td T={T}>{r.last ? money(r.last.amount) : ""}</Td><Td T={T}>{money(r.total)}</Td><Td T={T}>{[...r.years].sort().map(label).join(", ")}</Td></tr>))}</tbody>
    </SortTable>);
  const years = Array.from(new Set([thisFY, ...all.flatMap((r) => [...r.years])])).sort((a, b) => b - a);
  return (
    <>
      <Panel T={T} title={null}>
        <div style={{ display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div style={{ flex: "0 0 200px" }}><Select T={T} label="Year" value={String(year)} onChange={(v) => setYear(Number(v))} options={years.map((y) => ({ value: String(y), label: label(y) }))} /></div>
          <div style={{ flex: "0 0 240px" }}><Field T={T} label="List name for “Add to list”" value={listLabel} onChange={setListLabel} placeholder={`e.g. LYBUNT ${label(year)}`} /></div>
          <div style={{ fontSize: 14, color: T.textMuted, paddingBottom: 9 }}>Retention: <strong style={{ color: T.text }}>{lastYearDonors ? Math.round((retained / lastYearDonors) * 100) : 0}%</strong> ({retained} of {lastYearDonors} donors from {label(year - 1)} gave again in {label(year)})</div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }} data-testid="retention-split">
          {[["New donors kept", `${pctOf(keptNew, newLY.length)}`, `${keptNew} of ${newLY.length} who first gave in ${label(year - 1)}`],
            ["Repeat donors kept", `${pctOf(keptRepeat, repeatLY.length)}`, `${keptRepeat} of ${repeatLY.length} who also gave before ${label(year - 1)}`],
            ["Recaptured", String(recaptured), `gave in ${label(year)} after skipping ${label(year - 1)}`],
            ["First-time donors", String(brandNew), `first gift in ${label(year)}`]].map(([k, v, sub]) => (
            <div key={k} style={{ flex: "1 1 170px", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 12px", background: T.surfaceAlt }}>
              <div style={{ fontSize: 14, color: T.textMuted, fontWeight: 600 }}>{k}</div>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, color: T.text }}>{v}</div>
              <div style={{ fontSize: 14, color: T.textMuted }}>{sub}</div>
            </div>))}
        </div>
        <p style={{ ...tiny(T), marginTop: 8 }}>Nationally, first-time donors are far less likely to give again than repeat donors (Fundraising Effectiveness Project) {"\u2014"} which is why first gifts get a welcome and a call (see the Dashboard).</p>
      </Panel>
      <Panel T={T} title={`LYBUNT (Last Year But Unfortunately Not This year) — gave in ${label(year - 1)}, not yet in ${label(year)} (${lybunt.length})`} head={lybunt.length ? <button onClick={() => addToList(lybunt, "LYBUNT")} style={btn(T, "secondary", "sm")}>Add to list</button> : null}>{table(lybunt)}</Panel>
      <Panel T={T} title={`SYBUNT (Some Year But Unfortunately Not This year) — gave before ${label(year - 1)}, not since (${sybunt.length})`} head={sybunt.length ? <button onClick={() => addToList(sybunt, "SYBUNT")} style={btn(T, "secondary", "sm")}>Add to list</button> : null}>{table(sybunt)}</Panel>
    </>
  );
}
// ── Year over year ──
function YearOverYearReport({ T, contacts, donations, payments }) {
  const ctx = React.useContext(HestiaCtx);
  const now = fiscalYearRange(0).year;
  const years = [now - 4, now - 3, now - 2, now - 1, now];
  const label = (y) => fiscalStartMonth() === 1 ? String(y) : `FY${String(y).slice(2)}–${String(y + 1).slice(2)}`;
  const rows = incomeRows(payments, donations);
  const fyRows = (y) => rows.filter((r) => fiscalYearOf(r.date) === y);
  const metrics = [
    ["Cash gifts", (y) => money(fyRows(y).filter((r) => r.cat === "donation" && !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Number of gifts", (y) => fyRows(y).filter((r) => r.cat === "donation" && !r.noncash).length],
    ["Unique donors", (y) => new Set((donations || []).filter((d) => fiscalYearOf(toISODate(d.date)) === y && !d.anonymous).map((d) => d.contactId || d.contact)).size],
    ["In-kind (donor-estimated)", (y) => money(fyRows(y).filter((r) => r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Dues collected", (y) => money(fyRows(y).filter((r) => r.cat === "dues" && !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["Event tickets", (y) => money(fyRows(y).filter((r) => r.cat === "event").reduce((a, r) => a + r.amount, 0))],
    ["Shop sales", (y) => money(fyRows(y).filter((r) => r.cat === "sale").reduce((a, r) => a + r.amount, 0))],
    ["Total cash income", (y) => money(fyRows(y).filter((r) => !r.noncash).reduce((a, r) => a + r.amount, 0))],
    ["New members (joined)", (y) => (contacts || []).filter((c) => c.level && fiscalYearOf(c.joined) === y).length],
    ["Museum visitors", (y) => (ctx.visitorLog || []).filter((v) => fiscalYearOf(v.date) === y).reduce((a, v) => a + visitorTotal(v), 0)],
    ["Volunteer hours", (y) => (ctx.volHours || []).filter((h) => fiscalYearOf(h.date) === y).reduce((a, h) => a + (Number(h.hours) || 0), 0).toFixed(1)],
  ];
  // chart (0.9.116, build list 43): cash income by kind for each year
  const sumCat = (y, cat) => fyRows(y).filter((r) => r.cat === cat && !r.noncash).reduce((a, r) => a + r.amount, 0);
  // grants and other income too, when there is any: the bars used to come up short of "Total cash income" below
  const rest = (y) => sumCat(y, "grant") + sumCat(y, "other"); const hasRest = years.some((y) => rest(y) !== 0);
  const yoyChart = barChart({ title: "Cash income by year", sub: "The current year is still in progress", isMoney: true, height: 190,
    series: [{ name: "Dues" }, { name: "Cash gifts" }, { name: "Events and shop" }, ...(hasRest ? [{ name: "Grants and other" }] : [])],
    data: years.map((y) => ({ label: label(y), values: [sumCat(y, "dues"), sumCat(y, "donation"), sumCat(y, "event") + sumCat(y, "sale"), ...(hasRest ? [rest(y)] : [])] })) });
  const print = () => printHTML("Year over year", `<h1>Year over year</h1><div class="sub">${fiscalStartMonth() === 1 ? "Calendar years" : "Fiscal years"}</div>${yoyChart}
    <table><thead><tr><th></th>${years.map((y) => `<th style="text-align:right">${label(y)}</th>`).join("")}</tr></thead><tbody>
    ${metrics.map(([n, f]) => `<tr><td>${n}</td>${years.map((y) => `<td style="text-align:right">${f(y)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
  return (
    <Panel T={T} title={null} head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>The last five {fiscalStartMonth() === 1 ? "calendar" : "fiscal"} years side by side. The current year is still in progress.</p>
      <div style={{ background: "#fff", borderRadius: T.radiusMd, padding: "6px 12px", marginBottom: 12, overflowX: "auto" }} dangerouslySetInnerHTML={{ __html: safeHTML(yoyChart) }} />
      <div style={{ overflowX: "auto" }}><SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr><Th T={T}></Th>{years.map((y) => <Th key={y} T={T}>{label(y)}{y === now ? " (so far)" : ""}</Th>)}</tr></thead>
        <tbody>{metrics.map(([n, f]) => (<tr key={n} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{n}</Td>{years.map((y) => <Td key={y} T={T}>{f(y)}</Td>)}</tr>))}</tbody>
      </SortTable></div>
    </Panel>
  );
}
// ── Compare two periods (0.9.116, build list 43) ──
// Pick two date ranges (presets for fiscal year, calendar year, a month vs the same month a
// year earlier) and see members, dues, giving and renewals side by side, as bars and a table.
// "Members at the end" counts membership-history terms covering that day, so it needs the
// history: run Rebuild membership history first for members imported without it.
function ComparePeriodsReport({ T, contacts, donations, payments }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const iso = (d) => todayISO(d);
  const monthRange = (offY) => { const n = new Date(); const a = new Date(n.getFullYear() + offY, n.getMonth(), 1); const b = new Date(n.getFullYear() + offY, n.getMonth() + 1, 0); return { from: iso(a), to: iso(b) }; };
  const calRange = (offY) => { const y = new Date().getFullYear() + offY; return { from: `${y}-01-01`, to: `${y}-12-31` }; };
  const PRESETS = [
    ["fy", fiscalStartMonth() === 1 ? "This year vs last year" : "This fiscal year vs last", () => [fiscalYearRange(-1), fiscalYearRange(0)]],
    ["cal", "This calendar year vs last", () => [calRange(-1), calRange(0)]],
    ["month", "This month vs the same month last year", () => [monthRange(-1), monthRange(0)]],
  ];
  const [preset, setPreset] = useState("fy");
  const init = PRESETS[0][2]();
  const [a, setA] = useState({ from: init[0].from, to: init[0].to });
  const [b, setB] = useState({ from: init[1].from, to: init[1].to });
  const choose = (k) => { setPreset(k); const pr = PRESETS.find((x) => x[0] === k); if (pr) { const [x, y] = pr[2](); setA({ from: x.from, to: x.to }); setB({ from: y.from, to: y.to }); } };
  const inR = (d, r) => { const v = toISODate(d) || ""; return !!v && (!r.from || v >= r.from) && (!r.to || v <= r.to); };
  const cs = contacts || []; const ds = donations || []; const ps = payments || [];
  const hasTerms = cs.some((c) => (c.terms || []).length);
  const membersOn = (day) => cs.filter((c) => !c.deceased && (c.terms || []).some((t) => (t.start || "") <= day && (!t.end || t.end >= day))).length;
  const measure = (r) => {
    const act = membershipActivity(cs, r.from, r.to, { orgInfo: ctx.orgInfo });
    const gifts = ds.filter((d) => !isInkind(d) && inR(d.date, r));
    const dues = ps.filter((p) => isCashDues(p) && inR(p.date, r));
    const end = r.to && r.to < todayISO() ? r.to : todayISO();
    return {
      members: hasTerms ? membersOn(end) : null, newm: hasTerms ? act.new.length : cs.filter((c) => c.level && inR(c.joined, r)).length, // without history: by join date, as Year over year counts
      renew: act.renewal.length + act.upgrade.length + act.downgrade.length, rejoin: act.rejoin.length, lapsed: act.lapsed.length,
      dues: dues.reduce((x, p) => x + num(p.amt), 0), duesN: dues.length,
      gifts: gifts.reduce((x, d) => x + num(d.amount), 0), giftsN: gifts.length,
      donors: new Set(gifts.filter((d) => !isAnon(d)).map(donorKey)).size + (gifts.some(isAnon) ? 1 : 0),
    };
  };
  const ma = measure(a), mb = measure(b);
  const nm = (r) => `${fmtDate(r.from) || "start"} \u2013 ${fmtDate(r.to) || "today"}`;
  const aName = nm(a), bName = nm(b);
  const ROWS = [
    ["Members at the end", "members", false], ["New members", "newm", false], ["Renewals", "renew", false], ["Rejoined", "rejoin", false], ["Lapsed (grace period over)", "lapsed", false],
    ["Dues collected", "dues", true], ["Dues payments", "duesN", false], ["Cash gifts", "gifts", true], ["Number of gifts", "giftsN", false], ["Donors", "donors", false],
  ].filter(([, k]) => !(k === "members" && !hasTerms));
  const show = (v, isMoney) => v == null ? "\u2014" : isMoney ? money(v) : String(v);
  const change = (x, y) => !x ? (y ? "new" : "") : `${y >= x ? "+" : ""}${Math.round(((y - x) / x) * 100)}%`;
  const chart = compareChart({ aName: "Earlier: " + aName, bName: "Later: " + bName, aShort: "earlier", bShort: "later", rows: ROWS.map(([label, k, isMoney]) => ({ label, a: ma[k] || 0, b: mb[k] || 0, isMoney })) });
  const tableHTML = `<table><thead><tr><th></th><th style="text-align:right">${escHtml(aName)}</th><th style="text-align:right">${escHtml(bName)}</th><th style="text-align:right">Change</th></tr></thead><tbody>
    ${ROWS.map(([label, k, isMoney]) => `<tr><td>${escHtml(label)}</td><td style="text-align:right">${show(ma[k], isMoney)}</td><td style="text-align:right">${show(mb[k], isMoney)}</td><td style="text-align:right">${change(ma[k] || 0, mb[k] || 0)}</td></tr>`).join("")}</tbody></table>`;
  const print = () => printHTML("Compare two periods", `<h1>Compare two periods</h1><div class="sub">${escHtml(aName)} vs ${escHtml(bName)}</div>${chart}${tableHTML}
    <p style="font-size:12px;color:#64748b;margin-top:10px">Members at the end counts membership-history terms covering the last day of each period (or today). Dues and gifts are cash and checks; donated items are left out.</p>`);
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, color: T.text, padding: "6px 8px", fontSize: 14 };
  const rangeBox = (label, r, set) => (
    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: T.textMuted, width: 62 }}>{label}</span>
      <input type="date" aria-label={`${label} from`} value={r.from} onChange={(e) => { setPreset("custom"); set({ ...r, from: e.target.value }); }} style={inp} />
      <span style={{ color: T.textDim }}>to</span>
      <input type="date" aria-label={`${label} to`} value={r.to} onChange={(e) => { setPreset("custom"); set({ ...r, to: e.target.value }); }} style={inp} />
    </div>);
  return (
    <Panel T={T} title={null} head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>Two periods side by side: members, renewals, dues and giving. Pick a preset or set any two date ranges.</p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {PRESETS.map(([k, label]) => <button key={k} onClick={() => choose(k)} style={{ ...btn(T, preset === k ? undefined : "secondary", "sm") }}>{label}</button>)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 12 }}>{rangeBox("Earlier", a, setA)}{rangeBox("Later", b, setB)}</div>
      {!hasTerms && <p style={{ fontSize: 14, color: T.orange, margin: "0 0 8px" }}>No membership history yet, so member counts at the end of each period are left out. Reports {"\u2192"} Rebuild membership history fills it in from dues records.</p>}
      <div style={{ background: "#fff", borderRadius: T.radiusMd, padding: "6px 12px", overflowX: "auto" }} dangerouslySetInnerHTML={{ __html: safeHTML(chart) }} />
      <div style={{ overflowX: "auto", marginTop: 12 }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead><tr><Th T={T}></Th><Th T={T}>{aName}</Th><Th T={T}>{bName}</Th><Th T={T}>Change</Th></tr></thead>
        <tbody>{ROWS.map(([label, k, isMoney]) => (<tr key={k} style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T} name>{label}</Td><Td T={T}>{show(ma[k], isMoney)}</Td><Td T={T}>{show(mb[k], isMoney)}</Td><Td T={T}>{change(ma[k] || 0, mb[k] || 0)}</Td></tr>))}</tbody>
      </table></div>
    </Panel>
  );
}
function PlannedGivingReport({ T, contacts }) {
  const ctx = React.useContext(HestiaCtx);
  const rows = (contacts || []).filter((c) => c.planned && c.planned.status).sort(byLastName);
  const print = () => printHTML("Planned giving", `<h1>Planned giving</h1><div class="sub">${rows.length} contact${rows.length === 1 ? "" : "s"}</div>
    <table><thead><tr><th>Name</th><th>Status</th><th>Type</th><th>Legacy society</th><th>Est. amount</th><th>Notes</th></tr></thead><tbody>
    ${rows.map((c) => `<tr><td>${escHtml(listName(c))}</td><td>${escHtml(c.planned.status)}</td><td>${escHtml(c.planned.type || "")}</td><td>${c.planned.legacySociety ? "Yes" : ""}</td><td>${Number(c.planned.amount) > 0 ? money(c.planned.amount) : ""}</td><td>${escHtml(c.planned.notes || "")}</td></tr>`).join("")}</tbody></table>`);
  return (
    <Panel T={T} title={null} head={<button onClick={print} style={btn(T, "secondary", "sm")}>Print</button>}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>People who have told you they plan to remember the society in a will or other estate plan. Record it on the contact’s Edit page under Membership & preferences.</p>
      {rows.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No planned gifts recorded yet.</p> : (
        <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr>{["Name", "Status", "Type", "Legacy society", "Est. amount", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map((c) => (<tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => ctx.openContact && ctx.openContact(c.id)}>
            <Td T={T} name>{listName(c)}</Td><Td T={T}>{c.planned.status}</Td><Td T={T}>{c.planned.type || ""}</Td><Td T={T}>{c.planned.legacySociety ? "Yes" : ""}</Td><Td T={T}>{Number(c.planned.amount) > 0 ? money(c.planned.amount) : ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
        </SortTable>)}
    </Panel>
  );
}
function BackgroundChecksReport({ T, contacts }) {
  const ctx = React.useContext(HestiaCtx);
  const vols = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && !c.deceased && (!c.vol || c.vol.status !== "Inactive"));
  const rows = vols.map((c) => ({ c, s: bgCheckState(c.vol) })).sort((a, b) => byLastName(a.c, b.c));
  const lbl = (s) => s.state === "expired" ? <Badge T={T} tone={T.red}>expired {-s.days}d ago</Badge> : s.state === "soon" ? <Badge T={T} tone={T.orange}>expires in {s.days}d</Badge> : s.state === "none" ? <Badge T={T} tone={T.textMuted}>none on file</Badge> : <Badge T={T} tone={T.green}>on file</Badge>;
  return (
    <Panel T={T} title={null}>
      <p style={{ fontSize: 14, color: T.textMuted, margin: "0 0 10px" }}>Active and prospective volunteers, alphabetical by last name; the Status column shows expired and expiring checks. Set check and renewal dates on the contact’s Edit page → Volunteer tab.</p>
      {rows.length === 0 ? <p style={{ fontSize: 14, color: T.textMuted, margin: 0 }}>No volunteers yet.</p> : (
        <SortTable style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead><tr>{["Volunteer", "Status", "Checked", "Renew by", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{rows.map(({ c, s }) => (<tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }} onClick={() => ctx.openContact && ctx.openContact(c.id)}>
            <Td T={T} name>{listName(c)}</Td><Td T={T}>{lbl(s)}</Td><Td T={T}>{c.vol && c.vol.bgCheckDate ? fmtDate(c.vol.bgCheckDate) : ""}</Td><Td T={T}>{c.vol && c.vol.bgCheckExpires ? fmtDate(c.vol.bgCheckExpires) : ""}</Td><Td T={T}><span style={{ color: T.textDim }}>›</span></Td></tr>))}</tbody>
        </SortTable>)}
    </Panel>
  );
}

// ── exports ──
export { BoardPacket, AnnualReport, ReportsCenter, BadAddressReport, GivingTiersEditor, GivingTiersReport, StatusReviewReport, UnreachableByMailReport, DuesPaidReport, TaskReport, GrantReport, Reports, BankDeposits, AccountingExport, AppealsReport, RetentionReport, YearOverYearReport, PlannedGivingReport, BackgroundChecksReport, RecordsReports };
