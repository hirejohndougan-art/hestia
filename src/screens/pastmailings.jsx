import React, { useState } from "react";
import { Page, Panel, Td, Th, HestiaCtx } from "../ui/primitives.jsx";
import { Empty } from "../ui/blocks.jsx";
import { btn, linkBtn } from "../ui/style.jsx";
import { MAIL_KINDS } from "../lib/maillog.js";
import { fmtAnyDate } from "../lib/format.js";
import { fullName } from "../lib/contacts.js";

// ── Past mailings (0.9.122): what was marked as sent, newest first, and who got it ──
function PastMailings({ T, onBack }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const [open, setOpen] = useState(null); const [show, setShow] = useState(50);
  const list = (ctx.mailLog || []).slice().sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const name = (id) => (ctx.contacts || []).find((c) => c.id === id);
  return (
    <Page T={T} title="Past mailings" back={onBack} sub={list.length ? "Only what someone marked as sent." : undefined}>
      {list.length === 0 ? <Empty T={T} title="No mailings yet" action="New mailing" onAction={onBack}>After you print a mailing, Hestia asks if it went out. The ones you mark as sent are listed here and on each person{"\u2019"}s page.</Empty> : (
        <Panel T={T}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14.5 }}>
          <thead><tr>{["Date", "What", "Kind", "People", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>{list.slice(0, show).map((m) => { const on = open === m.id; const n = (m.ids || []).length; return (
            <React.Fragment key={m.id}>
              <tr style={{ borderBottom: `1px solid ${T.border}` }}><Td T={T}>{fmtAnyDate(m.date)}</Td><Td T={T} name>{m.name}</Td><Td T={T}>{MAIL_KINDS[m.kind] || "Mailing"}</Td><Td T={T}>{n}</Td>
                <Td T={T}><span style={{ display: "flex", gap: 14, justifyContent: "flex-end" }}><button aria-expanded={on} onClick={() => setOpen(on ? null : m.id)} style={linkBtn(T)}>{on ? "Hide" : "Who"}</button>{ctx.goWith && n > 0 && <button onClick={() => ctx.goWith("mailing", { ids: m.ids, label: `Same people as ${m.name}` })} style={linkBtn(T)}>Mail them again</button>}</span></Td></tr>
              {on && <tr><td colSpan={5} style={{ padding: "10px 12px", borderBottom: `1px solid ${T.border}` }}><div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px" }}>{(m.ids || []).map((id) => { const c = name(id); return c ? <button key={id} onClick={() => ctx.openContact && ctx.openContact(id)} style={linkBtn(T)}>{fullName(c)}</button> : null; })}</div></td></tr>}
            </React.Fragment>); })}</tbody>
        </table>{list.length > show && <button onClick={() => setShow(show + 100)} style={{ ...btn(T, "secondary"), marginTop: 12 }}>Show more</button>}</Panel>)}
    </Page>
  );
}
export { PastMailings };
