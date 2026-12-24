// ════ RENEWAL RUN (Letters → Renewal run) ════
// The renewal-notice series as one screen: each stage lists the members due that notice today,
// prints their letters, and — after "Mark as sent" — records it so nobody gets the same notice
// twice. Statuses never change here.
import React, { useState } from "react";
import { Page, Panel, Badge, HestiaCtx, Td, Th } from "../ui/primitives.jsx";
import { btn, linkBtn, tiny } from "../ui/style.jsx";
import { fmtAnyDate } from "../lib/format.js";
import { HELP } from "../lib/help.js";
import { hasMailingAddress, byLastName } from "../lib/contacts.js";
import { printHTML } from "../lib/receipts.js";
import { letterDocHTML } from "../lib/letters.js";
import { listName } from "../lib/tablesort.js";
import { renewalStages, stageMembers, guessStageTemplate } from "../lib/renewals.js";

const windowText = (s) => {
  const side = (n) => n < 0 ? `${-n} day${n === -1 ? "" : "s"} before` : n === 0 ? "on" : `${n} day${n === 1 ? "" : "s"} after`;
  return `${side(s.from)} to ${side(s.to)} the renewal date`;
};

// A day count that can be typed: saved when you leave the box or press Enter. Saving each keystroke put the
// old number back as soon as the box was empty or held just "-", so "-45" couldn't be typed over "-60".
function DayField({ value, onSave, ...rest }) {
  const [text, setText] = useState(null); // null = show the saved number
  const commit = () => { if (text !== null && text.trim() !== "" && !isNaN(Number(text)) && Number(text) !== value) onSave(text); setText(null); };
  return <input type="number" {...rest} value={text === null ? value : text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}

function RenewalRun({ T, contacts, templates, mergeOpts, headerHTMLFor, onBack, goLabels, goEnvelopes, goBatchEmail }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const orgInfo = ctx.orgInfo || {};
  const stages = renewalStages(orgInfo);
  const [open, setOpen] = useState(null); // stage id whose list is shown
  const [lastBatch, setLastBatch] = useState(null); // { ids, label } after a batch is marked sent
  const saveStage = (id, patch) => {
    const saved = Array.isArray(orgInfo.renewalStages) ? orgInfo.renewalStages : [];
    const has = saved.some((x) => x && x.id === id);
    const next = has ? saved.map((x) => x && x.id === id ? { ...x, ...patch } : x) : [...saved, { id, ...patch }];
    if (ctx.setOrgInfo) ctx.setOrgInfo({ ...orgInfo, renewalStages: next });
  };
  const tplFor = (s) => (templates || []).find((t) => t.id === s.templateId) || guessStageTemplate(s, templates);
  const selStyle = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 9px", fontSize: 14, color: T.text, outline: "none" };
  const numStyle = { ...selStyle, width: 64 };

  const printStage = (s, rows) => {
    const tpl = tplFor(s);
    const list = rows.map((r) => r.c).filter(hasMailingAddress).slice().sort(byLastName);
    if (!tpl || !list.length) return;
    const when = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
    const name = `${s.label} — ${when}`;
    printHTML(`${s.label} (${list.length})`, list.map((c) => letterDocHTML(tpl.body, c, mergeOpts, headerHTMLFor(tpl))).join(""), undefined,
      { kind: "renewal", stage: s.id, name, template: tpl.name, templateId: tpl.id, ids: list.map((c) => c.id), onSent: () => setLastBatch({ ids: list.map((c) => c.id), label: `${s.label} (${list.length})` }) });
  };

  return (
    <Page T={T} title="Renewal run" back={onBack} help={HELP.renewalrun} sub="Send each renewal notice once, to the members who still need it.">
      <Panel T={T} title="How it works">
        <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>
          Each stage lists members whose renewal date falls in its window and who haven{"’"}t been sent that notice yet for this renewal. Print the letters, then choose <strong>Mark as sent</strong> {"—"} that{"’"}s what keeps them off the list next time. Anyone who renews drops off every list on their own. Covered family members, lifetime members, and anyone marked {"“"}No contact{"”"}, {"“"}No solicitations{"”"} or deceased are never included. Nothing here changes a status.
        </p>
        {lastBatch && (goLabels || goEnvelopes) && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 12, padding: "10px 12px", background: T.accentSoft, borderRadius: T.radiusMd }}>
            <span style={{ fontSize: 14, color: T.text }}>Marked sent: <strong>{lastBatch.label}</strong>. Print the matching</span>
            {goEnvelopes && <button onClick={() => goEnvelopes(lastBatch.ids, lastBatch.label)} style={btn(T, "secondary", "sm")}>Envelopes</button>}
            {goLabels && <button onClick={() => goLabels(lastBatch.ids, lastBatch.label)} style={btn(T, "secondary", "sm")}>Labels</button>}
          </div>
        )}
      </Panel>
      {stages.map((s) => {
        const rows = s.enabled ? stageMembers(s, contacts, ctx.mailLog, stages) : [];
        const mailable = rows.filter((r) => hasMailingAddress(r.c));
        const noAddr = rows.filter((r) => !hasMailingAddress(r.c));
        const noAddrEmail = noAddr.filter((r) => (r.c.email || "").trim() && !r.c.emailOptOut && r.c.commPref !== "Print only");
        const tpl = tplFor(s);
        return (
          <Panel key={s.id} T={T} title={<span style={{ display: "flex", gap: 10, alignItems: "center" }}>{s.label}<Badge T={T} tone={mailable.length ? T.accent : undefined}>{mailable.length} to print</Badge></span>}
            head={<label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, color: T.textMuted }}><input type="checkbox" checked={s.enabled} onChange={(e) => saveStage(s.id, { enabled: e.target.checked })} style={{ accentColor: T.accent }} />Use this stage</label>}>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>Window (days from the renewal date; minus = before)</div>
                <span style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 14, color: T.text }}>
                  <DayField aria-label={`${s.label} from`} value={s.from} onSave={(v) => saveStage(s.id, { from: v })} style={numStyle} /> to
                  <DayField aria-label={`${s.label} to`} value={s.to} onSave={(v) => saveStage(s.id, { to: v })} style={numStyle} />
                </span>
                <div style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{windowText(s)}{s.repeatDays ? `; again every ${s.repeatDays} days` : "; once per renewal"}</div>
              </div>
              <div>
                <div style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, marginBottom: 4 }}>Letter</div>
                <select aria-label={`${s.label} letter`} value={s.templateId || (tpl ? tpl.id : "")} onChange={(e) => saveStage(s.id, { templateId: e.target.value })} style={selStyle}>
                  {!tpl && <option value="">Choose a letter template…</option>}
                  {(templates || []).filter((t) => t.kind !== "email").map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <button onClick={() => printStage(s, rows)} disabled={!tpl || !mailable.length} style={{ ...btn(T), opacity: tpl && mailable.length ? 1 : 0.5 }}>Print {mailable.length} letter{mailable.length === 1 ? "" : "s"}</button>
              {rows.length > 0 && <button onClick={() => setOpen(open === s.id ? null : s.id)} style={linkBtn(T)}>{open === s.id ? "Hide list" : "Show list"}</button>}
            </div>
            {noAddr.length > 0 && <p style={tiny(T)}>{noAddr.length} more {noAddr.length === 1 ? "has" : "have"} no usable mailing address{noAddrEmail.length ? ` (${noAddrEmail.length} with email)` : ""}.{noAddrEmail.length > 0 && goBatchEmail ? <> <button onClick={() => goBatchEmail(noAddrEmail.map((r) => r.c.id), `${s.label} — no mailing address (${noAddrEmail.length})`)} style={linkBtn(T)}>Email them instead</button></> : null}</p>}
            {open === s.id && rows.length > 0 && (
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead><tr>{["Member", "Level", "Renewal date", "Last notice", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
                <tbody>{rows.slice().sort((a, b) => byLastName(a.c, b.c)).map(({ c, last }) => (
                  <tr key={c.id} className="hrow" style={{ borderBottom: `1px solid ${T.border}`, cursor: ctx.openContact ? "pointer" : "default" }} onClick={() => ctx.openContact && ctx.openContact(c.id)}>
                    <Td T={T} name>{listName(c)}</Td><Td T={T}>{c.level}</Td><Td T={T}>{fmtAnyDate(c.renews)}</Td>
                    <Td T={T}>{last ? `${last.name} (${fmtAnyDate(last.date)})` : "—"}</Td>
                    <Td T={T}>{hasMailingAddress(c) ? "" : "no address"}</Td>
                  </tr>))}</tbody>
              </table>
            )}
          </Panel>
        );
      })}
    </Page>
  );
}

export { RenewalRun };
