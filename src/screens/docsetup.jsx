// src/screens/docsetup.jsx — the Document Center's setup windows and filing extras.
//
//   RulesManager       matching rules: "if these words appear, suggest …" (still accepted by hand)
//   FieldsManager      custom fields for documents (Box number, Condition, Donor…)
//   FieldInputs        those fields in a document's details
//   LanguagesPanel     which languages the text reader (OCR) knows
//   ExportDialog       copies of the files + documents.csv with every detail
//   fmtAsn / nextAsn   archive serial numbers (#00042), matching stickers on the paper originals

import React, { useEffect, useState } from "react";
import { btn, lbl, linkBtn } from "../ui/style.jsx";
import { fmtDate } from "../lib/format.js";
import { appConfirm } from "../lib/runtime.js";
import { csvCell } from "../lib/print.js"; // formula-safe (0.9.114)

const bridge = () => (typeof window !== "undefined" && window.hestia) || {};
const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

const fmtAsn = (n) => (n == null || n === "" ? "" : "#" + String(n).padStart(5, "0"));
const nextAsn = (docs) => (docs || []).reduce((m, d) => Math.max(m, Number(d.asn) || 0), 0) + 1;

function Modal({ T, title, sub, onClose, children, width = 640 }) {
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "50px 20px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: width, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800 }}>{title}</div>
            {sub && <p style={{ fontSize: 12.5, color: T.textMuted, margin: "3px 0 14px", lineHeight: 1.5 }}>{sub}</p>}
          </div>
          <button onClick={onClose} style={btn(T, "sm")}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

// ── matching rules ──
const HOW = { any: "any of these words", all: "all of these words", phrase: "this exact phrase", pattern: "this pattern (advanced)" };
function ruleProblem(r) {
  if (!String(r.words || "").trim()) return "Type the words to look for.";
  if (r.how === "pattern") { try { new RegExp(r.words, "i"); } catch { return "That pattern has a mistake in it."; } if (/\((?:[^()\\]|\\.)*[+*}](?:[^()\\]|\\.)*\)\s*(?:[+*]|\{\d*,)/.test(r.words) || r.words.length > 500) return "That pattern repeats inside a repeat (like (a+)+), which can freeze Hestia on a long document. Simplify it."; } // same check as electron/docindex/suggest.js
  const s = r.set || {};
  if (!(s.tags || []).length && !s.folderId && !s.docType && !s.correspondent) return "Choose at least one thing to suggest.";
  return "";
}
function ruleSummary(r, folderPath) {
  const s = r.set || {}; const parts = [];
  if (s.docType) parts.push(`Type ${s.docType}`); if (s.correspondent) parts.push(`From ${s.correspondent}`);
  if (s.folderId) parts.push(`Folder ${folderPath(s.folderId) || "?"}`); if ((s.tags || []).length) parts.push(`Tag${s.tags.length > 1 ? "s" : ""} ${s.tags.join(", ")}`);
  return parts.join(" · ");
}
function RulesManager({ T, rules, setRules, folders, folderPath, docs, selStyle, onClose }) {
  const blank = { id: "", name: "", words: "", how: "phrase", set: { tags: [], folderId: "", docType: "", correspondent: "" } };
  const [edit, setEdit] = useState(null);
  const [tagText, setTagText] = useState("");
  const [test, setTest] = useState(null);
  const list = Array.isArray(rules) ? rules : [];
  const start = (r) => { setEdit(JSON.parse(JSON.stringify(r))); setTagText(((r.set || {}).tags || []).join(", ")); setTest(null); };
  const cur = edit ? { ...edit, set: { ...edit.set, tags: tagText.split(",").map((t) => t.trim()).filter(Boolean) } } : null;
  const problem = cur ? ruleProblem(cur) : "";
  const runTest = async () => {
    if (!bridge().docRuleTest || ruleProblem({ ...cur, set: { tags: ["x"] } })) return;
    const r = await bridge().docRuleTest({ words: cur.words, how: cur.how }, docs.map((d) => d.storedName)).catch(() => null);
    if (r && r.ok) setTest(docs.filter((d) => r.matches.includes(d.storedName)));
  };
  const save = () => {
    if (problem) return;
    const r = { ...cur, name: cur.name.trim() || cur.words.trim().slice(0, 40), id: cur.id || uid("rule") };
    setRules([...list.filter((x) => x.id !== r.id), r]); setEdit(null);
  };
  const types = [...new Set(docs.map((d) => d.docType).filter(Boolean))]; const froms = [...new Set(docs.map((d) => d.correspondent).filter(Boolean))];
  return (
    <Modal T={T} title="Matching rules" onClose={onClose} sub="Rules turn the words in a document into filing suggestions: for example, anything that says “County Clerk” is suggested Type Deed with the tag deeds. Rule suggestions appear first, marked with the rule's name, and still wait for you to accept them.">
      {!edit && (
        <>
          {list.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted }}>No rules yet. Suggestions also learn from documents you've filed, so rules are only needed for things you always want.</p> : list.map((r) => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 700 }}>{r.name}</div>
                <div style={{ fontSize: 12, color: T.textMuted }}>If it has {HOW[r.how] || HOW.any}: “{r.words}” → {ruleSummary(r, folderPath)}</div>
              </div>
              <button onClick={() => start(r)} style={btn(T, "secondary", "sm")}>Edit</button>
              <button onClick={() => setRules(list.filter((x) => x.id !== r.id))} style={{ ...linkBtn(T), color: T.red }}>Delete</button>
            </div>
          ))}
          <div style={{ marginTop: 14 }}><button onClick={() => start(blank)} style={btn(T)}>+ New rule</button></div>
        </>
      )}
      {edit && (
        <div>
          <label style={lbl(T)}>Name</label>
          <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. County Clerk deeds" style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 10 }} />
          <label style={lbl(T)}>When the document has…</label>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <select value={edit.how} onChange={(e) => { setEdit({ ...edit, how: e.target.value }); setTest(null); }} style={{ ...selStyle, flex: "0 0 200px" }} aria-label="How to match">
              {Object.entries(HOW).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input value={edit.words} onChange={(e) => { setEdit({ ...edit, words: e.target.value }); setTest(null); }} placeholder="County Clerk" aria-label="Words" style={{ ...selStyle, flex: 1 }} />
          </div>
          <label style={lbl(T)}>…suggest</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
            <input list="hestia-rule-type" value={edit.set.docType} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, docType: e.target.value } })} placeholder="Type" aria-label="Type" style={{ ...selStyle, flex: "1 1 140px" }} />
            <datalist id="hestia-rule-type">{types.map((t) => <option key={t} value={t} />)}</datalist>
            <input list="hestia-rule-from" value={edit.set.correspondent} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, correspondent: e.target.value } })} placeholder="From" aria-label="From" style={{ ...selStyle, flex: "1 1 160px" }} />
            <datalist id="hestia-rule-from">{froms.map((t) => <option key={t} value={t} />)}</datalist>
            <select value={edit.set.folderId || ""} onChange={(e) => setEdit({ ...edit, set: { ...edit.set, folderId: e.target.value } })} aria-label="Folder" style={{ ...selStyle, flex: "1 1 160px" }}>
              <option value="">Folder: none</option>
              {(folders || []).map((f) => <option key={f.id} value={f.id}>{folderPath(f.id)}</option>)}
            </select>
            <input value={tagText} onChange={(e) => setTagText(e.target.value)} placeholder="Tags, separated by commas" aria-label="Tags" style={{ ...selStyle, flex: "1 1 200px" }} />
          </div>
          {test && <p style={{ fontSize: 12.5, color: T.textMuted, margin: "8px 0" }}>{test.length ? `Matches ${test.length} document${test.length === 1 ? "" : "s"} you have: ${test.slice(0, 6).map((d) => d.name).join(", ")}${test.length > 6 ? "…" : ""}` : "Doesn't match any document you have yet."}</p>}
          {problem && <p style={{ fontSize: 12.5, color: T.orange, margin: "8px 0" }}>{problem}</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            {bridge().docRuleTest && <button onClick={runTest} disabled={!String(edit.words).trim()} style={btn(T, "secondary")}>Test on my documents</button>}
            <button onClick={() => setEdit(null)} style={btn(T, "secondary")}>Cancel</button>
            <button onClick={save} disabled={!!problem} style={{ ...btn(T), opacity: problem ? 0.6 : 1 }}>Save rule</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── custom fields ──
const FIELD_TYPES = { text: "Text", number: "Number", date: "Date", choice: "Choice from a list", check: "Yes / no" };
function FieldsManager({ T, fields, setFields, docs, setDocuments, selStyle, onClose }) {
  const list = Array.isArray(fields) ? fields : [];
  const [name, setName] = useState(""); const [type, setType] = useState("text"); const [opts, setOpts] = useState("");
  const add = () => {
    const n = name.trim(); if (!n || list.some((f) => f.name.toLowerCase() === n.toLowerCase())) return;
    setFields([...list, { id: uid("fld"), name: n, type, options: type === "choice" ? opts.split(",").map((o) => o.trim()).filter(Boolean) : [] }]);
    setName(""); setOpts("");
  };
  const used = (id) => docs.filter((d) => d.fields && d.fields[id] != null && d.fields[id] !== "").length;
  const remove = async (f) => {
    const n = used(f.id);
    if (n && !await appConfirm(`${n} document${n === 1 ? " has" : "s have"} a value in “${f.name}”. Remove the field and those values?`)) return;
    setFields(list.filter((x) => x.id !== f.id));
    if (n) setDocuments((prev) => prev.map((d) => { if (!d.fields || !(f.id in d.fields)) return d; const { [f.id]: _gone, ...rest } = d.fields; return { ...d, fields: rest }; }));
  };
  return (
    <Modal T={T} title="Custom fields" onClose={onClose} sub="Extra details every document can have, like Box number, Shelf, Condition or Donor. They show in each document's details, are searched by the search box, and go into exports.">
      {list.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted }}>No custom fields yet.</p> : list.map((f) => (
        <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ flex: 1 }}><strong style={{ fontSize: 13.5 }}>{f.name}</strong> <span style={{ fontSize: 12, color: T.textMuted }}>· {FIELD_TYPES[f.type] || f.type}{f.type === "choice" ? `: ${(f.options || []).join(", ")}` : ""} · used on {used(f.id)}</span></div>
          <button onClick={() => remove(f)} style={{ ...linkBtn(T), color: T.red }}>Remove</button>
        </div>
      ))}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14, alignItems: "center" }}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Field name, e.g. Box number" aria-label="Field name" style={{ ...selStyle, flex: "2 1 180px" }} />
        <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Field type" style={{ ...selStyle, flex: "1 1 140px" }}>{Object.entries(FIELD_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {type === "choice" && <input value={opts} onChange={(e) => setOpts(e.target.value)} placeholder="Choices, separated by commas" aria-label="Choices" style={{ ...selStyle, flex: "2 1 200px" }} />}
        <button onClick={add} disabled={!name.trim()} style={btn(T)}>Add field</button>
      </div>
    </Modal>
  );
}
function fieldText(f, v) {
  if (v == null || v === "") return "";
  if (f.type === "check") return v ? "Yes" : "No";
  if (f.type === "date") return fmtDate(v);
  return String(v);
}
function FieldInputs({ T, fields, d, set, selStyle }) {
  const list = Array.isArray(fields) ? fields : [];
  if (!list.length) return null;
  const val = (id) => (d.fields || {})[id];
  const put = (id, v) => set({ fields: { ...(d.fields || {}), [id]: v } });
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
      {list.map((f) => (
        <div key={f.id} style={{ flex: "1 1 150px" }}>
          <label style={lbl(T)}>{f.name}</label>
          {f.type === "check" ? (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, paddingTop: 6 }}><input type="checkbox" checked={!!val(f.id)} onChange={(e) => put(f.id, e.target.checked)} /> Yes</label>
          ) : f.type === "choice" ? (
            <select value={val(f.id) || ""} onChange={(e) => put(f.id, e.target.value)} style={{ ...selStyle, width: "100%" }}><option value="">—</option>{(f.options || []).map((o) => <option key={o} value={o}>{o}</option>)}</select>
          ) : (
            <input type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"} value={val(f.id) ?? ""} onChange={(e) => put(f.id, f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
          )}
        </div>
      ))}
    </div>
  );
}

