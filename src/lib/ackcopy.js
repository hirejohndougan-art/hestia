// Stored copies of printed thank-you letters (0.9.114).
//
// Each gift keeps the exact letter that was printed (ackCopy) so it can be reprinted. A letter
// with a signature picture or a logo carried that whole picture, as text, in every gift it went
// to: 500 thank-yous with a 60 KB signature added 30 MB to the data file. Now each picture is kept
// once, in ackImages { key: data URL }, and the stored letter names it by key; reprinting puts the
// picture back. Small pictures (under 2 KB) stay inline.
const MIN_INLINE = 2048;
const DATA_URL = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi;
const MARK = "hestia-ack-img:";

// a short, stable key for a picture (FNV-1a over the text, plus its length)
function keyFor(dataUrl) {
  let h = 0x811c9dc5;
  for (let i = 0; i < dataUrl.length; i++) { h ^= dataUrl.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36) + "-" + dataUrl.length.toString(36);
}
// html with big pictures swapped for keys, and the pictures it used: { html, images }
function packAck(html) {
  const images = {};
  const out = String(html == null ? "" : html).replace(DATA_URL, (m) => {
    if (m.length < MIN_INLINE) return m;
    const k = keyFor(m); images[k] = m; return MARK + k;
  });
  return { html: out, images };
}
// the letter as printed, pictures back in place (a missing picture is left out, not broken text)
function unpackAck(html, images) {
  const imgs = images || {};
  return String(html == null ? "" : html).replace(/hestia-ack-img:([a-z0-9]+-[a-z0-9]+)/g, (_m, k) => imgs[k] || "");
}
// One pass over every gift: copies that still carry pictures are packed. Returns null when
// nothing changed, so the caller can skip saving.
function packAllAcks(donations, images) {
  let changed = false; const imgs = { ...(images || {}) };
  const next = (donations || []).map((d) => {
    if (!d || typeof d.ackCopy !== "string" || d.ackCopy.indexOf("data:image/") < 0) return d;
    const r = packAck(d.ackCopy);
    if (r.html === d.ackCopy) return d;
    Object.assign(imgs, r.images); changed = true;
    return { ...d, ackCopy: r.html };
  });
  return changed ? { donations: next, images: imgs } : null;
}
// Pictures nothing refers to any more, dropped. `sources` is everything that can still hold a
// letter: the gifts, Recently deleted (a gift put back keeps its letter) and the change log (an
// undo can bring an old copy back). Run once at load, not on every edit.
function pruneAckImages(sources, images) {
  const used = new Set();
  for (const src of sources || []) {
    let text = ""; try { text = typeof src === "string" ? src : JSON.stringify(src) || ""; } catch { continue; }
    if (text.indexOf(MARK) < 0) continue;
    for (const m of text.matchAll(/hestia-ack-img:([a-z0-9]+-[a-z0-9]+)/g)) used.add(m[1]);
  }
  const out = {}; let dropped = false;
  for (const [k, v] of Object.entries(images || {})) { if (used.has(k)) out[k] = v; else dropped = true; }
  return dropped ? out : images || {};
}
export { packAck, unpackAck, packAllAcks, pruneAckImages, keyFor };
