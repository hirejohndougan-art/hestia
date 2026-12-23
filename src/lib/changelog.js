// Change log (0.9.112) — a lasting record of every change to Hestia's data, by you or by
// Claude, with what each record looked like before and after, so any one change can be
// undone later (after Hestia has been closed, too). The undo history (ui/undo.jsx) makes
// one step per pause in changes; every step it makes becomes one entry here.
//
//   entry = { id, at, by: "you" | "Claude", label, note?, changes: [change], undone?, reverts? }
//   change (a record in a list)  = { key, id, before, after }        before null = added, after null = deleted
//   change (a whole value)       = { key, whole: true, before, after }
//   change too big to keep       = { key, id?, whole?, big: true }      (listed, can't be undone from here)

import { KINDS, SINGLE, listDiff } from "./undo.js";

const MAX_ENTRIES = 2000;
const MAX_CHANGE_CHARS = 150000; // a change bigger than this (pictures inside records) is listed but not kept

// JSON with sorted keys, so two records with the same contents compare equal
function stable(v) {
  if (v === undefined) return "null";
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  return "{" + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
}
const same = (a, b) => a === b || stable(a) === stable(b);

const keyName = (key) => (KINDS[key] ? KINDS[key][0] : SINGLE[key] || key);
function recordName(key, r) {
  if (!r || typeof r !== "object") return "";
  try { return KINDS[key] ? String(KINDS[key][2](r) || "").trim() : ""; } catch { return ""; }
}

function keep(change) {
  const size = (change.before ? stable(change.before).length : 0) + (change.after ? stable(change.after).length : 0);
  if (size <= MAX_CHANGE_CHARS) return change;
  const name = change.name; const { before, after, ...rest } = change;
  return { ...rest, name, big: true, kind: before == null ? "added" : after == null ? "deleted" : "edited" };
}

// The changes between two states of the app's data.
function diffStates(prev, next) {
  const out = [];
  if (!prev || !next) return out;
  for (const key of Object.keys(next)) {
    if (prev[key] === next[key]) continue;
    const a = prev[key]; const b = next[key];
    const listLike = KINDS[key] && Array.isArray(a) && Array.isArray(b) && [...a, ...b].every((r) => r && typeof r === "object" && r.id != null);
    if (listLike) {
      const { added, removed, changed } = listDiff(a, b);
      const byId = new Map(a.map((r) => [String(r.id), r]));
      for (const r of added) out.push(keep({ key, id: r.id, name: recordName(key, r), before: null, after: r }));
      for (const r of removed) out.push(keep({ key, id: r.id, name: recordName(key, r), before: r, after: null }));
      for (const r of changed) { const was = byId.get(String(r.id)); if (!same(was, r)) out.push(keep({ key, id: r.id, name: recordName(key, r), before: was, after: r })); }
      if (!added.length && !removed.length && !changed.length && !same(a, b)) out.push(keep({ key, whole: true, before: a, after: b, name: "order" }));
    } else if (!same(a, b)) {
      out.push(keep({ key, whole: true, before: a === undefined ? null : a, after: b === undefined ? null : b }));
    }
  }
  return out;
}

const newId = () => "chg" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
function makeEntry(prev, next, { label, by, note, reverts } = {}) {
  const changes = diffStates(prev, next);
  if (!changes.length) return null;
  return { id: newId(), at: new Date().toISOString(), by: by || "you", label: label || "a change", ...(note ? { note } : {}), ...(reverts ? { reverts } : {}), changes };
}
// An entry for a change made outside the app's data (the Password Vault): no record values, just words.
function makeOutsideEntry({ label, by, key, id, name, kind, revert }) {
  return { id: newId(), at: new Date().toISOString(), by: by || "you", label, changes: [{ key, id, name, kind, outside: true, ...(revert ? { revert } : {}) }] };
}
// The whole log is kept to about 20 MB (John, 2026-12-22): it is saved with the data every time. Past that,
// the oldest changes stay listed with what they were, without the before and after, so they can't be undone.
const MAX_LOG_CHARS = 20e6;
const sizes = new WeakMap(); // entry -> its size, so each is measured once
const sizeOf = (e) => { if (!e || typeof e !== "object") return 0; let n = sizes.get(e); if (n === undefined) { n = JSON.stringify(e).length; sizes.set(e, n); } return n; };
const slim = (e) => (!e || !Array.isArray(e.changes) || e.changes.every((c) => c.big || c.outside) ? e : { ...e, changes: e.changes.map((c) => { if (c.big || c.outside) return c; const { before, after, ...rest } = c; return { ...rest, big: true, old: true, kind: c.whole ? "changed" : before == null ? "added" : after == null ? "deleted" : "edited" }; }) });
function limitLog(log) {
  let total = 0, over = false;
  const out = log.map((e) => { if (!over) { total += sizeOf(e); over = total > MAX_LOG_CHARS; } return over ? slim(e) : e; });
  return over ? out : log;
}
const addEntry = (log, entry) => (entry ? limitLog([entry, ...(Array.isArray(log) ? log : [])].slice(0, MAX_ENTRIES)) : log);

