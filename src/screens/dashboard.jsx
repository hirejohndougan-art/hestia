import { isLifetime } from "../lib/dues.js";
import { ActionRow, VBars } from "../ui/blocks.jsx";
import { buildCalItems } from "../lib/calendar.js";
import { nextDeadline } from "../lib/grantlib.js";
import { Panel, HestiaCtx, Page } from "../ui/primitives.jsx";
import { money, dayStart, toISODate, todayISO, fmtDate, fmtTime12 } from "../lib/format.js";
import React, { useMemo } from "react";
import { HELP } from "../lib/help.js";
import { btn, linkBtn } from "../ui/style.jsx";
import { bgCheckState, hasMailingAddress, donationBelongsTo } from "../lib/contacts.js";
import { incomeRows, isCashOrCheck, duesAwaitingThanks, isCashDues, isInkind } from "../lib/giving.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
import { graceDays, welcomeList } from "../lib/terms.js";
import { renewalStages, stageMembers } from "../lib/renewals.js";
import { pledgesDue, recurringExpected } from "../lib/pledges.js";
// ════ DASHBOARD ════
// ── Money in: gifts and dues by month, last 6 months ──
function GivingTrends({ T, donations, payments }) {
  const gold = T.orange;
  const cols = useMemo(() => {
    const now = new Date(); const out = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = todayISO(d).slice(0, 7); const inMonth = (raw) => (toISODate(raw) || "").startsWith(key); // older records store "Aug 12, 2026"-style dates
      const gifts = (donations || []).filter((g) => !isInkind(g) && inMonth(g.date)).reduce((a, g) => a + (Number(g.amount) || 0), 0);
      const dues = (payments || []).filter((p) => isCashDues(p) && inMonth(p.date)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
      out.push({ label: d.toLocaleDateString("en-US", { month: "short" }), title: `Dues ${money(dues)}, gifts ${money(gifts)}`, parts: [{ n: dues, color: gold }, { n: gifts, color: T.accentFill }] });
    }
    return out;
  }, [donations, payments, T]);
  const key = (c, l) => <span style={{ display: "flex", alignItems: "center", gap: 7 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: c }} />{l}</span>;
  return (
    <Panel T={T} title="Money in, last 6 months" head={<span style={{ display: "flex", gap: 16, fontSize: 14, color: T.textMuted }}>{key(T.accentFill, "Gifts")}{key(gold, "Dues")}</span>}>
      <VBars T={T} cols={cols} show={(n) => "$" + Math.round(n).toLocaleString("en-US")} />
    </Panel>
  );
}
function Dashboard({ T, go, contacts, donations, payments, stock, grants, tasks, documents, startRenewals, startNoAddressEmail }) {
  const ctx = React.useContext(HestiaCtx);
  const cs = contacts || []; const ds = donations || [];
  const members = cs.filter((c) => c.level && !c.deceased);
  const activeMembers = members.filter((c) => c.status === "active" || isLifetime(c)).length;
  // renewals are the primary member's to make: covered family members aren't counted as due/lapsed/renewing
  // and lifetime members never renew, even with an old date or status left on the record
  const payers = members.filter((c) => !c.familyOf && !isLifetime(c));
  const lapsed = payers.filter((c) => c.status === "lapsed").length;
  // Members a mailing can't reach (no address, or one flagged bad) but who DO have
  // an email on file — the exact group to follow up with by email instead of paper.
  const noAddrHasEmail = members.filter((c) => !hasMailingAddress(c) && !!(c.email || "").trim());
  // "This year" means the current calendar year — the label on the stat says so.
  const thisYear = String(new Date().getFullYear());
  const giving = ds.filter((d) => !isInkind(d) && (toISODate(d.date) || "").startsWith(thisYear)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
  const soon = (() => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const in30 = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + 30); /* not +30 × 24 h, which is a day short when clocks change */ return payers.filter((c) => { const r = dayStart(c.renews); return r && r >= t0 && r <= in30; }).length; })();

  // ── "Needs attention": pull every time-sensitive item into one actionable list ──
  const attention = (() => {
    const now = new Date(); now.setHours(0, 0, 0, 0);
    // dayStart() parses YYYY-MM-DD as LOCAL midnight; new Date(iso) would be UTC and drift by a day in the evening.
    const days = (d) => { const x = dayStart(d) || new Date(d); return Math.round((x - now) / 864e5); };
    const items = [];
    // renewals due / overdue
    // Due within 30 days means 0–30 days from today (0.9.115: it also counted members years overdue).
    // Past due but inside the grace period is its own line; beyond it the status review takes over.
    const graceD = graceDays(ctx.orgInfo);
    const lapsing = payers.filter((c) => { const d = dayStart(c.renews); if (!d) return false; const n = days(c.renews); return n >= 0 && n <= 30; });
    if (lapsing.length) items.push({ key: "renew", tone: T.orange, icon: "🎟️", label: `${lapsing.length} membership${lapsing.length === 1 ? "" : "s"} due for renewal within 30 days`, action: () => startRenewals ? startRenewals() : go("membership", { renew: "30" }) });
    const overdue = payers.filter((c) => { const d = dayStart(c.renews); if (!d) return false; const n = days(c.renews); return n < 0 && n >= -graceD && c.status !== "lapsed"; });
    if (overdue.length) items.push({ key: "overdue", tone: T.red, icon: "⏰", label: `${overdue.length} renewal${overdue.length === 1 ? "" : "s"} past due (inside the ${graceD}-day grace period)`, action: () => go("membership", { renew: "overdue" }) });
    // lapsed members
    // what the Renewal run would send today, stage by stage (74): the run only happens when someone opens it
    const stages = renewalStages(ctx.orgInfo); // counted exactly as the Renewal run screen counts them
    const ready = stages.filter((st) => st.enabled).map((st) => ({ st, n: stageMembers(st, contacts, ctx.mailLog, stages).length })).filter((x) => x.n > 0);
    if (ready.length) { const total = ready.reduce((a, x) => a + x.n, 0); items.push({ key: "renewalrun", tone: T.orange, icon: "\u{1F4EC}", label: `Renewal run: ${total} notice${total === 1 ? "" : "s"} ready (${ready.map((x) => `${x.st.label} ${x.n}`).join(" \u00b7 ")})`, action: () => startRenewals ? startRenewals() : go("letters") }); }
    if (lapsed) items.push({ key: "lapsed", tone: T.red, icon: "⚠", label: `${lapsed} lapsed member${lapsed === 1 ? "" : "s"} to win back`, action: () => go("membership", { status: "Lapsed" }) });
    // reachable-by-email-only members — the ones a mailing alone would miss
    // statuses that disagree with renewal dates (same rule as the review report, 30-day grace)
    const orgGrace = graceDays(ctx.orgInfo);
    const statusDrift = payers.filter((c) => { // (covered family members follow their primary, as on the review)
      const r = dayStart(c.renews); if (!r) return false;
      const dd = Math.round((r - (() => { const x = new Date(); x.setHours(0,0,0,0); return x; })()) / 864e5);
      const should = dd < -orgGrace ? "lapsed" : dd <= 0 ? "due" : "active";
      if (should === c.status) return false;
      if (should === "active" && c.status !== "due" && c.status !== "lapsed") return false;
      return true;
    }).length;
    if (statusDrift) items.push({ key: "statusdrift", tone: T.orange, icon: "🔁", label: `${statusDrift} member${statusDrift === 1 ? "'s status doesn't" : "s' statuses don't"} match ${statusDrift === 1 ? "their" : "their"} renewal date${statusDrift === 1 ? "" : "s"} — review`, action: () => go("reports-contact", { report: "statusreview" }) });
    if (noAddrHasEmail.length) items.push({ key: "noaddr", tone: T.accent, icon: "✉", label: `${noAddrHasEmail.length} member${noAddrHasEmail.length === 1 ? "" : "s"} with an email but no mailing address`, action: () => startNoAddressEmail && startNoAddressEmail(noAddrHasEmail.map((c) => c.id), `No mailing address (${noAddrHasEmail.length})`) });
    // grant deadlines + report-due dates + incomplete checklist items
    const gr = grants || [];
    const grantAlerts = [];
    for (const g of gr) {
      const cl = g.checklist || {};
      for (const arr of Object.values(cl)) for (const it of (arr || [])) if (!it.done && it.due && days(it.due) <= 30) grantAlerts.push(days(it.due));
      if (g.reportDue && days(g.reportDue) <= 30) grantAlerts.push(days(g.reportDue));
    }
    if (grantAlerts.length) items.push({ key: "grants", tone: grantAlerts.some((d) => d < 0) ? T.red : T.orange, icon: "📜", label: `${grantAlerts.length} grant deadline${grantAlerts.length === 1 ? "" : "s"} within 30 days`, action: () => go("grants") });
    // documents expiring
    const docs = documents || [];
    const expiring = docs.filter((d) => d.expiry && days(d.expiry) <= 30).length;
    const inbox = docs.filter((d) => d.inbox).length;
    if (inbox) items.push({ key: "docinbox", tone: T.accent, icon: "📥", label: `${inbox} document${inbox === 1 ? "" : "s"} waiting in the Document Center Inbox`, action: () => go("documents") });
    if (expiring) items.push({ key: "docs", tone: docs.some((d) => d.expiry && days(d.expiry) < 0) ? T.red : T.orange, icon: "📄", label: `${expiring} document${expiring === 1 ? "" : "s"} expiring or past review`, action: () => go("documents") });
    // open tasks due
    const tk = tasks || [];
    const tasksDue = tk.filter((t) => !t.done && t.due && days(t.due) <= 7).length;
    if (tasksDue) items.push({ key: "tasks", tone: tk.some((t) => !t.done && t.due && days(t.due) < 0) ? T.red : T.orange, icon: "☑️", label: `${tasksDue} task${tasksDue === 1 ? "" : "s"} due this week`, action: () => go("tasks") });
    // donations needing acknowledgment
    const ackNeeded = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").length;
    if (ackNeeded) items.push({ key: "ack", tone: T.accent, icon: "✉", label: `${ackNeeded} donation${ackNeeded === 1 ? "" : "s"} need a thank-you`, action: () => go("giving", { show: "Needs a thank-you" }) });
    // dues payments not yet thanked (recorded since 0.9.115)
    const duesThanks = duesAwaitingThanks(payments).length;
    if (duesThanks) items.push({ key: "duesack", tone: T.accent, icon: "\u{1F39F}\uFE0F", label: `${duesThanks} dues payment${duesThanks === 1 ? "" : "s"} need a thank-you`, action: () => go("membership", { tab: "thanks" }) });
    // pledge payments coming due, and recurring donors whose next gift is late (nothing happens on its own)
    const pdue = pledgesDue(contacts, donations, donationBelongsTo);
    if (pdue.length) items.push({ key: "pledges", tone: pdue.some((x) => x.overdue) ? T.orange : T.accent, icon: "\u{1F91D}", label: `${pdue.length} pledge payment${pdue.length === 1 ? "" : "s"} due${pdue.some((x) => x.overdue) ? ` (${pdue.filter((x) => x.overdue).length} overdue)` : " in the next two weeks"}`, action: () => go("reports-contact", { report: "pledges" }) });
    const lateRec = recurringExpected(donations).filter((x) => x.overdue).length;
    if (lateRec) items.push({ key: "recurring", tone: T.orange, icon: "\u{1F501}", label: `${lateRec} recurring donor${lateRec === 1 ? "'s" : "s'"} next gift is overdue`, action: () => go("giving") });
    // first-time donors and new members not yet welcomed (Reports → Welcome calls)
    const toWelcome = welcomeList(contacts, donations).length;
    if (toWelcome) items.push({ key: "welcome", tone: T.accent, icon: "\u{1F44B}", label: `${toWelcome} new donor${toWelcome === 1 ? "" : "s"} or member${toWelcome === 1 ? "" : "s"} to welcome with a call`, action: () => go("reports-contact", { report: "welcome" }) });
    // tribute gifts whose family hasn't been sent a notice yet (only when someone was named to notify)
    const tributesDue = ds.filter((d) => d.tribute && (d.notify || "").trim() && !d.tributeNotified).length;
    if (tributesDue) items.push({ key: "tribute", tone: T.accent, icon: "\u{1F54A}\uFE0F", label: `${tributesDue} tribute notice${tributesDue === 1 ? "" : "s"} to send to the family`, action: () => go("giving") });
    // volunteer background checks expired or due within 30 days
    const bg = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && (!c.vol || c.vol.status !== "Inactive")).map((c) => bgCheckState(c.vol)).filter((x) => x.state === "expired" || x.state === "soon");
    if (bg.length) items.push({ key: "bgcheck", tone: bg.some((x) => x.state === "expired") ? T.red : T.orange, icon: "🛡️", label: `${bg.length} volunteer background check${bg.length === 1 ? "" : "s"} expired or due within 30 days`, action: () => go("reports-contact", { report: "bgchecks" }) });
    // cash and checks not yet deposited (only once deposits are being tracked)
    if ((ctx.deposits || []).length) {
      const done = new Set((ctx.deposits || []).flatMap((d) => (d.items || []).map((i) => i.kind + ":" + i.id)));
      const undep = incomeRows(payments, donations).filter((r) => !r.noncash && isCashOrCheck(r.method) && r.amount !== 0 && !done.has(r.kind + ":" + r.id));
      if (undep.length) items.push({ key: "deposit", tone: T.accent, icon: "🏦", label: `${money(undep.reduce((a, r) => a + r.amount, 0))} in cash and checks not yet deposited (${undep.length} item${undep.length === 1 ? "" : "s"})`, action: () => go("reports-financial", { report: "deposits" }) });
    }
    // grant library: applications due in the next 60 days
    const opps = (ctx.grantOpps || []).filter((o) => o.status === "Watching" || o.status === "Planning to apply").map((o) => nextDeadline(o)).filter((d) => { if (!d) return false; const n = days(d); return n >= 0 && n <= 60; }).sort();
    if (opps.length) items.push({ key: "opps", tone: T.orange, label: `${opps.length} grant application${opps.length === 1 ? "" : "s"} due in the next 60 days`, sub: `Next one is ${fmtDate(opps[0])}`, action: () => go("grants", { tab: "library" }) });
    // membership cards for people who joined or renewed since their last one
    const cards = members.filter((c) => c.status !== "lapsed" && c.cardDue && !c.familyOf).length;
    if (cards) items.push({ key: "cards", tone: T.accent, label: `${cards} member card${cards === 1 ? "" : "s"} to print`, sub: "Joined or renewed since the last card", action: () => go("membership", { tab: "cards" }) });
    // open research requests older than two weeks
    const staleRR = (ctx.researchRequests || []).filter((r) => !["Answered", "Closed"].includes(r.status) && days(r.received) < -14).length;
    if (staleRR) items.push({ key: "research", tone: T.orange, icon: "🔎", label: `${staleRR} research request${staleRR === 1 ? "" : "s"} open more than two weeks`, action: () => go("research") });
    return items;
  })();
  const oldestAck = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").map((d) => toISODate(d.date)).filter(Boolean).sort()[0];
  // whole dollars with commas, like the rest of Hestia (0.9.115: was "$3.0k")
  const fmtK = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
  const cashDues = (payments || []).filter((p) => isCashDues(p) && (toISODate(p.date) || "").startsWith(thisYear)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
  // the lapsed list is a standing job, not today's: it goes under the numbers. Then: thank-yous first, the rest in order.
  const BUTTON = { ack: "Print thank-yous", duesack: "Print thank-yous", cards: "Print cards", opps: "See deadlines", grants: "See deadlines", renew: "Send notices", renewalrun: "Send notices", noaddr: "Email them", tasks: "See tasks", docinbox: "File them", welcome: "See who", deposit: "Make a deposit" };
  const first = ["ack", "duesack", "overdue", "renew", "renewalrun"];
  const rank = (k) => { const i = first.indexOf(k); return i < 0 ? 99 : i; };
  const todo = attention.filter((a) => a.key !== "lapsed").sort((a, b) => rank(a.key) - rank(b.key));
  const next = (() => {
    const from = new Date(); from.setHours(0, 0, 0, 0); const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 60);
    return buildCalItems(from, to, { calEvents: ctx.calEvents, events: ctx.events, grants, contacts: [], tasks, grantOpps: ctx.grantOpps, committees: ctx.committees }).slice(0, 5);
  })();
  const box = (n, l, onClick) => (
    <button key={l} onClick={onClick} style={{ textAlign: "left", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: "16px 18px", color: T.text }}>
      <div style={{ fontFamily: T.fontDisplay, fontSize: 30, fontWeight: 800, lineHeight: 1.1 }}>{n}</div>
      <div style={{ color: T.textMuted, fontSize: 14.5, marginTop: 3 }}>{l}</div>
    </button>
  );
  const h2 = { margin: "0 0 10px", fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800 };
  return (
    <Page T={T} title="Dashboard" help={HELP.dash}
      action={<><button onClick={() => go("contacts", { add: true })} style={btn(T, "secondary")}>New contact</button><button onClick={() => go("membership", { record: true })} style={btn(T, "secondary")}>Record membership</button><button onClick={() => go("giving", { record: true })} style={btn(T)}>Record gift</button></>}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 22, alignItems: "flex-start", marginBottom: 22 }}>
        <section aria-labelledby="dash-todo" style={{ flex: "999 1 560px", minWidth: 0 }}>
          <h2 id="dash-todo" style={h2}>Needs doing</h2>
          <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: "4px 20px" }}>
            {todo.length === 0 && <ActionRow T={T} title="Nothing is waiting" sub="New gifts, renewals and deadlines show up here." last />}
            {todo.map((a, i) => { const m = /^(\$?[\d,.]+) (.*)$/.exec(a.label); const text = m ? m[2] : a.label;
              return <ActionRow key={a.key} T={T} n={m ? m[1] : ""} title={text.charAt(0).toUpperCase() + text.slice(1)} sub={a.key === "ack" && oldestAck ? `Oldest is from ${fmtDate(oldestAck)}` : a.sub} warn={a.tone !== T.accent || a.key === "ack"} action={BUTTON[a.key] || "Open"} onAction={a.action} primary={i === 0} last={i === todo.length - 1} />; })}
          </div>
        </section>
        <section aria-labelledby="dash-now" style={{ flex: "1 1 350px", minWidth: 0 }}>
          <h2 id="dash-now" style={h2}>Where things stand</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
            {box(activeMembers, "current members", () => go("membership", { status: "Current" }))}
            {box(soon, "renewals in 30 days", () => go("membership", { renew: "30" }))}
            {box(fmtK(giving), `gifts in ${thisYear}`, () => go("giving", { show: "This year" }))}
            {box(fmtK(cashDues), `dues in ${thisYear}`, () => go("membership"))}
          </div>
          {lapsed > 0 && <p style={{ margin: "14px 0 0", color: T.textMuted, fontSize: 14.5 }}>{lapsed} member{lapsed === 1 ? " has" : "s have"} lapsed. <button onClick={() => go("mailing", { group: "lapsed" })} style={{ ...linkBtn(T), fontSize: 14.5, textDecoration: "underline" }}>Write to them</button></p>}
        </section>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 22, alignItems: "stretch" }}>
        <div style={{ flex: "999 1 560px", minWidth: 0 }}><GivingTrends T={T} donations={donations} payments={payments} /></div>
        <div style={{ flex: "1 1 350px", minWidth: 0 }}>
          <Panel T={T} title="Coming up" head={<button onClick={() => go("calendar")} style={linkBtn(T)}>Calendar</button>}>
            {next.length === 0 ? <p style={{ margin: 0, color: T.textMuted, fontSize: 14.5 }}>Nothing on the calendar in the next 60 days.</p>
              : next.map((x, i) => <div key={x.id + x.date} style={{ display: "flex", gap: 14, padding: "10px 0", fontSize: 14.5, borderBottom: i === next.length - 1 ? "none" : `1px solid ${T.border}` }}><span style={{ width: 56, flexShrink: 0, color: T.textMuted }}>{dayStart(x.date).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span><span>{x.title}{x.time ? `, ${fmtTime12(x.time) || x.time}` : ""}</span></div>)}
          </Panel>
        </div>
      </div>
    </Page>
  );
}

// ── exports ──
export { GivingTrends, Dashboard };
