import { ClaudeSettings } from "./claudesettings.jsx";
import { ACCENT_THEMES, DARK_BASES, LIGHT_BASES, buildTheme } from "../lib/theme.js";
import { AboutPanel, HelpOverview } from "../ui/shell.jsx";
import { GivingTiersEditor } from "./reports.jsx";
import { HELP } from "../lib/help.js";
import { LetterTemplates, LetterheadManager } from "./letters.jsx";
import { POSSettings, CatalogImport } from "./pos.jsx";
import { Page, Panel, Field, Select, HestiaCtx, Th, Badge, Td, Stat } from "../ui/primitives.jsx";
import React, { useState } from "react";
import { btn, tiny, linkBtn, two, muted2, statRow } from "../ui/style.jsx";
import { DEFAULT_ORG_INFO, downloadText, toCSV } from "../lib/print.js";
import { fmtPhone, toISODate, todayISO, fmtDate, money } from "../lib/format.js";
import { termMonths, renewDateFor, proratedDuesFor } from "../lib/dues.js";
import { appAlert, appConfirm, GET_SNAPSHOT } from "../lib/runtime.js";
import { fullName } from "../lib/contacts.js";
import { customFieldValue } from "../lib/letters.js";
import { guessField, parseCSV, readCSVText } from "../lib/csvimport.js";
import { fundNames } from "../lib/giving.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
// A date from a spreadsheet. Excel often writes a two-digit year: 12/31/26 is 2026, and one more than 10
// years ahead is in the last century (5/1/98 is 1998). John, 2026-12-22. Only for imports.
function importDate(v) {
  const iso = toISODate(v); if (iso) return iso;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2})$/.exec(String(v || "").trim()); if (!m || +m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return null;
  const now = new Date().getFullYear(); let y = Math.floor(now / 100) * 100 + Number(m[3]); if (y > now + 10) y -= 100;
  return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}
