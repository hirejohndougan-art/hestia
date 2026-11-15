// src/screens/doctext.jsx — the Document Center's reading, inbox and filing helpers.
//
// The words in every document are read on this computer (scans with OCR) by the
// desktop side (electron/docindex). This file is the part you see:
//   ScanFolderPanel  the scan folder: where new files come in from
//   TextStatusBar    "Reading text…" progress and the button for older documents
//   TextBadge        how a document's words were read, on its row
//   Suggestions      filing suggestions, each with its own Accept — nothing is applied without a click
//   TextViewer       the words Hestia read from a document
//   highlight        marks the searched words in a snippet

import React, { useEffect, useState } from "react";
import { btn, lbl, linkBtn } from "../ui/style.jsx";
import { fmtDate } from "../lib/format.js";

const bridge = () => (typeof window !== "undefined" && window.hestia) || {};
const hasDocText = () => !!bridge().docTextSearch;
const hasIntake = () => !!bridge().intakeInfo;

/** Wraps each searched word in <mark>. */
function highlight(T, text, query) {
  const terms = [];
  for (const m of String(query || "").matchAll(/"([^"]+)"|(\S+)/g)) { const t = (m[1] || m[2] || "").trim(); if (t.length >= 2) terms.push(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")); }
  if (!terms.length) return text;
  const re = new RegExp(`(${terms.join("|")})`, "gi");
  return String(text).split(re).map((part, i) => (i % 2 === 1 ? <mark key={i} style={{ background: T.accentSoft, color: T.text, borderRadius: 3, padding: "0 1px" }}>{part}</mark> : part));
}

