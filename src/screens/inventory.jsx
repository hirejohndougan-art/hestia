import { Glyph } from "../ui/glyph.jsx";
import { Badge, Page, Panel, Stat, Field, Select } from "../ui/primitives.jsx";
import { HELP } from "../lib/help.js";
import { INV_CATS } from "../lib/giving.js";
import { KV, btn, linkBtn, statRow, tiny, two } from "../ui/style.jsx";
import { fmtDate, money, todayISO, escHtml } from "../lib/format.js";
import { appAlert, appConfirm } from "../lib/runtime.js";
import { AttImg, storeAttachment, useAttachment, loadAttachment, isPdfRef } from "../lib/attachments.js";
import { printHTML } from "../lib/receipts.js";
import { useState } from "react";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs); edited since by the line-by-line review. ──
const nz = (v) => Number(v) || 0;
// ════ INVENTORY (owned assets: photo, details, receipt, quantity) ════
function Inventory({ T, inventory, setInventory }) {
  const [editing, setEditing] = useState(null);
  const [sel, setSel] = useState(null);
  const [q, setQ] = useState(""); const [cat, setCat] = useState("All");
  // categories in use too (donated items arrive as "Donated", which wasn't a filter button)
  const cats = ["All", ...INV_CATS, ...Array.from(new Set(inventory.map((it) => it.cat).filter((c) => c && !INV_CATS.includes(c))))];
  const rows = inventory.filter((it) => (cat === "All" || it.cat === cat) && (it.name || "").toLowerCase().includes(q.toLowerCase()));
  const totalValue = inventory.reduce((a, it) => a + nz(it.value) * nz(it.qty), 0);
  const save = (it) => { setInventory((prev) => prev.some((x) => x.id === it.id) ? prev.map((x) => x.id === it.id ? it : x) : [...prev, it]); setEditing(null); setSel(it.id); };
  const remove = async (id) => {
    const it = inventory.find((x) => x.id === id);
    if (!await appConfirm(`Remove \u201c${(it && it.name) || "this item"}\u201d from Supplies and Equipment? Its photo and receipt are removed too.`)) return;
    setInventory((prev) => prev.filter((x) => x.id !== id)); setSel(null);
  };

  if (editing) return <InventoryEdit T={T} init={editing} onSave={save} onCancel={() => setEditing(null)} />;

  if (sel) {
    const it = inventory.find((x) => x.id === sel); if (!it) { queueMicrotask(() => setSel(null)); return null; }
    const e = escHtml;
    const viewReceipt = async () => {
      if (it.receiptFile && window.hestia && window.hestia.openAttachment) { const r = await window.hestia.openAttachment(it.receiptFile); if (r && !r.ok) appAlert("Couldn’t open the receipt: " + (r.error || "unknown error")); return; }
      const src = it.receiptImg || (it.receiptFile ? await loadAttachment(it.receiptFile) : null);
      if (src && /^data:image\//.test(src)) printHTML(`Receipt, ${it.name || "item"}`, `<img src="${src}" alt="" style="max-width:100%">`);
      else appAlert("This receipt is a PDF. Open it from the desktop app, where it opens in your PDF viewer.");
    };
    const printTag = () => printHTML(`Inventory, ${it.name || "item"}`, `
      <h1>${e(it.name || "Item")}</h1><div class="sub">${e([it.cat, it.location].filter(Boolean).join(" · "))}</div>
      <div class="row"><span class="k">Quantity</span><span>${nz(it.qty)}</span></div>
      <div class="row"><span class="k">Value each</span><span>${money(it.value)}</span></div>
      <div class="row tot"><span>Total value</span><span>${money(nz(it.value) * nz(it.qty))}</span></div>
      <div class="row"><span class="k">Acquired</span><span>${e([it.acquired ? fmtDate(it.acquired) : "", it.source, it.vendor].filter(Boolean).join(" · ") || "—")}</span></div>
      <div class="row"><span class="k">Receipt on file</span><span>${it.receipt ? "Yes" : "No"}</span></div>
      ${it.notes ? `<div class="row"><span class="k">Notes</span><span>${e(it.notes)}</span></div>` : ""}`);
    return (
      <Page T={T} title={it.name} sub={[it.cat, it.location].filter(Boolean).join(" · ")} back={() => setSel(null)}
        action={<><button onClick={() => setEditing(it)} style={btn(T, "secondary")}>Edit</button><button onClick={printTag} style={btn(T)}>Print</button></>}>
        <div className="two-col" style={two}>
          <Panel T={T} title="Photo">
            {(it.photo || it.photoFile) ? <AttImg file={it.photoFile} inline={it.photo} alt={it.name} style={{ width: "100%", borderRadius: T.radiusMd, border: `1px solid ${T.border}` }} />
              : <div style={{ aspectRatio: "4/3", borderRadius: T.radiusMd, border: `1px dashed ${T.borderMid}`, display: "grid", placeItems: "center", color: T.textDim, fontSize: 14, background: T.surfaceAlt }}>No photo</div>}
          </Panel>
          <div>
            <Panel T={T} title="Details">
              <KV T={T} k="Category" v={it.cat} /><KV T={T} k="Location" v={it.location} />
              <KV T={T} k="Quantity" v={<strong style={{ color: T.text }}>{it.qty}</strong>} />
              <KV T={T} k="Value each" v={money(it.value)} />
              <KV T={T} k="Total value" v={<strong style={{ color: T.text }}>{money(nz(it.value) * nz(it.qty))}</strong>} />
            </Panel>
            <Panel T={T} title="Acquisition & receipt">
              <KV T={T} k="Acquired" v={fmtDate(it.acquired)} /><KV T={T} k="Source" v={it.source} />
              {it.vendor && <KV T={T} k="From" v={it.vendor} />}
              <KV T={T} k="Receipt" v={it.receipt ? <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}><Badge T={T} tone={T.green}>On file</Badge>{(it.receiptFile || it.receiptImg) && <button onClick={viewReceipt} style={linkBtn(T)}>View</button>}</span> : <Badge T={T} tone={T.orange}>None</Badge>} />
              {it.notes && <KV T={T} k="Notes" v={it.notes} />}
            </Panel>
          </div>
        </div>
        <button onClick={() => remove(it.id)} style={{ ...linkBtn(T), color: T.red }}>Remove this item</button>
      </Page>
    );
  }

  const blank = { id: "i" + Date.now(), name: "", cat: "Equipment", location: "", qty: 1, value: 0, acquired: todayISO(), source: "Purchased", vendor: "", photo: null, receipt: false, receiptImg: null, notes: "" };
  return (
    <Page T={T} title="Supplies and Equipment" help={HELP.inventory} sub="Things the society owns: equipment, supplies, and furniture. Photograph an item, record its details, attach a receipt, and track quantity."
      action={<button onClick={() => setEditing(blank)} style={btn(T)}>+ Add item</button>}>
      <div className="stat-row" style={statRow}>
        <Stat T={T} n={inventory.length} l="Items tracked" />
        <Stat T={T} n={inventory.reduce((a, it) => a + nz(it.qty), 0)} l="Total units" />
        <Stat T={T} n={money(totalValue)} l="Estimated value" />
        <Stat T={T} n={inventory.filter((it) => !it.receipt).length} l="Missing a receipt" tone={inventory.some((it) => !it.receipt) ? T.orange : undefined} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 14, marginBottom: 14, flexWrap: "wrap" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search inventory" style={{ flex: 1, minWidth: 220, border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "10px 14px", fontSize: 15, color: T.text, outline: "none" }} />
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
          {cats.map((c) => <button key={c} onClick={() => setCat(c)} style={{ border: `1px solid ${cat === c ? T.accent : T.border}`, background: cat === c ? T.accentSoft : T.surface, color: cat === c ? T.accent : T.textMuted, padding: "7px 14px", borderRadius: 99, fontSize: 14, fontWeight: 600 }}>{c}</button>)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 14 }}>
        {rows.map((it) => (
          <button key={it.id} onClick={() => setSel(it.id)} className="tile" style={{ textAlign: "left", background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.radiusLg, overflow: "hidden", boxShadow: T.shadow, transition: "all .15s", display: "flex", flexDirection: "column" }}>
            <div style={{ aspectRatio: "4/3", background: T.surfaceAlt, display: "grid", placeItems: "center", overflow: "hidden" }}>
              {(it.photo || it.photoFile) ? <AttImg file={it.photoFile} inline={it.photo} alt={it.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 34, opacity: 0.4 }}><Glyph e="📦" size={20} /></span>}
            </div>
            <div style={{ padding: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.3 }}>{it.name}</div>
                <Badge T={T} tone={it.receipt ? T.green : T.orange}>{it.receipt ? "📄" : "no rcpt"}</Badge>
              </div>
              <div style={{ fontSize: 14, color: T.textMuted, marginTop: 4 }}>{[it.cat, it.location].filter(Boolean).join(" · ")}</div>
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, fontSize: 14 }}>
                <span style={{ color: T.textMuted }}>Qty <strong style={{ color: T.text }}>{it.qty}</strong></span>
                <span style={{ fontFamily: T.fontDisplay, fontWeight: 800 }}>{money(nz(it.value) * nz(it.qty))}</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      <p style={tiny(T)}>This is the society's own property, separate from the shop catalog. Use it for insurance, audits, and knowing what you have.</p>
    </Page>
  );
}
// ── add / edit an inventory item, with photo + receipt capture ──
function InventoryEdit({ T, init, onSave, onCancel }) {
  const [it, setIt] = useState(init);
  const set = (k, v) => setIt({ ...it, [k]: v });
  // Photos and receipts are stored as files beside the data file (desktop), shrunk first;
  // they used to sit inside the data file as text and made every save several MB larger.
  const [busy, setBusy] = useState("");
  const pick = (e, onDone) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const r = new FileReader(); r.onload = () => onDone(String(r.result)); r.readAsDataURL(f); };
  const onPhoto = (e) => pick(e, async (url) => { setBusy("photo"); const a = await storeAttachment(url, "inv"); setBusy(""); if (a.error) appAlert("The photo couldn’t be saved as a file (" + a.error + "), so it’s kept inside the data file instead.");
    setIt((cur) => ({ ...cur, photo: a.inline || null, photoFile: a.file || null })); });
  const onReceipt = (e) => pick(e, async (url) => { setBusy("receipt"); const a = await storeAttachment(url, "rcpt"); setBusy(""); if (a.error) appAlert("The receipt couldn’t be saved as a file (" + a.error + "), so it’s kept inside the data file instead.");
    setIt((cur) => ({ ...cur, receiptImg: a.inline || null, receiptFile: a.file || null, receipt: true })); });
  const photoSrc = useAttachment(it.photoFile, it.photo);
  const receiptSrc = useAttachment(it.receiptFile, it.receiptImg);
  const hasPhoto = !!(it.photo || it.photoFile); const hasReceipt = !!(it.receiptImg || it.receiptFile);
  const isNew = init.name === "";
  return (
    <Page T={T} title={isNew ? "Add inventory item" : `Edit ${it.name || "item"}`} sub="Photograph the item, record its details, attach a receipt, and set the quantity." back={onCancel}>
      <div className="two-col" style={two}>
        <Panel T={T} title="Photo">
          <div style={{ aspectRatio: "4/3", borderRadius: T.radiusMd, border: `1px ${hasPhoto ? "solid" : "dashed"} ${hasPhoto ? T.border : T.borderMid}`, overflow: "hidden", display: "grid", placeItems: "center", background: T.surfaceAlt, marginBottom: 12 }}>
            {busy === "photo" ? <span style={{ color: T.textDim, fontSize: 14 }}>Saving photo…</span> : hasPhoto ? (photoSrc ? <img src={photoSrc} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: T.textDim, fontSize: 14 }}>Photo file not found</span>) : <span style={{ color: T.textDim, fontSize: 14, textAlign: "center" }}>No photo yet</span>}
          </div>
          <div style={{ display: "flex", gap: 9 }}>
            <label style={{ ...btn(T, "primary"), flex: 1, textAlign: "center", cursor: "pointer" }}>
              Take photo<input type="file" accept="image/*" capture="environment" onChange={onPhoto} style={{ display: "none" }} />
            </label>
            <label style={{ ...btn(T, "secondary"), flex: 1, textAlign: "center", cursor: "pointer" }}>
              Choose file<input type="file" accept="image/*" onChange={onPhoto} style={{ display: "none" }} />
            </label>
          </div>
          {hasPhoto && <button onClick={() => setIt({ ...it, photo: null, photoFile: null })} style={{ ...linkBtn(T), color: T.red, marginTop: 10 }}>Remove photo</button>}
        </Panel>

        <div>
          <Panel T={T} title="Details">
            <div style={{ marginBottom: 12 }}><Field T={T} label="Item name" value={it.name} onChange={(v) => set("name", v)} placeholder="What is it?" /></div>
            <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
              <Select T={T} label="Category" value={it.cat} onChange={(v) => set("cat", v)} options={it.cat && !INV_CATS.includes(it.cat) ? [...INV_CATS, it.cat] : INV_CATS} />
              <Field T={T} label="Location" value={it.location} onChange={(v) => set("location", v)} placeholder="Where it lives" />
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <Field T={T} label="Quantity" value={it.qty} onChange={(v) => set("qty", Math.max(0, Number(v) || 0))} type="number" />
              <Field T={T} label="Value each ($)" value={it.value} onChange={(v) => set("value", Math.max(0, Number(v) || 0))} type="number" />
            </div>
          </Panel>
          <Panel T={T} title="Acquisition">
            <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
              <Field T={T} label="Date acquired" value={it.acquired} onChange={(v) => set("acquired", v)} type="date" />
              <Select T={T} label="Source" value={it.source} onChange={(v) => set("source", v)} options={["Purchased", "Donated", "Grant-funded", "Other"]} />
            </div>
            <Field T={T} label="Vendor or donor" value={it.vendor} onChange={(v) => set("vendor", v)} placeholder="Where it came from" />
          </Panel>
        </div>
      </div>

      <Panel T={T} title="Receipt">
        <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
          <div style={{ width: 160, flexShrink: 0 }}>
            <div style={{ aspectRatio: "3/4", borderRadius: T.radiusMd, border: `1px ${hasReceipt ? "solid" : "dashed"} ${hasReceipt ? T.border : T.borderMid}`, overflow: "hidden", display: "grid", placeItems: "center", background: T.surfaceAlt }}>
              {busy === "receipt" ? <span style={{ color: T.textDim, fontSize: 14 }}>Saving…</span> : hasReceipt ? (isPdfRef(it.receiptFile, it.receiptImg) ? <span style={{ color: T.text, fontSize: 14, textAlign: "center", padding: 8 }}>PDF receipt attached</span> : receiptSrc ? <img src={receiptSrc} alt="receipt" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ color: T.textDim, fontSize: 14 }}>Receipt file not found</span>) : <span style={{ color: T.textDim, fontSize: 14 }}>No receipt</span>}
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 14, color: T.textMuted, lineHeight: 1.55, margin: "0 0 12px" }}>Attach a photo or scan of the receipt for purchases. Useful for insurance, audits, and grant reporting.</p>
            <div style={{ display: "flex", gap: 9 }}>
              <label style={{ ...btn(T, "primary"), cursor: "pointer" }}>Photograph receipt<input type="file" accept="image/*" capture="environment" onChange={onReceipt} style={{ display: "none" }} /></label>
              <label style={{ ...btn(T, "secondary"), cursor: "pointer" }}>Upload file<input type="file" accept="image/*,application/pdf" onChange={onReceipt} style={{ display: "none" }} /></label>
            </div>
            {hasReceipt && <button onClick={() => setIt({ ...it, receiptImg: null, receiptFile: null, receipt: false })} style={{ ...linkBtn(T), color: T.red, marginTop: 10 }}>Remove receipt</button>}
          </div>
        </div>
      </Panel>

      <Panel T={T} title="Notes">
        <textarea value={it.notes} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="Condition, serial number, anything worth recording" style={{ width: "100%", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "9px 12px", fontSize: 14.5, color: T.text, outline: "none", fontFamily: T.fontBody, resize: "vertical" }} />
      </Panel>

      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
        <button onClick={onCancel} style={btn(T, "secondary")}>Cancel</button>
        <button onClick={() => onSave(it)} disabled={!!busy || !(it.name || "").trim()} style={{ ...btn(T), opacity: !busy && (it.name || "").trim() ? 1 : 0.5 }}>Save item</button>
      </div>
    </Page>
  );
}

// ── exports ──
export { Inventory, InventoryEdit };
