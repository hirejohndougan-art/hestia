// ── Charts for printed reports (0.9.116, build list 37–43) ──
// Plain SVG strings, no chart library, so they work offline and print. Every bar and
// slice carries its own number, so a black-and-white printout reads the same as color
// (build list 42). Colors step from dark to light so they still differ in gray.
import { money } from "./format.js";

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// dark → light so neighbors differ in grayscale too
const PALETTE = ["#1e3a8a", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#4d7c0f", "#0369a1", "#a16207", "#6b7280"];
const LIGHT = ["#93c5fd", "#5eead4", "#fcd34d", "#c4b5fd", "#fda4af", "#bef264", "#7dd3fc", "#fde68a", "#d1d5db"];
const WRAP = "display:block;margin:10px 0 18px;-webkit-print-color-adjust:exact;print-color-adjust:exact;break-inside:avoid;page-break-inside:avoid";
const fmt = (v, isMoney) => isMoney ? money(v).replace(/\.00$/, "") : String(Math.round(v * 10) / 10);
const short = (v, isMoney) => {
  const n = Number(v) || 0;
  if (!isMoney) return String(Math.round(n));
  if (Math.abs(n) >= 10000) return "$" + Math.round(n / 1000) + "k";
  return "$" + Math.round(n).toLocaleString("en-US");
};
const title = (t, sub) => t ? `<div style="font-size:13px;font-weight:700;color:#0f172a;margin:0 0 2px">${esc(t)}</div>${sub ? `<div style="font-size:11px;color:#64748b;margin:0 0 6px">${esc(sub)}</div>` : ""}` : "";
const legend = (series) => series.length < 2 ? "" : `<div style="display:flex;gap:14px;flex-wrap:wrap;font-size:11px;color:#334155;margin-top:4px">${series.map((s, i) =>
  `<span style="display:inline-flex;align-items:center;gap:5px"><span style="display:inline-block;width:11px;height:11px;border-radius:2px;background:${s.color || PALETTE[i]};border:1px solid #0f172a33"></span>${esc(s.name)}</span>`).join("")}</div>`;

// Vertical bars. data: [{ label, values: [n, n…] }], series: [{ name }] (stacked when more than one).
function barChart({ data, series, title: t, sub, isMoney, height = 170 }) {
  const rows = data || []; const ser = (series && series.length ? series : [{ name: "" }]).map((s, i) => ({ ...s, color: s.color || (i === 0 ? PALETTE[0] : LIGHT[i - 1] || PALETTE[i]) }));
  if (!rows.length) return "";
  const totals = rows.map((r) => (r.values || []).reduce((a, v) => a + (Number(v) || 0), 0));
  const max = Math.max(1, ...totals);
  const W = Math.max(320, rows.length * 46); const top = 18, bottom = 34, H = height; const plot = H - top - bottom;
  const bw = Math.min(34, (W / rows.length) * 0.62); const step = W / rows.length;
  const bars = rows.map((r, i) => {
    const x = i * step + (step - bw) / 2; let y = top + plot; let segs = "";
    const multi = (r.values || []).filter((v) => (Number(v) || 0) > 0).length > 1; // one part only: the total above says it
    (r.values || []).forEach((v, k) => {
      const n = Number(v) || 0; if (n <= 0) return;
      const h = Math.max(1.5, (n / max) * plot); y -= h;
      segs += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" fill="${ser[k].color}" stroke="#0f172a" stroke-opacity="0.25" stroke-width="0.6"/>`;
      if (ser.length > 1 && multi && h >= 13) segs += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y + h / 2 + 3.5).toFixed(1)}" text-anchor="middle" font-size="9" fill="${k === 0 ? "#fff" : "#0f172a"}">${esc(short(n, isMoney))}</text>`;
    });
    const tot = totals[i];
    const lab = `<text x="${(x + bw / 2).toFixed(1)}" y="${(top + plot + 13).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#334155">${esc(r.label)}</text>`;
    const val = `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0f172a">${tot ? esc(short(tot, isMoney)) : "0"}</text>`;
    return segs + val + lab;
  }).join("");
  const axis = `<line x1="0" y1="${top + plot}" x2="${W}" y2="${top + plot}" stroke="#94a3b8" stroke-width="1"/>`;
  return `<div style="${WRAP}">${title(t, sub)}<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${Math.max(420, W)}px;height:auto" role="img" aria-label="${esc(t || "Bar chart")}" xmlns="http://www.w3.org/2000/svg">${axis}${bars}</svg>${legend(ser)}</div>`;
}