function CSVImport({ T, mode = "members", contacts, contactTags, setContactTags, saveContact, done }) {
  const isContacts = mode === "contacts";
  const customFields = (React.useContext(HestiaCtx) || {}).customFields || [];
  const [step, setStep] = useState(1);
  const [headers, setHeaders] = useState([]);     // raw CSV header names
  const [rawRows, setRawRows] = useState([]);      // arrays of cell values
  const [mapping, setMapping] = useState({});      // csv column index -> hestia field
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [decisions, setDecisions] = useState({});
  const [importStatus, setImportStatus] = useState("active"); // membership import: 'active' | 'due' | 'lapsed'

  // Full contact field set is available in both modes so every field can be mapped for linking.
  const FIELDS = ["ignore", "prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "level", "status", "joined", "renews", "commPref", "emailOptOut", "notes", "duesOverride", "plannedStatus", "legacySociety", "memberNo", "addressee", "salutation", "noSolicit", ...customFields.map((f) => "custom:" + f.id)];
  const FIELD_LABEL = { ...Object.fromEntries(customFields.map((f) => ["custom:" + f.id, "Custom field: " + f.label])), memberNo: "Member number", addressee: "Name on mail (addressee)", salutation: "Greeting (Dear …)", noSolicit: "No solicitations (yes/no)", duesOverride: "Custom dues amount", plannedStatus: "Planned gift status", legacySociety: "Legacy society (yes/no)", ignore: "— skip —", prefix: "Title (Dr., Rev.)", first: "First name", preferred: "Goes by / nickname", suffix: "Suffix (Jr., III)", deceased: "Deceased", last: "Last name", org: "Organization", type: "Type (Individual/Organization)", email: "Email", altEmail: "Alternate email", cell: "Cell phone", work: "Work phone", landline: "Landline", addr1: "Address 1", addr2: "Address 2", city: "City", state: "State", zip: "ZIP", addressBad: "Address is bad / undeliverable", tags: "Tags / lists", level: "Membership level", status: "Status", joined: "Member since", renews: "Renews on", commPref: "Contact preference", emailOptOut: "Exclude from email sends", notes: "Notes" };

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name); setError("");
    readCSVText(f).then((text) => {
      try {
        const rows = parseCSV(text);
        if (rows.length < 2) { setError("That file has no data rows. A header row plus at least one record is needed."); return; }
        const hdr = rows[0].map((h) => h.trim());
        const body = rows.slice(1);
        const initMap = {};
        hdr.forEach((h, i) => { initMap[i] = guessField(h); });
        // the columns Hestia's own export has beside those (John, 2026-12-22). "Salutation" is the greeting
        // only when there's a title column too, as in that export; elsewhere it means Mr. or Dr.
        const hasTitle = hdr.some((h) => /^(prefix|title|courtesy ?title)$/i.test(h));
        hdr.forEach((h, i) => {
          const x = h.toLowerCase().replace(/[^a-z0-9]/g, "");
          const own = { memberno: "memberNo", membernumber: "memberNo", memberid: "memberNo", addressee: "addressee", greeting: "salutation", nosolicit: "noSolicit", nosolicitations: "noSolicit", donotsolicit: "noSolicit" }[x] || (x === "salutation" && hasTitle ? "salutation" : "");
          const cf = customFields.find((f) => h.toLowerCase() === ("custom: " + f.label).toLowerCase() || (initMap[i] === "ignore" && !own && h.toLowerCase() === f.label.toLowerCase()));
          if (cf) initMap[i] = "custom:" + cf.id; else if (own) initMap[i] = own;
        });
        setHeaders(hdr); setRawRows(body); setMapping(initMap); setStep(2);
      } catch (err) { setError("Could not read that file as CSV. " + String(err)); }
    }, () => setError("Could not read the file."));
  };

  // build record objects from rows using the current mapping
  const toRecord = (cells) => {
    const rec = {};
    Object.entries(mapping).forEach(([idx, field]) => {
      if (!field || field === "ignore") return;
      const v = String(cells[idx] || "").trim().replace(/^'(?=[=+\-@])/, ""); // the ' Hestia's own export puts before a leading = + - @
      if (v || !rec[field]) rec[field] = v; // two columns on one field (Phone and Home Phone): a blank one never wipes the other
    });
    return rec;
  };
  const records = rawRows.map(toRecord);
  // A row with a person and a company is the person, linked to the company (John, 2026-12-22), unless its
  // Type column says Organization (Hestia's own export of an organization with a contact name).
  const personAt = (r) => !!r.org && !!`${r.first || ""}${r.last || ""}`.trim() && !/^organi[sz]ation$/i.test(r.type || "");
  const recName = (r) => (r.org && !personAt(r) ? r.org : `${r.first || ""} ${r.last || ""}`.trim());
  const orgKey = (s) => String(s || "").trim().toLowerCase();
  const isDup = (r) => contacts.some((c) => (r.email && c.email && c.email.toLowerCase() === r.email.toLowerCase()) || (recName(r) && fullName(c).toLowerCase() === recName(r).toLowerCase()));
  const dups = records.filter(isDup);
  const fresh = records.filter((r) => !isDup(r));

  // parse a CSV cell that may hold a list ("Member; Donor" or "Member, Donor") into an array
  const parseList = (v) => String(v || "").split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  const parseBool = (v) => { const s = String(v == null ? "" : v).trim().toLowerCase(); return s === "true" || s === "yes" || s === "y" || s === "1"; };

  const cleanNo = (r) => String(r.memberNo || "").trim().replace(/^#/, "");
  const mkContact = (r) => {
    // tags: use the mapped column if present, else the mode's default
    const importedTags = "tags" in r ? parseList(r.tags) : null;
    const tags = importedTags && importedTags.length ? importedTags
      : (isContacts ? [] : ["Member"]);
    // status: a bulk override (due/lapsed) wins; otherwise use the row's exported status; else active
    const rowStatus = String(r.status || "").trim().toLowerCase();
    // A status only means something with a level (0.9.115): a row with no level imports with no status.
    const status = !String(r.level || "").trim() ? ""
      : importStatus !== "active" ? importStatus
      : (["active", "due", "lapsed", "lifetime"].includes(rowStatus) ? rowStatus : "active");
    return {
      id: "c" + Date.now() + "-" + Math.random().toString(36).slice(2, 10),
      first: r.first || "", last: r.last || "", org: personAt(r) ? "" : r.org || "",
      // honor an exported Type; otherwise infer from whether there's an org name
      type: personAt(r) ? "Individual" : (r.type === "Organization" || r.type === "Individual") ? r.type : (r.org ? "Organization" : "Individual"),
      email: r.email || "", altEmail: r.altEmail || "", cell: fmtPhone(r.cell || ""), work: fmtPhone(r.work || ""), landline: fmtPhone(r.landline || ""),
      family: [], addr1: r.addr1 || "", addr2: r.addr2 || "", city: r.city || "", state: r.state || "TX", zip: r.zip || "",
      addressBad: "addressBad" in r ? parseBool(r.addressBad) : false,
      deceased: "deceased" in r ? parseBool(r.deceased) : false,
      prefix: r.prefix || "", preferred: r.preferred || "", suffix: r.suffix || "",
      tags, level: r.level || "",
      // Normalize imported dates to ISO. A CSV commonly carries "8/12/2026" or
      // "Aug 12, 2026"; stored raw, dayStart() can't parse them and the contact
      // silently behaves as if they had no renewal date at all — no reminders,
      // missing from Members Due, skipped by the status review.
      status, joined: importDate(r.joined) || (r.joined ? r.joined : todayISO()),
      renews: importDate(r.renews) || r.renews || "",
      commPref: r.commPref || "Email",
      emailOptOut: "emailOptOut" in r ? parseBool(r.emailOptOut) : false,
      notes: r.notes || "",
      ...(cleanNo(r) && !clashes.has(r) ? { memberNo: cleanNo(r) } : {}),
      ...(r.addressee ? { addressee: r.addressee } : {}), ...(r.salutation ? { salutation: r.salutation } : {}), ...(parseBool(r.noSolicit) ? { noSolicit: true } : {}),
      ...(() => { const cd = {}; for (const f of customFields) { const v = r["custom:" + f.id]; if (v) cd[f.id] = f.type === "date" ? importDate(v) || v : v; } return Object.keys(cd).length ? { customData: cd } : {}; })(),
      ...(String(r.duesOverride || "").trim() !== "" && !isNaN(Number(String(r.duesOverride).replace(/[$,]/g, ""))) ? { duesOverride: String(Number(String(r.duesOverride).replace(/[$,]/g, ""))) } : {}),
      ...((r.plannedStatus || "").trim() ? { planned: { status: r.plannedStatus.trim(), legacySociety: "legacySociety" in r ? parseBool(r.legacySociety) : false, since: todayISO() } } : {}),
    };
  };
  const doImport = () => {
    const toAdd = [...fresh, ...dups.filter((_, i) => decisions[i] === "new")];
    const contactsToSave = toAdd.map(mkContact);
    // link people to their company: one already in Hestia, one in this file, or a new one added once
    const companies = new Map([...contacts, ...contactsToSave].filter((c) => (c.org || "").trim()).map((c) => [orgKey(c.org), c.id]).reverse());
    toAdd.forEach((r, i) => {
      if (!personAt(r)) return;
      const k = orgKey(r.org);
      if (!companies.has(k)) { const co = mkContact({ org: r.org, type: "Organization", tags: "" }); co.tags = []; co.state = ""; contactsToSave.push(co); companies.set(k, co.id); }
      contactsToSave[i] = { ...contactsToSave[i], orgLinks: [{ contactId: companies.get(k), title: "" }] };
    });
    // Unify tags: register any tag that came in on an imported contact into the master list,
    // so imported tags behave exactly like tags created in the app (filtering, lists, etc.).
    if (setContactTags) {
      const existing = contactTags || [];
      const lower = new Set(existing.map((t) => t.toLowerCase()));
      const fresh2 = [];
      contactsToSave.forEach((c) => (c.tags || []).forEach((t) => {
        const k = t.toLowerCase();
        if (!lower.has(k) && !fresh2.some((x) => x.toLowerCase() === k)) fresh2.push(t);
      }));
      if (fresh2.length) setContactTags([...existing, ...fresh2]);
    }
    contactsToSave.forEach((c) => saveContact(c));
    setStep(4);
  };
  const addedCount = fresh.length + Object.values(decisions).filter((d) => d === "new").length;
  const hasName = records.some((r) => recName(r));
  const adding = [...fresh, ...dups.filter((_, i) => decisions[i] === "new")];
  const haveOrg = new Set([...contacts.map((c) => orgKey(c.org)), ...adding.filter((r) => !personAt(r)).map((r) => orgKey(r.org))]);
  // a member number someone already has (or used earlier in this file) is left blank and listed
  const clashes = new Set(); { const used = new Set(contacts.map((c) => String(c.memberNo || "").trim()).filter(Boolean)); for (const r of adding) { const n = cleanNo(r); if (!n) continue; if (used.has(n)) clashes.add(r); else used.add(n); } }
  const newCompanies = [...new Map(adding.filter((r) => personAt(r) && !haveOrg.has(orgKey(r.org))).map((r) => [orgKey(r.org), r.org])).values()];
  // dates Hestia can't read ("Dec 31", no year): imported as written, they'd give no reminders and
  // no renewal, so say so before importing rather than guess
  const badDates = records.flatMap((r) => ["joined", "renews"].filter((k) => r[k] && !importDate(r[k])).map((k) => ({ who: recName(r) || "(no name)", what: FIELD_LABEL[k], v: r[k] })));

  return (
    <Page T={T} title={isContacts ? "Import contacts from CSV" : "Import memberships from CSV"} sub="Choose your CSV, match the columns, review matches, then import. Hestia flags possible duplicates and never merges automatically." back={done}>
      <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
        {["Choose file", "Match columns", "Review", "Done"].map((s, i) => (
          <div key={s} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600, color: step >= i + 1 ? T.accent : T.textDim }}>
            <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", background: step >= i + 1 ? T.accentSoft : T.surfaceAlt, fontSize: 11 }}>{i + 1}</span>{s}
            {i < 3 && <span style={{ color: T.textDim, marginLeft: 2 }}>→</span>}
          </div>
        ))}
      </div>

      {step === 1 && (
        <Panel T={T}>
          <label style={{ display: "block", border: `2px dashed ${T.borderMid}`, borderRadius: T.radiusLg, padding: "40px 20px", textAlign: "center", cursor: "pointer" }}>
            <div style={{ fontSize: 30, marginBottom: 8 }}>📄</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 700, marginBottom: 4 }}>Choose a CSV file</div>
            <div style={{ fontSize: 12.5, color: T.textMuted, marginBottom: 16 }}>One record per row, with a header row naming the columns.</div>
            <span style={btn(T)}>Browse for a file</span>
            <input type="file" accept=".csv,text/csv" onChange={onFile} style={{ display: "none" }} />
          </label>
          {error && <p style={{ fontSize: 13, color: T.red, marginTop: 12 }}>{error}</p>}
          <p style={tiny(T)}>Accepted: a .csv exported from a spreadsheet, PastPerfect, or another membership system. Common column names are matched automatically; you can fix any that are off in the next step.</p>
        </Panel>
      )}

      {step === 2 && (
        <Panel T={T} title="Match columns" head={<Badge T={T}>{rawRows.length} rows in {fileName}</Badge>}>
          <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px" }}>For each column in your file, choose which Hestia field it is. Columns set to "skip" are ignored.</p>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Your column", "First value", "→ Hestia field"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {headers.map((h, i) => (
                <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{h || <span style={{ color: T.textDim }}>(unnamed)</span>}</Td>
                  <Td T={T}>{(rawRows[0] && rawRows[0][i]) || <span style={{ color: T.textDim }}>—</span>}</Td>
                  <td style={{ padding: "8px 10px", width: 200 }}>
                    <select value={mapping[i] || "ignore"} onChange={(e) => setMapping({ ...mapping, [i]: e.target.value })}
                      style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13, color: T.text }}>
                      {FIELDS.map((f) => <option key={f} value={f}>{FIELD_LABEL[f]}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!hasName && <p style={{ fontSize: 12.5, color: T.orange, marginTop: 12 }}>Map at least a name or organization column so records can be identified.</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
            <button onClick={() => setStep(1)} style={btn(T, "secondary")}>Back</button>
            <button onClick={() => setStep(3)} disabled={!hasName} style={{ ...btn(T), opacity: hasName ? 1 : 0.5 }}>Review matches</button>
          </div>
        </Panel>
      )}

      {step === 3 && (<>
        <div className="stat-row" style={statRow}>
          <Stat T={T} n={fresh.length} l="New, ready to import" tone={T.green} />
          <Stat T={T} n={dups.length} l="Possible duplicates" tone={dups.length ? T.orange : undefined} />
          <Stat T={T} n={records.length} l="Rows total" />
        </div>
        <Panel T={T} title={isContacts ? "Set status for imported contacts" : "Set status for imported members"} pad={14}>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px" }}>By default, imported {isContacts ? "contacts" : "members"} come in as active. Optionally set them all to one of these instead:</p>
            <label style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer", padding: "8px 0" }}>
              <input type="checkbox" checked={importStatus === "due"} onChange={(e) => setImportStatus(e.target.checked ? "due" : "active")} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>Mark all as due</span>
                <span style={{ display: "block", fontSize: 12, color: T.textMuted, marginTop: 2 }}>Current members who owe their dues payment. Shows under the "Due" count with a "Mark paid" action.</span>
              </span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 11, cursor: "pointer", padding: "8px 0", borderTop: `1px solid ${T.border}` }}>
              <input type="checkbox" checked={importStatus === "lapsed"} onChange={(e) => setImportStatus(e.target.checked ? "lapsed" : "active")} style={{ width: 17, height: 17, accentColor: T.accent }} />
              <span>
                <span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>Mark all as lapsed</span>
                <span style={{ display: "block", fontSize: 12, color: T.textMuted, marginTop: 2 }}>Memberships that have expired and need renewing. Shows under "Lapsed" with a "Renew now" action.</span>
              </span>
            </label>
            <p style={tiny(T)}>These two are exclusive, choosing one clears the other. Leave both unchecked to import as active.</p>
          </Panel>
        {badDates.length > 0 && (
          <Panel T={T} title="Dates Hestia can’t read" head={<Badge T={T} tone={T.orange}>{badDates.length}</Badge>}>
            <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.55 }}>These are imported exactly as written, and Hestia treats them as if there were no date: no renewal reminders. Best to fix them in the spreadsheet first (12/31/2026 or 2026-12-31, with the full year), then choose the file again.</p>
            <p style={{ fontSize: 13, margin: 0 }}>{badDates.slice(0, 6).map((x) => `${x.who}: ${x.what} “${x.v}”`).join("; ")}{badDates.length > 6 ? `; and ${badDates.length - 6} more` : ""}</p>
          </Panel>
        )}
        {clashes.size > 0 && (
          <Panel T={T} title="Member numbers already in use" head={<Badge T={T} tone={T.orange}>{clashes.size}</Badge>}>
            <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 8px", lineHeight: 1.55 }}>Someone else already has these numbers, so these people come in without one. Hestia gives them the next free number when they next renew, or you can type one on their record.</p>
            <p style={{ fontSize: 13, margin: 0 }}>{[...clashes].slice(0, 12).map((r) => `${recName(r) || "(no name)"}: #${cleanNo(r)}`).join("; ")}{clashes.size > 12 ? `; and ${clashes.size - 12} more` : ""}</p>
          </Panel>
        )}
        {dups.length > 0 && (
          <Panel T={T} title="Possible duplicates" head={<Badge T={T} tone={T.orange}>Needs your decision</Badge>}>
            <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 12px" }}>These rows match a contact you already have. Nothing is merged automatically. Choose what to do with each.</p>
            {dups.map((r, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{recName(r) || "(no name)"}</div>
                  <div style={muted2(T)}>{r.email || "no email"} · matches an existing contact</div>
                </div>
                <button onClick={() => setDecisions({ ...decisions, [i]: "skip" })} style={{ ...btn(T, decisions[i] === "skip" || decisions[i] === undefined ? "primary" : "secondary", "sm") }}>Skip</button>
                <button onClick={() => setDecisions({ ...decisions, [i]: "new" })} style={{ ...btn(T, decisions[i] === "new" ? "primary" : "secondary", "sm") }}>Add as new</button>
              </div>
            ))}
          </Panel>
        )}
        <Panel T={T} title="New records" head={<Badge T={T} tone={T.green}>{fresh.length} will be added</Badge>}>
          {fresh.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No new records. Everything in the file matches existing contacts.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Name", "Email", isContacts ? "City" : "Level"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
              <tbody>
                {fresh.slice(0, 50).map((r, i) => (
                  <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                    <Td T={T} name>{recName(r)}</Td><Td T={T}>{r.email || "—"}</Td><Td T={T}>{isContacts ? (r.city || "—") : (r.level || "—")}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {fresh.length > 50 && <p style={tiny(T)}>Showing first 50 of {fresh.length}. All will be imported.</p>}
          {newCompanies.length > 0 && <p style={tiny(T)}>People in this file are linked to their company. {newCompanies.length === 1 ? "This company isn’t" : `These ${newCompanies.length} companies aren’t`} in Hestia yet and will be added too: {newCompanies.slice(0, 8).join(", ")}{newCompanies.length > 8 ? `, and ${newCompanies.length - 8} more` : ""}.</p>}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 16 }}>
            <button onClick={() => setStep(2)} style={btn(T, "secondary")}>Back</button>
            <button onClick={doImport} disabled={addedCount === 0} style={{ ...btn(T), opacity: addedCount ? 1 : 0.5 }}>Import {addedCount} record{addedCount === 1 ? "" : "s"}</button>
          </div>
        </Panel>
      </>)}

      {step === 4 && (
        <Panel T={T}>
          <div style={{ textAlign: "center", padding: "30px 20px" }}>
            <div style={{ width: 50, height: 50, borderRadius: "50%", background: T.green, color: "#fff", display: "grid", placeItems: "center", fontSize: 26, margin: "0 auto 12px" }}>✓</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800 }}>Import complete</div>
            <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{addedCount} record{addedCount === 1 ? "" : "s"} added. {Object.values(decisions).filter((d) => d === "skip").length + (dups.length - Object.values(decisions).filter((d) => d === "new").length >= 0 ? dups.length - Object.values(decisions).filter((d) => d === "new").length : 0)} duplicate{dups.length === 1 ? "" : "s"} skipped.</div>
            <button onClick={done} style={{ ...btn(T), marginTop: 18 }}>Back</button>
          </div>
        </Panel>
      )}
    </Page>
  );
}
// ── organization info: contact, address, social — feeds letterheads ──
// ── "Member" or "Supporter" (0.9.105) ──
// One word, used everywhere Hestia shows or prints member / membership (see lib/wording.js).
// The panel itself is data-noterm: it has to say both words as they are.
function MemberWordPanel({ T, orgInfo, setOrgInfo }) {
  const word = (orgInfo && orgInfo.memberWord) === "supporter" ? "supporter" : "member";
  const choose = (w) => setOrgInfo && setOrgInfo({ ...(orgInfo || {}), memberWord: w });
  const card = (w, title, sub) => (
    <button key={w} onClick={() => choose(w)} data-memberword={w} aria-pressed={word === w}
      style={{ flex: "1 1 240px", textAlign: "left", padding: "12px 14px", borderRadius: T.radiusMd, cursor: "pointer", border: `2px solid ${word === w ? T.accent : T.border}`, background: word === w ? T.accentSoft : T.surface, color: T.text }}>
      <div style={{ fontSize: 14.5, fontWeight: 800, color: word === w ? T.accent : T.text }}>{word === w ? "◉ " : "○ "}{title}</div>
      <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 3, lineHeight: 1.45 }}>{sub}</div>
    </button>
  );
  const h = { fontSize: 13, fontWeight: 800, color: T.text, margin: "14px 0 4px" };
  const p = { fontSize: 12.5, color: T.textMuted, lineHeight: 1.6, margin: "0 0 6px" };
  return (
    <div data-noterm>
    <Panel T={T} title="What to call the people who pay dues">
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {card("member", "Members", "“Members”, “membership”, “member cards” — Hestia’s usual wording.")}
        {card("supporter", "Supporters", "“Supporters”, “support”, “supporter cards” — on every screen, report, receipt and card.")}
      </div>
      <p style={{ ...p, marginTop: 10 }}>This changes the word only. Levels, dues, lists, renewal dates and every record stay exactly as they are, and you can switch back at any time. Board, committee and family members keep the word “member”, and the letters, emails and postcards you wrote are never reworded.</p>

      <div style={h}>The legal difference (Texas nonprofit corporations)</div>
      <p style={p}><strong>Members are a legal status, not a word.</strong> A Texas nonprofit corporation “may have one or more classes of members or may have no members” (Texas Business Organizations Code §22.151). If it has members, its certificate of formation or bylaws must name each class, say how members are elected or appointed, and set out their rights.</p>
      <p style={p}><strong>Legal members have rights.</strong> Whatever rights the certificate or bylaws give them — commonly voting for directors or on bylaw changes, a merger or dissolution. They can also demand in writing, stating a proper purpose, to inspect the corporation’s books and records relevant to that purpose (§22.351).</p>
      <p style={p}><strong>With no legal members, the board governs alone.</strong> People who pay yearly dues are then donors in a recognition program. Calling them “members” in that case can lead people to expect a vote or a right to inspect the records; that is why many nonprofits use “supporters” or “friends”.</p>
      <p style={p}><strong>The word in Hestia doesn’t change anyone’s legal status.</strong> If the Society’s bylaws create members, they keep their rights whatever Hestia calls them. Changing that means the board amending the bylaws or certificate of formation as they provide — and if members vote on amendments, with their approval.</p>

      <div style={h}>Taxes (IRS) — the same either way</div>
      <p style={p}>The IRS looks at what people get back, not the label. A payment over $75 that is partly for something in return (admission, a gift, discounts) needs the written disclosure Hestia’s receipts already give, using each level’s benefits value (Settings → Membership Levels). Benefits of an annual membership of $75 or less — free or reduced admission, shop discounts, low-cost members-only events — can be disregarded (Treas. Reg. §1.170A-13(f)(8)). That rule is written about “membership”; a supporter program set up the same way should be treated the same way, but confirm with your accountant.</p>

      <p style={{ ...p, marginTop: 10, color: T.textDim }}>General information, not legal advice. Before changing how you describe the people who pay dues, check the Society’s certificate of formation and bylaws and ask your attorney or accountant.</p>
    </Panel>
    </div>
  );
}
function OrgInfoEditor({ T, orgInfo, setOrgInfo }) {
  const o = orgInfo || DEFAULT_ORG_INFO;
  const set = (k, v) => setOrgInfo({ ...o, [k]: v });
  return (
    <>
      <Panel T={T} title="Organization">
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Your organization's details. These auto-fill your letterheads and appear on printed letters, invoices, and giving statements.</p>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <Field T={T} label="Organization name" value={o.name} onChange={(v) => set("name", v)} placeholder="Enter organization name here" w={2} />
          <Field T={T} label="EIN / Tax ID" value={o.ein || ""} onChange={(v) => set("ein", v)} w={1} />
          <Select T={T} label="Fiscal year starts" value={String(o.fiscalStartMonth || 1)} onChange={(v) => set("fiscalStartMonth", Number(v))} options={["January","February","March","April","May","June","July","August","September","October","November","December"].map((m, i) => ({ value: String(i + 1), label: m }))} w={1} />
        </div>
        <div style={{ marginBottom: 12 }}><Field T={T} label="Tagline (optional)" value={o.tagline || ""} onChange={(v) => set("tagline", v)} placeholder="e.g. Preserving our community's history since 1971" /></div>
      </Panel>
      <Panel T={T} title="Address">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <Field T={T} label="Address line 1" value={o.addr1 || ""} onChange={(v) => set("addr1", v)} w={2} />
          <Field T={T} label="Address line 2" value={o.addr2 || ""} onChange={(v) => set("addr2", v)} w={1} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="City" value={o.city || ""} onChange={(v) => set("city", v)} w={2} />
          <Field T={T} label="State" value={o.state || ""} onChange={(v) => set("state", v)} w={0.6} />
          <Field T={T} label="ZIP" value={o.zip || ""} onChange={(v) => set("zip", v)} w={1} />
        </div>
      </Panel>
      <Panel T={T} title="Contact">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Phone" value={o.phone || ""} onChange={(v) => set("phone", v)} onBlur={() => set("phone", fmtPhone(o.phone))} w={1} />
          <Field T={T} label="Email" value={o.email || ""} onChange={(v) => set("email", v)} w={1.4} />
          <Field T={T} label="Website" value={o.website || ""} onChange={(v) => set("website", v)} w={1.4} />
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 12 }}>
          <Field T={T} label="Join / renew online page" value={o.renewUrl || ""} onChange={(v) => set("renewUrl", v.trim())} placeholder="e.g. dickinsonhistoricalsociety.org/join" w={1} />
        </div>
        <p style={{ fontSize: 12, color: T.textMuted, margin: "6px 0 0" }}>Letters can print it with the {"{renew_url}"} field (the website is used when this is blank).</p>
      </Panel>
      <Panel T={T} title="Social media">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Field T={T} label="Facebook" value={o.facebook || ""} onChange={(v) => set("facebook", v)} w={1} />
          <Field T={T} label="Instagram" value={o.instagram || ""} onChange={(v) => set("instagram", v)} w={1} />
          <Field T={T} label="Other" value={o.other || ""} onChange={(v) => set("other", v)} w={1} />
        </div>
        <p style={tiny(T)}>Saved automatically as you type. Use Letters → Headers to choose which of these lines appear on each letterhead.</p>
      </Panel>
    </>
  );
}
// ── One-time fix-up: normalize legacy payment/donation date formats to ISO. ──
// Old code stored "Aug 12" (membership join flow — no year) and "Aug 12, 2026"
// (donation modals). Reports and giving statements filter on ISO strings, so
// those records silently fell out of every date range. Preview first — nothing
// changes until Apply; each converted record keeps its original text in
// dateOriginal so the change is reversible.
function DateFixups({ T, payments, setPayments, donations, setDonations, addActivity }) {
  const [preview, setPreview] = React.useState(null);
  const scan = () => {
    const check = (list) => { let fixable = 0, yearless = 0, ok = 0, none = 0; for (const r of (list || [])) { const raw = r.date; if (!raw) { none++; continue; } const iso = toISODate(raw); if (iso === raw) ok++; else if (iso) fixable++; else yearless++; } return { fixable, yearless, ok, none }; };
    setPreview({ pay: check(payments), don: check(donations) });
  };
  const apply = () => {
    const fix = (list) => (list || []).map((r) => { const iso = toISODate(r.date); return iso && iso !== r.date ? { ...r, date: iso, dateOriginal: r.date } : r; });
    setPayments && setPayments((prev) => fix(prev));
    setDonations && setDonations((prev) => fix(prev));
    addActivity && addActivity({ kind: "data_fixup", who: "System", desc: "Normalized payment/donation dates to ISO (each converted record keeps its original text as dateOriginal)." });
    setPreview(null);
  };
  const line = (label, s) => (
    <div style={{ fontSize: 13, color: T.text, display: "flex", gap: 14, flexWrap: "wrap" }}>
      <strong style={{ minWidth: 90 }}>{label}</strong>
      <span style={{ color: T.green }}>{s.ok} already standard</span>
      <span style={{ color: s.fixable ? T.orange : T.textMuted }}>{s.fixable} will be converted</span>
      <span style={{ color: s.yearless ? T.red : T.textMuted }}>{s.yearless} missing a year (left as-is)</span>
      {s.none > 0 && <span style={{ color: T.textMuted }}>{s.none} with no date</span>}
    </div>
  );
  const total = preview ? preview.pay.fixable + preview.don.fixable : 0;
  const yearless = preview ? preview.pay.yearless + preview.don.yearless : 0;
  return (
    <Panel T={T} title="Fix payment & donation dates">
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, marginTop: 0 }}>Earlier versions saved some payment and donation dates as text like “Aug 12” or “Aug 12, 2026”, which kept those records out of date-filtered reports and year-end giving statements. This converts every date it can to the standard format. Records dated without a year can't be converted automatically — open them and re-enter the date by hand.</p>
      {!preview && <button onClick={scan} style={btn(T, "secondary")}>Preview what would change</button>}
      {preview && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {line("Payments", preview.pay)}
          {line("Donations", preview.don)}
          <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
            <button onClick={() => setPreview(null)} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={apply} disabled={total === 0} style={{ ...btn(T), opacity: total === 0 ? 0.5 : 1 }}>{total === 0 ? "Nothing to convert" : `Convert ${total} date${total === 1 ? "" : "s"}`}</button>
          </div>
          {yearless > 0 && <div style={{ fontSize: 12, color: T.textMuted }}>The {yearless} record{yearless === 1 ? "" : "s"} missing a year stay exactly as they are — nothing is guessed.</div>}
        </div>
      )}
    </Panel>
  );
}
// ── Custom Fields editor (Settings) ──
function CustomFieldsEditor({ T, fields, setFields }) {
  const [editing, setEditing] = useState(null); // {id,label,type,options} or null
  const types = [{ value: "text", label: "Text" }, { value: "date", label: "Date" }, { value: "number", label: "Number" }, { value: "select", label: "Dropdown" }];
  const blank = () => ({ id: "cf" + Date.now(), label: "", type: "text", options: [] });
  const save = () => {
    if (!editing || !editing.label.trim()) return;
    const f = { ...editing, label: editing.label.trim(), options: (editing.options || []).map((o) => o.trim()).filter(Boolean) }; // no blank dropdown choices
    setFields((prev) => prev.some((x) => x.id === f.id) ? prev.map((x) => x.id === f.id ? f : x) : [...prev, f]);
    setEditing(null);
  };
  const remove = (id) => { const f = (fields || []).find((x) => x.id === id); appConfirm(`Delete the custom field \u201c${f ? f.label : ""}\u201d? It disappears from every contact's form. Values already entered stay in your data (and come back if you recreate the field), but they won't show.`).then((ok) => { if (ok) setFields((prev) => prev.filter((x) => x.id !== id)); }); };
  return (
    <Panel T={T} title="Custom Fields" head={<button onClick={() => setEditing(blank())} style={linkBtn(T)}>+ New field</button>}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 14px" }}>Define extra fields that appear on every contact. Changes apply immediately to the contact edit form.</p>
      {editing && (
        <div style={{ padding: 14, background: T.surfaceAlt, borderRadius: T.radiusMd, marginBottom: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <Field T={T} label="Field label" value={editing.label} onChange={(v) => setEditing({ ...editing, label: v })} w={2} />
            <Select T={T} label="Type" value={editing.type} onChange={(v) => setEditing({ ...editing, type: v })} options={types} w={1} />
          </div>
          {editing.type === "select" && (
            <div>
              <label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }}>Options (one per line)</label>
              <textarea value={(editing.options || []).join("\n")} onChange={(e) => setEditing({ ...editing, options: e.target.value.split("\n") })} rows={3} style={{ width: "100%", border: "1px solid " + T.border, borderRadius: T.radiusMd, background: T.surface, padding: "8px 10px", fontSize: 13, color: T.text, resize: "vertical", boxSizing: "border-box" }} />
            </div>
          )}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button onClick={() => setEditing(null)} style={btn(T, "secondary", "sm")}>Cancel</button>
            <button onClick={save} disabled={!editing.label.trim()} style={{ ...btn(T, "primary", "sm"), opacity: editing.label.trim() ? 1 : 0.5 }}>Save field</button>
          </div>
        </div>
      )}
      {(fields || []).length === 0 && !editing && <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No custom fields defined yet.</p>}
      {(fields || []).map((f) => (
        <div key={f.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 0", borderBottom: "1px solid " + T.border }}>
          <div><span style={{ fontWeight: 600, fontSize: 13.5 }}>{f.label}</span><span style={{ fontSize: 12, color: T.textMuted, marginLeft: 8 }}>{f.type}{f.type === "select" ? " (" + (f.options || []).filter(Boolean).length + " options)" : ""}</span></div>
          <div style={{ display: "flex", gap: 8 }}><button onClick={() => setEditing({ ...f })} style={linkBtn(T)}>Edit</button><button onClick={() => remove(f.id)} style={{ ...linkBtn(T), color: T.red }}>Delete</button></div>
        </div>
      ))}
    </Panel>
  );
}
// ── Theme tab: every theme drawn as a small picture of Hestia in its own colours ──
// Clicking a card applies it at once (the whole app is then the full-size preview).
function ThemeCard({ th, idx, dark, selected, onPick }) {
  const t = buildTheme(dark, th.id);
  const base = (dark ? DARK_BASES : LIGHT_BASES)[idx % 5];
  const bar = (w, c, h = 5) => <div style={{ width: w, height: h, borderRadius: 3, background: c }} />;
  return (
    <button type="button" onClick={onPick} aria-pressed={selected} title={`${th.label} — ${base.label}${selected ? " (in use)" : ""}`} data-theme={`${dark ? "dark" : "light"}:${th.id}`}
      style={{ padding: 0, cursor: "pointer", textAlign: "left", borderRadius: 12, overflow: "hidden", background: t.bg,
        border: selected ? `3px solid ${t.accent}` : `1px solid ${t.borderMid}`, boxShadow: selected ? `0 0 0 3px ${t.accentSoft}` : "none", fontFamily: t.fontBody }}>
      <div style={{ display: "flex", height: 92 }}>
        <div style={{ width: 46, background: t.surface, borderRight: `1px solid ${t.border}`, padding: "8px 6px", display: "flex", flexDirection: "column", gap: 6 }}>
          {bar("100%", t.accent, 7)}{bar("80%", t.textDim)}{bar("90%", t.textDim)}{bar("70%", t.textDim)}
        </div>
        <div style={{ flex: 1, padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ background: t.surface, border: `1px solid ${t.border}`, borderRadius: 6, padding: 6, display: "flex", flexDirection: "column", gap: 5 }}>
            {bar("70%", t.text, 6)}{bar("90%", t.textMuted, 4)}
            <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
              <div style={{ background: t.accent, borderRadius: 4, width: 30, height: 11 }} />
              <div style={{ background: t.accentSoft, border: `1px solid ${t.accentBorder}`, borderRadius: 8, width: 22, height: 9 }} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 4 }}>{bar(18, t.green, 4)}{bar(14, t.orange, 4)}{bar(10, t.red, 4)}</div>
        </div>
      </div>
      <div style={{ background: t.surface, borderTop: `1px solid ${t.border}`, padding: "7px 9px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: t.text }}>{th.label}</span>
          <span style={{ display: "block", fontSize: 11, color: t.textMuted }}>{base.label}</span>
        </span>
        {selected && <span style={{ fontSize: 11, fontWeight: 700, color: t.accent, whiteSpace: "nowrap" }}>{"✓"} In use</span>}
      </div>
    </button>
  );
}
function ThemePicker({ T, dark, setDark, accentTheme, setAccentTheme, navMode, setNavMode }) {
  const [mode, setMode] = useState(dark ? "dark" : "light"); // which set is shown (doesn't change the app until a card is picked)
  const [style, setStyle] = useState("All"); // background-style filter
  const isDark = mode === "dark";
  const bases = isDark ? DARK_BASES : LIGHT_BASES;
  const current = ACCENT_THEMES.find((th) => th.id === accentTheme) || ACCENT_THEMES[0];
  const currentIdx = ACCENT_THEMES.indexOf(current);
  const shown = ACCENT_THEMES.map((th, i) => ({ th, i })).filter(({ i }) => style === "All" || bases[i % 5].label === style);
  const pick = (id) => { setDark && setDark(isDark); setAccentTheme && setAccentTheme(id); };
  return (
    <>
      <Panel T={T} title="Theme">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 12px" }}>
          In use: <strong style={{ color: T.text }}>{current.label} {"\u2014"} {(dark ? DARK_BASES : LIGHT_BASES)[currentIdx % 5].label}</strong> ({dark ? "dark" : "light"}). Each card is a small picture of Hestia in that theme {"\u2014"} the menu, a panel, text, a button and the status colours. Click one to use it; the whole app changes straight away, and you can click another (or your old one) at any time.
        </p>
        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <div style={{ display: "flex", gap: 6 }} role="group" aria-label="Dark or light themes">
            <button onClick={() => { setMode("dark"); setStyle("All"); }} style={btn(T, isDark ? "primary" : "secondary", "sm")}>{"\u{1F319}"} Dark themes</button>
            <button onClick={() => { setMode("light"); setStyle("All"); }} style={btn(T, !isDark ? "primary" : "secondary", "sm")}>{"\u2600\uFE0F"} Light themes</button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }} role="group" aria-label="Background style">
            <span style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>Background:</span>
            {["All", ...bases.map((b) => b.label)].map((l) => <button key={l} onClick={() => setStyle(l)} style={btn(T, style === l ? "primary" : "secondary", "sm")}>{l}</button>)}
          </div>
        </div>
        <div data-testid="theme-grid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(178px, 1fr))", gap: 12 }}>
          {shown.map(({ th, i }) => <ThemeCard key={mode + th.id} th={th} idx={i} dark={isDark} selected={dark === isDark && current.id === th.id} onPick={() => pick(th.id)} />)}
        </div>
        <p style={{ fontSize: 12, color: T.textMuted, margin: "12px 0 0", lineHeight: 1.5 }}>Background styles: a dim, low-glare look or true black for dark rooms and OLED screens; warm cream, sand or bright daylight if white feels too harsh or too grey on your monitor.</p>
      </Panel>
      <Panel T={T} title="Menu layout">
        <div style={{ display: "flex", gap: 8, marginBottom: 6 }}>
          <button onClick={() => setNavMode && setNavMode("side")} style={btn(T, navMode === "side" ? "primary" : "secondary", "sm")}>{"\u25E7"} Side menu</button>
          <button onClick={() => setNavMode && setNavMode("top")} style={btn(T, navMode === "top" ? "primary" : "secondary", "sm")}>{"\u25A4"} Top menu</button>
        </div>
        <div style={{ fontSize: 12, color: T.textMuted }}>Choose whether the main navigation runs down the left side or across the top. (On narrow screens the menu is always a slide-out drawer.)</div>
      </Panel>
    </>
  );
}
// Settings side list (60): every tab id must appear in one group, or it can't be reached.
const SETTINGS_GROUPS = [
  ["Organization", ["org", "theme"]],
  ["Membership & giving", ["levels", "fields"]],
  ["Letters & printing", ["letters", "letterheads"]],
  ["Store", ["pos"]],
  ["Data & backup", ["data", "backup", "deleted"]],
  ["Alerts & Claude", ["notifications", "claude"]],
  ["About", ["about", "help"]],
];
function Settings({ T, contacts, setContacts, stock, setStock, inventory, setInventory, levels, setLevels, givingTiers, setGivingTiers, donations, setDonations, payments, setPayments, backupCfg, setBackupCfg, letterTemplates, setLetterTemplates, letterheads, setLetterheads, letterLogo, setLetterLogo, posSettings, setPosSettings, discounts, setDiscounts, orgInfo, setOrgInfo, contactTags, setContactTags, applyFullRestore, initialTab, onTabConsumed, navMode, setNavMode, dark, setDark, accentTheme, setAccentTheme, appIconURL, buildInfo, addActivity, customFields, setCustomFields }) {
  const [tab, setTab] = useState("org");
  const ctxS = React.useContext(HestiaCtx) || {};
  React.useEffect(() => { if (initialTab) { setTab(initialTab); onTabConsumed && onTabConsumed(); } }, [initialTab]);
    const tabs = [["org", "Organization"], ["theme", "Theme"], ["data", "Import & Export"], ["levels", "Membership Levels"], ["pos", "Point of Sale"], ["letters", "Letter Templates"], ["letterheads", "Letterheads"], ["notifications", "Notifications"], ["claude", "Claude"], ["deleted", "Recently deleted"], ["backup", "Backup & Restore"], ["about", "About"], ["fields", "Custom Fields"], ["help", "Help"]];
  // Apply a restored backup across all of Hestia's state (lossless — handled at the top level).
  const applyRestore = (wrapper) => { if (applyFullRestore) applyFullRestore(wrapper); };
  return (
    <Page T={T} title="Settings" help={HELP.settings} sub="Move data in and out, manage membership levels and letter templates, and protect data with backups.">
      {/* a grouped side list instead of 15 pill buttons (build list 60, after 0.9.116); narrow windows stack it above */}
      <div style={{ display: "flex", gap: 22, alignItems: "flex-start", flexWrap: "wrap" }}>
      <nav aria-label="Settings sections" data-settings-nav style={{ flex: "1 1 200px", maxWidth: 230, position: "sticky", top: 12 }}>
        {SETTINGS_GROUPS.map(([g, ids]) => (
          <div key={g} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, color: T.textDim, textTransform: "uppercase", letterSpacing: 0.6, padding: "0 10px 4px" }}>{g}</div>
            {ids.map((id) => { const t = tabs.find((x) => x[0] === id); if (!t) return null; const on = tab === id; return (
              <button key={id} onClick={() => setTab(id)} aria-current={on ? "page" : undefined}
                style={{ display: "block", width: "100%", textAlign: "left", border: "none", borderRadius: T.radiusSm, padding: "7px 10px", marginBottom: 1, fontSize: 13.5, fontWeight: on ? 700 : 500, background: on ? T.accentSoft : "transparent", color: on ? T.accent : T.text, cursor: "pointer", fontFamily: "inherit" }}>{t[1]}</button>); })}
          </div>))}
      </nav>
      <div style={{ flex: "999 1 560px", minWidth: 0 }}>
      {tab === "org" && <>
        <OrgInfoEditor T={T} orgInfo={orgInfo} setOrgInfo={setOrgInfo} />
        <MemberWordPanel T={T} orgInfo={orgInfo} setOrgInfo={setOrgInfo} />
      </>}
      {tab === "theme" && <ThemePicker T={T} dark={dark} setDark={setDark} accentTheme={accentTheme} setAccentTheme={setAccentTheme} navMode={navMode} setNavMode={setNavMode} />}
      {tab === "data" && <>
        <DataIO T={T} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} contactTags={contactTags} setContactTags={setContactTags} />
        <DateFixups T={T} payments={payments} setPayments={setPayments} donations={donations} setDonations={setDonations} addActivity={addActivity} />
      </>}
      {tab === "levels" && <><LevelsEditor T={T} levels={levels} setLevels={setLevels} contacts={contacts} setContacts={setContacts} /><RenewalDatesEditor T={T} orgInfo={orgInfo} setOrgInfo={setOrgInfo} levels={levels} /><GivingTiersEditor T={T} tiers={givingTiers} setTiers={setGivingTiers} /></>}
      {tab === "pos" && <POSSettings T={T} posSettings={posSettings} setPosSettings={setPosSettings} discounts={discounts} setDiscounts={setDiscounts} />}
      {tab === "letters" && <LetterTemplates T={T} templates={letterTemplates} setTemplates={setLetterTemplates} />}
      {tab === "letterheads" && (
        <>
          <Panel T={T} title="Letterheads">
            <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>The header block printed at the top of letters, invoices, and giving statements. Details come from Settings → Organization; each letterhead chooses which of them to show. The same editor is also on the Letters page under “Headers”.</p>
          </Panel>
          <LetterheadManager T={T} heads={letterheads || []} setLetterheads={setLetterheads} orgInfo={orgInfo} logo={letterLogo} setLogo={setLetterLogo} />
        </>
      )}
      {tab === "notifications" && <NotificationsSettings T={T} />}
      {tab === "claude" && <ClaudeSettings T={T} goHistory={() => ctxS.setPage && ctxS.setPage("history")} />}
      {tab === "backup" && <BackupRestore T={T} contacts={contacts} setContacts={setContacts} stock={stock} setStock={setStock} inventory={inventory} setInventory={setInventory} levels={levels} setLevels={setLevels} donations={donations} setDonations={setDonations} payments={payments} setPayments={setPayments} applyFullRestore={applyFullRestore} cfg={backupCfg} setCfg={setBackupCfg} />}
      {tab === "deleted" && <RecentlyDeleted T={T} />}
      {tab === "fields" && <CustomFieldsEditor T={T} fields={customFields || []} setFields={setCustomFields} />}
      {tab === "about" && <AboutPanel T={T} iconURL={appIconURL} buildInfo={buildInfo} />}
      {tab === "help" && <HelpOverview T={T} />}
      </div>
      </div>
    </Page>
  );
}
// ── Settings → Recently deleted: put back contacts, gifts, and payments ──
function RecentlyDeleted({ T }) {
  const ctx = React.useContext(HestiaCtx);
  const bin = ctx.deletedBin || [];
  const [kind, setKind] = useState("all");
  const shown = bin.filter((e) => kind === "all" || e.kind === kind);
  const icon = { contact: "👤", donation: "🎁", payment: "🎟️", event: "📅", document: "📄" };
  const restore = async (e) => {
    const r = ctx.binRestore(e.id);
    if (!r.ok) appAlert(r.msg);
  };
  const forever = async (e) => {
    if (await appConfirm(`Permanently delete ${e.label}? This one can’t be brought back.`)) ctx.binPurge(e.id);
  };
  const emptyAll = async () => {
    if (await appConfirm(`Permanently delete all ${bin.length} item(s) in Recently deleted? They can’t be brought back afterward (except from an older backup).`)) ctx.binEmpty();
  };
  return (
    <Panel T={T} title="Recently deleted" head={bin.length > 0 ? <button onClick={emptyAll} style={{ ...linkBtn(T), color: T.red }}>Empty</button> : null}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Deleted contacts, gifts, dues payments, events, and documents wait here until you restore them or empty this list. Nothing is cleared automatically. Restoring a contact also puts back their volunteer hours, shift sign-ups, event registrations, and spouse/family/organization links.</p>
      <div style={{ display: "flex", gap: 7, marginBottom: 12, flexWrap: "wrap" }}>
        {[["all", "All"], ["contact", "Contacts"], ["donation", "Gifts"], ["payment", "Payments"], ["event", "Events"], ["document", "Documents"]].map(([k, l]) => (
          <button key={k} onClick={() => setKind(k)} style={btn(T, kind === k ? "primary" : "secondary", "sm")}>{l} ({k === "all" ? bin.length : bin.filter((e) => e.kind === k).length})</button>
        ))}
      </div>
      {shown.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Nothing here.</p> : shown.map((e) => (
        <div key={e.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>{icon[e.kind] || ""} {e.label}</div>
            <div style={{ fontSize: 12, color: T.textMuted }}>Deleted {new Date(e.deletedAt).toLocaleString()}{e.kind === "contact" && e.related && (e.related.volHours || []).length ? ` · ${(e.related.volHours || []).length} volunteer-hour entries held` : ""}</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexShrink: 0 }}>
            <button onClick={() => restore(e)} style={btn(T, "secondary", "sm")}>Restore</button>
            <button onClick={() => forever(e)} style={{ ...linkBtn(T), color: T.red }}>Delete forever</button>
          </div>
        </div>
      ))}
    </Panel>
  );
}
// ── Settings → Help: a plain-language overview of the whole app (reuses the per-page HELP content) ──
// Full settings panel for notifications: master switches (enable, background,
// auto-start) plus per-category toggles with lead-time days.
function NotificationsSettings({ T }) {
  const [settings, setSettings] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const hasBridge = typeof window !== "undefined" && window.hestia && window.hestia.notifGetSettings;
  React.useEffect(() => { if (!hasBridge) return; window.hestia.notifGetSettings().then((s) => setSettings(s)); }, [hasBridge]);
  const save = async (patch) => {
    if (!hasBridge) return;
    const next = { ...settings, ...patch };
    setSettings(next); // optimistic
    setBusy(true);
    try { const applied = await window.hestia.notifSaveSettings(next); setSettings(applied); }
    finally { setBusy(false); }
  };
  const runNow = async () => {
    if (!hasBridge) return;
    setMsg("");
    const r = await window.hestia.notifRunNow();
    setMsg(r && r.new ? `Found ${r.new} new alert${r.new === 1 ? "" : "s"}.` : "Checked — nothing new.");
  };
  if (!hasBridge) return <Panel T={T} title="Notifications"><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Notifications and background running are available in the installed desktop app.</p></Panel>;
  if (!settings) return <Panel T={T} title="Notifications"><p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>Loading…</p></Panel>;
  const cat = (id, label, sub, hasLead) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: `1px solid ${T.border}` }}>
      <input type="checkbox" checked={!!settings[id]?.on} onChange={(e) => save({ [id]: { ...settings[id], on: e.target.checked } })} style={{ width: 16, height: 16, accentColor: T.accent }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, color: T.text, fontWeight: 600 }}>{label}</div>
        <div style={{ fontSize: 11.5, color: T.textMuted }}>{sub}</div>
      </div>
      {hasLead && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.textMuted }}>
          <input type="number" min="0" max="365" value={settings[id]?.days ?? ""} onChange={(e) => save({ [id]: { ...settings[id], days: e.target.value === "" ? 0 : Number(e.target.value) } })} style={{ width: 56, background: T.surfaceAlt, border: `1px solid ${T.border}`, color: T.text, borderRadius: 4, padding: "4px 6px", fontSize: 12 }} disabled={!settings[id]?.on} />
          <span>day{(settings[id]?.days || 0) === 1 ? "" : "s"} ahead</span>
        </label>
      )}
    </div>
  );
  return (
    <>
      <Panel T={T} title="Notifications">
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.enabled} onChange={(e) => save({ enabled: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Show Windows pop-up notifications</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>A desktop pop-up when something new needs your attention. The Notifications page and the count in the menu work either way.</div>
            </div>
          </label>
        </div>
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.runInBackground} onChange={(e) => save({ runInBackground: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Keep Hestia running in the background when you close the window</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Closing the window hides it to the system tray. To fully quit, right-click the tray icon and choose Quit.</div>
            </div>
          </label>
        </div>
        <div style={{ padding: "6px 0" }}>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={!!settings.autoStart} onChange={(e) => save({ autoStart: e.target.checked })} style={{ width: 16, height: 16, accentColor: T.accent, marginTop: 2 }} />
            <div>
              <div style={{ fontSize: 13.5, color: T.text, fontWeight: 700 }}>Launch Hestia when Windows starts</div>
              <div style={{ fontSize: 12, color: T.textMuted }}>Hestia opens minimized to the tray so notifications work without you having to remember to launch it.</div>
            </div>
          </label>
        </div>
        {busy && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>Saving…</div>}
      </Panel>

      <Panel T={T} title="What to notify about">
        {cat("renewalsSoon", "Membership renewals coming up", "Alerts for members whose renewal date is approaching.", true)}
        {cat("renewalsOverdue", "Memberships past their renewal date", "Alerts for lapsed members whose renewal date has passed.", false)}
        {cat("grantDeadlines", "Grant deadlines and report dates", "Report-due dates and any checklist item with a due date.", true)}
        {cat("documentsExpiring", "Documents at or near their expiry / review date", "From the Document Center's expiry field.", true)}
        {cat("tasksDue", "Tasks due soon", "Any open task with a due date approaching.", true)}
        {cat("donationsAckNeeded", "Donations awaiting a thank-you letter", "One reminder while there are unacknowledged donations.", false)}
        {cat("committeeReminders", "Committee meeting reminders", "Desktop alerts for the meeting reminders set on each committee.", false)}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          <button onClick={runNow} style={btn(T, "secondary", "sm")}>Check now</button>
          {msg && <span style={{ fontSize: 12, color: T.textMuted }}>{msg}</span>}
        </div>
      </Panel>

      <Panel T={T} title="How this works">
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 8px" }}>While Hestia is open it checks shortly after startup, a few seconds after you change something, and every hour. Everything it finds is listed on the Notifications page (🔔 in the menu). With pop-ups on, new ones also appear as a Windows notification.</p>
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 8px" }}>Snooze an alert for a day or a week (it comes back after the snooze), or dismiss it (that particular item won't nag again, but a new one will). Snoozed and dismissed alerts stay on their own tabs of the Notifications page, where you can bring them back.</p>
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: "0 0 8px" }}>Hestia also tells you there when an automatic backup, the copy to your second backup folder, or saving your changes fails. Those clear themselves once it works again.</p>
        <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.65, margin: 0 }}>Nothing is sent anywhere — all the tracking happens on this computer.</p>
      </Panel>
    </>
  );
}
// ── edit membership levels and dues ──
function LevelsEditor({ T, levels, setLevels, contacts, setContacts }) {
  // Members carry their level by NAME, so renaming a level moves its members with it (before
  // 0.9.91 a rename left every member on a level that no longer existed: $0 dues, missing from
  // level reports). Applied when you leave the name box, so typing through an intermediate name
  // ("Individual" on the way to "Individual Plus") is fine. A final name that duplicates
  // another level is refused and the old name restored.
  const edit = (i, patch) => setLevels(levels.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const startName = React.useRef({});
  const onNameFocus = (i) => { startName.current[i] = levels[i].name; };
  const onNameBlur = (i) => {
    const from = startName.current[i]; const to = (levels[i].name || "").trim(); delete startName.current[i];
    if (from === undefined || to === from) return;
    if (!to || levels.some((l, idx) => idx !== i && l.name === to)) {
      appAlert(to ? `There is already a level named \u201c${to}\u201d. The name was put back to \u201c${from}\u201d.` : "A level needs a name.");
      edit(i, { name: from }); return;
    }
    if (to !== levels[i].name) edit(i, { name: to });
    if (setContacts) setContacts((prev) => (prev || []).map((c) => c.level === from ? { ...c, level: to } : c));
  };
  const uniqueName = () => { let n = "New level", k = 2; while (levels.some((l) => l.name === n)) n = `New level ${k++}`; return n; };
  const add = () => setLevels([...levels, { name: uniqueName(), dues: 0, term: "1 year" }]);
  const remove = (i) => {
    const n = (contacts || []).filter((c) => c.level === levels[i].name).length;
    appConfirm(`Remove the \u201c${levels[i].name}\u201d level?${n ? ` ${n} member${n === 1 ? " is" : "s are"} on it and will keep it, but it won't be a configured level any more \u2014 their dues will show as $0 until you move them to another level.` : ""}`).then((ok) => { if (ok) setLevels(levels.filter((_, idx) => idx !== i)); });
  };
  return (
    <>
      <Panel T={T} title="Membership levels" head={<button onClick={add} style={btn(T, "primary", "sm")}>+ Add level</button>}>
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 14px", lineHeight: 1.55 }}>Set the levels your society offers and the dues for each. Changes apply the next time you record or renew a membership.</p>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5 }}>
          <thead><tr>{["Level name", "Dues", "Benefits value", "Term", "Reciprocal program", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
          <tbody>
            {levels.map((l, i) => (
              <tr key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                <td style={{ padding: "8px 10px" }}><input value={l.name} onFocus={() => onNameFocus(i)} onBlur={() => onNameBlur(i)} onChange={(e) => edit(i, { name: e.target.value })} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} /></td>
                <td style={{ padding: "8px 10px", width: 130 }}><span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><span style={{ color: T.textDim }}>$</span><input type="number" value={l.dues} onChange={(e) => edit(i, { dues: Number(e.target.value) })} style={{ width: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} /></span></td>
                <td style={{ padding: "8px 10px", width: 130 }} title="What members get back at this level (admission, shop discount, gifts) — used for the IRS wording on dues letters. Leave blank if the benefits are only token privileges."><span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}><span style={{ color: T.textDim }}>$</span><input type="number" min="0" aria-label={`Benefits value for ${l.name}`} value={l.benefitValue ?? ""} placeholder="0" onChange={(e) => edit(i, { benefitValue: e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0) })} style={{ width: 90, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} /></span></td>
                <td style={{ padding: "8px 10px", width: 150 }}>
                  <select value={l.term} onChange={(e) => edit(i, { term: e.target.value })} style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text }}>
                    <option value="1 year">1 year</option><option value="2 years">2 years</option><option value="lifetime">lifetime</option>
                  </select>
                </td>
                <td style={{ padding: "8px 10px", width: 140 }} title="If this level includes a reciprocal program (NARM, Time Travelers, ROAM…), type its name and it prints as a mark on this level's membership cards."><input aria-label={`Reciprocal program for ${l.name}`} value={l.reciprocal || ""} onChange={(e) => edit(i, { reciprocal: e.target.value })} placeholder="e.g. NARM" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none", boxSizing: "border-box" }} /></td>
                <td style={{ padding: "8px 10px", width: 80 }}><button onClick={() => remove(i)} style={{ ...linkBtn(T), color: T.red }}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <p style={tiny(T)}><strong>Benefits value</strong> is what a member gets back for their dues at that level (free admission, shop discount, a gift). The IRS treats dues of $75 or less with routine privileges as fully deductible; above that, the receipt has to say what the benefits are worth and how much is deductible. Put <code>{"{dues_tax_statement}"}</code> in a dues letter (for example “Thank you for renewing”) and Hestia writes the right sentence for each member’s level.</p>
      <p style={tiny(T)}>Renaming a level moves its members with it. Removing a level does not change members already on it; they keep their current level until you renew them onto a different one.</p>
    </>
  );
}
// ── when memberships renew: each member's anniversary, or one shared date for everyone ──
function RenewalDatesEditor({ T, orgInfo, setOrgInfo, levels }) {
  const o = orgInfo || DEFAULT_ORG_INFO;
  const set = (patch) => setOrgInfo({ ...o, ...patch });
  const shared = o.renewalMode === "shared";
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const month = Math.min(12, Math.max(1, Number(o.renewalMonth) || Number(o.fiscalStartMonth) || 1));
  const maxDay = new Date(2001, month, 0).getDate();
  const day = Math.min(maxDay, Math.max(1, Number(o.renewalDay) || 1));
  // a worked example with the first yearly level, as of today
  const lv = (levels || []).find((l) => termMonths(l.term) && termMonths(l.term) >= 12);
  const ex = lv ? (() => { const r = renewDateFor(lv.name, { levels }); const p = proratedDuesFor(lv.name, r, { levels }); return { r, p }; })() : null;
  const radio = (on, label, sub, click) => (
    <label onClick={click} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: `1px solid ${on ? T.accent : T.border}`, borderRadius: T.radiusMd, background: on ? T.accentSoft : "transparent", cursor: "pointer", marginBottom: 8 }}>
      <input type="radio" checked={on} onChange={click} style={{ marginTop: 3, accentColor: T.accent }} />
      <span><span style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>{label}</span><br /><span style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>{sub}</span></span>
    </label>
  );
  return (
    <Panel T={T} title="Renewal dates">
      {radio(!shared, "Each member’s own anniversary", "A membership renews one term after it’s paid. Renewing early continues from the current renewal date, so no time is lost.", () => set({ renewalMode: "anniversary" }))}
      {radio(shared, "Everyone renews on the same date", "New and renewing members are set to renew on the shared date. Someone joining partway through the year is offered prorated dues for the months left (it’s never applied automatically — you choose).", () => set({ renewalMode: "shared", renewalMonth: month, renewalDay: day }))}
      {shared && (
        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", margin: "6px 0 4px 34px", maxWidth: 360 }}>
          <Select T={T} label="Renewal month" value={MONTHS[month - 1]} onChange={(v) => set({ renewalMonth: MONTHS.indexOf(v) + 1 })} options={MONTHS} />
          <Select T={T} label="Day" value={String(day)} onChange={(v) => set({ renewalDay: Number(v) })} options={Array.from({ length: maxDay }, (_, i) => String(i + 1))} />
        </div>
      )}
      {ex && ex.r && <p style={{ ...tiny(T), marginTop: 10 }}>Example: a {lv.name} membership paid today renews {fmtDate(ex.r)}{ex.p ? `; prorated dues offered: ${money(ex.p.amount)} for ${ex.p.months} month${ex.p.months === 1 ? "" : "s"} (full ${money(ex.p.full)})` : ""}.</p>}
      <p style={tiny(T)}>This sets the suggested renewal date when you record or renew a membership (on a contact, the Membership page, or the register); you can always change the date before saving. Existing members’ renewal dates aren’t changed.</p>
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.border}` }}>
        <label style={{ fontSize: 12, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 }} htmlFor="grace-days">Grace period</label>
        <span style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 13, color: T.text }}>
          <input id="grace-days" type="number" min="0" max="365" value={o.graceDays ?? 30} onChange={(e) => set({ graceDays: Math.max(0, Math.min(365, Number(e.target.value) || 0)) })} style={{ width: 70, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "7px 10px", fontSize: 13.5, color: T.text, outline: "none" }} />
          days after the renewal date
        </span>
        <p style={tiny(T)}>Someone who pays within this many days of their renewal date has <strong>renewed</strong>; after it, they have <strong>rejoined</strong>. The Membership status review and the Dashboard use the same number to suggest when someone has lapsed. Statuses still never change on their own.</p>
      </div>
    </Panel>
  );
}
// ── Import past donations from CSV: map columns, match donors, review, then import ──
function DonationImport({ T, contacts, done }) {
  const ctx = React.useContext(HestiaCtx) || {};
  const [rows, setRows] = useState(null); const [head, setHead] = useState([]);
  const [map, setMap] = useState({});
  const [picks, setPicks] = useState({}); // row index → contact id ("" = keep the name only)
  const [include, setInclude] = useState({}); // row index → true to import a flagged duplicate
  const [thanked, setThanked] = useState(true);
  const FIELDS = [["name", "Donor name"], ["email", "Email"], ["amount", "Amount"], ["date", "Date"], ["fund", "Fund"], ["method", "Payment method"], ["check", "Check / reference"], ["note", "Note"]];
  const guess = (h) => { const x = h.toLowerCase().replace(/[^a-z]/g, "");
    if (/((?<!pa)id|no|number|num)$/.test(x) && !/check|ref|transaction/.test(x)) return ""; // "Gift ID" is not the amount
    if (/^(gift|donation)?(date|type|method|fund|notes?)$/.test(x)) return ({ date: "date", type: "method", method: "method", fund: "fund", note: "note", notes: "note" })[x.replace(/^(gift|donation)/, "")]; // "Gift Date", "Gift Type"
    return /email/.test(x) ? "email" : /amount|gift|total|value/.test(x) ? "amount" : /date|received/.test(x) ? "date" : /fund|designation|campaign/.test(x) ? "fund" : /method|type|tender|payment/.test(x) ? "method" : /check|ref|transaction/.test(x) ? "check" : /note|memo|comment/.test(x) ? "note" : /name|donor|contact|from/.test(x) ? "name" : ""; };
  const onFile = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; readCSVText(f).then((text) => { const all = parseCSV(text); if (!all.length) return; const h = all[0]; setHead(h); const m = {}; h.forEach((col, i) => { const g = guess(col); if (g && m[g] === undefined) m[g] = i; }); setMap(m); setRows(all.slice(1)); }).catch(() => appAlert("Could not read that file.")); };
  const cell = (r, k) => map[k] === undefined || map[k] === "" ? "" : String(r[map[k]] || "").trim();
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const parsed = (rows || []).map((r, i) => {
    const amount = Number(String(cell(r, "amount")).replace(/[$,\s]/g, "")) || 0;
    const date = importDate(cell(r, "date")) || "";
    const em = cell(r, "email").toLowerCase(); const nm = cell(r, "name");
    const byEmail = em ? contacts.filter((c) => (c.email || "").toLowerCase() === em || (c.altEmail || "").toLowerCase() === em) : [];
    const byName = nm ? contacts.filter((c) => norm(fullName(c)) === norm(nm) || (c.org && norm(c.org) === norm(nm))) : [];
    const auto = byEmail.length === 1 ? byEmail[0] : byName.length === 1 ? byName[0] : null;
    const cid = picks[i] !== undefined ? picks[i] : (auto ? auto.id : "");
    const c = cid ? contacts.find((x) => x.id === cid) : null;
    const dup = (ctx.donations || []).some((d) => (toISODate(d.date) || d.date) === date && Math.abs((Number(d.amount) || 0) - amount) < 0.005 && (c ? d.contactId === c.id : norm(d.contact) === norm(nm)));
    return { i, r, amount, date, nm, c, how: picks[i] !== undefined ? "chosen" : byEmail.length === 1 ? "email" : byName.length === 1 ? "name" : (byEmail.length + byName.length) > 1 ? "several" : "none", dup, ok: amount > 0 && !!date && !!(c || nm) };
  });
  const toImport = parsed.filter((x) => x.ok && (!x.dup || include[x.i]));
  const run = () => appConfirm(`Import ${toImport.length} gift${toImport.length === 1 ? "" : "s"} totalling ${money(toImport.reduce((a, x) => a + x.amount, 0))}?${thanked ? "\n\nThey\u2019ll be marked as already thanked, so they don\u2019t fill the thank-you list." : ""}`).then((ok) => {
    if (!ok) return;
    const fundsOk = new Set(fundNames(ctx.orgInfo));
    const list = toImport.map((x, n) => ({ id: "d" + Date.now() + n + Math.random().toString(36).slice(2, 4), contact: x.c ? fullName(x.c) : x.nm, ...(x.c ? { contactId: x.c.id } : {}), anonymous: false, amount: x.amount, fund: cell(x.r, "fund") || "General", method: cell(x.r, "method") || "Other", date: x.date, note: [cell(x.r, "check") && `Ref ${cell(x.r, "check")}`, cell(x.r, "note")].filter(Boolean).join(" \u00b7 ") || undefined, ack: thanked, imported: todayISO() }));
    ctx.setDonations((prev) => [...list, ...(prev || [])]);
    const newFunds = Array.from(new Set(list.map((d) => d.fund))).filter((f) => !fundsOk.has(f));
    appAlert(`Imported ${list.length} gift${list.length === 1 ? "" : "s"}.${newFunds.length ? ` New fund name${newFunds.length === 1 ? "" : "s"} found: ${newFunds.join(", ")} \u2014 add ${newFunds.length === 1 ? "it" : "them"} under Giving \u2192 Funds if you want ${newFunds.length === 1 ? "it" : "them"} in the list.` : ""}`).then(done);
  });
  const inp = { border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "5px 7px", fontSize: 12.5, color: T.text };
  return (
    <Panel T={T} title="Import donations" head={<button onClick={done} style={linkBtn(T)}>Cancel</button>}>
      {!rows ? <>
        <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 10px" }}>Choose a CSV file with one gift per row. It needs at least an amount, a date, and a donor name or email.</p>
        <input type="file" accept=".csv,text/csv" aria-label="Donations CSV file" onChange={onFile} />
      </> : <>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          {FIELDS.map(([k, l]) => <label key={k} style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600 }}>{l}<br /><select aria-label={`Column for ${l}`} value={map[k] ?? ""} onChange={(e) => setMap({ ...map, [k]: e.target.value === "" ? "" : Number(e.target.value) })} style={inp}><option value="">(none)</option>{head.map((h, i) => <option key={i} value={i}>{h}</option>)}</select></label>)}
        </div>
        <div style={{ maxHeight: 380, overflow: "auto", border: `1px solid ${T.border}`, borderRadius: T.radiusMd }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead><tr>{["", "Date", "Amount", "In the file", "Contact", "Matched by"].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>{parsed.map((x) => (
              <tr key={x.i} style={{ borderBottom: `1px solid ${T.border}`, opacity: x.ok && (!x.dup || include[x.i]) ? 1 : 0.55 }}>
                <Td T={T}>{!x.ok ? <span style={{ color: T.red }}>skip</span> : x.dup ? <label title="Same donor, date and amount as a gift already in Hestia"><input type="checkbox" checked={!!include[x.i]} onChange={(e) => setInclude({ ...include, [x.i]: e.target.checked })} /> duplicate?</label> : "\u2713"}</Td>
                <Td T={T}>{x.date ? fmtDate(x.date) : <span style={{ color: T.red }}>no date</span>}</Td><Td T={T}>{x.amount ? money(x.amount) : <span style={{ color: T.red }}>no amount</span>}</Td>
                <Td T={T}>{x.nm || cell(x.r, "email")}</Td>
                <Td T={T}><select aria-label={`Contact for row ${x.i + 1}`} value={x.c ? x.c.id : ""} onChange={(e) => setPicks({ ...picks, [x.i]: e.target.value })} style={{ ...inp, maxWidth: 200 }}><option value="">{x.nm ? `Keep name only (${x.nm})` : "\u2014"}</option>{contacts.slice().sort((a, b) => fullName(a).localeCompare(fullName(b))).map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}</select></Td>
                <Td T={T}><span style={{ color: x.how === "several" || x.how === "none" ? T.orange : T.textMuted }}>{({ email: "email", name: "exact name", chosen: "your choice", several: "several possible \u2014 pick one", none: "no match" })[x.how]}</span></Td>
              </tr>))}</tbody>
          </table>
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginTop: 10, color: T.text }}><input type="checkbox" checked={thanked} onChange={(e) => setThanked(e.target.checked)} /> These gifts were already thanked (keep them off the thank-you list)</label>
        <div style={{ marginTop: 12 }}><button onClick={run} disabled={!toImport.length} style={{ ...btn(T), opacity: toImport.length ? 1 : 0.5 }}>Import {toImport.length} gift{toImport.length === 1 ? "" : "s"}</button></div>
      </>}
    </Panel>
  );
}
// Marked as UTF-8 (the first character), as Hestia's report exports are: without it Excel shows "José" as
// "JosÃ©", and saving that file and importing it again would store the damaged names.
const downloadCSV = (name, text) => downloadText(name, "\uFEFF" + text);
function DataIO({ T, contacts, setContacts, saveContact, stock, setStock, inventory, contactTags, setContactTags }) {
  const [importer, setImporter] = useState(null); // 'members' | 'contacts' | 'catalog'
  const [kindId, setKindId] = useState("contacts");
  const members = contacts.filter((c) => c.level);

  // planned gift / volunteer check fields flattened into columns for export
  const ioctx = React.useContext(HestiaCtx) || {};
  const cfs = ioctx.customFields || [];
  const nameOf = (id) => { const x = id && contacts.find((y) => y.id === id); return x ? fullName(x) : ""; };
  // links and custom fields flattened into readable columns ("custom: Label")
  const extra = (c) => ({ spouse: nameOf(c.spouseId), coveredBy: nameOf(c.familyOf), familyMembers: contacts.filter((x) => x.familyOf === c.id).map(fullName).join("; "),
    organizations: (c.orgLinks || []).map((l) => [nameOf(l.contactId), l.title || l.role].filter(Boolean).join(" \u2014 ")).filter(Boolean).join("; "),
    ...Object.fromEntries(cfs.map((f) => ["custom: " + f.label, customFieldValue(c, f)])) });
  const LINK_COLS = ["memberNo", "addressee", "salutation", "noSolicit", "spouse", "coveredBy", "familyMembers", "organizations"];
  const flat = (c) => ({ ...c, ...extra(c), plannedStatus: c.planned && c.planned.status || "", plannedType: c.planned && c.planned.type || "", legacySociety: c.planned && c.planned.legacySociety ? "yes" : "", giftMembershipFrom: c.giftedBy && c.giftedBy.name || "", bgCheckDate: c.vol && c.vol.bgCheckDate || "", bgCheckExpires: c.vol && c.vol.bgCheckExpires || "" });
  const exportContacts = () => downloadCSV("hestia-contacts.csv", toCSV(contacts.map(flat), ["prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "level", "status", "joined", "renews", "commPref", "emailOptOut", "notes", "duesOverride", "plannedStatus", "plannedType", "legacySociety", "giftMembershipFrom", "bgCheckDate", "bgCheckExpires", ...LINK_COLS, ...cfs.map((f) => "custom: " + f.label)]));
  const exportMembers = () => downloadCSV("hestia-memberships.csv", toCSV(members.map(flat), ["prefix", "first", "preferred", "last", "suffix", "org", "type", "email", "altEmail", "cell", "work", "landline", "level", "status", "joined", "renews", "addr1", "addr2", "city", "state", "zip", "addressBad", "deceased", "tags", "commPref", "emailOptOut", "notes", "duesOverride", "giftMembershipFrom", ...LINK_COLS, ...cfs.map((f) => "custom: " + f.label)]));
  const exportDonations = () => downloadCSV("hestia-donations.csv", toCSV((ioctx.donations || []).map((d) => ({ ...d, memberNo: ((contacts.find((c) => c.id === d.contactId) || {}).memberNo) || "", inkind: d.inkind ? "yes" : "", ack: d.ack ? "yes" : "", anonymous: d.anonymous ? "yes" : "" })), ["date", "contact", "memberNo", "amount", "fund", "method", "checkNumber", "note", "receiptNo", "appealId", "anonymous", "inkind", "desc", "tribute", "honoree", "softCredit", "ack", "ackDate"]));
  const exportCatalog = () => downloadCSV("hestia-catalog.csv", toCSV(stock, ["code", "name", "cat", "price", "stock"]));
  const exportInventory = () => downloadCSV("hestia-inventory.csv", toCSV(inventory || [], ["name", "cat", "location", "qty", "value", "acquired", "source", "vendor", "receipt", "notes"]));

  if (importer === "donations") return <DonationImport T={T} contacts={contacts} done={() => setImporter(null)} />;
  if (importer === "catalog") return <CatalogImport T={T} stock={stock} setStock={setStock} done={() => setImporter(null)} />;
  if (importer === "members" || importer === "contacts")
    return <CSVImport T={T} mode={importer} contacts={contacts} contactTags={contactTags} setContactTags={setContactTags} saveContact={(c) => setContacts((prev) => prev.some((x) => x.id === c.id) ? prev.map((x) => x.id === c.id ? c : x) : [...prev, c])} done={() => setImporter(null)} />;

  const kinds = [
    { id: "contacts", icon: "🗂️", title: "Contacts", desc: "Bring your full contact list in from a spreadsheet or another system, or export everyone for backup or a mail house.", canImport: true, onImport: () => setImporter("contacts"), onExport: exportContacts, note: "Import flags possible duplicates for your review and never merges automatically." },
    { id: "members", icon: "🎟️", title: "Memberships", desc: "Import members with their level and join date, or export the current membership list.", canImport: true, onImport: () => setImporter("members"), onExport: exportMembers, note: "Imported people are tagged as members. Duplicates are flagged, never merged." },
    { id: "catalog", icon: "🧾", title: "Shop catalog", desc: "Import products and stock counts, or export your catalog with current inventory.", canImport: true, onImport: () => setImporter("catalog"), onExport: exportCatalog, note: "Columns: code, name, category, price, stock. The same shape imports cleanly." },
    { id: "donations", icon: "\u{1F381}", title: "Donations", desc: "Bring in past gifts from a spreadsheet (an old system, a bank or online-giving export), or export every gift.", canImport: true, onImport: () => setImporter("donations"), onExport: exportDonations, note: "Each row is matched to a contact by email, then by exact name. You see every match, can fix it, and possible duplicates (same donor, date and amount as a gift already in Hestia) are left out unless you tick them." },
    { id: "inventory", icon: "📦", title: "Supplies and Equipment", desc: "Export the society's owned-asset inventory for insurance, audits, or grant reporting. Add items with photos under Supplies and Equipment.", canImport: false, onExport: exportInventory, note: "Photos and receipts stay in Hestia; the CSV holds the item details and quantities." },
  ];
  const k = kinds.find((x) => x.id === kindId) || kinds[0];

  return (
    <>
      <div style={{ display: "flex", gap: 12, marginBottom: 16, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div style={{ width: 260 }}>
          <Select T={T} label="What to import or export" value={k.title} onChange={(title) => { const found = kinds.find((x) => x.title === title); if (found) setKindId(found.id); }} options={kinds.map((x) => x.title)} />
        </div>
      </div>
      <Panel T={T} title={<span style={{ display: "flex", alignItems: "center", gap: 9 }}><span style={{ fontSize: 20 }}>{k.icon}</span>{k.title}</span>}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>{k.desc}</p>
        <div style={{ display: "flex", gap: 9 }}>
          {k.canImport && <button onClick={k.onImport} style={{ ...btn(T, "secondary"), flex: 1 }}>Import CSV</button>}
          <button onClick={k.onExport} style={{ ...btn(T), flex: k.canImport ? 1 : "0 0 auto" }}>Export CSV</button>
        </div>
        <p style={tiny(T)}>{k.note}</p>
      </Panel>
      <Panel T={T} title="About these files">
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: 0 }}>Exports here are plain CSV you can open in any spreadsheet: contacts, memberships, catalog, and inventory. For donations and payments, use Reports → Financial → Accounting export, or Export CSV in any report's print preview. Settings → Backup & Restore makes a complete copy of everything.</p>
      </Panel>
    </>
  );
}
// ── where the data file lives (this computer, or a shared folder) ──
function DataLocationPanel({ T }) {
  const [loc, setLoc] = useState(null);
  const refresh = React.useCallback(async () => { try { setLoc(await window.hestia.getDataLocation()); } catch {} }, []);
  React.useEffect(() => { refresh(); }, [refresh]);
  const switchTo = async () => {
    const r = await window.hestia.chooseDataFolder();
    if (!r || !r.ok) return;
    let mode;
    if (r.existing) {
      const ok = await appConfirm(`That folder already has Hestia data${r.existing.contacts != null ? ` (${r.existing.contacts} contacts, last saved ${new Date(r.existing.modified).toLocaleString()})` : ""}.\n\nSwitch THIS computer to use that data? What’s on this computer now is left untouched as a fallback, but Hestia will stop showing it.`);
      if (!ok) return; mode = "use";
    } else {
      const ok = await appConfirm(`Copy this computer’s Hestia data, with its stored documents and attachments, into:\n${r.dir}\n\nand use it from there from now on? Other computers can then point at the same folder.\n\nOnly one computer can make changes at a time — if Hestia is already open somewhere else, the next one opens read-only until the first is closed.`);
      if (!ok) return; mode = "copy";
    }
    if (GET_SNAPSHOT && window.hestia.saveSync) await window.hestia.saveSync(GET_SNAPSHOT()); // flush first
    const res = await window.hestia.setDataFolder(r.dir, mode);
    if (!res || !res.ok) { appAlert("Couldn’t switch: " + ((res && res.error) || "unknown error")); return; }
    window.location.reload();
  };
  const backHome = async () => {
    const ok = await appConfirm("Stop using the shared folder and go back to the data stored on this computer?\n\nThe shared data is not deleted. Changes made in the shared folder since you switched will NOT be on this computer’s copy — make a backup first if you need them.");
    if (!ok) return;
    if (GET_SNAPSHOT && window.hestia.saveSync) await window.hestia.saveSync(GET_SNAPSHOT());
    const res = await window.hestia.setDataFolder(null, "use");
    if (res && res.ok) window.location.reload(); else appAlert("Couldn’t switch back: " + ((res && res.error) || "unknown error"));
  };
  if (!loc) return null;
  return (
    <Panel T={T} title="Where your data lives" head={<span style={{ fontSize: 22 }}>🗂️</span>}>
      <div style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55 }}>
        {loc.shared ? <>This computer uses a <strong style={{ color: T.text }}>shared data folder</strong>:</> : <>Data is stored on <strong style={{ color: T.text }}>this computer</strong>:</>}
        <div style={{ fontFamily: "monospace", fontSize: 12, color: T.text, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusSm, padding: "6px 9px", margin: "6px 0 10px", wordBreak: "break-all" }}>{loc.dir}</div>
      </div>
      <p style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.55, margin: "0 0 10px" }}>To use Hestia on two computers (front desk and office), put the data in a folder both can reach — a network share works best. Only one computer can make changes at a time; the other opens read-only and says who has it open. Stored documents and attachments go along, unless you chose a documents folder of your own in the Document Center.</p>
      <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
        <button onClick={switchTo} style={btn(T, "secondary")}>{loc.shared ? "Use a different folder…" : "Move data to a shared folder…"}</button>
        {loc.shared && <button onClick={backHome} style={btn(T, "secondary")}>Go back to this computer’s copy</button>}
      </div>
      <p style={tiny(T)}>With OneDrive or Google Drive, close Hestia on one computer and let the folder finish syncing before opening it on the other — those services can’t lock files across computers the way a network share can.</p>
    </Panel>
  );
}
// ── optional password to open Hestia ──
function AppLockPanel({ T }) {
  const [enabled, setEnabled] = useState(false);
  const [cur, setCur] = useState(""); const [nw, setNw] = useState(""); const [nw2, setNw2] = useState("");
  const [msg, setMsg] = useState("");
  const { setAppLockOn } = React.useContext(HestiaCtx) || {};
  const refresh = React.useCallback(async () => { try { const r = await window.hestia.appLockStatus(); setEnabled(!!(r && r.enabled)); if (setAppLockOn) setAppLockOn(!!(r && r.enabled)); } catch {} }, [setAppLockOn]);
  React.useEffect(() => { refresh(); }, [refresh]);
  const save = async (turnOff) => {
    setMsg("");
    if (!turnOff) {
      if (nw.length < 6) { setMsg("Use at least 6 characters."); return; }
      if (nw !== nw2) { setMsg("The two new passwords don’t match."); return; }
    }
    const r = await window.hestia.appLockSet(cur, turnOff ? "" : nw);
    if (!r || !r.ok) { setMsg((r && r.error) || "Couldn’t save."); return; }
    setCur(""); setNw(""); setNw2(""); await refresh();
    setMsg(turnOff ? "Password removed. Hestia opens without one." : "Saved. Hestia will ask for this password every time it opens, and when you click Lock.");
  };
  const fs = { width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, background: T.surfaceAlt, padding: "8px 10px", fontSize: 13.5, color: T.text, outline: "none" };
  return (
    <Panel T={T} title="Password to open Hestia" head={<Badge T={T} tone={enabled ? T.green : T.textMuted}>{enabled ? "On" : "Off"}</Badge>}>
      <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Asks for a password when Hestia starts, so someone at a shared front-desk computer can’t browse donors and giving. Separate from the Password Vault’s own password.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 640 }}>
        {enabled && <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Current password</label><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} style={fs} /></div>}
        <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>{enabled ? "New password" : "Password"}</label><input type="password" value={nw} onChange={(e) => setNw(e.target.value)} style={fs} /></div>
        <div style={{ flex: "1 1 180px" }}><label style={{ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 }}>Type it again</label><input type="password" value={nw2} onChange={(e) => setNw2(e.target.value)} style={fs} /></div>
      </div>
      <div style={{ display: "flex", gap: 9, marginTop: 12, flexWrap: "wrap" }}>
        <button onClick={() => save(false)} style={btn(T)}>{enabled ? "Change password" : "Turn on"}</button>
        {enabled && <button onClick={() => save(true)} style={btn(T, "secondary")}>Turn off (needs current password)</button>}
      </div>
      {msg && <p style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>{msg}</p>}
      <p style={tiny(T)}>Forgotten password: it can’t be recovered from inside Hestia. Delete the file app-lock.json from Hestia’s folder in AppData\Roaming (Settings → Backup shows the folder) to remove it — your data is not affected. This screens the app; it doesn’t encrypt the data file, which Windows protects through your user account.</p>
    </Panel>
  );
}
function BackupRestore({ T, contacts, setContacts, stock, setStock, inventory, setInventory, levels, setLevels, donations, setDonations, payments, setPayments, applyFullRestore, cfg, setCfg }) {
  const [preview, setPreview] = useState(null); // parsed backup awaiting confirmation
  const fileRef = React.useRef(null);
  const desktop = typeof window !== "undefined" && window.hestia && window.hestia.isDesktop;

  // Scheduled-backup config (merged in from the old Scheduled Backups tab).
  const c = cfg || { enabled: true, frequency: "daily", keep: 30, lastRun: null };
  const set = (patch) => setCfg && setCfg({ ...c, ...patch });
  const on = c.enabled;

  // Real automatic backups on disk (no fake seed list anymore).
  const [autoBackups, setAutoBackups] = useState([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const refresh = React.useCallback(async () => {
    if (desktop && window.hestia.listBackups) { try { setAutoBackups(await window.hestia.listBackups()); } catch {} }
  }, [desktop]);
  React.useEffect(() => { refresh(); }, [refresh]);

  // A manual backup is the SAME object autosave writes — every collection and
  // setting. (Before 0.9.89 it held only contacts, catalog, inventory, levels,
  // donations and payments, so events, grants, volunteer hours, tasks, letters,
  // the activity log and settings were missing from manual backup files.)
  const buildPayload = () => {
    const snap = GET_SNAPSHOT ? GET_SNAPSHOT() : { app: "Hestia", version: 1, data: { contacts, catalog: stock, inventory, levels, donations, payments } };
    return JSON.stringify({ ...snap, created: new Date().toISOString(), note: "Full Hestia backup." });
  };
  const [bstatus, setBstatus] = useState(null);
  const refreshStatus = React.useCallback(async () => { if (desktop && window.hestia.backupStatus) { try { setBstatus(await window.hestia.backupStatus()); } catch {} } }, [desktop]);
  React.useEffect(() => { refreshStatus(); }, [refreshStatus]);
  const chooseOffsite = async () => {
    if (!desktop || !window.hestia.chooseBackupFolder) return;
    const r = await window.hestia.chooseBackupFolder();
    if (r && r.error) { appAlert(r.error); return; }
    if (r && r.ok) { set({ offsiteDir: r.dir }); setMsg("Second backup location set. The next automatic backup will be copied there too."); }
  };

  const makeBackup = async () => {
    const json = buildPayload();
    if (desktop && window.hestia.backup) { const res = await window.hestia.backup(json); if (res && res.ok) setMsg("Backup file saved."); else if (res && res.error) appAlert("The backup file was NOT saved: " + res.error); }
    else downloadText(`hestia-backup-${todayISO()}.json`, json, "application/json");
  };
  // On the desktop the save dialog lets you pick a USB drive or cloud folder,
  // and the file is a full .zip (documents + vault included).
  const offsiteCopy = () => {
    if (desktop && window.hestia.backup) { makeBackup(); return; }
    const json = buildPayload();
    downloadText(`hestia-offsite-${todayISO()}.json`, json, "application/json");
  };
  const backupNow = async () => {
    if (!desktop) { setMsg("Automatic backups run in the installed desktop app."); return; }
    setBusy(true); setMsg("");
    try {
      const res = await window.hestia.autoBackupNow(Number(c.keep) || 30, c.offsiteDir || null);
      if (res.ok) {
        set({ lastRun: new Date(res.time).toISOString() });
        setMsg((res.milestone ? "Saved as this month's milestone too. " : "") + (res.milestoneError ? res.milestoneError + " " : "") + (res.offsite ? (res.offsite.ok ? "Backup saved here and copied to your second location." : "Backup saved on this computer, but the copy to your second location failed: " + res.offsite.error) : "Backup saved."));
        await refresh(); await refreshStatus();
      }
      else setMsg("Could not back up: " + (res.error || "unknown error"));
    } finally { setBusy(false); }
  };
  // Before replacing everything, save what's here now as an automatic backup, so restoring the
  // wrong file can itself be undone from the list below. (Was: replaced with no copy kept.)
  const safetyBackup = async () => {
    // read-only (another computer has the data): the restored data would never be saved, but the
    // backup's documents and vault would have been written over the current ones
    const loc = desktop && window.hestia.getDataLocation ? await window.hestia.getDataLocation().catch(() => null) : null;
    if (loc && loc.readOnly) { await appAlert("Hestia is open read-only on this computer (another computer is using the data), so a backup can’t be restored here right now. Nothing was changed."); return false; }
    if (!desktop || !window.hestia.autoBackupNow) return true;
    if (GET_SNAPSHOT && window.hestia.saveSync) { try { await window.hestia.saveSync(GET_SNAPSHOT()); } catch { /* backup below still copies the last saved file */ } } // flush unsaved edits first
    const r = await window.hestia.autoBackupNow(Number(c.keep) || 30, null).catch((e) => ({ ok: false, error: String(e) }));
    if (r && r.ok) { await refresh(); return true; }
    return appConfirm(`Hestia couldn't save a copy of your current data first (${(r && r.error) || "unknown error"}). Restore anyway? Anything entered since that backup will be lost.`);
  };
  // Document files and the password vault inside a .zip are written only now, after the
  // confirm and the safety backup (opening a backup used to write them immediately).
  const restoreFilesOf = async (res) => {
    if (!res || !res.token || !window.hestia.restoreFiles) return "";
    const f = await window.hestia.restoreFiles(res.token).catch((e) => ({ ok: false, error: String(e) }));
    if (!f || !f.ok) return " The documents and password vault in it could NOT be restored: " + ((f && f.error) || "unknown error") + ".";
    return (f.vaultRestored ? " The password vault was restored too. Open it with the vault password that was in use when the backup was made." : "") + (f.docsFailed ? ` ${f.docsFailed} document file(s) couldn't be written.` : "");
  };
  const restoreOne = async (name) => {
    if (!desktop || !await appConfirm("Restore from this backup? It replaces everything currently in Hestia, including the password vault if the backup has one. Your current data is saved as an automatic backup first, so you can go back.")) return;
    // read it first: the safety backup below may prune the oldest backup file
    const res = await window.hestia.restoreAutoBackup(name).catch((e) => ({ ok: false, error: String(e) }));
    if (!res || !res.ok || !res.data) { setMsg("Could not restore that backup" + (res && res.error ? ": " + res.error : ".")); return; }
    if (!await safetyBackup()) return;
    if (applyFullRestore) applyFullRestore(res.data);
    setMsg("Restored." + await restoreFilesOf(res) + " Your data from just before the restore is saved in Recent automatic backups.");
  };
  const clearAll = async () => {
    if (!desktop) { setMsg("Backups live in the installed desktop app."); return; }
    const nMile = autoBackups.filter((b) => b.kind === "milestone").length;
    if (!await appConfirm(`Delete all ${autoBackups.length} automatic backup file(s)${nMile ? `, including ${nMile} milestone backup${nMile === 1 ? "" : "s"}` : ""}? This can't be undone. Your current data is not affected.`)) return;
    setBusy(true); setMsg("");
    try {
      if (window.hestia.clearBackups) { const res = await window.hestia.clearBackups(); if (res && res.ok) setMsg(`Removed ${res.removed != null ? res.removed : ""} backup(s).`); }
      else { for (const b of autoBackups) { if (window.hestia.deleteBackup) await window.hestia.deleteBackup(b.name); } setMsg("Backups cleared."); }
      await refresh();
    } finally { setBusy(false); }
  };
  const fmtWhen = (ms) => new Date(ms).toLocaleString();

  const countsOf = (d) => {
    const n = (k) => (Array.isArray(d[k]) ? d[k].length : 0);
    const out = {
      contacts: n("contacts"), donations: n("donations"), payments: n("payments"), levels: n("levels"),
      events: n("events"), grants: n("grants"), tasks: n("tasks"), "volunteer hours": n("volHours"),
      "shop items": n("catalog"), "supplies & equipment": n("inventory"), "letter templates": n("letterTemplates"),
      "visitor log days": n("visitorLog"), "research requests": n("researchRequests"), deposits: n("deposits"), appeals: n("appeals"),
      "recently deleted": n("deletedBin"),
    };
    // older/partial backups simply show 0 for what they don't contain
    return out;
  };
  const onFile = (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try { const parsed = JSON.parse(String(reader.result)); const d = parsed.data || parsed; if (!Array.isArray(d.contacts)) throw new Error("not a backup"); setPreview({ created: parsed.created, counts: countsOf(d), data: d }); }
      catch { appAlert("That file isn't a valid Hestia backup."); }
    };
    reader.readAsText(f); e.target.value = "";
  };
  // On desktop, use the main-process restore dialog, which handles both .zip
  // bundles (hestia-data.json inside) and legacy .json backups.
  const chooseBackup = async () => {
    if (desktop && window.hestia.restore) {
      const res = await window.hestia.restore();
      if (res && res.error) { appAlert("Couldn't read that backup: " + res.error); return; }
      if (!res || !res.ok) return;
      // Nothing is written yet — documents and the vault wait for the confirm step too.
      if (res.data) {
        const parsed = res.data; const d = parsed.data || parsed;
        setPreview({ created: parsed.created, counts: countsOf(d), data: d, res, docs: res.docs || 0, hasVault: !!res.hasVault });
      } else appAlert("That backup didn't contain any restorable data.");
      return;
    }
    fileRef.current && fileRef.current.click();
  };
  const applyPreview = async () => { const { data: d, res } = preview; setPreview(null); if (!await safetyBackup()) return; if (applyFullRestore) applyFullRestore(d); setMsg("Restored." + await restoreFilesOf(res) + (desktop ? " Your data from just before the restore is saved in Recent automatic backups." : "")); };

  const toggle = (
    <button onClick={() => set({ enabled: !on })} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer" }}>
      <span style={{ width: 40, height: 22, borderRadius: 99, background: on ? T.green : T.surfaceAlt, border: `1px solid ${T.border}`, position: "relative", transition: "all .15s" }}>
        <span style={{ position: "absolute", top: 2, left: on ? 20 : 2, width: 16, height: 16, borderRadius: "50%", background: "#fff", transition: "all .15s" }} />
      </span>
      <span style={{ fontSize: 13, fontWeight: 700, color: on ? T.green : T.textMuted }}>{on ? "On" : "Off"}</span>
    </button>
  );

  return (
    <>
      <div className="two-col" style={two}>
        <Panel T={T} title="Back up now" head={<span style={{ fontSize: 22 }}>💾</span>}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Save everything Hestia holds — contacts, memberships, donations, payments, catalog, inventory, documents, and your password vault — to a single file.</p>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <button onClick={makeBackup} style={btn(T)}>Create backup file</button>
            <button onClick={offsiteCopy} style={btn(T, "secondary")}>Save off-site copy</button>
          </div>
          <p style={tiny(T)}>An off-site copy downloads a file you can move to a USB drive, an external disk, or a cloud folder (Google Drive, Dropbox). Keeping a copy off this computer protects you if the hard drive fails.</p>
        </Panel>
        <Panel T={T} title="Restore from backup" head={<span style={{ fontSize: 22 }}>↩️</span>}>
          <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 14px" }}>Load a backup file. Hestia shows you what's inside before changing anything, so you can confirm it's the right file.</p>
          <button onClick={chooseBackup} style={btn(T, "secondary")}>Choose backup file…</button>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={onFile} style={{ display: "none" }} />
          <p style={tiny(T)}>Nothing is replaced until you review the preview and confirm.</p>
        </Panel>
      </div>

      <Panel T={T} title="Automatic backups" head={toggle}>
        <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.55, margin: "0 0 16px" }}>Hestia saves a backup automatically on the schedule you set, so a current copy always exists without anyone remembering to make one. Backups are kept in Hestia's own folder on this computer.</p>
        <div style={{ marginBottom: 14, padding: "10px 14px", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, fontSize: 13, color: T.text, lineHeight: 1.6, opacity: on ? 1 : 0.5 }}>
          <div><strong>Daily backups</strong> are kept for 30 days.</div>
          <div><strong>Milestone backups:</strong> every 30 days one is also saved as a milestone, kept for 2 years.</div>
          <div style={{ color: T.textMuted, fontSize: 12.5 }}>Anything older is deleted automatically. The second backup folder follows the same rule.</div>
        </div>
        <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
          <button onClick={backupNow} disabled={busy} style={btn(T)}>{busy ? "Backing up…" : "Back up now"}</button>
          {desktop && window.hestia.openBackupFolder && <button onClick={() => window.hestia.openBackupFolder()} style={btn(T, "secondary")}>Open backup folder</button>}
          {desktop && autoBackups.length > 0 && <button onClick={clearAll} disabled={busy} style={{ ...btn(T, "secondary"), color: T.red, borderColor: T.red }}>Clear all backups</button>}
        </div>
        <div style={{ marginTop: 14, padding: "12px 14px", background: T.surfaceAlt, border: `1px solid ${c.offsiteDir ? (bstatus && bstatus.lastOffsite && !bstatus.lastOffsite.ok ? T.orange : T.green) : T.orange}`, borderRadius: T.radiusMd }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 4 }}>Second copy, off this hard drive</div>
          {c.offsiteDir ? (
            <>
              <div style={{ fontSize: 12.5, color: T.textMuted, wordBreak: "break-all" }}>Each automatic backup is also copied to <strong style={{ color: T.text }}>{c.offsiteDir}</strong></div>
              {bstatus && bstatus.lastOffsite && !bstatus.lastOffsite.ok && <div style={{ fontSize: 12.5, color: T.orange, marginTop: 4 }}>Last copy failed ({fmtWhen(bstatus.lastOffsite.time)}): {bstatus.lastOffsite.error}</div>}
              {bstatus && bstatus.lastOffsiteOk && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>Last successful copy: {fmtWhen(new Date(bstatus.lastOffsiteOk).getTime())}</div>}
              <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
                <button onClick={chooseOffsite} style={linkBtn(T)}>Change folder</button>
                <button onClick={() => set({ offsiteDir: "" })} style={{ ...linkBtn(T), color: T.textMuted }}>Stop copying</button>
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.5 }}>Right now every automatic backup sits on the same hard drive as your data. If that drive fails or the computer is lost, the backups go with it. Pick a USB drive, external disk, OneDrive/Google Drive folder, or network folder and Hestia will copy each backup there too.</div>
              {desktop && <button onClick={chooseOffsite} style={{ ...btn(T, "secondary", "sm"), marginTop: 8 }}>Choose a second backup folder…</button>}
            </>
          )}
        </div>
        {msg && <p style={{ fontSize: 12.5, color: T.textMuted, marginTop: 10 }}>{msg}</p>}
        <p style={tiny(T)}>A backup is made once a day while Hestia is open; it checks hourly and on launch, and catches up if a day was missed.</p>
      </Panel>

      {desktop && <DataLocationPanel T={T} />}
      {desktop && <AppLockPanel T={T} />}

      <Panel T={T} title="Recent automatic backups">
        {!desktop ? (
          <div style={{ fontSize: 13.5, color: T.textMuted }}>Automatic backups run in the installed desktop app.</div>
        ) : autoBackups.length === 0 ? (
          <div style={{ fontSize: 13.5, color: T.textMuted }}>No automatic backups yet. They'll appear here once the schedule runs, or use "Back up now."</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["When", "Kind", "File", ""].map((h) => <Th key={h} T={T}>{h}</Th>)}</tr></thead>
            <tbody>
              {autoBackups.map((b) => (
                <tr key={b.name} style={{ borderBottom: `1px solid ${T.border}` }}>
                  <Td T={T} name>{fmtWhen(b.time)}</Td>
                  <Td T={T}>{b.kind === "milestone" ? <span style={{ fontWeight: 700, color: T.accent }}>Milestone</span> : "Daily"}</Td>
                  <Td T={T}>{b.name}</Td>
                  <Td T={T}><button onClick={() => restoreOne(b.name)} style={linkBtn(T)}>Restore</button></Td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {/* the newest of a scheduled backup (backup-state.json) and "Back up now" (0.9.118, build list 82) */}
        {(() => { const times = [c.lastRun, bstatus && bstatus.lastRun].map((x) => x ? new Date(x).getTime() : 0).filter((n) => n && !isNaN(n)); const last = times.length ? Math.max(...times) : 0;
          return on && last ? <p style={tiny(T)}>Last automatic backup: {fmtWhen(last)}.</p> : null; })()}
      </Panel>

      {preview && (
        <div onClick={() => setPreview(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 24 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>Review this backup</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>{preview.created ? `Created ${new Date(preview.created).toLocaleString()}` : "Backup file"}</p>
            <div style={{ background: T.surfaceAlt, borderRadius: T.radiusMd, padding: "12px 14px", marginBottom: 16 }}>
              {Object.entries(preview.counts).map(([k, v]) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}>
                  <span style={{ color: T.textMuted, textTransform: "capitalize" }}>{k}</span><strong style={{ color: T.text }}>{v}</strong>
                </div>
              ))}
              {preview.res && preview.res.token && <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}><span style={{ color: T.textMuted }}>Document files</span><strong style={{ color: T.text }}>{preview.docs}</strong></div>}
              {preview.res && preview.res.token && <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}><span style={{ color: T.textMuted }}>Password vault</span><strong style={{ color: T.text }}>{preview.hasVault ? "included — replaces this computer’s vault" : "not included"}</strong></div>}
            </div>
            <p style={{ fontSize: 13, color: T.red, lineHeight: 1.55, margin: "0 0 18px", fontWeight: 500 }}>Restoring replaces everything currently in Hestia with the contents above. {desktop ? "Your current data is saved as an automatic backup first, so you can go back if this was the wrong file." : "This cannot be undone."}</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setPreview(null)} style={btn(T, "secondary")}>Cancel</button>
              <button onClick={applyPreview} style={{ ...btn(T), background: T.red, border: `1px solid ${T.red}` }}>Replace and restore</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── exports ──
export { Settings, OrgInfoEditor, DateFixups, CustomFieldsEditor, RecentlyDeleted, NotificationsSettings, LevelsEditor, DataIO, DataLocationPanel, AppLockPanel, BackupRestore, CSVImport };
