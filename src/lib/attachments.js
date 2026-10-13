// Attachments: inventory photos/receipts and shop item photos.
// On the desktop each one is a file in the "attachments" folder next to the data
// file and the record keeps only its name (photoFile / receiptFile). In the
// browser preview (no desktop bridge) they stay inline as data URLs, as before.
import React from "react";

const hasBridge = () => typeof window !== "undefined" && !!(window.hestia && window.hestia.saveAttachment);

// Phone photos are often 3-6 MB. Scale images down to at most `maxDim` pixels on the
// long side and re-encode as JPEG; PDFs and small images are left alone.
function shrinkImage(dataURL, maxDim = 1600, quality = 0.82) {
  return new Promise((resolve) => {
    if (!/^data:image\/(jpeg|png|webp)/i.test(dataURL || "") || typeof document === "undefined") { resolve(dataURL); return; }
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      if (scale === 1 && dataURL.length < 500000) { resolve(dataURL); return; }
      try {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL("image/jpeg", quality);
        resolve(out.length < dataURL.length ? out : dataURL);
      } catch { resolve(dataURL); }
    };
    img.onerror = () => resolve(dataURL);
    img.src = dataURL;
  });
}

// Store a picked file. Returns { file } on the desktop, or { inline } in the browser
// preview (or if the desktop write failed, with `error` set so the caller can say so).
async function storeAttachment(dataURL, prefix) {
  const small = await shrinkImage(dataURL);
  if (!hasBridge()) return { inline: small };
  const r = await window.hestia.saveAttachment({ dataURL: small, prefix }).catch((e) => ({ ok: false, error: String(e) }));
  return r && r.ok ? { file: r.name } : { inline: small, error: (r && r.error) || "unknown error" };
}

const cache = new Map(); // file name -> data URL (or null while missing)
async function loadAttachment(file) {
  if (!file) return null;
  if (cache.has(file)) return cache.get(file);
  if (!hasBridge() || !window.hestia.readAttachment) return null;
  const r = await window.hestia.readAttachment(file).catch(() => null);
  const url = r && r.ok ? r.dataURL : null;
  cache.set(file, url);
  return url;
}
// src for an <img>: the inline data URL if there is one, otherwise the file's contents.
function useAttachment(file, inline) {
  const [url, setUrl] = React.useState(inline || (file && cache.get(file)) || null);
  React.useEffect(() => {
    let live = true;
    if (inline) { setUrl(inline); return undefined; }
    if (!file) { setUrl(null); return undefined; }
    loadAttachment(file).then((u) => { if (live) setUrl(u); });
    return () => { live = false; };
  }, [file, inline]);
  return url;
}
// an <img> for a stored attachment (file on the desktop, or inline data)
function AttImg({ file, inline, alt, style }) {
  const src = useAttachment(file, inline);
  return src ? React.createElement("img", { src, alt: alt || "", style }) : React.createElement("span", { style: { ...(style || {}), display: "inline-block", background: "rgba(127,127,127,.12)" } });
}
const isPdfRef = (file, inline) => /\.pdf$/i.test(file || "") || /^data:application\/pdf/i.test(inline || "");

// Every attachment file name the data refers to.
function attachmentRefs(inventory, stock) {
  const out = [];
  (inventory || []).forEach((it) => { if (it && it.photoFile) out.push(it.photoFile); if (it && it.receiptFile) out.push(it.receiptFile); });
  (stock || []).forEach((p) => { if (p && p.photoFile) out.push(p.photoFile); });
  return out;
}
// One-time move of inline data-URL photos/receipts into files (desktop only).
// Returns per-record patches { inventory: {id: patch}, stock: {id: patch} }, or null
// when nothing needed moving. Each patch carries the inline value it replaces
// (`was`) so the caller applies it only if the record hasn't changed meanwhile.
async function migrateInlineAttachments(inventory, stock) {
  if (!hasBridge()) return null;
  const isData = (v) => typeof v === "string" && v.startsWith("data:");
  const out = { inventory: {}, stock: {} }; let n = 0;
  for (const it of inventory || []) {
    if (!it || !it.id) continue;
    const patch = {};
    if (isData(it.photo)) { const r = await storeAttachment(it.photo, "inv"); if (r.file) Object.assign(patch, { photo: null, photoFile: r.file }); }
    if (isData(it.receiptImg)) { const r = await storeAttachment(it.receiptImg, "rcpt"); if (r.file) Object.assign(patch, { receiptImg: null, receiptFile: r.file, receipt: true }); }
    if (Object.keys(patch).length) { out.inventory[it.id] = { patch, was: { photo: it.photo, receiptImg: it.receiptImg } }; n++; }
  }
  for (const p of stock || []) {
    if (!p || !p.id || !isData(p.photo)) continue;
    const r = await storeAttachment(p.photo, "shop");
    if (r.file) { out.stock[p.id] = { patch: { photo: "", photoFile: r.file }, was: { photo: p.photo } }; n++; }
  }
  return n ? out : null;
}
// Apply migration patches to a list (only to records still holding the same inline data).
function applyAttachmentPatches(list, patches) {
  if (!patches) return list;
  return (list || []).map((x) => { const m = x && patches[x.id]; if (!m) return x; return Object.keys(m.was).every((k) => x[k] === m.was[k]) ? { ...x, ...m.patch } : x; });
}

export { AttImg, shrinkImage, storeAttachment, loadAttachment, useAttachment, isPdfRef, attachmentRefs, migrateInlineAttachments, applyAttachmentPatches };
