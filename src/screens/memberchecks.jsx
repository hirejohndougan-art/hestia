// Membership data checks on screen (build list 72): used by Contacts → Clean up contacts → Membership
// and by Membership → Checks (79). The checks themselves are in lib/memberchecks.js.
import React from "react";
import { Panel } from "../ui/primitives.jsx";
import { btn, linkBtn } from "../ui/style.jsx";
import { byLastName, displayName } from "../lib/contacts.js";
import { MEMBERSHIP_CHECKS, membershipIssues } from "../lib/memberchecks.js";

function MembershipChecks({ T, contacts, levels, saveContact, setContacts, onEdit, issues }) {
  const memIssues = issues || membershipIssues(contacts, levels);
  const fixIt = (c, patch) => (saveContact ? saveContact({ ...c, ...patch }) : setContacts && setContacts((prev) => prev.map((x) => x.id === c.id ? { ...x, ...patch } : x)));
  return (
    <div data-membership-checks>
      <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 12px", lineHeight: 1.55 }}>Problems that make member counts, renewal letters or cards come out wrong. Nothing changes until you click a fix or open the record.</p>
      {memIssues.length === 0 && <Panel T={T}><div style={{ fontSize: 13.5, color: T.textMuted }}>No membership problems found.</div></Panel>}
      {MEMBERSHIP_CHECKS.map(([code, title]) => { const rows = memIssues.filter((x) => x.code === code); if (!rows.length) return null; return (
        <Panel key={code} T={T} title={`${title} (${rows.length})`}>
          {rows.slice().sort((a, b) => byLastName(a.c, b.c)).map(({ c, detail, fix }) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }}>{displayName(c)}</div><div style={{ fontSize: 12, color: T.textMuted }}>{detail}</div></div>
              {fix && <button onClick={() => fixIt(c, fix.patch)} style={btn(T, "secondary", "sm")}>{fix.label}</button>}
              {onEdit && <button onClick={() => onEdit(c)} style={linkBtn(T)}>{onEdit.label || "Edit"}</button>}
            </div>
          ))}
        </Panel>); })}
    </div>
  );
}

export { MembershipChecks };