function ScanFolderPanel({ T, onTaken }) {
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [open, setOpen] = useState(false);
  const refresh = () => bridge().intakeInfo().then((r) => { if (r && r.ok) setInfo(r); }).catch(() => {});
  useEffect(() => { if (hasIntake()) refresh(); }, []);
  if (!hasIntake() || !info) return null;
  const choose = async () => { setMsg(""); const r = await bridge().intakeChoose(); if (r && r.ok) { setInfo(r); setOpen(true); } else if (r && r.error) setMsg(r.error); };
  const toggle = async () => { const r = await bridge().intakeSet(!info.enabled); if (r && r.ok) setInfo(r); };
  const checkNow = async () => {
    setBusy(true); setMsg("");
    try { const r = await bridge().intakeCheckNow(); if (r && r.ok) { setInfo(r); setMsg(r.taken ? `Brought in ${r.taken} new file${r.taken === 1 ? "" : "s"}. They're in the Inbox.` : "No new files."); if (r.taken) onTaken && onTaken(); } else if (r && r.error) setMsg(r.error); }
    finally { setBusy(false); }
  };
  const tone = info.dir && !info.exists ? T.red : info.enabled ? T.green : T.textMuted;
  return (
    <div style={{ background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 12px", marginBottom: 12, fontSize: 12.5 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span style={{ color: T.textMuted }}>Scan folder:</span>
        {info.dir ? (
          <>
            <span style={{ color: T.text, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{info.dir}</span>
            <span style={{ color: tone, fontWeight: 700 }}>{info.dir && !info.exists ? "Can't find it" : info.enabled ? "On" : "Off"}</span>
            <button onClick={toggle} style={btn(T, "secondary", "sm")}>{info.enabled ? "Turn off" : "Turn on"}</button>
            {info.enabled && <button onClick={checkNow} disabled={busy} style={{ ...btn(T, "secondary", "sm"), opacity: busy ? 0.6 : 1 }}>{busy ? "Checking…" : "Check now"}</button>}
            <button onClick={() => bridge().intakeOpenFolder()} style={btn(T, "secondary", "sm")}>Open</button>
            <button onClick={choose} style={linkBtn(T)}>Change…</button>
          </>
        ) : (
          <>
            <span style={{ flex: 1, color: T.textMuted }}>Not set. Pick the folder your scanner saves to, and new scans come into the Inbox by themselves.</span>
            <button onClick={choose} style={btn(T, "secondary", "sm")}>Choose folder…</button>
          </>
        )}
        <button onClick={() => setOpen(!open)} style={linkBtn(T)}>{open ? "Less" : "How it works"}</button>
      </div>
      {(msg || info.lastError) && <div style={{ marginTop: 6, color: info.lastError && !msg ? T.orange : T.text }}>{msg || info.lastError}</div>}
      {(info.skipped || []).length > 0 && (
        <div style={{ marginTop: 6, color: T.textMuted }}>
          Not added again (already in the Document Center): {info.skipped.slice(0, 5).map((x) => x.name).join(", ")}{info.skipped.length > 5 ? ` and ${info.skipped.length - 5} more` : ""}. The originals are in Imported.
        </div>
      )}
      {open && (
        <div style={{ marginTop: 8, color: T.textMuted, lineHeight: 1.55 }}>
          Every 20 seconds or so Hestia looks in this folder. Each finished file is copied into the Document Center and the original moves to an <strong>Imported</strong> folder inside it, so nothing is deleted and nothing comes in twice. New files wait in the <strong>Inbox</strong> with suggestions for where they go, and nothing is filed until you say so. Hestia reads the words in each one (scanned pages included) so you can search them.
          <br />To bring in email attachments, save them into this folder. A file that's already in the Document Center (the very same file) isn't added twice.
          <br />Scanning a stack of letters in one go? Put a separator sheet between them and Hestia offers to split the scan there. {bridge().separatorSheet && <button onClick={() => bridge().separatorSheet()} style={linkBtn(T)}>Print a separator sheet</button>}
        </div>
      )}
    </div>
  );
}

function TextStatusBar({ T, status, unread, onReadAll }) {
  if (!hasDocText()) return null;
  const st = status || {};
  if (!st.busy && !unread) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 12px", marginBottom: 12, fontSize: 12.5 }}>
      {st.busy ? (
        <span style={{ flex: 1, color: T.text }}>
          📖 Reading text{st.current ? <>: <strong>{st.current.name}</strong>{st.current.pages > 1 ? ` (page ${st.current.page} of ${st.current.pages})` : ""}</> : "…"}
          {st.waiting ? <span style={{ color: T.textMuted }}> · {st.waiting} waiting</span> : null}
        </span>
      ) : (
        <span style={{ flex: 1, color: T.textMuted }}>{unread} document{unread === 1 ? " hasn't" : "s haven't"} been read yet, so {unread === 1 ? "its" : "their"} words won't turn up in a search.</span>
      )}
      {!st.busy && unread > 0 && <button onClick={onReadAll} style={btn(T, "secondary", "sm")}>Read {unread === 1 ? "it" : `all ${unread}`}</button>}
    </div>
  );
}

function TextBadge({ T, info }) {
  if (!info) return null;
  const pill = (label, tone, title) => <span title={title} style={{ border: `1px solid ${tone}`, color: tone, borderRadius: 99, padding: "0 7px", fontSize: 10.5, fontWeight: 600 }}>{label}</span>;
  if (info.state === "reading") return pill(info.pages > 1 ? `reading ${info.page}/${info.pages}` : "reading…", T.accent, "Hestia is reading this document's words");
  if (info.state === "waiting") return pill("waiting to be read", T.textMuted, "In line to be read");
  if (info.state === "error") return pill("couldn't read", T.orange, info.error || "");
  if (info.state === "empty") return pill("no text found", T.textMuted, info.note || "No words were found in this file");
  if (info.state === "read" && (info.method === "ocr" || info.method === "mixed")) return pill(`scanned text${info.confidence != null ? " " + info.confidence + "%" : ""}`, info.confidence != null && info.confidence < 70 ? T.orange : T.green, "Read from the scanned image (OCR). The percentage is how sure the reader was; below 70% expect mistakes.");
  return null;
}

/** Filing suggestions. props.onAccept(patch) applies one; nothing changes until a button is clicked. */
function Suggestions({ T, doc, docs, contacts, rules, folderPath, fullName, onAccept }) {
  const [res, setRes] = useState(null);
  const [state, setState] = useState("loading");
  const key = JSON.stringify(rules || []) + "|" + doc.storedName + "|" + (doc.tags || []).join(",") + "|" + doc.folderId + "|" + doc.docType + "|" + doc.correspondent + "|" + doc.docDate + "|" + (doc.linkRef ? doc.linkRef.id : "");
  useEffect(() => {
    if (!bridge().docSuggest) { setState("none"); return; }
    let live = true; setState("loading");
    const filed = (docs || []).filter((d) => d.id !== doc.id && !d.inbox && d.storedName).map((d) => ({ storedName: d.storedName, tags: d.tags || [], folderId: d.folderId || null, docType: d.docType || "", correspondent: d.correspondent || "" }));
    const names = (contacts || []).map((c) => ({ id: c.id, name: fullName(c), alt: [c.org || "", c.last && c.first ? `${c.last}, ${c.first}` : ""].filter(Boolean) }));
    bridge().docSuggest({ storedName: doc.storedName, current: { tags: doc.tags || [], folderId: doc.folderId || null, docType: doc.docType || "", correspondent: doc.correspondent || "", docDate: doc.docDate || "", contactIds: doc.linkRef && doc.linkRef.type === "contact" ? [doc.linkRef.id] : [] }, filed, names, rules: rules || [] })
      .then((r) => { if (!live) return; if (r && r.ok && r.suggestions) { setRes(r.suggestions); setState("ready"); } else setState(r && r.none ? "unread" : "none"); })
      .catch(() => live && setState("none"));
    return () => { live = false; };
  }, [key]);

  if (state === "loading") return <div style={{ fontSize: 12, color: T.textMuted, margin: "4px 0 12px" }}>Looking for suggestions…</div>;
  if (state === "unread") return <div style={{ fontSize: 12, color: T.textMuted, margin: "4px 0 12px" }}>Suggestions appear once Hestia has read this document's words.</div>;
  if (state !== "ready" || !res) return null;
  const items = [];
  if (res.date) items.push({ k: "date", label: `Date: ${fmtDate(res.date.iso)}`, why: `“${res.date.text}” is written in it`, patch: { docDate: res.date.iso } });
  const ruleWhy = (x, other) => (x.rule ? `rule: ${x.rule}` : other);
  if (res.correspondent) items.push({ k: "from", label: `From: ${res.correspondent.value}`, why: ruleWhy(res.correspondent, res.correspondent.named ? "named in it" : "like other documents from them"), patch: { correspondent: res.correspondent.value } });
  if (res.docType) items.push({ k: "type", label: `Type: ${res.docType.value}`, why: ruleWhy(res.docType, "like your other documents of this type"), patch: { docType: res.docType.value } });
  if (res.folderId && folderPath(res.folderId.value)) items.push({ k: "folder", label: `Folder: ${folderPath(res.folderId.value)}`, why: ruleWhy(res.folderId, "like the documents in it"), patch: { folderId: res.folderId.value } });
  for (const t of res.tags || []) items.push({ k: "tag:" + t.value, label: `Tag: ${t.value}`, why: ruleWhy(t, "like documents with this tag"), patch: { tags: [...new Set([...(doc.tags || []), t.value])] } });
  const linked = doc.linkRef && doc.linkRef.type === "contact";
  for (const c of (res.contacts || []).slice(0, linked ? 0 : 3)) items.push({ k: "contact:" + c.id, label: `Link to ${c.name}`, why: doc.linkRef ? "named in it (replaces the current link)" : "named in it", patch: { linkRef: { type: "contact", id: c.id } } });
  if (!items.length) return <div style={{ fontSize: 12, color: T.textMuted, margin: "4px 0 12px" }}>No suggestions for this one. Suggestions get better as more documents are filed.</div>;
  const acceptAll = () => {
    const patch = {}; let tags = new Set(doc.tags || []);
    for (const it of items) { if (it.patch.tags) it.patch.tags.forEach((t) => tags.add(t)); else if (!(it.k.startsWith("contact:") && patch.linkRef)) Object.assign(patch, it.patch); }
    if (tags.size !== (doc.tags || []).length) patch.tags = [...tags];
    onAccept(patch);
  };
  return (
    <div style={{ background: T.accentSoft, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 11px", margin: "2px 0 14px" }}>
      <div style={{ display: "flex", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: T.text, flex: 1 }}>Suggestions</span>
        {items.length > 1 && <button onClick={acceptAll} style={btn(T, "secondary", "sm")}>Accept all</button>}
      </div>
      {items.map((it) => (
        <div key={it.k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 12.5, color: T.text, fontWeight: 600 }}>{it.label}</span>
            <span style={{ fontSize: 11.5, color: T.textMuted }}> · {it.why}</span>
          </div>
          <button onClick={() => onAccept(it.patch)} style={btn(T, "secondary", "sm")}>Accept</button>
        </div>
      ))}
    </div>
  );
}

function TextViewer({ T, doc, onClose, onReread }) {
  const [rec, setRec] = useState(null);
  useEffect(() => { if (bridge().docText) bridge().docText(doc.storedName).then(setRec).catch(() => setRec({ ok: false, error: "Couldn't load the text." })); }, [doc.storedName]);
  const how = !rec || !rec.ok ? "" : rec.method === "ocr" ? `Read from the scanned image${rec.confidence != null ? ` (${rec.confidence}% sure)` : ""}.` : rec.method === "mixed" ? `${rec.ocrPages} scanned page${rec.ocrPages === 1 ? "" : "s"} read from the image${rec.confidence != null ? ` (${rec.confidence}% sure)` : ""}, the rest from the file's text.` : rec.method === "text" ? "Taken from the file's own text." : "";
  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "50px 20px", overflow: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 720, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
        <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Text in this document</div>
        <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 12px" }}>{doc.name}{how ? " · " + how : ""}{rec && rec.note ? " " + rec.note : ""}</p>
        {!rec ? <p style={{ fontSize: 13, color: T.textMuted }}>Loading…</p>
          : !rec.ok ? <p style={{ fontSize: 13, color: T.textMuted }}>{rec.error}</p>
          : rec.error ? <p style={{ fontSize: 13, color: T.orange }}>Couldn't read this file: {rec.error}</p>
          : !(rec.text || "").trim() ? <p style={{ fontSize: 13, color: T.textMuted }}>No words were found in this file.</p>
          : <textarea readOnly value={rec.text} style={{ width: "100%", boxSizing: "border-box", minHeight: 360, background: T.surfaceAlt, color: T.text, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: 10, fontSize: 12.5, fontFamily: "ui-monospace, Consolas, monospace", lineHeight: 1.5, resize: "vertical" }} />}
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14 }}>
          <button onClick={() => { onReread(); onClose(); }} style={btn(T, "secondary")} title="Read the file again, for example after replacing it">Read again</button>
          <button onClick={onClose} style={btn(T)}>Close</button>
        </div>
      </div>
    </div>
  );
}

/** Fields Paperless-style filing adds to the details editor: From, Type, Document date. */
function FilingFields({ T, d, set, docs, contacts, fullName, selStyle }) {
  const uniq = (xs) => [...new Set(xs.filter(Boolean).map((x) => String(x).trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const froms = uniq([...(docs || []).map((x) => x.correspondent), ...(contacts || []).filter((c) => c.type === "Organization").map((c) => fullName(c))]);
  const types = uniq([...(docs || []).map((x) => x.docType), "Invoice", "Receipt", "Letter", "Minutes", "Deed", "Contract", "Grant agreement", "Bank statement", "Photograph", "Newspaper clipping", "Report"]);
  return (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
      <div style={{ flex: "2 1 170px" }}>
        <label style={lbl(T)}>From</label>
        <input list="hestia-doc-from" value={d.correspondent || ""} onChange={(e) => set({ correspondent: e.target.value })} placeholder="Who sent or wrote it" style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
        <datalist id="hestia-doc-from">{froms.map((f) => <option key={f} value={f} />)}</datalist>
      </div>
      <div style={{ flex: "1 1 130px" }}>
        <label style={lbl(T)}>Type</label>
        <input list="hestia-doc-type" value={d.docType || ""} onChange={(e) => set({ docType: e.target.value })} placeholder="Letter, Deed…" style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
        <datalist id="hestia-doc-type">{types.map((t) => <option key={t} value={t} />)}</datalist>
      </div>
      <div style={{ flex: "1 1 130px" }}>
        <label style={lbl(T)}>Date on the document</label>
        <input type="date" value={d.docDate || ""} onChange={(e) => set({ docDate: e.target.value })} style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
      </div>
    </div>
  );
}

export { ScanFolderPanel, TextStatusBar, TextBadge, Suggestions, TextViewer, FilingFields, highlight, hasDocText, hasIntake };
