import { NavIcon } from "./icons.jsx";
import React from "react";
import { sameState, describeChange } from "../lib/undo.js";

// ── Undo / redo for everything Hestia saves ──
// Each pause in changes (~0.7 s) becomes one step; up to 50 steps are kept until
// Hestia is closed. Ctrl+Z / Ctrl+Y (or Ctrl+Shift+Z) work everywhere except while
// typing in a box (there they undo the typing, as usual). After a change made with a
// button — save, delete, import — a short "Undo" note appears for 10 seconds.
const MAX_STEPS = 50;
const QUIET_MS = 700;
const isEditable = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName || ""));

function useUndoHistory({ loaded, enabled, data, apply, onCommit }) {
  const hist = React.useRef({ past: [], future: [], cur: null, rebase: false });
  const dataRef = React.useRef(data); dataRef.current = data;
  const applyRef = React.useRef(apply); applyRef.current = apply;
  const onCommitRef = React.useRef(onCommit); onCommitRef.current = onCommit;
  const [, setVer] = React.useState(0); const bump = () => setVer((v) => v + 1);
  const [note, setNote] = React.useState(null); // { text, action: "undo" | "redo" | null, id }

  // record the change between the last committed state and now, as one step
  const commit = React.useCallback((showNote) => {
    const h = hist.current; const now = dataRef.current;
    if (!h.cur || h.rebase) { h.cur = now; h.rebase = false; return false; }
    if (sameState(h.cur, now)) return false;
    const meta = h.meta || {}; h.meta = null; // who made it (you / Claude), set by mark() / flush()
    const label = meta.label || describeChange(h.cur, now);
    const before = h.cur;
    h.past.push({ data: h.cur, label }); if (h.past.length > MAX_STEPS) h.past.shift();
    h.future = []; h.cur = now; bump();
    if (onCommitRef.current) onCommitRef.current(before, now, { ...meta, label });
    if (showNote && !isEditable(typeof document !== "undefined" ? document.activeElement : null)) setNote({ text: "Saved: " + label, action: "undo", id: Date.now() });
    return true;
  }, []);

  const vals = Object.values(data);
  React.useEffect(() => {
    if (!loaded) return undefined;
    if (!hist.current.cur) { hist.current.cur = dataRef.current; return undefined; }
    const t = setTimeout(() => commit(true), QUIET_MS);
    return () => clearTimeout(t);
  }, [loaded, ...vals]); // one step per quiet period after any change

  const undo = React.useCallback(() => {
    if (!enabled) return;
    commit(false); // a change still inside its quiet period becomes its own step first
    const h = hist.current; const step = h.past.pop(); if (!step) return;
    const was = h.cur;
    h.future.push({ data: h.cur, label: step.label }); h.cur = step.data;
    applyRef.current(step.data); bump();
    if (onCommitRef.current) onCommitRef.current(was, step.data, { label: "Undo: " + step.label });
    setNote({ text: "Undid: " + step.label, action: "redo", id: Date.now() });
  }, [enabled, commit]);
  const redo = React.useCallback(() => {
    if (!enabled) return;
    commit(false);
    const h = hist.current; const step = h.future.pop(); if (!step) return;
    const was = h.cur;
    h.past.push({ data: h.cur, label: step.label }); h.cur = step.data;
    applyRef.current(step.data); bump();
    if (onCommitRef.current) onCommitRef.current(was, step.data, { label: "Redo: " + step.label });
    setNote({ text: "Redid: " + step.label, action: "undo", id: Date.now() });
  }, [enabled, commit]);
  // mark(meta): the next step is described by meta ({ by: "Claude", label, note, reverts }).
  // flush(meta): make the change so far its own step now (returns true if there was one).
  const mark = React.useCallback((meta) => { hist.current.meta = meta || null; }, []);
  const flush = React.useCallback((meta) => { if (meta) hist.current.meta = meta; const r = commit(false); if (!r) hist.current.meta = null; return r; }, [commit]);
  const current = React.useCallback(() => dataRef.current, []);
  // forget the pending difference (e.g. a start-up tidy that isn't the person's change)
  const rebase = React.useCallback(() => { hist.current.rebase = true; }, []);

  React.useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || isEditable(e.target)) return;
      const k = (e.key || "").toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  React.useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 10000); return () => clearTimeout(t); }, [note]);

  const h = hist.current;
  return {
    canUndo: enabled && h.past.length > 0, canRedo: enabled && h.future.length > 0,
    undoLabel: h.past.length ? h.past[h.past.length - 1].label : "", redoLabel: h.future.length ? h.future[h.future.length - 1].label : "",
    undo, redo, rebase, mark, flush, current, note, dismissNote: () => setNote(null),
  };
}

// the short note after a change
function UndoNote({ T, u }) {
  if (!u.note) return null;
  const act = u.note.action === "undo" ? (u.canUndo ? ["Undo", u.undo] : null) : u.note.action === "redo" ? (u.canRedo ? ["Redo", u.redo] : null) : null;
  return (
    <div role="status" style={{ position: "fixed", left: 16, bottom: 16, zIndex: 58, maxWidth: 460, display: "flex", alignItems: "center", gap: 12, background: T.text, color: T.bg, borderRadius: T.radiusMd, padding: "9px 12px 9px 14px", fontSize: 13, boxShadow: T.shadowMd }}>
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={u.note.text}>{u.note.text}</span>
      {act && <button onClick={() => { act[1](); }} style={{ background: "transparent", border: `1px solid ${T.bg}55`, color: T.bg, borderRadius: T.radiusSm, padding: "3px 10px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>{act[0]}</button>}
      <button onClick={u.dismissNote} aria-label="Dismiss" style={{ background: "transparent", border: "none", color: T.bg, opacity: 0.7, fontSize: 15, cursor: "pointer", padding: "0 2px" }}>×</button>
    </div>
  );
}

// Undo / Redo buttons
function UndoButtons({ T, u, compact, onHistory }) {
  const b = (on) => ({ flex: 1, background: T.surfaceAlt, border: `1px solid ${T.border}`, color: on ? T.text : T.textDim, padding: compact ? "8px 0" : "6px 8px", borderRadius: T.radiusSm, fontSize: compact ? 14 : 12, fontWeight: 600, cursor: on ? "pointer" : "default", opacity: on ? 1 : 0.5 });
  return (
    <div style={{ display: "flex", gap: 6, width: "100%", flexDirection: compact ? "column" : "row" }}>
      <button onClick={u.undo} disabled={!u.canUndo} title={u.canUndo ? `Undo ${u.undoLabel} (Ctrl+Z)` : "Nothing to undo"} style={b(u.canUndo)}>{compact ? "↶" : "↶ Undo"}</button>
      <button onClick={u.redo} disabled={!u.canRedo} title={u.canRedo ? `Redo ${u.redoLabel} (Ctrl+Y)` : "Nothing to redo"} style={b(u.canRedo)}>{compact ? "↷" : "↷ Redo"}</button>
      {onHistory && <button onClick={onHistory} title="Change history: every change, undoable one by one" aria-label="Change history" style={{ ...b(true), flex: compact ? 1 : "0 0 auto", padding: compact ? "8px 0" : "6px 9px" }}><span style={{ display: "flex", justifyContent: "center" }}><NavIcon id="history" emoji="🕘" size={15} /></span></button>}
    </div>
  );
}

export { useUndoHistory, UndoNote, UndoButtons };
