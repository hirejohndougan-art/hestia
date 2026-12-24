// What a Help topic looks like: text, pictures and "How do I…" steps (0.9.123).
// Used by the "?" beside a page's title (primitives.jsx) and by the Help page (shell.jsx).
import React, { useState } from "react";
import { HELP, HOWTO } from "../lib/help.js";
import { HELP_SHOTS } from "./helpshots.js";

// **words on the screen** in bold; everything else as it is
const Rich = ({ T, text }) => String(text).split(/\*\*(.+?)\*\*/g).map((p, i) => (i % 2 ? <strong key={i} style={{ color: T.text, fontWeight: 700 }}>{p}</strong> : p));
const plain = (s) => String(s).replace(/\*\*/g, "");

const isDarkTheme = (T) => { const m = /^#(..)(..)(..)$/.exec(T.bg || ""); return !m || m.slice(1).reduce((a, x) => a + parseInt(x, 16), 0) < 384; };

// A picture of the page, in the light or dark look. Click to see it full size.
function Shot({ T, name, alt }) {
  const [big, setBig] = useState(false);
  React.useEffect(() => {
    if (!big) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setBig(false); } }; // closes the picture, not the Help behind it
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [big]);
  const s = HELP_SHOTS[name]; if (!s) return null;
  const src = isDarkTheme(T) ? s.dark : s.light;
  return (
    <figure style={{ margin: "0 0 16px" }}>
      <button type="button" data-shot={name} onClick={() => setBig(true)} title="Click to see it larger" style={{ display: "block", width: "100%", padding: 0, border: `1px solid ${T.borderMid}`, borderRadius: T.radiusMd, overflow: "hidden", background: T.bg, cursor: "zoom-in" }}>
        <img src={src} alt={alt} style={{ display: "block", width: "100%", height: "auto" }} />
      </button>
      <figcaption style={{ fontSize: 14, color: T.textMuted, marginTop: 5 }}>The people shown are made up. Click the picture to enlarge it.</figcaption>
      {big && <div onClick={(e) => { e.stopPropagation(); setBig(false); }} style={{ position: "fixed", inset: 0, zIndex: 90, background: "rgba(0,0,0,0.8)", display: "grid", placeItems: "center", padding: 20, cursor: "zoom-out" }}>
        <img src={src} alt={alt} style={{ maxWidth: "100%", maxHeight: "calc(100vh - 40px)", borderRadius: T.radiusMd }} />
      </div>}
    </figure>
  );
}

const para = (T) => ({ fontSize: 14.5, color: T.textMuted, lineHeight: 1.6, margin: 0 });

function HowSteps({ T, item, picture = true }) {
  return (
    <div data-howto={item.id}>
      <ol style={{ margin: "0 0 12px", paddingLeft: 22 }}>{item.steps.map((s, i) => <li key={i} style={{ ...para(T), marginBottom: 6 }}><Rich T={T} text={s} /></li>)}</ol>
      {item.after && <p style={{ ...para(T), margin: "0 0 14px" }}><Rich T={T} text={item.after} /></p>}
      {picture && item.shot && <Shot T={T} name={item.shot} alt={`Picture: ${item.q}`} />}
    </div>
  );
}

// one "How do I…" line that opens to its steps
function HowLine({ T, item }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ borderBottom: `1px solid ${T.border}` }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} style={{ width: "100%", textAlign: "left", background: "none", border: "none", padding: "9px 0", fontSize: 14.5, fontWeight: 600, color: T.accent }}>{open ? "▾" : "▸"} {item.q}</button>
      {open && <div style={{ paddingLeft: 4 }}><HowSteps T={T} item={item} picture={false} /></div>}
    </div>
  );
}

const PAGE_OF = { recordsreports: "reports", contactlists: "contacts", cleanup: "contacts", boilerplate: "grants", endofday: "pos", renewalrun: "membership" }; // topics whose name isn't their page's
const pageOf = (id) => PAGE_OF[id] || id;
const howtosFor = (help) => { const id = Object.keys(HELP).find((k) => HELP[k] === help); return id && !PAGE_OF[id] || id === "recordsreports" ? HOWTO.filter((h) => h.page === pageOf(id)) : []; };

function HelpBody({ T, help }) {
  const hows = howtosFor(help);
  return (
    <div>
      {help.intro && <p style={{ ...para(T), margin: "0 0 14px" }}><Rich T={T} text={help.intro} /></p>}
      {help.shot && <Shot T={T} name={help.shot} alt={`Picture of ${help.title}`} />}
      {hows.length > 0 && <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: T.text, marginBottom: 2 }}>How do I…</div>
        {hows.map((h) => <HowLine key={h.id} T={T} item={h} />)}
      </div>}
      {(help.sections || []).map((s, i) => (
        <div key={i} style={{ marginBottom: 16 }}>
          {s.heading && <div style={{ fontSize: 15, fontWeight: 800, color: T.text, marginBottom: 5 }}>{s.heading}</div>}
          {Array.isArray(s.body)
            ? <ul style={{ margin: 0, paddingLeft: 20 }}>{s.body.map((b, j) => <li key={j} style={{ ...para(T), marginBottom: 4 }}><Rich T={T} text={b} /></li>)}</ul>
            : <p style={para(T)}><Rich T={T} text={s.body} /></p>}
          {s.shot && s.shot !== help.shot && <div style={{ marginTop: 10 }}><Shot T={T} name={s.shot} alt={`Picture: ${s.heading}`} /></div>}
        </div>
      ))}
    </div>
  );
}

// ── Search: every topic that has all the words, best first ──
const words = (q) => plain(q).toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter((w) => w && !["how", "do", "i", "a", "an", "the", "to", "my", "for", "of", "is", "can", "you", "what", "where", "someone", "and", "in", "on"].includes(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, "") : w.length > 3 ? w.replace(/s$/, "") : w));
const flat = (x) => " " + plain([].concat(x || []).join(" ")).toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " "); // words apart by one space: a search word matches the start of a word ("usb" isn't in "husband")
function searchHelp(q) {
  const ws = words(q); if (!ws.length) return [];
  const out = [];
  const rate = (title, also, rest) => { let n = 0; for (const w0 of ws) { const w = " " + w0; if (title.includes(w)) n += 10; else if (also.includes(w)) n += 6; else if (rest.includes(w)) n += 1; else return 0; } return n; };
  HOWTO.forEach((h) => { const n = rate(flat(h.q), flat(h.also), flat([...h.steps, h.after || ""])); if (n) out.push({ kind: "how", id: h.id, title: h.q, n: n + 3, sub: "Steps" }); });
  Object.entries(HELP).forEach(([id, h]) => {
    let best = null; const t = flat(h.title);
    const whole = rate(t, "", flat([h.intro, ...h.sections.flatMap((s) => [s.heading, ...[].concat(s.body)])])); if (!whole) return;
    for (const s of h.sections) { const n = rate(flat(s.heading), t, flat(s.body)); if (n && (!best || n > best.n)) best = { n, heading: s.heading }; }
    out.push({ kind: "page", id, title: h.title, n: Math.max(whole, best ? best.n : 0), sub: best ? best.heading : "About this page" });
  });
  return out.sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
}

export { HelpBody, HowSteps, Shot, Rich, searchHelp, pageOf };