// ── OCR languages ──
function LanguagesPanel({ T, onReadAll, onClose }) {
  const [info, setInfo] = useState(null); const [msg, setMsg] = useState("");
  useEffect(() => { if (bridge().docTextSettings) bridge().docTextSettings().then((r) => r && r.ok && setInfo(r)).catch(() => {}); }, []);
  if (!info) return <Modal T={T} title="Text reader languages" onClose={onClose}><p style={{ fontSize: 13, color: T.textMuted }}>Loading…</p></Modal>;
  const toggle = async (code) => {
    const next = info.langs.includes(code) ? info.langs.filter((l) => l !== code) : [...info.langs, code];
    const r = await bridge().docTextSetLanguages(next); if (r && r.ok) { setInfo({ ...info, langs: r.langs }); setMsg("Saved. New documents are read with these languages."); }
  };
  return (
    <Modal T={T} title="Text reader languages" width={520} onClose={onClose} sub="The text reader (OCR) knows English. Add the other languages your scanned records are written in, so their letters and accents are read correctly. Each extra language makes reading a little slower, so only add the ones you need.">
      {Object.entries(info.available || {}).map(([code, name]) => (
        <label key={code} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", fontSize: 13.5 }}>
          <input type="checkbox" checked={info.langs.includes(code)} disabled={code === "eng"} onChange={() => toggle(code)} /> {name}{code === "eng" ? " (always on)" : ""}
        </label>
      ))}
      {msg && <p style={{ fontSize: 12.5, color: T.textMuted, margin: "10px 0 0" }}>{msg} Documents already read keep their text; <button onClick={() => { onReadAll(); onClose(); }} style={linkBtn(T)}>read all scanned documents again</button> to use the new languages on them.</p>}
    </Modal>
  );
}

