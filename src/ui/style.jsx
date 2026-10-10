import React, { useState } from "react";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
const KV = ({ T, k, v, mono }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 13.5 }}>
    <span style={{ color: T.textMuted }}>{k}</span>
    <span style={{ color: T.text, fontWeight: 500, textAlign: "right", fontFamily: mono ? "ui-monospace,monospace" : "inherit", fontSize: mono ? 13 : 13.5 }}>{v}</span>
  </div>
);
const btn = (T, kind = "primary", size = "md") => {
  const sz = { sm: { padding: "6px 12px", fontSize: 13 }, md: { padding: "8px 16px", fontSize: 14 }, lg: { padding: "10px 20px", fontSize: 15 } }[size];
  const variants = {
    primary: { background: T.accent, color: "#fff", border: `1px solid ${T.accent}` },
    secondary: { background: T.surface, color: T.text, border: `1px solid ${T.borderMid}` },
    ghost: { background: "transparent", color: T.text, border: "1px solid transparent" },
  };
  return { ...sz, ...variants[kind], borderRadius: T.radiusMd, fontWeight: 700, fontFamily: T.fontBody };
};
const linkBtn = (T) => ({ background: "none", border: "none", color: T.accent, fontSize: 12.5, fontWeight: 600, padding: 0 });
const muted2 = (T) => ({ fontSize: 11.5, color: T.textMuted, marginTop: 2 });
const tiny = (T) => ({ fontSize: 11.5, color: T.textDim, lineHeight: 1.5, margin: "12px 0 0" });
const lbl = (T) => ({ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 4 });
const two = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 };
const statRow = { display: "flex", gap: 12, marginBottom: 18, flexWrap: "wrap" };
// track viewport width so components can adapt to phone/tablet/desktop
function useViewport() {
  const [w, setW] = useState(typeof window !== "undefined" ? window.innerWidth : 1200);
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return { w, isMobile: w < 760, isTablet: w >= 760 && w < 1024, isCompact: w < 1024 };
}
const PRow = ({ T, l, v, big }) => (
  <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", color: big ? T.text : T.textMuted, fontSize: big ? 20 : 13, fontFamily: big ? T.fontDisplay : T.fontBody, fontWeight: big ? 800 : 400, paddingTop: big ? 6 : 3 }}><span>{l}</span><span>{v}</span></div>
);
const lblS = (T) => ({ fontSize: 11.5, color: T.textMuted, fontWeight: 600, display: "block", marginBottom: 5 });

// ── exports ──
export { KV, PRow, btn, linkBtn, muted2, tiny, lbl, lblS, two, statRow, useViewport };
