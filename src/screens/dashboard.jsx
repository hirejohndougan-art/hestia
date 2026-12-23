import { isLifetime } from "../lib/dues.js";
import { Panel, HestiaCtx, Page, Stat } from "../ui/primitives.jsx";
import { money, dayStart, toISODate, todayISO } from "../lib/format.js";
import React, { useMemo } from "react";
import { HELP } from "../lib/help.js";
import { KV, statRow, two } from "../ui/style.jsx";
import { bgCheckState, hasMailingAddress, donationBelongsTo } from "../lib/contacts.js";
import { incomeRows, isCashOrCheck, duesAwaitingThanks, isCashDues } from "../lib/giving.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
import { graceDays, welcomeList } from "../lib/terms.js";
import { renewalStages, stageMembers } from "../lib/renewals.js";
import { pledgesDue, recurringExpected } from "../lib/pledges.js";
// ════ DASHBOARD ════
// ── Giving Trends: 12-month bar chart of donations + dues ──
function GivingTrends({ T, donations, payments }) {
  const months = useMemo(() => {
    const now = new Date(); const out = [];
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = todayISO(d).slice(0, 7); const inMonth = (raw) => (toISODate(raw) || "").startsWith(key); // older records store "Aug 12, 2026"-style dates
      const label = d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
      const gifts = (donations || []).filter((g) => inMonth(g.date)).reduce((a, g) => a + (Number(g.amount) || 0), 0);
      const dues = (payments || []).filter((p) => isCashDues(p) && inMonth(p.date)).reduce((a, p) => a + (Number(p.amt) || 0), 0);
      out.push({ label, gifts, dues, total: gifts + dues });
    }
    return out;
  }, [donations, payments]);
  const max = Math.max(1, ...months.map((m) => m.total));
  return (
    <Panel T={T} title="Giving trends (12 months)">
      <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 120 }}>
        {months.map((m) => (
          <div key={m.label} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
            <div style={{ width: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", height: 100 }}>
              {m.dues > 0 && <div title={"Dues: " + money(m.dues)} style={{ height: Math.max(2, (m.dues / max) * 100), background: T.accent, borderRadius: "3px 3px 0 0", minWidth: 6 }} />}
              {m.gifts > 0 && <div title={"Donations: " + money(m.gifts)} style={{ height: Math.max(2, (m.gifts / max) * 100), background: T.green, borderRadius: m.dues > 0 ? "0" : "3px 3px 0 0", minWidth: 6 }} />}
            </div>
            <span style={{ fontSize: 8, color: T.textDim, whiteSpace: "nowrap" }}>{m.label}</span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 8, fontSize: 11, color: T.textMuted }}>
        <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.accent, borderRadius: 2, marginRight: 4 }} />Dues</span>
        <span><span style={{ display: "inline-block", width: 10, height: 10, background: T.green, borderRadius: 2, marginRight: 4 }} />Donations</span>
      </div>
    </Panel>
  );
}
function Dashboard({ T, go, contacts, donations, payments, stock, grants, tasks, documents, startRenewals, startNoAddressEmail }) {
  const ctx = React.useContext(HestiaCtx);
  const cs = contacts || []; const ds = donations || []; const st = stock || [];
  const members = cs.filter((c) => c.level && !c.deceased);
  const activeMembers = members.filter((c) => c.status === "active" || isLifetime(c)).length;
  // renewals are the primary member's to make: covered family members aren't counted as due/lapsed/renewing
  // and lifetime members never renew, even with an old date or status left on the record
  const payers = members.filter((c) => !c.familyOf && !isLifetime(c));
  const due = payers.filter((c) => c.status === "due").length;
  const lapsed = payers.filter((c) => c.status === "lapsed").length;
  const lifetime = members.filter((c) => isLifetime(c)).length;
  // Members a mailing can't reach (no address, or one flagged bad) but who DO have
  // an email on file — the exact group to follow up with by email instead of paper.
  const noAddrHasEmail = members.filter((c) => !hasMailingAddress(c) && !!(c.email || "").trim());
  // "This year" means the current calendar year — the label on the stat says so.
  const thisYear = String(new Date().getFullYear());
  const giving = ds.filter((d) => (toISODate(d.date) || "").startsWith(thisYear)).reduce((a, d) => a + (Number(d.amount) || 0), 0);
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
    if (statusDrift) items.push({ key: "statusdrift", tone: T.orange, icon: "🔁", label: `${statusDrift} member${statusDrift === 1 ? "'s status doesn't" : "s' statuses don't"} match ${statusDrift === 1 ? "their" : "their"} renewal date${statusDrift === 1 ? "" : "s"} — review`, action: () => go("reports-contact") });
    if (noAddrHasEmail.length) items.push({ key: "noaddr", tone: T.accent, icon: "✉", label: `${noAddrHasEmail.length} member${noAddrHasEmail.length === 1 ? "" : "s"} can't get mail (no address on file) but ${noAddrHasEmail.length === 1 ? "has" : "have"} email — send them something?`, action: () => startNoAddressEmail && startNoAddressEmail(noAddrHasEmail.map((c) => c.id), `No mailing address (${noAddrHasEmail.length})`) });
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
    if (pdue.length) items.push({ key: "pledges", tone: pdue.some((x) => x.overdue) ? T.orange : T.accent, icon: "\u{1F91D}", label: `${pdue.length} pledge payment${pdue.length === 1 ? "" : "s"} due${pdue.some((x) => x.overdue) ? ` (${pdue.filter((x) => x.overdue).length} overdue)` : " in the next two weeks"}`, action: () => go("reports-contact") });
    const lateRec = recurringExpected(donations).filter((x) => x.overdue).length;
    if (lateRec) items.push({ key: "recurring", tone: T.orange, icon: "\u{1F501}", label: `${lateRec} recurring donor${lateRec === 1 ? "'s" : "s'"} next gift is overdue`, action: () => go("giving") });
    // first-time donors and new members not yet welcomed (Reports → Welcome calls)
    const toWelcome = welcomeList(contacts, donations).length;
    if (toWelcome) items.push({ key: "welcome", tone: T.accent, icon: "\u{1F44B}", label: `${toWelcome} new donor${toWelcome === 1 ? "" : "s"} or member${toWelcome === 1 ? "" : "s"} to welcome with a call`, action: () => go("reports-contact") });
    // tribute gifts whose family hasn't been sent a notice yet (only when someone was named to notify)
    const tributesDue = ds.filter((d) => d.tribute && (d.notify || "").trim() && !d.tributeNotified).length;
    if (tributesDue) items.push({ key: "tribute", tone: T.accent, icon: "\u{1F54A}\uFE0F", label: `${tributesDue} tribute notice${tributesDue === 1 ? "" : "s"} to send to the family`, action: () => go("giving") });
    // volunteer background checks expired or due within 30 days
    const bg = (contacts || []).filter((c) => (c.tags || []).includes("Volunteer") && (!c.vol || c.vol.status !== "Inactive")).map((c) => bgCheckState(c.vol)).filter((x) => x.state === "expired" || x.state === "soon");
    if (bg.length) items.push({ key: "bgcheck", tone: bg.some((x) => x.state === "expired") ? T.red : T.orange, icon: "🛡️", label: `${bg.length} volunteer background check${bg.length === 1 ? "" : "s"} expired or due within 30 days`, action: () => go("reports-contact") });
    // cash and checks not yet deposited (only once deposits are being tracked)
    if ((ctx.deposits || []).length) {
      const done = new Set((ctx.deposits || []).flatMap((d) => (d.items || []).map((i) => i.kind + ":" + i.id)));
      const undep = incomeRows(payments, donations).filter((r) => !r.noncash && isCashOrCheck(r.method) && r.amount !== 0 && !done.has(r.kind + ":" + r.id));
      if (undep.length) items.push({ key: "deposit", tone: T.accent, icon: "🏦", label: `${money(undep.reduce((a, r) => a + r.amount, 0))} in cash and checks not yet deposited (${undep.length} item${undep.length === 1 ? "" : "s"})`, action: () => go("reports-financial") });
    }
    // open research requests older than two weeks
    const staleRR = (ctx.researchRequests || []).filter((r) => !["Answered", "Closed"].includes(r.status) && days(r.received) < -14).length;
    if (staleRR) items.push({ key: "research", tone: T.orange, icon: "🔎", label: `${staleRR} research request${staleRR === 1 ? "" : "s"} open more than two weeks`, action: () => go("research") });
    return items;
  })();
  const ackNeeded = ds.filter((d) => !d.ack && !d.anonymous && d.contact !== "Anonymous").length;
  const lowStock = st.filter((p) => p.stock <= 3);
  // whole dollars with commas, like the rest of Hestia (0.9.115: was "$3.0k")
  const fmtK = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
  return (
    <Page T={T} title="Dashboard" help={HELP.dash} sub="The state of the society at a glance.">
      {attention.length > 0 && (
        <Panel T={T} title="Needs attention">
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {attention.map((a) => (
              <button key={a.key} onClick={a.action} style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", textAlign: "left", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderLeft: `3px solid ${a.tone}`, borderRadius: T.radiusMd, padding: "10px 13px", cursor: "pointer" }}>
                <span style={{ fontSize: 16, flexShrink: 0 }}>{a.icon}</span>
                <span style={{ flex: 1, fontSize: 13.5, color: T.text }}>{a.label}</span>
                <span style={{ fontSize: 12, color: a.tone, fontWeight: 700, flexShrink: 0 }}>Review →</span>
              </button>
            ))}
          </div>
        </Panel>
      )}
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={cs.length} l="Contacts" onClick={() => go("contacts")} />
        <Stat T={T} n={activeMembers} l="Active members" onClick={() => go("membership", { status: "Current" })} />
        <Stat T={T} n={fmtK(giving)} l="Giving this year" onClick={() => go("giving", { show: "This year" })} />
        <Stat T={T} n={soon} l="Renewing in 30 days" tone={soon ? T.orange : undefined} onClick={() => go("membership", { renew: "30" })} />
      </div>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={due} l="Dues due" tone={due ? T.orange : undefined} sm onClick={() => go("membership", { status: "Renewal due" })} />
        <Stat T={T} n={lapsed} l="Lapsed" sm onClick={() => go("membership", { status: "Lapsed" })} />
        <Stat T={T} n={lifetime} l="Lifetime" sm onClick={() => go("membership", { status: "Lifetime" })} />
        <Stat T={T} n={ds.length} l="Donations recorded" sm onClick={() => go("giving")} />
        <Stat T={T} n={ackNeeded} l="Acks needed" tone={ackNeeded ? T.red : undefined} sm onClick={() => go("giving", { show: "Needs a thank-you" })} />
      </div>
      <div className="two-col" style={two}>
        <GivingTrends T={T} donations={donations} payments={payments} />
        <Panel T={T} title="Society at a glance">
          {/* 0.9.116 (build list 63): only what the cards above don't already show */}
          <KV T={T} k="Members on file (all statuses)" v={members.length} />
          <KV T={T} k={`Dues collected in ${new Date().getFullYear()}`} v={money((payments || []).filter((p) => isCashDues(p) && String(toISODate(p.date) || "").startsWith(String(new Date().getFullYear()))).reduce((a, p) => a + (Number(p.amt) || 0), 0))} />
          <KV T={T} k="Total giving (all time)" v={money(ds.reduce((a, d) => a + (Number(d.amount) || 0), 0))} />
          <KV T={T} k={`Volunteer hours in ${new Date().getFullYear()}`} v={(((ctx && ctx.volHours) || []).filter((h) => String(toISODate(h.date) || "").startsWith(String(new Date().getFullYear()))).reduce((a, h) => a + (Number(h.hours) || 0), 0)).toFixed(1)} />
          <KV T={T} k="Shop items" v={st.length} />
        </Panel>
      </div>
    </Page>
  );
}

// ── exports ──
export { GivingTrends, Dashboard };