// ── export ──
function ExportDialog({ T, shown, all, folderPath, fields, textInfo, linkLabel, onClose }) {
  const [which, setWhich] = useState(shown.length < all.length ? "shown" : "all");
  const [keepFolders, setKeepFolders] = useState(true);
  const [withText, setWithText] = useState(false);
  const [busy, setBusy] = useState(false); const [res, setRes] = useState(null);
  const list = which === "shown" ? shown : all;
  const go = async () => {
    setBusy(true); setRes(null);
    const F = Array.isArray(fields) ? fields : [];
    const rel = (d) => (keepFolders && d.folderId && folderPath(d.folderId) ? folderPath(d.folderId).split(" / ").join("/") + "/" : "") + d.name;
    const head = ["File", "Name", "Archive number", "Folder", "Tags", "From", "Type", "Date on the document", "Notes", "Linked to", "Expires", "Added", "Version", "Text", ...F.map((f) => f.name)];
    const rows = list.map((d) => {
      const ti = textInfo[d.storedName]; const how = !ti ? "" : ti.method === "ocr" || ti.method === "mixed" ? `scanned${ti.confidence != null ? " " + ti.confidence + "%" : ""}` : ti.state === "read" ? "text" : ti.state;
      return [`{{file:${d.storedName}}}`, d.name, fmtAsn(d.asn), d.folderId ? folderPath(d.folderId) : "", (d.tags || []).join("; "), d.correspondent || "", d.docType || "", d.docDate || "", d.description || "", linkLabel(d.linkRef), d.expiry || "", (d.added || "").slice(0, 10), d.version || 1, how, ...F.map((f) => fieldText(f, (d.fields || {})[f.id]))];
    });
    const csv = [head, ...rows].map((r) => r.map((c, i) => (i === 0 && rows.length ? `"${String(c == null ? "" : c).replace(/"/g, '""')}"` : csvCell(c))).join(",")).join("\r\n");
    const r = await bridge().docExport({ files: list.map((d) => ({ storedName: d.storedName, relPath: rel(d) })), texts: withText ? list.map((d) => ({ storedName: d.storedName, relPath: rel(d).replace(/\.[^./]+$/, "") + " (text).txt" })) : [], csv }).catch((e) => ({ ok: false, error: String(e) }));
    setBusy(false); if (r && !r.canceled) setRes(r);
  };
  return (
    <Modal T={T} title="Export documents" width={540} onClose={onClose} sub="Makes a folder with a copy of each file and a documents.csv (opens in Excel) listing every detail: archive number, folder, tags, From, Type, date, notes, links and custom fields. Your Document Center isn't changed.">
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, padding: "4px 0" }}><input type="radio" checked={which === "shown"} onChange={() => setWhich("shown")} /> The {shown.length} document{shown.length === 1 ? "" : "s"} in the list now (folder, search and filters)</label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, padding: "4px 0" }}><input type="radio" checked={which === "all"} onChange={() => setWhich("all")} /> All {all.length} documents</label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, padding: "10px 0 4px" }}><input type="checkbox" checked={keepFolders} onChange={(e) => setKeepFolders(e.target.checked)} /> Put the copies in folders like the Document Center's</label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, padding: "4px 0" }}><input type="checkbox" checked={withText} onChange={(e) => setWithText(e.target.checked)} /> Also save the words read from each document (a .txt beside it)</label>
      {res && (res.ok ? <p style={{ fontSize: 13, color: T.green, margin: "12px 0 0" }}>Exported {res.copied} file{res.copied === 1 ? "" : "s"} to {res.dir}.{res.failed && res.failed.length ? ` ${res.failed.length} couldn't be copied: ${res.failed.slice(0, 3).join("; ")}` : ""}</p> : <p style={{ fontSize: 13, color: T.red, margin: "12px 0 0" }}>{res.error}</p>)}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
        <button onClick={onClose} style={btn(T, "secondary")}>Close</button>
        <button onClick={go} disabled={busy || !list.length} style={{ ...btn(T), opacity: busy ? 0.6 : 1 }}>{busy ? "Exporting…" : `Export ${list.length}…`}</button>
      </div>
    </Modal>
  );
}

export { RulesManager, FieldsManager, FieldInputs, LanguagesPanel, ExportDialog, fmtAsn, nextAsn, fieldText };