// Which fields of a record changed: [{ field, before, after }]
function fieldChanges(before, after) {
  if (!before || !after || typeof before !== "object" || typeof after !== "object" || Array.isArray(before)) return [];
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  return keys.filter((k) => !same(before[k], after[k])).map((k) => ({ field: k, before: before[k], after: after[k] }));
}

function canUndo(entry) {
  if (!entry || entry.undone) return false;
  return entry.changes.every((c) => !c.big && (!c.outside || c.revert));
}

const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const FIELD_WORDS = { first: "first name", last: "last name", org: "organization", amt: "amount", docType: "type", correspondent: "from", docDate: "date on the document", asn: "archive number", folderId: "folder" };
const fieldWord = (f) => FIELD_WORDS[f] || f.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
// Put back the fields `before → after` changed. A field changed again since is a clash
// (left alone unless force).
function revertFields(now, before, after, force) {
  const rec = { ...now }; const clash = [];
  for (const f of fieldChanges(before, after)) {
    if (!same(now[f.field], f.after)) { clash.push(fieldWord(f.field)); if (!force) continue; }
    if (f.before === undefined) delete rec[f.field]; else rec[f.field] = f.before;
  }
  return { rec, clash };
}

// Work out how to put things back the way they were before `entry`, given the data now.
// Returns { patch: {key: value}, conflicts: ["words"], outside: [change] }. With force, a record
// changed again since is put back anyway (to how it was before this change).
function planUndo(entry, data, { force = false } = {}) {
  const patch = {}; const conflicts = []; const outside = [];
  const cur = (key) => (key in patch ? patch[key] : data[key]);
  for (const c of [...entry.changes].reverse()) {
    if (c.outside) { outside.push(c); continue; }
    if (c.big) { conflicts.push(`${keyName(c.key)} ${c.name || ""} is too big to keep in the change log`); continue; }
    const label = `${keyName(c.key)}${c.name ? " " + c.name : ""}`;
    if (c.whole) {
      const now = cur(c.key);
      if (isPlain(c.before) && isPlain(c.after) && isPlain(now)) { // a set of fields (organization details…): field by field
        const r = revertFields(now, c.before, c.after, force);
        if (r.clash.length && !force) { conflicts.push(`${label}: ${r.clash.join(", ")} changed again later`); continue; }
        patch[c.key] = r.rec; continue;
      }
      if (!same(now, c.after) && !force) { conflicts.push(`${label} was changed again later`); continue; }
      patch[c.key] = c.before; continue;
    }
    const list = Array.isArray(cur(c.key)) ? cur(c.key) : [];
    const ix = list.findIndex((r) => r && String(r.id) === String(c.id));
    const now = ix >= 0 ? list[ix] : null;
    if (c.before == null) { // it was added: take it away
      if (!now) continue;
      if (!same(now, c.after) && !force) { conflicts.push(`${label} was changed again after it was added`); continue; }
      patch[c.key] = list.filter((_, i) => i !== ix);
    } else if (c.after == null) { // it was deleted: put it back
      if (now) { if (!force) conflicts.push(`${label} is already back`); continue; }
      patch[c.key] = [c.before, ...list];
    } else { // it was edited: put the old version back
      if (!now) { if (!force) { conflicts.push(`${label} was deleted later`); continue; } patch[c.key] = [c.before, ...list]; continue; }
      // only the fields this change touched go back; later changes to other fields stay
      const r = revertFields(now, c.before, c.after, force);
      if (r.clash.length && !force) { conflicts.push(`${label}: ${r.clash.join(", ")} changed again later`); continue; }
      patch[c.key] = list.map((x, i) => (i === ix ? r.rec : x));
    }
  }
  return { patch, conflicts, outside };
}

const fmtValue = (v) => {
  if (v == null || v === "") return "(empty)";
  if (typeof v === "string") return v.startsWith("data:") ? "(picture)" : v.length > 120 ? v.slice(0, 117) + "…" : v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? v.join(", ") || "(none)" : `${v.length} item${v.length === 1 ? "" : "s"}`;
  const s = JSON.stringify(v); return s.length > 120 ? s.slice(0, 117) + "…" : s;
};

export { diffStates, makeEntry, makeOutsideEntry, addEntry, fieldChanges, canUndo, planUndo, keyName, fmtValue, same, MAX_ENTRIES };