// Horizontal bars, one per row, with the value printed at the end. data: [{ label, value, note }]
function hbarChart({ data, title: t, sub, isMoney, max: maxIn }) {
  const rows = (data || []).filter((r) => r);
  if (!rows.length) return "";
  const max = Math.max(1, maxIn || 0, ...rows.map((r) => Number(r.value) || 0));
  const LW = 150, BW = 260, VW = 90, RH = 20; const W = LW + BW + VW; const H = rows.length * RH + 4;
  const body = rows.map((r, i) => {
    const y = i * RH + 2; const w = Math.max((Number(r.value) || 0) > 0 ? 2 : 0, ((Number(r.value) || 0) / max) * BW);
    const label = String(r.label || ""); const cut = label.length > 24 ? label.slice(0, 23) + "\u2026" : label;
    return `<text x="${LW - 6}" y="${y + 13}" text-anchor="end" font-size="10.5" fill="#0f172a">${esc(cut)}</text>`
      + `<rect x="${LW}" y="${y + 3}" width="${w.toFixed(1)}" height="${RH - 7}" rx="2" fill="${r.color || PALETTE[i % 2 ? 1 : 0]}" stroke="#0f172a" stroke-opacity="0.25" stroke-width="0.6"/>`
      + `<text x="${LW + w + 5}" y="${y + 13}" font-size="10.5" font-weight="700" fill="#0f172a">${esc(fmt(Number(r.value) || 0, isMoney))}${r.note ? `<tspan font-weight="400" fill="#64748b"> ${esc(r.note)}</tspan>` : ""}</text>`;
  }).join("");
  return `<div style="${WRAP}">${title(t, sub)}<svg viewBox="0 0 ${W} ${H}" width="${W}" style="max-width:100%;height:auto" role="img" aria-label="${esc(t || "Bar chart")}" xmlns="http://www.w3.org/2000/svg">${body}</svg></div>`;
}

