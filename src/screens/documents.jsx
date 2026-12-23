import { Badge, Page, Panel } from "../ui/primitives.jsx";
import { DOC_CATEGORIES, docIcon } from "../lib/print.js";
import { HELP } from "../lib/help.js";
import React, { useMemo, useState } from "react";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { btn, lbl, linkBtn } from "../ui/style.jsx";
import { fmtDate, humanBytes, dayStart } from "../lib/format.js";
import { fullName, byLastName } from "../lib/contacts.js";
import { RulesManager, FieldsManager, FieldInputs, LanguagesPanel, ExportDialog, fmtAsn, nextAsn, fieldText } from "./docsetup.jsx";
import { HestiaCtx } from "../ui/primitives.jsx";
import { CommaInput } from "./commainput.jsx";
import { useThumbs, DocThumb, DocPreview, canPreview, hasPreview } from "./docpreview.jsx";
import { ScanFolderPanel, TextStatusBar, TextBadge, Suggestions, TextViewer, FilingFields, highlight, hasDocText, hasIntake } from "./doctext.jsx";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
function Documents({ T, documents, setDocuments, categories, setCategories, folders, setFolders, views, setViews, rules, setRules, fields, setFields, grants, contacts, events, activityLog, openId, onOpened }) {
  const [q, setQ] = useState("");
  const [activeFolder, setActiveFolder] = useState("all"); // "all" | "unfiled" | folderId
  const [tagFilter, setTagFilter] = useState("");
  const [sortBy, setSortBy] = useState("added"); // added | name | size | ext | expiry
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(() => new Set());
  const [root, setRoot] = useState(null);
  const [editDoc, setEditDoc] = useState(null);    // doc open in the details editor
  // picked in Search everything: open its details (John, 2026-12-22)
  React.useEffect(() => { if (!openId) return; const d = (documents || []).find((x) => x.id === openId); if (d) setEditDoc(d); if (onOpened) onOpened(); }, [openId]);
  const [versionsFor, setVersionsFor] = useState(null);
  const [newFolderFor, setNewFolderFor] = useState(undefined); // undefined=closed, null=top-level, id=subfolder
  const [newFolderName, setNewFolderName] = useState("");
  const [folderAction, setFolderAction] = useState(null); // { mode:"rename"|"delete", id, name }
  const [textInfo, setTextInfo] = useState({});      // storedName -> how its words were read (desktop app)
  const [textStatus, setTextStatus] = useState(null); // background reading progress
  const [contentHits, setContentHits] = useState(null); // storedName -> snippet, for words found inside documents
  const [viewText, setViewText] = useState(null);     // doc whose words are shown
  const [previewDoc, setPreviewDoc] = useState(null); // doc shown in the preview / page tools
  const [dups, setDups] = useState([]);               // just-added files that were already here: [{ id, name, of }]
  const [more, setMore] = useState(false);            // the extra filters row
  const [fFrom, setFFrom] = useState(""); const [fType, setFType] = useState(""); const [fDateA, setFDateA] = useState(""); const [fDateB, setFDateB] = useState(""); const [fText, setFText] = useState("");
  const [naming, setNaming] = useState(null);         // { kind: "view"|"merge", value }
  const VIEWS = Array.isArray(views) ? views : [];
  const RULES = Array.isArray(rules) ? rules : [];
  const FIELDS = Array.isArray(fields) ? fields : [];
  const ctx = React.useContext(HestiaCtx) || {};
  const binDocs = (ctx.deletedBin || []).filter((e) => e.kind === "document");
  const [panel, setPanel] = useState(""); // "rules" | "fields" | "langs" | "export" | "trash"
  const hasBridge = !!(typeof window !== "undefined" && window.hestia && window.hestia.addDocument);

  // ---- one-time migration: seed folders from old categories, map files over ----
  React.useEffect(() => {
    if ((folders || []).length === 0 && (documents || []).some((d) => d.category && !d.folderId)) {
      const cats = categories && categories.length ? categories : DOC_CATEGORIES;
      const seeded = cats.map((c) => ({ id: "fold-" + c.key, name: c.label, parent: null }));
      setFolders(seeded);
      setDocuments((prev) => (prev || []).map((d) => d.folderId ? d : { ...d, folderId: d.category ? "fold-" + d.category : null }));
    }
  }, []); // run once

  React.useEffect(() => { if (hasBridge && window.hestia.getDocumentsRoot) window.hestia.getDocumentsRoot().then((r) => { if (r && r.ok) setRoot(r); }).catch(() => {}); }, [hasBridge]);

  // ---- scan folder: take in files the desktop side picked up (they land in the Inbox) ----
  const takeIntake = React.useCallback(async () => {
    if (!hasIntake()) return;
    const r = await window.hestia.intakeTake().catch(() => null);
    if (r && r.ok && r.documents && r.documents.length) {
      setDocuments((prev) => { const have = new Set((prev || []).map((d) => d.id)); return [...r.documents.filter((d) => !have.has(d.id)).map((d) => ({ ...d, inbox: true })), ...(prev || [])]; });
    }
  }, [setDocuments]);
  React.useEffect(() => {
    if (!hasIntake()) return undefined;
    takeIntake();
    return window.hestia.onIntakeReady ? window.hestia.onIntakeReady(() => takeIntake()) : undefined;
  }, [takeIntake]);

  // ---- words inside documents: reading progress, per-file state, search ----
  React.useEffect(() => {
    if (!hasDocText()) return undefined;
    window.hestia.docTextStatus().then((r) => { if (r && r.ok) setTextStatus(r.status); }).catch(() => {});
    return window.hestia.onDocTextStatus ? window.hestia.onDocTextStatus((st) => setTextStatus(st)) : undefined;
  }, []);
  const storedKey = (documents || []).map((d) => d.storedName).join("|");
  const statusKey = textStatus ? `${textStatus.done}:${textStatus.failed}:${textStatus.waiting}:${textStatus.current ? textStatus.current.storedName + textStatus.current.page : ""}` : "";
  React.useEffect(() => {
    if (!hasDocText()) return undefined;
    let live = true;
    const t = setTimeout(() => {
      const names = (documents || []).map((d) => d.storedName).filter(Boolean);
      window.hestia.docTextStatus(names).then((r) => { if (live && r && r.ok && r.files) setTextInfo(r.files); }).catch(() => {});
    }, 150);
    return () => { live = false; clearTimeout(t); };
  }, [storedKey, statusKey]);
  React.useEffect(() => {
    if (!hasDocText()) return undefined;
    const query = q.trim();
    if (query.length < 2) { setContentHits(null); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      window.hestia.docTextSearch(query).then((r) => { if (live && r && r.ok) setContentHits(new Map((r.hits || []).map((h) => [h.storedName, h.snippet]))); }).catch(() => {});
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, statusKey]);
  const readText = async (list, force) => {
    if (!hasDocText()) return;
    const r = await window.hestia.docTextRead(list.map((d) => ({ storedName: d.storedName, ext: d.ext, name: d.name })), !!force).catch(() => null);
    if (r && r.ok && r.status) setTextStatus(r.status);
  };

  const FOLDERS = folders || [];
  const docs = documents || [];
  const folderName = (id) => { const f = FOLDERS.find((x) => x.id === id); return f ? f.name : null; };
  const childFolders = (parent) => FOLDERS.filter((f) => (f.parent || null) === parent);
  // "Parent / Child" so same-named sub-folders can be told apart in pickers; tree order
  const folderPath = (id) => { const parts = []; let f = FOLDERS.find((x) => x.id === id); const seen = new Set(); while (f && !seen.has(f.id)) { seen.add(f.id); parts.unshift(f.name); f = FOLDERS.find((x) => x.id === f.parent); } return parts.join(" / "); };
  const folderOptions = () => { const out = []; const walk = (p) => childFolders(p).forEach((f) => { out.push(f); walk(f.id); }); walk(null); return out; };
  // a document whose folder no longer exists counts as unfiled, so it can always be found
  const folderIds = new Set(FOLDERS.map((f) => f.id));
  // descendant folder ids (so a parent folder shows files in its subfolders too)
  const descendants = (id) => { const out = [id]; const walk = (p) => childFolders(p).forEach((c) => { out.push(c.id); walk(c.id); }); walk(id); return out; };

  const allTags = useMemo(() => { const s = new Set(); docs.forEach((d) => (d.tags || []).forEach((t) => s.add(t))); return [...s].sort(); }, [docs]);

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    // Compute the visible-folder set ONCE, not per document (was O(docs × folders)).
    const visible = (activeFolder !== "all" && activeFolder !== "unfiled" && activeFolder !== "inbox") ? new Set(descendants(activeFolder)) : null;
    let list = docs.filter((d) => {
      // folder scope
      if (fFrom && (d.correspondent || "") !== fFrom) return false;
      if (fType && (d.docType || "") !== fType) return false;
      if ((fDateA || fDateB) && (!d.docDate || (fDateA && d.docDate < fDateA) || (fDateB && d.docDate > fDateB))) return false;
      if (fText) { const ti = textInfo[d.storedName]; const st = ti ? ti.state : "unread"; if (fText === "scanned" && !(ti && (ti.method === "ocr" || ti.method === "mixed"))) return false; if (fText === "none" && !["empty", "error", "unsupported"].includes(st)) return false; if (fText === "unread" && !["unread", "waiting", "reading"].includes(st)) return false; if (fText === "low" && !(ti && ti.confidence != null && ti.confidence < 70)) return false; }
      if (activeFolder === "inbox") { if (!d.inbox) return false; }
      else if (activeFolder === "unfiled") { if (d.folderId && folderIds.has(d.folderId)) return false; }
      else if (visible) { if (!visible.has(d.folderId)) return false; }
      if (tagFilter && !(d.tags || []).includes(tagFilter)) return false;
      if (ql) {
        const asnQ = /^#?0*(\d+)$/.exec(ql);
        const hay = `${d.name || ""} ${(d.tags || []).join(" ")} ${d.description || ""} ${d.correspondent || ""} ${d.docType || ""} ${FIELDS.map((f) => fieldText(f, (d.fields || {})[f.id])).join(" ")} ${d.asn ? fmtAsn(d.asn) : ""}`.toLowerCase();
        if (asnQ && d.asn && Number(asnQ[1]) === Number(d.asn)) return true;
        if (!hay.includes(ql) && !(contentHits && contentHits.has(d.storedName))) return false;
      }
      return true;
    });
    list = list.slice().sort((a, b) => {
      if (sortBy === "name") return (a.name || "").localeCompare(b.name || "");
      if (sortBy === "size") return (Number(b.size) || 0) - (Number(a.size) || 0);
      if (sortBy === "ext") return (a.ext || "").localeCompare(b.ext || "");
      if (sortBy === "expiry") { const ea = a.expiry || "9999"; const eb = b.expiry || "9999"; return ea.localeCompare(eb); }
      if (sortBy === "asn") { const ea = a.asn ? Number(a.asn) : 1e12; const eb = b.asn ? Number(b.asn) : 1e12; return ea - eb; }
      if (sortBy === "docDate") { const ea = a.docDate || "9999"; const eb = b.docDate || "9999"; return ea.localeCompare(eb) || (a.name || "").localeCompare(b.name || ""); }
      if (sortBy === "relevance" && contentHits) { const ra = contentHits.has(a.storedName) ? 0 : 1; const rb = contentHits.has(b.storedName) ? 0 : 1; if (ra !== rb) return ra - rb; }
      return (b.added || "").localeCompare(a.added || ""); // newest first
    });
    return list;
  }, [docs, q, activeFolder, tagFilter, sortBy, FOLDERS, contentHits, fFrom, fType, fDateA, fDateB, fText, textInfo, FIELDS]);
  const thumbs = useThumbs(hasPreview() ? filtered.slice(0, 120) : []);
  const fromChoices = [...new Set(docs.map((d) => d.correspondent).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const typeChoices = [...new Set(docs.map((d) => d.docType).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const moreActive = !!(fFrom || fType || fDateA || fDateB || fText);

  const totalBytes = docs.reduce((a, d) => a + (Number(d.size) || 0), 0);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const daysTo = (iso) => { const d = dayStart(iso); return d ? Math.round((d - today) / 864e5) : null; };
  const expirySoon = docs.filter((d) => { const n = daysTo(d.expiry); return n != null && n <= 30; }).length;

  // ---- file operations ----
  const addDocs = async () => {
    if (!hasBridge) { setErr("Adding files works in the installed desktop app."); return; }
    setBusy(true); setErr("");
    try {
      const r = await window.hestia.addDocument();
      if (r && r.ok && r.documents) {
        const folderId = FOLDERS.some((f) => f.id === activeFolder) ? activeFolder : null; // "Inbox", "All" and "Unfiled" aren't folders
        const stamped = r.documents.map((d) => { const { duplicateOf, ...rest } = d; return { ...rest, folderId, tags: d.tags || [], description: "", linkRef: null, expiry: "" }; });
        const owner = (sn) => (documents || []).find((x) => x.storedName === sn || (x.history || []).some((h) => h.storedName === sn)) || stamped.find((x) => x.storedName === sn);
        const found = r.documents.filter((d) => d.duplicateOf).map((d) => { const o = owner(d.duplicateOf); return { id: d.id, name: d.name, of: o ? o.name : "an earlier copy" }; });
        setDocuments((prev) => [...stamped, ...(prev || [])]);
        setDups(found);
      } else if (r && r.error) setErr(r.error);
    } catch (e) { setErr(String(e)); } finally { setBusy(false); }
  };
  const addVersion = async (d) => {
    if (!hasBridge || !window.hestia.addDocumentVersion) { setErr("Versioning works in the installed desktop app."); return; }
    setErr("");
    try {
      const r = await window.hestia.addDocumentVersion(d.name);
      if (r && r.ok && r.file) {
        setDocuments((prev) => prev.map((x) => x.id === d.id ? {
          ...x,
          history: [{ storedName: x.storedName, name: x.name, size: x.size, sizeLabel: x.sizeLabel, added: x.added, version: x.version || 1 }, ...(x.history || [])],
          name: x.name, storedName: r.file.storedName, ext: r.file.ext, size: r.file.size, sizeLabel: r.file.sizeLabel,
          added: r.file.added, version: (x.version || 1) + 1,
        } : x));
      } else if (r && r.error) setErr(r.error);
    } catch (e) { setErr(String(e)); }
  };
  const openDoc = async (storedName) => {
    if (!hasBridge) { setErr("Opening files works in the installed desktop app."); return; }
    const r = await window.hestia.openDocument(storedName);
    if (r && !r.ok) setErr(r.error || "Couldn't open that file.");
  };
  const patchDoc = (id, patch) => setDocuments((prev) => prev.map((d) => d.id === id ? { ...d, ...patch } : d));
  // The library entry is removed either way; if the file itself couldn't be deleted
  // (open in another program, permissions), say so instead of silently leaving it on disk.
  const reportDeleteFailure = (r) => { if (r && r.ok === false) setErr(`Removed from the library, but a file couldn't be deleted from this computer (${r.error || "unknown error"}). It may be open in another program — use "📂 Open folder" to delete it yourself.`); };
  const toBin = (list) => { for (const d of list) ctx.binPut({ kind: "document", label: d.name, record: d }); };
  const removeDoc = async (d) => {
    if (ctx.binPut) {
      if (!await appConfirm(`Move "${d.name}" to Recently deleted? You can put it back from there until it's deleted for good.`)) return;
      toBin([d]);
    } else {
      if (!await appConfirm(`Remove "${d.name}"? This deletes the stored file (and earlier versions) from this computer.`)) return;
      const names = [d.storedName, ...((d.history || []).map((h) => h.storedName))].filter(Boolean);
      if (hasBridge) reportDeleteFailure(await window.hestia.deleteDocument(names).catch((e) => ({ ok: false, error: String(e) })));
    }
    setDocuments((prev) => prev.filter((x) => x.id !== d.id));
    setSel((s) => { const n = new Set(s); n.delete(d.id); return n; });
  };
  // page tools results
  const applyNewVersion = (d, file, note) => setDocuments((prev) => prev.map((x) => x.id === d.id ? {
    ...x,
    history: [{ storedName: x.storedName, name: x.name, size: x.size, sizeLabel: x.sizeLabel, added: x.added, version: x.version || 1, note: note ? "before: " + note : "" }, ...(x.history || [])],
    storedName: file.storedName, ext: file.ext, size: file.size, sizeLabel: file.sizeLabel, added: file.added, checksum: file.checksum, version: (x.version || 1) + 1,
  } : x));
  const applySplit = async (d, files, removeOriginal) => {
    const now = Date.now();
    const made = files.map((f, k) => ({ id: "doc" + now + k + Math.random().toString(36).slice(2, 6), ...f, version: 1, history: [], tags: [...(d.tags || [])], description: d.description || "", folderId: d.folderId || null, linkRef: d.linkRef || null, expiry: "", correspondent: d.correspondent || "", docType: d.docType || "", docDate: "", inbox: !!d.inbox, source: "split from " + d.name }));
    setDocuments((prev) => { const i = prev.findIndex((x) => x.id === d.id); const out = [...prev]; out.splice(i < 0 ? 0 : i + 1, 0, ...made); return removeOriginal ? out.filter((x) => x.id !== d.id) : out; });
    if (removeOriginal && ctx.binPut) toBin([d]);
    else if (removeOriginal && hasBridge) {
      const names = [d.storedName, ...((d.history || []).map((h) => h.storedName))].filter(Boolean);
      reportDeleteFailure(await window.hestia.deleteDocument(names).catch((e) => ({ ok: false, error: String(e) })));
    }
  };
  const mergeSelected = async (name) => {
    const chosen = filtered.filter((d) => sel.has(d.id) && String(d.ext).toLowerCase() === "pdf");
    if (chosen.length < 2) return;
    setBusy(true); setErr("");
    try {
      const r = await window.hestia.docMerge({ storedNames: chosen.map((d) => d.storedName), name });
      if (r && r.ok) {
        const first = chosen[0];
        const doc = { id: "doc" + Date.now() + Math.random().toString(36).slice(2, 6), ...r.file, version: 1, history: [], tags: [...new Set(chosen.flatMap((d) => d.tags || []))], description: "Combined from: " + chosen.map((d) => d.name).join(", "), folderId: first.folderId || null, linkRef: first.linkRef || null, expiry: "", correspondent: first.correspondent || "", docType: first.docType || "", docDate: first.docDate || "" };
        setDocuments((prev) => [doc, ...prev]); setSel(new Set());
      } else setErr((r && r.error) || "Couldn't combine them.");
    } finally { setBusy(false); }
  };
  const removeDup = async (dupId) => { const d = docs.find((x) => x.id === dupId); if (d) { if (hasBridge) await window.hestia.deleteDocument([d.storedName]).catch(() => {}); setDocuments((prev) => prev.filter((x) => x.id !== dupId)); } setDups((ds) => ds.filter((x) => x.id !== dupId)); };
  const currentView = () => ({ q, folder: activeFolder, tag: tagFilter, sortBy, from: fFrom, type: fType, dateA: fDateA, dateB: fDateB, text: fText });
  const applyView = (v) => { const f = v.filters || {}; setQ(f.q || ""); setActiveFolder(["unfiled", "inbox"].includes(f.folder) || folderIds.has(f.folder) ? f.folder : "all"); setTagFilter(f.tag || ""); setSortBy(f.sortBy || "added"); setFFrom(f.from || ""); setFType(f.type || ""); setFDateA(f.dateA || ""); setFDateB(f.dateB || ""); setFText(f.text || ""); if (f.from || f.type || f.dateA || f.dateB || f.text) setMore(true); };
  const saveView = (name) => { const n = String(name || "").trim(); if (!n || !setViews) return; setViews([...VIEWS.filter((v) => v.name !== n), { id: "v" + Date.now(), name: n, filters: currentView() }]); };
  const bulkRemove = async () => {
    const chosen = docs.filter((d) => sel.has(d.id));
    if (chosen.length === 0) return;
    if (ctx.binPut) {
      if (!await appConfirm(`Move ${chosen.length} document(s) to Recently deleted? You can put them back from there.`)) return;
      toBin(chosen);
    } else {
      if (!await appConfirm(`Remove ${chosen.length} document(s)? This deletes the stored files.`)) return;
      const names = chosen.flatMap((d) => [d.storedName, ...((d.history || []).map((h) => h.storedName))]).filter(Boolean);
      if (hasBridge) reportDeleteFailure(await window.hestia.deleteDocument(names).catch((e) => ({ ok: false, error: String(e) })));
    }
    setDocuments((prev) => prev.filter((x) => !sel.has(x.id)));
    setSel(new Set());
  };
  const numberSelected = () => {
    let n = nextAsn(docs);
    const order = filtered.filter((d) => sel.has(d.id) && !d.asn).map((d) => d.id);
    const give = new Map(order.map((id) => [id, n++]));
    setDocuments((prev) => prev.map((d) => give.has(d.id) ? { ...d, asn: give.get(d.id) } : d)); setSel(new Set());
  };
  const asnTaken = (n, id) => n !== "" && n != null && docs.some((x) => x.id !== id && Number(x.asn) === Number(n));
  const bulkMove = (folderId) => { setDocuments((prev) => prev.map((d) => sel.has(d.id) ? { ...d, folderId } : d)); setSel(new Set()); };
  const openFolderOnDisk = () => { if (hasBridge) window.hestia.openDocumentsFolder(); };
  const chooseFolder = async () => {
    if (!hasBridge || !window.hestia.chooseDocumentsRoot) { setErr("Choosing a folder works in the installed desktop app."); return; }
    const r = await window.hestia.chooseDocumentsRoot();
    if (r && r.ok) { setRoot({ ok: true, dir: r.dir, isDefault: false }); setErr(""); if (r.moved) appAlert(`Moved ${r.moved} file(s) to the new folder.`); }
    else if (r && r.error) setErr(r.error);
  };
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allShownSelected = filtered.length > 0 && filtered.every((d) => sel.has(d.id));
  const toggleAll = () => setSel((s) => { if (allShownSelected) { const n = new Set(s); filtered.forEach((d) => n.delete(d.id)); return n; } return new Set([...s, ...filtered.map((d) => d.id)]); });

  // ---- folder operations ----
  const addFolder = () => {
    const name = newFolderName.trim(); if (!name) return;
    const id = "fold-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    setFolders([...FOLDERS, { id, name, parent: newFolderFor === null ? null : newFolderFor }]);
    setNewFolderName(""); setNewFolderFor(undefined);
  };
  // Open the styled confirmation modal instead of native prompt/confirm.
  const renameFolder = (id) => { const f = FOLDERS.find((x) => x.id === id); setFolderAction({ mode: "rename", id, name: f ? f.name : "" }); };
  const deleteFolder = (id) => { const f = FOLDERS.find((x) => x.id === id); setFolderAction({ mode: "delete", id, name: f ? f.name : "" }); };
  // Commit handlers invoked from the modal.
  const commitRename = () => {
    const { id, name } = folderAction;
    if (name && name.trim()) setFolders(FOLDERS.map((x) => x.id === id ? { ...x, name: name.trim() } : x));
    setFolderAction(null);
  };
  const commitDelete = () => {
    const { id } = folderAction;
    const kids = descendants(id);
    setDocuments((prev) => prev.map((d) => kids.includes(d.folderId) ? { ...d, folderId: null, ...(d.category ? { category: "" } : {}) } : d)); // without its old category too, or the folders were made again the next time this page opened
    setFolders(FOLDERS.filter((f) => !kids.includes(f.id)));
    if (kids.includes(activeFolder)) setActiveFolder("all");
    setFolderAction(null);
  };

  const selStyle = { background: T.surface, color: T.text, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "8px 10px", fontSize: 13, fontFamily: "inherit" };
  // Folder counts, computed once per data change instead of re-scanning every
  // document for every folder row on every render (was O(folders × docs × folders)).
  // One pass over docs for direct counts, one tree walk to roll subtotals up.
  const folderCounts = useMemo(() => {
    const direct = new Map(); let unfiled = 0;
    for (const d of docs) { if (d.folderId && folderIds.has(d.folderId)) direct.set(d.folderId, (direct.get(d.folderId) || 0) + 1); else unfiled++; }
    const kidsOf = new Map();
    for (const f of FOLDERS) { const p = f.parent || null; if (!kidsOf.has(p)) kidsOf.set(p, []); kidsOf.get(p).push(f.id); }
    const totals = new Map();
    const walk = (id) => { let n = direct.get(id) || 0; for (const k of (kidsOf.get(id) || [])) n += walk(k); totals.set(id, n); return n; };
    for (const top of (kidsOf.get(null) || [])) walk(top);
    return { totals, unfiled };
  }, [docs, FOLDERS]);
  const inboxCount = docs.filter((d) => d.inbox).length;
  const countIn = (scope) => scope === "all" ? docs.length : scope === "inbox" ? inboxCount : scope === "unfiled" ? folderCounts.unfiled : (folderCounts.totals.get(scope) || 0);
  const unreadDocs = docs.filter((d) => d.storedName && textInfo[d.storedName] && textInfo[d.storedName].state === "unread");

  // Folder tree rows as a plain render function — NOT a component defined inside
  // this component (that gets a new identity every render, remounting the whole
  // tree on every keystroke in the search box).
  const renderFolderRows = (parent, depth) => childFolders(parent).flatMap((f) => {
    const isActive = activeFolder === f.id;
    return [
      <div key={f.id} onClick={() => setActiveFolder(f.id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", paddingLeft: 8 + depth * 14, borderRadius: T.radiusSm, cursor: "pointer", background: isActive ? T.accentSoft : "transparent", color: isActive ? T.accent : T.text, fontSize: 13 }}>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>📁 {f.name}</span>
        <span style={{ fontSize: 11, color: T.textMuted }}>{countIn(f.id)}</span>
        <span onClick={(e) => { e.stopPropagation(); setNewFolderFor(f.id); }} title="Add sub-folder" style={{ cursor: "pointer", color: T.textMuted, fontSize: 13 }}>+</span>
        <span onClick={(e) => { e.stopPropagation(); renameFolder(f.id); }} title="Rename" style={{ cursor: "pointer", color: T.textMuted, fontSize: 12 }}>✎</span>
        <span onClick={(e) => { e.stopPropagation(); deleteFolder(f.id); }} title="Delete folder" style={{ cursor: "pointer", color: T.textDim, fontSize: 13 }}>✕</span>
      </div>,
      ...renderFolderRows(f.id, depth + 1),
    ];
  });

  const linkLabel = (ref) => {
    if (!ref) return null;
    if (ref.type === "grant") { const g = (grants || []).find((x) => x.id === ref.id); return g ? `Grant: ${g.funder}` : null; }
    if (ref.type === "contact") { const c = (contacts || []).find((x) => x.id === ref.id); return c ? `Contact: ${fullName(c)}` : null; }
    if (ref.type === "event") { const e = (events || []).find((x) => x.id === ref.id); return e ? `Event: ${e.name || e.title}` : null; }
    return null;
  };

  return (
    <Page T={T} title="Document Center" help={HELP.documents} sub="Central file library — folders, tags, notes, version history, and search inside every document."
      action={<>
        <button onClick={openFolderOnDisk} style={btn(T, "secondary")}>📂 Open folder</button>
        <button onClick={addDocs} disabled={busy} style={{ ...btn(T), opacity: busy ? 0.6 : 1 }}>{busy ? "Adding…" : "+ Add document"}</button>
      </>}>

      {err && <div style={{ background: T.redSoft, border: `1px solid ${T.red}`, color: T.red, borderRadius: T.radiusMd, padding: "9px 13px", fontSize: 13, marginBottom: 12 }}>{err}</div>}

      {root && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 12px", marginBottom: 12, fontSize: 12.5 }}>
          <span style={{ color: T.textMuted }}>Stored in:</span>
          <span style={{ color: T.text, fontFamily: "monospace", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, minWidth: 0 }}>{root.dir}{root.shared ? "  (beside the shared data)" : root.isDefault ? "  (default)" : ""}</span>
          <button onClick={chooseFolder} style={btn(T, "secondary", "sm")}>Choose folder…</button>
        </div>
      )}

      <ScanFolderPanel T={T} onTaken={takeIntake} />
      <TextStatusBar T={T} status={textStatus} unread={unreadDocs.length} onReadAll={() => readText(unreadDocs)} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button onClick={() => setPanel("rules")} style={btn(T, "secondary", "sm")} title="Rules that turn words in a document into filing suggestions">Matching rules{RULES.length ? ` (${RULES.length})` : ""}</button>
        <button onClick={() => setPanel("fields")} style={btn(T, "secondary", "sm")} title="Extra details for every document, like Box number">Custom fields{FIELDS.length ? ` (${FIELDS.length})` : ""}</button>
        {window.hestia && window.hestia.docTextSettings && <button onClick={() => setPanel("langs")} style={btn(T, "secondary", "sm")} title="Languages the text reader knows">Text reader languages</button>}
        {window.hestia && window.hestia.docExport && <button onClick={() => setPanel("export")} style={btn(T, "secondary", "sm")} title="Copies of the files with a spreadsheet of every detail">Export…</button>}
        {ctx.binPut && <button onClick={() => setPanel("trash")} style={btn(T, "secondary", "sm")} title="Deleted documents, waiting to be put back or deleted for good">🗑 Recently deleted{binDocs.length ? ` (${binDocs.length})` : ""}</button>}
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {[...(inboxCount ? [{ label: "In the Inbox", value: inboxCount, tone: T.accent }] : []), { label: "Documents", value: docs.length }, { label: "Folders", value: FOLDERS.length }, { label: "Total size", value: humanBytes(totalBytes) || "0 B" }, { label: "Expiring ≤30d", value: expirySoon, tone: expirySoon > 0 ? T.orange : undefined }].map((s, i) => (
          <div key={i} style={{ flex: "1 1 110px", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "9px 13px" }}>
            <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 600 }}>{s.label}</div>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 19, fontWeight: 800, lineHeight: 1.1, color: s.tone || T.text }}>{s.value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "210px 1fr", gap: 14, alignItems: "start" }}>
        {/* folder sidebar */}
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, padding: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em" }}>Folders</span>
            <button onClick={() => setNewFolderFor(null)} title="New top-level folder" style={{ ...btn(T, "secondary", "sm"), padding: "2px 8px" }}>+</button>
          </div>
          {[...(inboxCount > 0 || hasIntake() ? [["inbox", "Inbox"]] : []), ["all", "All documents"], ["unfiled", "Unfiled"]].map(([id, label]) => (
            <div key={id} onClick={() => setActiveFolder(id)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 8px", borderRadius: T.radiusSm, cursor: "pointer", background: activeFolder === id ? T.accentSoft : "transparent", color: activeFolder === id ? T.accent : T.text, fontSize: 13 }}>
              <span style={{ flex: 1, fontWeight: id === "inbox" && inboxCount ? 700 : undefined }}>{id === "all" ? "🗂️" : id === "inbox" ? "📥" : "📭"} {label}</span>
              <span style={{ fontSize: 11, color: T.textMuted }}>{countIn(id)}</span>
            </div>
          ))}
          <div style={{ height: 1, background: T.border, margin: "6px 0" }} />
          {renderFolderRows(null, 0)}
          {FOLDERS.length === 0 && <p style={{ fontSize: 11.5, color: T.textMuted, padding: "4px 8px", margin: 0 }}>No folders yet. Use + to add one.</p>}
          {VIEWS.length > 0 && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.05em", margin: "12px 0 4px" }}>Saved views</div>
              {VIEWS.map((v) => (
                <div key={v.id} style={{ display: "flex", alignItems: "center", gap: 4, padding: "5px 8px", borderRadius: T.radiusSm, fontSize: 13 }}>
                  <span onClick={() => applyView(v)} title="Show this view" style={{ flex: 1, cursor: "pointer", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>🔖 {v.name}</span>
                  <button onClick={() => setViews(VIEWS.filter((x) => x.id !== v.id))} title="Forget this view" style={{ ...linkBtn(T), fontSize: 11, color: T.textMuted }}>✕</button>
                </div>
              ))}
            </>
          )}

          {newFolderFor !== undefined && (
            <div style={{ marginTop: 8, padding: 8, background: T.surfaceAlt, borderRadius: T.radiusSm }}>
              <div style={{ fontSize: 11, color: T.textMuted, marginBottom: 4 }}>{newFolderFor === null ? "New folder" : "New sub-folder in " + (folderName(newFolderFor) || "")}</div>
              <input autoFocus value={newFolderName} onChange={(e) => setNewFolderName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addFolder(); if (e.key === "Escape") { setNewFolderFor(undefined); setNewFolderName(""); } }} placeholder="Folder name" style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 6 }} />
              <div style={{ display: "flex", gap: 6 }}>
                <button onClick={addFolder} style={{ ...btn(T, "primary", "sm"), flex: 1 }}>Add</button>
                <button onClick={() => { setNewFolderFor(undefined); setNewFolderName(""); }} style={btn(T, "secondary", "sm")}>Cancel</button>
              </div>
            </div>
          )}
        </div>

        {/* file list */}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={hasDocText() ? "Search names, tags, notes and the words inside documents…" : "Search name, tag, or note…"} style={{ ...selStyle, flex: "2 1 200px" }} />
            <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} style={{ ...selStyle, flex: "1 1 120px" }}>
              <option value="">All tags</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} style={{ ...selStyle, flex: "1 1 120px" }}>
              <option value="added">Newest first</option>
              <option value="name">Name (A–Z)</option>
              <option value="size">Size (largest)</option>
              <option value="ext">File type</option>
              <option value="expiry">Expiry date</option>
              <option value="docDate">Date on the document</option>
              <option value="asn">Archive number</option>
              {contentHits && <option value="relevance">Best match first</option>}
            </select>
            <button onClick={() => setMore(!more)} style={{ ...btn(T, "secondary", "sm"), ...(moreActive ? { borderColor: T.accent, color: T.accent } : {}) }}>{more ? "Fewer filters" : moreActive ? "Filters (on)" : "More filters"}</button>
            {setViews && <button onClick={() => setNaming({ kind: "view", value: "" })} title="Keep these filters as a saved view in the sidebar" style={btn(T, "secondary", "sm")}>Save view</button>}
          </div>
          {more && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10, fontSize: 12.5 }}>
              <select value={fFrom} onChange={(e) => setFFrom(e.target.value)} style={{ ...selStyle, flex: "1 1 150px" }} aria-label="From">
                <option value="">From: anyone</option>
                {fromChoices.map((f) => <option key={f} value={f}>From: {f}</option>)}
              </select>
              <select value={fType} onChange={(e) => setFType(e.target.value)} style={{ ...selStyle, flex: "1 1 130px" }} aria-label="Type">
                <option value="">Type: any</option>
                {typeChoices.map((t) => <option key={t} value={t}>Type: {t}</option>)}
              </select>
              <span style={{ color: T.textMuted }}>Dated</span>
              <input type="date" value={fDateA} onChange={(e) => setFDateA(e.target.value)} aria-label="Dated from" style={{ ...selStyle, width: 150 }} />
              <span style={{ color: T.textMuted }}>to</span>
              <input type="date" value={fDateB} onChange={(e) => setFDateB(e.target.value)} aria-label="Dated to" style={{ ...selStyle, width: 150 }} />
              {hasDocText() && (
                <select value={fText} onChange={(e) => setFText(e.target.value)} style={{ ...selStyle, flex: "1 1 150px" }} aria-label="Text">
                  <option value="">Text: any</option>
                  <option value="scanned">Scanned (read with OCR)</option>
                  <option value="low">OCR under 70% sure</option>
                  <option value="none">No text found</option>
                  <option value="unread">Not read yet</option>
                </select>
              )}
              {moreActive && <button onClick={() => { setFFrom(""); setFType(""); setFDateA(""); setFDateB(""); setFText(""); }} style={linkBtn(T)}>Clear</button>}
            </div>
          )}
          {naming && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, background: T.surfaceAlt, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, padding: "7px 10px" }}>
              <span style={{ fontSize: 12.5, color: T.textMuted }}>{naming.kind === "view" ? "Name this view:" : "Name the combined PDF:"}</span>
              <input autoFocus value={naming.value} onChange={(e) => setNaming({ ...naming, value: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.nextSibling.click(); if (e.key === "Escape") setNaming(null); }} style={{ ...selStyle, flex: 1 }} placeholder={naming.kind === "view" ? "e.g. Deeds before 1930" : "Combined.pdf"} />
              <button onClick={() => { const v = naming.value.trim(); if (!v) return; if (naming.kind === "view") saveView(v); else mergeSelected(v); setNaming(null); }} style={btn(T, "primary", "sm")}>{naming.kind === "view" ? "Save" : "Combine"}</button>
              <button onClick={() => setNaming(null)} style={btn(T, "secondary", "sm")}>Cancel</button>
            </div>
          )}
          {dups.length > 0 && (
            <div style={{ background: T.surface, border: `1px solid ${T.orange}`, borderRadius: T.radiusMd, padding: "8px 12px", marginBottom: 10, fontSize: 12.5 }}>
              {dups.map((x) => (
                <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 0" }}>
                  <span style={{ flex: 1 }}>⚠ <strong>{x.name}</strong> is the same file as <strong>{x.of}</strong>, which is already in the Document Center.</span>
                  <button onClick={() => removeDup(x.id)} style={btn(T, "secondary", "sm")}>Remove the new copy</button>
                  <button onClick={() => setDups((ds) => ds.filter((y) => y.id !== x.id))} style={btn(T, "secondary", "sm")}>Keep both</button>
                </div>
              ))}
            </div>
          )}

          {sel.size > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: T.accentSoft, border: `1px solid ${T.accent}`, borderRadius: T.radiusMd, padding: "8px 12px", marginBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.accent }}>{sel.size} selected</span>
              <span style={{ fontSize: 12.5, color: T.textMuted }}>Move to:</span>
              <select onChange={(e) => { if (e.target.value === "__unfiled") bulkMove(null); else if (e.target.value) bulkMove(e.target.value); e.target.value = ""; }} defaultValue="" style={{ ...selStyle, padding: "5px 8px", fontSize: 12.5 }}>
                <option value="">Choose folder…</option>
                <option value="__unfiled">Unfiled</option>
                {folderOptions().map((f) => <option key={f.id} value={f.id}>{folderPath(f.id)}</option>)}
              </select>
              {docs.some((d) => sel.has(d.id) && !d.asn) && <button onClick={numberSelected} title={`Give the selected documents the next archive numbers, from ${fmtAsn(nextAsn(docs))}, in list order`} style={btn(T, "secondary", "sm")}>Number them</button>}
              {window.hestia && window.hestia.docMerge && docs.filter((d) => sel.has(d.id) && String(d.ext).toLowerCase() === "pdf").length >= 2 && <button onClick={() => { const first = filtered.find((d) => sel.has(d.id) && String(d.ext).toLowerCase() === "pdf"); setNaming({ kind: "merge", value: (first ? first.name.replace(/\.pdf$/i, "") : "Combined") + " (combined).pdf" }); }} title="Make one PDF from the selected PDFs, in list order. The originals stay." style={btn(T, "secondary", "sm")}>Combine PDFs</button>}
              {docs.some((d) => sel.has(d.id) && d.inbox) && <button onClick={() => { setDocuments((prev) => prev.map((d) => sel.has(d.id) ? { ...d, inbox: false } : d)); setSel(new Set()); }} style={btn(T, "secondary", "sm")}>Mark as filed</button>}
              <button onClick={bulkRemove} style={{ ...btn(T, "secondary", "sm"), color: T.red, borderColor: T.red }}>Delete</button>
              <button onClick={() => setSel(new Set())} style={linkBtn(T)}>Clear</button>
            </div>
          )}

          <Panel T={T} pad={0}>
            {filtered.length === 0 ? (
              <div style={{ padding: "34px 24px", textAlign: "center" }}>
                <div style={{ fontSize: 26, marginBottom: 8 }}>📄</div>
                <div style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{docs.length === 0 ? "No documents yet" : "Nothing here"}</div>
                <div style={{ fontSize: 13, color: T.textMuted, marginTop: 4 }}>{docs.length === 0 ? "Add your first file to start the library." : activeFolder === "inbox" && !q ? "Nothing waiting. New files from the scan folder land here until you file them." : "Try another folder, tag, or search."}</div>
              </div>
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", borderBottom: `1px solid ${T.border}`, fontSize: 12, color: T.textMuted }}>
                  <input type="checkbox" checked={allShownSelected} onChange={toggleAll} style={{ width: 15, height: 15, accentColor: T.accent }} />
                  <span>{filtered.length} document{filtered.length === 1 ? "" : "s"}{activeFolder !== "all" ? " in " + (activeFolder === "unfiled" ? "Unfiled" : activeFolder === "inbox" ? "the Inbox" : folderName(activeFolder)) : ""}{contentHits && contentHits.size ? ` · words found inside ${[...filtered].filter((d) => contentHits.has(d.storedName)).length}` : ""}</span>
                </div>
                {filtered.map((d) => {
                  const vers = d.version || 1;
                  const hasHistory = (d.history || []).length > 0;
                  const exp = daysTo(d.expiry);
                  const expTone = exp == null ? null : exp < 0 ? T.red : exp <= 30 ? T.orange : T.textMuted;
                  return (
                    <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 11, padding: "10px 14px", borderTop: `1px solid ${T.border}`, background: sel.has(d.id) ? T.accentSoft : "transparent" }}>
                      <input type="checkbox" checked={sel.has(d.id)} onChange={() => toggleSel(d.id)} style={{ width: 15, height: 15, accentColor: T.accent, flexShrink: 0 }} />
                      {hasPreview() ? <DocThumb T={T} url={thumbs[d.storedName]} icon={docIcon(d.ext)} title={canPreview(String(d.ext).toLowerCase()) ? "Preview" : "Open"} onClick={() => (canPreview(String(d.ext).toLowerCase()) ? setPreviewDoc(d) : openDoc(d.storedName))} />
                        : <span onClick={() => openDoc(d.storedName)} style={{ fontSize: 18, flexShrink: 0, cursor: "pointer" }} title="Open">{docIcon(d.ext)}</span>}
                      <div onClick={() => openDoc(d.storedName)} style={{ flex: 1, minWidth: 0, cursor: "pointer" }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {d.name}{vers > 1 && <span style={{ fontSize: 11, color: T.accent, marginLeft: 7, fontWeight: 700 }}>v{vers}</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: T.textMuted, display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
                          <span>{d.sizeLabel || humanBytes(d.size)}</span>
                          {d.asn ? <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 700, color: T.text }} title="Archive number">· {fmtAsn(d.asn)}</span> : null}
                          {d.inbox && <span style={{ color: T.accent, fontWeight: 700 }}>· In the Inbox</span>}
                          {d.correspondent && <span>· From {d.correspondent}</span>}
                          {d.docType && <span>· {d.docType}</span>}
                          {d.docDate && <span>· dated {fmtDate(d.docDate)}</span>}
                          {d.added && <span>· {d.docDate ? "added " : ""}{fmtDate((d.added || "").slice(0, 10))}</span>}
                          {hasHistory && <span>· {d.history.length + 1} versions</span>}
                          {linkLabel(d.linkRef) && <span>· 🔗 {linkLabel(d.linkRef)}</span>}
                          {exp != null && <span style={{ color: expTone }}>· ⏰ {exp < 0 ? `expired ${-exp}d ago` : exp === 0 ? "expires today" : `expires in ${exp}d`}</span>}
                          {(d.tags || []).map((t) => <span key={t} style={{ background: T.surfaceAlt, borderRadius: 99, padding: "1px 8px", fontSize: 10.5 }}>{t}</span>)}
                          <TextBadge T={T} info={textInfo[d.storedName]} />
                        </div>
                        {contentHits && contentHits.get(d.storedName) && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title="Found inside the document">📝 {highlight(T, contentHits.get(d.storedName), q)}</div>}
                      </div>
                      {d.inbox && <button onClick={() => setEditDoc(d)} title="Review the suggestions and file this document" style={{ ...btn(T, "primary", "sm"), flexShrink: 0 }}>File it</button>}
                      <button onClick={() => setEditDoc(d)} title="Details, rename, tags, link, expiry" style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, color: T.text, cursor: "pointer", fontSize: 11.5, padding: "4px 9px" }}>Details</button>
                      {hasHistory && <button onClick={() => setVersionsFor(d)} title="Version history" style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: T.radiusSm, color: T.textMuted, cursor: "pointer", fontSize: 11, padding: "4px 7px" }}>History</button>}
                      <button onClick={() => removeDoc(d)} title="Remove" style={{ background: "transparent", border: "none", color: T.textDim, cursor: "pointer", fontSize: 16, padding: 4 }}>✕</button>
                    </div>
                  );
                })}
              </>
            )}
          </Panel>
        </div>
      </div>

      {!hasBridge && <p style={{ fontSize: 12, color: T.textMuted, marginTop: 10 }}>Note: adding, opening, versioning, and choosing a folder work in the installed desktop app. This preview can't store real files.</p>}

      {/* details editor */}
      {editDoc && (() => {
        const d = docs.find((x) => x.id === editDoc.id) || editDoc;
        const set = (patch) => patchDoc(d.id, patch);
        return (
          <div onClick={() => setEditDoc(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 20px", overflow: "auto" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
              <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}><span style={{ fontSize: 20 }}>{docIcon(d.ext)}</span> Document details</div>
              <label style={lbl(T)}>Name</label>
              <input value={d.name} onChange={(e) => set({ name: e.target.value })} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12 }} />
              {d.storedName && hasDocText() && <Suggestions T={T} doc={d} docs={docs} contacts={contacts} rules={RULES} folderPath={folderPath} fullName={fullName} onAccept={set} />}
              <FilingFields T={T} d={d} set={set} docs={docs} contacts={contacts} fullName={fullName} selStyle={selStyle} />
              <div style={{ display: "flex", alignItems: "flex-end", gap: 10, marginBottom: 12 }}>
                <div style={{ flex: "0 0 150px" }}>
                  <label style={lbl(T)}>Archive number</label>
                  <input type="number" min="1" value={d.asn ?? ""} onChange={(e) => set({ asn: e.target.value === "" ? null : Math.max(1, Math.floor(Number(e.target.value))) })} placeholder="none" style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
                </div>
                {!d.asn && <button onClick={() => set({ asn: nextAsn(docs) })} style={btn(T, "secondary", "sm")}>Give it the next number ({fmtAsn(nextAsn(docs))})</button>}
                {d.asn && asnTaken(d.asn, d.id) ? <span style={{ fontSize: 12, color: T.orange }}>Another document already has {fmtAsn(d.asn)}.</span> : d.asn ? <span style={{ fontSize: 12, color: T.textMuted }}>Write {fmtAsn(d.asn)} on the paper original (or its sticker) to match.</span> : null}
              </div>
              <FieldInputs T={T} fields={FIELDS} d={d} set={set} selStyle={selStyle} />
              <label style={lbl(T)}>Folder</label>
              <select value={d.folderId || ""} onChange={(e) => set({ folderId: e.target.value || null })} style={{ ...selStyle, width: "100%", marginBottom: 12 }}>
                <option value="">Unfiled</option>
                {folderOptions().map((f) => <option key={f.id} value={f.id}>{folderPath(f.id)}</option>)}
              </select>
              <label style={lbl(T)}>Tags (comma-separated)</label>
              <CommaInput key={d.id} list={d.tags} onList={(tags) => set({ tags })} placeholder="e.g. 2026, audit, urgent" style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12 }} />
              <label style={lbl(T)}>Notes</label>
              <textarea value={d.description || ""} onChange={(e) => set({ description: e.target.value })} rows={3} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 12, resize: "vertical", fontFamily: "inherit" }} />
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 150px" }}>
                  <label style={lbl(T)}>Linked to</label>
                  <select value={d.linkRef ? d.linkRef.type + ":" + d.linkRef.id : ""} onChange={(e) => { const v = e.target.value; set({ linkRef: v ? { type: v.split(":")[0], id: v.split(":").slice(1).join(":") } : null }); }} style={{ ...selStyle, width: "100%" }}>
                    <option value="">Nothing</option>
                    <optgroup label="Grants">{(grants || []).map((g) => <option key={g.id} value={"grant:" + g.id}>{g.funder}{g.program ? " — " + g.program : ""}</option>)}</optgroup>
                    <optgroup label="Contacts">{(contacts || []).slice().sort(byLastName).map((c) => <option key={c.id} value={"contact:" + c.id}>{fullName(c)}</option>)}</optgroup>
                    <optgroup label="Events">{(events || []).map((ev) => <option key={ev.id} value={"event:" + ev.id}>{ev.name || ev.title}</option>)}</optgroup>
                  </select>
                </div>
                <div style={{ flex: "1 1 130px" }}>
                  <label style={lbl(T)}>Expiry / review date</label>
                  <input type="date" value={d.expiry || ""} onChange={(e) => set({ expiry: e.target.value })} style={{ ...selStyle, width: "100%", boxSizing: "border-box" }} />
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => { addVersion(d); }} style={btn(T, "secondary")}>+ New version</button>
                  {d.storedName && hasDocText() && <button onClick={() => setViewText(d)} style={btn(T, "secondary")} title="See the words Hestia read from this document">Text</button>}
                  {d.storedName && hasPreview() && canPreview(String(d.ext).toLowerCase()) && <button onClick={() => setPreviewDoc(d)} style={btn(T, "secondary")} title="See the pages; turn, remove or split them">Pages</button>}
                </div>
                {d.inbox
                  ? <div style={{ display: "flex", gap: 8 }}><button onClick={() => setEditDoc(null)} style={btn(T, "secondary")}>Later</button><button onClick={() => { set({ inbox: false }); setEditDoc(null); }} style={btn(T)}>File it</button></div>
                  : <button onClick={() => setEditDoc(null)} style={btn(T)}>Done</button>}
              </div>
            </div>
          </div>
        );
      })()}

      {panel === "rules" && <RulesManager T={T} rules={RULES} setRules={setRules} folders={FOLDERS} folderPath={folderPath} docs={docs} selStyle={selStyle} onClose={() => setPanel("")} />}
      {panel === "fields" && <FieldsManager T={T} fields={FIELDS} setFields={setFields} docs={docs} setDocuments={setDocuments} selStyle={selStyle} onClose={() => setPanel("")} />}
      {panel === "langs" && <LanguagesPanel T={T} onReadAll={() => readText(docs.filter((d) => { const ti = textInfo[d.storedName]; return ti && (ti.method === "ocr" || ti.method === "mixed"); }), true)} onClose={() => setPanel("")} />}
      {panel === "export" && <ExportDialog T={T} shown={filtered} all={docs} folderPath={folderPath} fields={FIELDS} textInfo={textInfo} linkLabel={(ref) => (ref ? linkLabel(ref) : "")} onClose={() => setPanel("")} />}
      {panel === "trash" && (
        <div onClick={() => setPanel("")} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "50px 20px", overflow: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 620, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
            <div style={{ display: "flex", alignItems: "center" }}><div style={{ flex: 1, fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800 }}>Recently deleted documents</div><button onClick={() => setPanel("")} style={btn(T, "sm")}>Close</button></div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "4px 0 12px" }}>Deleted documents keep their files until they're deleted for good, here or in Settings › Recently deleted.</p>
            {binDocs.length === 0 ? <p style={{ fontSize: 13, color: T.textMuted }}>Nothing here.</p> : binDocs.map((e) => (
              <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}` }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }}>{docIcon(e.record && e.record.ext)} {e.label}</div><div style={{ fontSize: 12, color: T.textMuted }}>Deleted {new Date(e.deletedAt).toLocaleString()}</div></div>
                <button onClick={() => { const r = ctx.binRestore(e.id); if (r && !r.ok) appAlert(r.msg); }} style={btn(T, "secondary", "sm")}>Restore</button>
                <button onClick={async () => { if (await appConfirm(`Delete "${e.label}" for good? Its file is removed from this computer.`)) ctx.binPurge(e.id); }} style={{ ...linkBtn(T), color: T.red }}>Delete for good</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {previewDoc && <DocPreview T={T} doc={previewDoc} onClose={() => setPreviewDoc(null)} onOpen={openDoc} onNewVersion={(file, note) => applyNewVersion(previewDoc, file, note)} onSplit={(files, rm) => applySplit(previewDoc, files, rm)} />}
      {viewText && <TextViewer T={T} doc={viewText} onClose={() => setViewText(null)} onReread={() => readText([viewText], true)} />}

      {/* folder rename / delete confirmation */}
      {folderAction && (() => {
        const kids = descendants(folderAction.id);
        const affected = docs.filter((d) => kids.includes(d.folderId)).length;
        const subCount = kids.length - 1;
        return (
          <div onClick={() => setFolderAction(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 60, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "90px 20px", overflow: "auto" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 420, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
              {folderAction.mode === "rename" ? (
                <>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Rename folder</div>
                  <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px" }}>Give this folder a new name.</p>
                  <input autoFocus value={folderAction.name} onChange={(e) => setFolderAction({ ...folderAction, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") setFolderAction(null); }} style={{ ...selStyle, width: "100%", boxSizing: "border-box", marginBottom: 18 }} />
                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button onClick={() => setFolderAction(null)} style={btn(T, "secondary")}>Cancel</button>
                    <button onClick={commitRename} disabled={!folderAction.name.trim()} style={{ ...btn(T), opacity: folderAction.name.trim() ? 1 : 0.5 }}>Rename</button>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 4 }}>Delete folder?</div>
                  <p style={{ fontSize: 13.5, color: T.text, margin: "0 0 10px", lineHeight: 1.55 }}>Delete the folder <strong>"{folderAction.name}"</strong>{subCount > 0 ? ` and its ${subCount} sub-folder${subCount === 1 ? "" : "s"}` : ""}?</p>
                  {affected > 0 ? (
                    <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 18px", lineHeight: 1.55 }}>{affected} file{affected === 1 ? "" : "s"} {affected === 1 ? "is" : "are"} inside. {affected === 1 ? "It" : "They"} will move to <strong>Unfiled</strong> — your files are <strong>not</strong> deleted.</p>
                  ) : (
                    <p style={{ fontSize: 13, color: T.textMuted, margin: "0 0 18px" }}>This folder is empty.</p>
                  )}
                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button onClick={() => setFolderAction(null)} style={btn(T, "secondary")}>Cancel</button>
                    <button onClick={commitDelete} style={{ ...btn(T), background: T.red, border: `1px solid ${T.red}` }}>Delete folder</button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* version history */}
      {versionsFor && (
        <div onClick={() => setVersionsFor(null)} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 50, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "70px 20px", overflow: "auto" }}>
          <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 460, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, padding: 22 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Version history</div>
            <p style={{ fontSize: 12.5, color: T.textMuted, margin: "0 0 14px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{versionsFor.name}</p>
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
              <Badge T={T} tone={T.green}>Current</Badge>
              <span style={{ flex: 1, fontSize: 13 }}>v{versionsFor.version || 1} · {versionsFor.sizeLabel || humanBytes(versionsFor.size)}</span>
              <span style={{ fontSize: 11.5, color: T.textMuted }}>{versionsFor.added ? fmtDate((versionsFor.added || "").slice(0, 10)) : ""}</span>
              <button onClick={() => openDoc(versionsFor.storedName)} style={linkBtn(T)}>Open</button>
            </div>
            {(versionsFor.history || []).map((h, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderBottom: `1px solid ${T.border}` }}>
                <span style={{ width: 56, fontSize: 12, color: T.textMuted }}>v{h.version || (versionsFor.history.length - i)}</span>
                <span style={{ flex: 1, fontSize: 12.5, color: T.textMuted }}>{h.sizeLabel || humanBytes(h.size)}</span>
                <span style={{ fontSize: 11.5, color: T.textMuted }}>{h.added ? fmtDate((h.added || "").slice(0, 10)) : ""}</span>
                <button onClick={() => openDoc(h.storedName)} style={linkBtn(T)}>Open</button>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 18 }}>
              <button onClick={() => setVersionsFor(null)} style={btn(T, "secondary")}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Activity Log */}
      {(() => {
        const log = activityLog || [];
        const ACTIVITY_ICONS = { renewal: "🔄", donation_deleted: "🗑️", donation_edited: "✏️", dues_deleted: "🗑️", dues_edited: "✏️" };
        const fmtTs = (ts) => { try { const d = new Date(ts); return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }) + " " + d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); } catch { return ts || ""; } };
        return (
          <Panel T={T} title="Activity log" head={<span style={{ fontSize: 12, color: T.textMuted }}>{log.length} event{log.length === 1 ? "" : "s"}</span>}>
            {log.length === 0 ? (
              <p style={{ fontSize: 13, color: T.textMuted, margin: 0 }}>No activity recorded yet. Renewals, dues edits, and donation changes will appear here.</p>
            ) : log.slice(0, 200).map((e) => (
              <div key={e.id} style={{ display: "flex", gap: 10, padding: "8px 0", borderBottom: `1px solid ${T.border}`, alignItems: "flex-start" }}>
                <span style={{ fontSize: 15, flexShrink: 0, marginTop: 1 }}>{ACTIVITY_ICONS[e.kind] || "📋"}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{e.who || "—"}</div>
                  <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 1, lineHeight: 1.4 }}>{e.desc}</div>
                </div>
                <div style={{ fontSize: 11, color: T.textMuted, whiteSpace: "nowrap", flexShrink: 0 }}>{fmtTs(e.ts)}</div>
              </div>
            ))}
          </Panel>
        );
      })()}
    </Page>
  );
}

// ── exports ──
export { Documents };
