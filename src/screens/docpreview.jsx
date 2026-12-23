// src/screens/docpreview.jsx — seeing documents and fixing their pages.
//
//   useThumbs(docs)  small pictures of each document's first page (made once, kept beside the documents)
//   DocThumb         the picture on a row (falls back to the file-type icon)
//   DocPreview       full preview: page by page, with page tools for PDFs
//                    (turn, remove, split here, split at separator sheets) and
//                    nothing changed until a Save/Split button is pressed — and even
//                    then the original file stays (as an older version, or alongside).
//
// Pages are drawn by pdf.js in this window. It runs without a separate worker
// (fine for previews) so it works from the app's local files.

import React, { useEffect, useRef, useState } from "react";
import { btn, linkBtn } from "../ui/style.jsx";

const bridge = () => (typeof window !== "undefined" && window.hestia) || {};
const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp"]);
const canPreview = (ext) => ext === "pdf" || IMAGE.has(String(ext || "").toLowerCase());
const hasPreview = () => !!bridge().docBytes;

let pdfjsP = null;
function pdfjs() {
  if (!pdfjsP) {
    pdfjsP = (async () => {
      const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
      globalThis.pdfjsWorker = worker; // pdf.js then works on this thread instead of starting a worker
      return import("pdfjs-dist/legacy/build/pdf.mjs");
    })();
  }
  return pdfjsP;
}
async function openPdf(bytes) {
  const lib = await pdfjs();
  return lib.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: false, verbosity: 0 }).promise;
}
/** Draw one page (1-based) into a new canvas no wider than maxW; extra = additional turn in degrees. */
async function drawPage(pdf, n, maxW, extra = 0) {
  const page = await pdf.getPage(n);
  const rot = (((page.rotate + extra) % 360) + 360) % 360;
  const base = page.getViewport({ scale: 1, rotation: rot });
  const scale = Math.min(4, maxW / base.width) * (window.devicePixelRatio > 1 ? 1.5 : 1);
  const vp = page.getViewport({ scale, rotation: rot });
  const c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  page.cleanup();
  return c;
}
function imageFromBytes(bytes, ext) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/" + (ext === "jpg" ? "jpeg" : ext) }));
    const img = new Image(); img.onload = () => resolve({ img, url }); img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This picture can't be shown.")); }; img.src = url;
  });
}
async function makeThumb(doc) {
  const r = await bridge().docBytes(doc.storedName);
  if (!r || !r.ok) throw new Error((r && r.error) || "No file");
  const ext = String(doc.ext || "").toLowerCase(); let src;
  if (ext === "pdf") { const pdf = await openPdf(r.bytes); try { src = await drawPage(pdf, 1, 220); } finally { pdf.destroy(); } }
  else { const { img, url } = await imageFromBytes(r.bytes, ext); src = img; setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const w = 220; const h = Math.round(((src.height || src.naturalHeight) / (src.width || src.naturalWidth)) * w);
  const c = document.createElement("canvas"); c.width = w; c.height = Math.min(h, 330);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(src, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.72);
}

/** Thumbnails for these documents: loads saved ones, makes missing ones one at a time. */
function useThumbs(docs) {
  const [thumbs, setThumbs] = useState({});
  const failed = useRef(new Set()); const busy = useRef(false);
  const key = (docs || []).map((d) => d.storedName).join("|");
  useEffect(() => {
    if (!bridge().thumbGet) return undefined;
    let live = true;
    const list = (docs || []).filter((d) => d.storedName && canPreview(d.ext));
    (async () => {
      const r = await bridge().thumbGet(list.map((d) => d.storedName)).catch(() => null);
      const have = (r && r.ok && r.thumbs) || {};
      if (!live) return; setThumbs((t) => ({ ...t, ...have }));
      // the list changed while pictures were being made: that run stops after the one in hand; wait for
      // it, then carry on with this list (this used to give up, leaving the rest without pictures)
      while (busy.current) { await new Promise((r) => setTimeout(r, 60)); if (!live) return; }
      busy.current = true;
      try {
        for (const d of list) {
          if (!live) break;
          if (have[d.storedName] || failed.current.has(d.storedName)) continue;
          try {
            const url = await makeThumb(d);
            await bridge().thumbSave(d.storedName, url);
            setThumbs((t) => ({ ...t, [d.storedName]: url }));
          } catch { failed.current.add(d.storedName); }
        }
      } finally { busy.current = false; }
    })();
    return () => { live = false; };
  }, [key]);
  return thumbs;
}

function DocThumb({ T, url, icon, onClick, title }) {
  const box = { width: 38, height: 48, flexShrink: 0, borderRadius: 4, border: `1px solid ${T.border}`, background: T.surfaceAlt, overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" };
  return <div onClick={onClick} title={title} style={box}>{url ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} /> : <span style={{ fontSize: 18 }}>{icon}</span>}</div>;
}

/** A page picture, drawn when it comes into view. */
function PageCanvas({ pdf, n, width, extra, onReady }) {
  const ref = useRef(null);
  useEffect(() => {
    let live = true;
    drawPage(pdf, n, width, extra).then((c) => {
      if (!live || !ref.current) return;
      c.style.width = "100%"; c.style.height = "auto"; c.style.display = "block";
      ref.current.innerHTML = ""; ref.current.appendChild(c); onReady && onReady();
    }).catch(() => {});
    return () => { live = false; };
  }, [pdf, n, width, extra]);
  return <div ref={ref} style={{ background: "#fff", minHeight: 40 }} />;
}

/**
 * props: doc, onClose, onOpen(storedName), onNewVersion(file, note), onSplit(files, removeOriginal)
 */
function DocPreview({ T, doc, onClose, onOpen, onNewVersion, onSplit }) {
  const ext = String(doc.ext || "").toLowerCase();
  const [state, setState] = useState({ phase: "loading" });
  const [pdf, setPdf] = useState(null);
  const [img, setImg] = useState(null);
  const [cur, setCur] = useState(1);
  const [turn, setTurn] = useState({});        // page (1-based) -> extra degrees
  const [drop, setDrop] = useState(new Set()); // pages to leave out
  const [cuts, setCuts] = useState(new Set()); // a new document starts at these pages
  const [seps, setSeps] = useState(null);      // { separators, groups } from the stored words
  const [removeOriginal, setRemoveOriginal] = useState(false);
  const [working, setWorking] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let live = true; let pdfDoc = null; let objUrl = null;
    (async () => {
      if (!canPreview(ext)) { setState({ phase: "none" }); return; }
      const r = await bridge().docBytes(doc.storedName).catch((e) => ({ ok: false, error: String(e) }));
      if (!live) return;
      if (!r || !r.ok) { setState({ phase: "error", error: (r && r.error) || "Couldn't load the file." }); return; }
      try {
        if (ext === "pdf") {
          pdfDoc = await openPdf(r.bytes); if (!live) return;
          setPdf(pdfDoc); setState({ phase: "ready", pages: pdfDoc.numPages });
          if (bridge().docPageInfo && pdfDoc.numPages > 1) bridge().docPageInfo(doc.storedName).then((pi) => { if (live && pi && pi.ok && pi.separators && pi.separators.length) setSeps(pi); }).catch(() => {});
        } else {
          const { url } = await imageFromBytes(r.bytes, ext); objUrl = url; if (!live) return;
          setImg(url); setState({ phase: "ready", pages: 1 });
        }
      } catch (e) { if (live) setState({ phase: "error", error: String(e && e.message || e) }); }
    })();
    return () => { live = false; if (pdfDoc) pdfDoc.destroy(); if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [doc.storedName]);

  const pages = state.pages || 0;
  const isPdf = ext === "pdf" && !!pdf;
  const toggle = (setFn, n) => setFn((s) => { const x = new Set(s); if (x.has(n)) x.delete(n); else x.add(n); return x; });
  const turned = Object.keys(turn).filter((k) => turn[k] % 360 !== 0);
  const groups = (() => {
    const out = []; let g = [];
    for (let n = 1; n <= pages; n++) { if (cuts.has(n) && g.length) { out.push(g); g = []; } if (!drop.has(n)) g.push(n - 1); }
    if (g.length) out.push(g);
    return out;
  })();
  const useSeparators = () => {
    const cutAt = new Set(); const sepSet = new Set(seps.separators.map((i) => i + 1));
    seps.groups.forEach((g, i) => { if (i > 0) cutAt.add(g[0] + 1); });
    setCuts(cutAt); setDrop(sepSet); setMsg("");
  };
  const savePages = async () => {
    setWorking("save"); setMsg("");
    try {
      const rotate = {}; for (const k of turned) rotate[Number(k) - 1] = turn[k];
      const r = await bridge().docEditPages({ storedName: doc.storedName, name: doc.name, rotate, remove: [...drop].map((n) => n - 1) });
      if (r && r.ok) { onNewVersion(r.file, `${turned.length ? `${turned.length} page${turned.length === 1 ? "" : "s"} turned` : ""}${turned.length && drop.size ? ", " : ""}${drop.size ? `${drop.size} removed` : ""}`); onClose(); }
      else setMsg((r && r.error) || "Couldn't save the pages.");
    } finally { setWorking(""); }
  };
  const split = async () => {
    setWorking("split"); setMsg("");
    try {
      const r = await bridge().docSplit({ storedName: doc.storedName, name: doc.name, groups });
      if (r && r.ok) { onSplit(r.files, removeOriginal); onClose(); }
      else setMsg((r && r.error) || "Couldn't split the document.");
    } finally { setWorking(""); }
  };

  const tool = (label, title, onClick, active) => <button onClick={onClick} title={title} style={{ ...btn(T, "secondary", "sm"), padding: "2px 7px", fontSize: 11, ...(active ? { borderColor: T.accent, color: T.accent } : {}) }}>{label}</button>;

  return (
    <div onClick={onClose} className="modal-wrap" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", zIndex: 60, display: "flex", alignItems: "stretch", justifyContent: "center", padding: "28px 20px" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 1180, background: T.surface, borderRadius: T.radiusLg, boxShadow: T.shadowMd, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderBottom: `1px solid ${T.border}` }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: T.fontDisplay, fontSize: 16, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{doc.name}</div>
            <div style={{ fontSize: 12, color: T.textMuted }}>{state.phase === "ready" && pages > 1 ? `${pages} pages` : ""}{isPdf ? " · Turn, remove or split pages below. Nothing changes until you save." : ""}</div>
          </div>
          <button onClick={() => onOpen(doc.storedName)} style={btn(T, "secondary", "sm")}>Open in its program</button>
          <button onClick={onClose} style={btn(T, "sm")}>Close</button>
        </div>

        {seps && cuts.size === 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 18px", background: T.accentSoft, borderBottom: `1px solid ${T.border}`, fontSize: 13 }}>
            <span style={{ flex: 1 }}>Found {seps.separators.length} separator sheet{seps.separators.length === 1 ? "" : "s"} in this scan. Split it into {seps.groups.length} documents there?</span>
            <button onClick={useSeparators} style={btn(T, "secondary", "sm")}>Mark the splits</button>
          </div>
        )}

        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          {isPdf && pages > 1 && (
            <div style={{ width: 168, flexShrink: 0, overflowY: "auto", borderRight: `1px solid ${T.border}`, padding: 10, background: T.surfaceAlt }}>
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <div key={n}>
                  {n > 1 && <div onClick={() => toggle(setCuts, n)} title="Start a new document at this page" style={{ cursor: "pointer", textAlign: "center", fontSize: 10.5, color: cuts.has(n) ? T.accent : T.textMuted, fontWeight: cuts.has(n) ? 800 : 400, borderTop: `2px ${cuts.has(n) ? "solid" : "dashed"} ${cuts.has(n) ? T.accent : "transparent"}`, margin: "4px 0", padding: "1px 0" }}>{cuts.has(n) ? "✂ new document starts here" : "✂ split here"}</div>}
                  <div onClick={() => setCur(n)} style={{ cursor: "pointer", border: `2px solid ${n === cur ? T.accent : "transparent"}`, borderRadius: 4, opacity: drop.has(n) ? 0.35 : 1, position: "relative" }}>
                    <PageCanvas pdf={pdf} n={n} width={140} extra={turn[n] || 0} />
                    {drop.has(n) && <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: T.red, fontWeight: 800, fontSize: 12 }}>left out</div>}
                  </div>
                  <div style={{ fontSize: 10.5, color: T.textMuted, textAlign: "center" }}>{n}{seps && seps.separators.includes(n - 1) ? " · separator" : ""}</div>
                </div>
              ))}
            </div>
          )}
          <div style={{ flex: 1, overflow: "auto", padding: 18, background: T.bg || T.surfaceAlt, display: "flex", flexDirection: "column", alignItems: "center" }}>
            {state.phase === "loading" && <p style={{ color: T.textMuted }}>Loading…</p>}
            {state.phase === "error" && <p style={{ color: T.orange }}>{state.error}</p>}
            {state.phase === "none" && <div style={{ textAlign: "center", color: T.textMuted, marginTop: 60 }}><p>There's no preview for this kind of file.</p><button onClick={() => onOpen(doc.storedName)} style={btn(T)}>Open it</button></div>}
            {state.phase === "ready" && img && <img src={img} alt={doc.name} style={{ maxWidth: "100%", boxShadow: T.shadowMd }} />}
            {state.phase === "ready" && isPdf && (
              <div style={{ width: "100%", maxWidth: 780 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  {pages > 1 && <><button onClick={() => setCur(Math.max(1, cur - 1))} disabled={cur <= 1} style={btn(T, "secondary", "sm")}>‹</button><span style={{ fontSize: 12.5, color: T.textMuted }}>Page {cur} of {pages}</span><button onClick={() => setCur(Math.min(pages, cur + 1))} disabled={cur >= pages} style={btn(T, "secondary", "sm")}>›</button></>}
                  <span style={{ flex: 1 }} />
                  {tool("⟲ Turn left", "Turn this page a quarter turn left", () => setTurn((t) => ({ ...t, [cur]: ((t[cur] || 0) - 90) % 360 })))}
                  {tool("⟳ Turn right", "Turn this page a quarter turn right", () => setTurn((t) => ({ ...t, [cur]: ((t[cur] || 0) + 90) % 360 })))}
                  {pages > 1 && tool(drop.has(cur) ? "Keep this page" : "Leave this page out", "Leave this page out of the saved document", () => toggle(setDrop, cur), drop.has(cur))}
                </div>
                <div style={{ boxShadow: T.shadowMd, opacity: drop.has(cur) ? 0.4 : 1 }}><PageCanvas pdf={pdf} n={cur} width={780} extra={turn[cur] || 0} /></div>
              </div>
            )}
          </div>
        </div>

        {isPdf && (turned.length > 0 || drop.size > 0 || cuts.size > 0 || msg) && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 18px", borderTop: `1px solid ${T.border}` }}>
            {msg && <span style={{ color: T.red, fontSize: 12.5, flexBasis: "100%" }}>{msg}</span>}
            {cuts.size > 0 ? (
              <>
                <span style={{ flex: 1, fontSize: 12.5, color: T.textMuted }}>
                  Split into <strong style={{ color: T.text }}>{groups.length} documents</strong> ({groups.map((g) => g.length).join(" + ")} pages){drop.size ? `, leaving out ${drop.size} page${drop.size === 1 ? "" : "s"}` : ""}. They keep this document's folder, tags, From and Type.
                  {turned.length > 0 && <><br /><span style={{ color: T.orange }}>Turned pages aren't kept when splitting. Save the turned pages first, then split.</span></>}
                </span>
                <label style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 5 }}><input type="checkbox" checked={removeOriginal} onChange={(e) => setRemoveOriginal(e.target.checked)} /> Remove the combined original afterwards</label>
                <button onClick={() => { setCuts(new Set()); setDrop(new Set()); }} style={linkBtn(T)}>Undo marks</button>
                <button onClick={split} disabled={!!working || groups.length < 2 || turned.length > 0} style={{ ...btn(T), opacity: working || groups.length < 2 || turned.length > 0 ? 0.6 : 1 }}>{working === "split" ? "Splitting…" : `Split into ${groups.length}`}</button>
              </>
            ) : (
              <>
                <span style={{ flex: 1, fontSize: 12.5, color: T.textMuted }}>{turned.length ? `${turned.length} page${turned.length === 1 ? "" : "s"} turned` : ""}{turned.length && drop.size ? " · " : ""}{drop.size ? `${drop.size} page${drop.size === 1 ? "" : "s"} left out` : ""}. Saving keeps the current file as an older version.</span>
                <button onClick={() => { setTurn({}); setDrop(new Set()); }} style={linkBtn(T)}>Undo changes</button>
                <button onClick={savePages} disabled={!!working} style={{ ...btn(T), opacity: working ? 0.6 : 1 }}>{working === "save" ? "Saving…" : "Save as a new version"}</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export { useThumbs, DocThumb, DocPreview, canPreview, hasPreview };