// Pie with the count and percent in the legend, and the percent on each slice big enough to hold it.
function pieChart({ data, title: t, sub, isMoney }) {
  const rows = (data || []).filter((r) => (Number(r.value) || 0) > 0);
  if (!rows.length) return "";
  const total = rows.reduce((a, r) => a + Number(r.value), 0);
  const R = 70, C = 80; let a0 = -Math.PI / 2; let slices = ""; let labels = "";
  rows.forEach((r, i) => {
    const frac = Number(r.value) / total; const a1 = a0 + frac * Math.PI * 2; const color = r.color || PALETTE[i % PALETTE.length];
    if (rows.length === 1) slices += `<circle cx="${C}" cy="${C}" r="${R}" fill="${color}" stroke="#fff" stroke-width="1.5"/>`;
    else {
      const x0 = C + R * Math.cos(a0), y0 = C + R * Math.sin(a0), x1 = C + R * Math.cos(a1), y1 = C + R * Math.sin(a1);
      slices += `<path d="M${C},${C} L${x0.toFixed(2)},${y0.toFixed(2)} A${R},${R} 0 ${frac > 0.5 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)} Z" fill="${color}" stroke="#fff" stroke-width="1.5"/>`;
    }
    if (frac >= 0.07) { const am = (a0 + a1) / 2; const lx = C + R * 0.62 * Math.cos(am), ly = C + R * 0.62 * Math.sin(am);
      labels += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff" stroke="#0f172a" stroke-width="2" paint-order="stroke">${Math.round(frac * 100)}%</text>`; }
    a0 = a1;
  });
  const key = `<div style="display:flex;flex-direction:column;gap:4px;font-size:11.5px;color:#0f172a">${rows.map((r, i) =>
    `<div style="display:flex;align-items:center;gap:7px"><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${r.color || PALETTE[i % PALETTE.length]};border:1px solid #0f172a55;flex:none"></span><span>${esc(r.label)}</span><span style="margin-left:auto;padding-left:12px;font-weight:700">${esc(fmt(Number(r.value), isMoney))}</span><span style="color:#64748b;width:38px;text-align:right">${Math.round((Number(r.value) / total) * 100)}%</span></div>`).join("")}
    <div style="border-top:1px solid #cbd5e1;padding-top:3px;display:flex;font-weight:700"><span>Total</span><span style="margin-left:auto">${esc(fmt(total, isMoney))}</span><span style="width:38px"></span></div></div>`;
  return `<div style="${WRAP}">${title(t, sub)}<div style="display:flex;gap:22px;align-items:center;flex-wrap:wrap"><svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label="${esc(t || "Pie chart")}" xmlns="http://www.w3.org/2000/svg">${slices}${labels}</svg>${key}</div></div>`;
}

// Two periods side by side for each measure (build list 43). rows: [{ label, a, b, isMoney }]
function compareChart({ rows, aName, bName, aShort, bShort, title: t, sub }) {
  const list = rows || []; if (!list.length) return "";
  const LW = 176, BW = 240, VW = 130, GH = 44; const W = LW + BW + VW; const H = list.length * GH + 4;
  const body = list.map((r, i) => {
    const y = i * GH + 2; const max = Math.max(1, Number(r.a) || 0, Number(r.b) || 0);
    const bar = (v, k) => { const w = Math.max((Number(v) || 0) > 0 ? 2 : 0, ((Number(v) || 0) / max) * BW); const yy = y + 4 + k * 17;
      return `<rect x="${LW}" y="${yy}" width="${w.toFixed(1)}" height="14" rx="2" fill="${k ? LIGHT[0] : PALETTE[0]}" stroke="#0f172a" stroke-opacity="0.3" stroke-width="0.6"/>`
        + `<text x="${LW + w + 5}" y="${yy + 11}" font-size="10.5" fill="#0f172a"><tspan font-weight="700">${esc(fmt(Number(v) || 0, r.isMoney))}</tspan><tspan fill="#64748b"> ${esc(k ? (bShort || bName) : (aShort || aName))}</tspan></text>`; };
    const a = Number(r.a) || 0, b = Number(r.b) || 0; const ch = a ? Math.round(((b - a) / a) * 100) : null;
    return `<text x="${LW - 8}" y="${y + 15}" text-anchor="end" font-size="11" font-weight="700" fill="#0f172a">${esc(r.label)}</text>`
      + `<text x="${LW - 8}" y="${y + 30}" text-anchor="end" font-size="10" fill="#475569">${ch == null ? "" : (ch > 0 ? "+" : "") + ch + "%"}</text>` + bar(a, 0) + bar(b, 1);
  }).join("");
  return `<div style="${WRAP}">${title(t, sub)}<svg viewBox="0 0 ${W} ${H}" width="${W}" style="max-width:100%;height:auto" role="img" aria-label="${esc(t || "Comparison")}" xmlns="http://www.w3.org/2000/svg">${body}</svg>${legend([{ name: aName, color: PALETTE[0] }, { name: bName, color: LIGHT[0] }])}</div>`;
}

// Twelve month buckets ending with the month holding `endISO` (or starting at `startISO`).
function monthBuckets({ startISO, months = 12 }) {
  const d = new Date((startISO || new Date().toISOString().slice(0, 10)) + "T00:00:00"); d.setDate(1);
  const out = [];
  for (let i = 0; i < months; i++) { const m = new Date(d.getFullYear(), d.getMonth() + i, 1); out.push({ key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`, label: m.toLocaleString("en-US", { month: "short" }) + (m.getMonth() === 0 || i === 0 ? " \u2019" + String(m.getFullYear()).slice(2) : "") }); }
  return out;
}

export { barChart, hbarChart, pieChart, compareChart, monthBuckets, PALETTE };
