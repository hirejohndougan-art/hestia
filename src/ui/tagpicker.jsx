import React, { useState } from "react";

// ════ TagPicker (0.9.108) ════
// Tags on a contact: chips you can remove, and a box where you type to find an existing tag or
// make a new one (Enter or comma adds it). Matching ignores case, so "plumber" picks up an
// existing "Plumber" instead of making a second tag. The caller saves any new tag names into the
// shared tag list (contactTags) when the contact is saved.

function canonicalTag(name, allTags) {
  const n = String(name || "").replace(/\s+/g, " ").trim().replace(/,+$/, "").trim();
  if (!n) return "";
  return (allTags || []).find((t) => t.toLowerCase() === n.toLowerCase()) || n;
}

function TagPicker({ T, value, onChange, allTags, placeholder, suggestMax = 40 }) {
  const [draft, setDraft] = useState("");
  const tags = value || [];
  const has = (t) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const addAll = (names) => { // together: adding one at a time from the same list kept only the last
    const next = [...tags];
    names.forEach((raw) => { const t = canonicalTag(raw, allTags); if (t && !next.some((x) => x.toLowerCase() === t.toLowerCase())) next.push(t); });
    if (next.length !== tags.length) onChange(next);
  };
  const add = (raw) => {
    if (!canonicalTag(raw, allTags)) return;
    addAll([raw]);
    setDraft("");
  };
  const remove = (t) => onChange(tags.filter((x) => x !== t));
  const q = draft.trim().toLowerCase();
  const pool = (allTags || []).filter((t) => !has(t));
  const suggestions = (q ? pool.filter((t) => t.toLowerCase().includes(q)) : pool).slice(0, suggestMax);
  const exact = q && (allTags || []).some((t) => t.toLowerCase() === q);
  const chip = (on) => ({ border: `1px solid ${on ? T.accent : T.border}`, background: on ? T.accentSoft : T.surfaceAlt, color: on ? T.accent : T.textMuted, padding: "5px 11px", borderRadius: 99, fontSize: 14, fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 });
  return (
    <div data-tagpicker>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", border: `1px solid ${T.border}`, borderRadius: T.radiusMd, background: T.surfaceAlt, padding: "6px 8px", minHeight: 40 }}>
        {tags.map((t) => (
          <span key={t} data-tag-chip={t} style={chip(true)}>{t}
            <button type="button" onClick={() => remove(t)} aria-label={`Remove tag ${t}`} title="Remove this tag" style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", padding: 0, fontSize: 15, lineHeight: 1 }}>×</button>
          </span>
        ))}
        <input data-tag-input data-plain value={draft} placeholder={tags.length ? "Add another tag…" : (placeholder || "Type a tag and press Enter")}
          onChange={(e) => { const v = e.target.value; if (v.includes(",")) { addAll(v.split(",").slice(0, -1)); setDraft(v.split(",").pop()); } else setDraft(v); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); add(draft); }
            else if (e.key === "Backspace" && !draft && tags.length) remove(tags[tags.length - 1]);
          }}
          onBlur={() => { if (draft.trim()) add(draft); }}
          style={{ flex: "1 1 160px", minWidth: 140, border: "none", background: "transparent", outline: "none", fontSize: 14.5, color: T.text, padding: "4px 2px" }} />
      </div>
      {(suggestions.length > 0 || (q && !exact)) && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7, alignItems: "center" }}>
          <span style={{ fontSize: 14, color: T.textDim }}>{q ? "Matching:" : "Existing tags:"}</span>
          {suggestions.map((t) => <button type="button" key={t} data-tag-suggest={t} onMouseDown={(e) => e.preventDefault()} onClick={() => add(t)} style={chip(false)}>+ {t}</button>)}
          {q && !exact && <button type="button" data-tag-new onMouseDown={(e) => e.preventDefault()} onClick={() => add(draft)} style={{ ...chip(false), borderStyle: "dashed" }}>+ New tag “{draft.trim()}”</button>}
        </div>
      )}
    </div>
  );
}

// Tag chips to filter a list by: click one or more; a contact must have every chosen tag.
function TagFilter({ T, counts, selected, onChange, label = "Tags" }) {
  const sel = selected || [];
  const toggle = (t) => onChange(sel.includes(t) ? sel.filter((x) => x !== t) : [...sel, t]);
  if (!counts.length) return null;
  return (
    <div data-tagfilter style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <span style={{ fontSize: 14, color: T.textMuted, fontWeight: 600, marginRight: 2 }}>{label}:</span>
      {counts.map(([t, n]) => { const on = sel.includes(t); return (
        <button type="button" key={t} data-tag-filter={t} onClick={() => toggle(t)} style={{ border: `1px solid ${on ? T.accent : T.border}`, background: on ? T.accentFill : T.surface, color: on ? T.bg : T.text, padding: "4px 10px", borderRadius: 99, fontSize: 14, fontWeight: 600, cursor: "pointer" }}>{t} <span style={{ opacity: 0.7, fontWeight: 400 }}>{n}</span></button>); })}
      {sel.length > 0 && <button type="button" onClick={() => onChange([])} style={{ background: "none", border: "none", color: T.accent, cursor: "pointer", fontSize: 14, textDecoration: "underline" }}>Clear</button>}
    </div>
  );
}

// [tag, count] pairs for the given contacts, most used first
function tagCounts(list) {
  const m = new Map();
  (list || []).forEach((c) => (c.tags || []).forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// any tags on these contacts that the shared list doesn't have yet, appended
function mergeTagList(contactTags, tags) {
  const out = [...(contactTags || [])];
  (tags || []).forEach((t) => { if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t); });
  return out;
}

export { TagPicker, TagFilter, tagCounts, mergeTagList, canonicalTag };
