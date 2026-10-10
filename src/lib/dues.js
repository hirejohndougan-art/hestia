import { LEVELS, ORG_INFO } from "./runtime.js";
import { hasDuesOverride } from "./giving.js";
import { todayISO, dayStart } from "./format.js";

// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
const levelDues = (name, levels) => { const l = (levels || LEVELS).find((x) => x.name === name); return l ? Number(l.dues) || 0 : 0; };
const duesForContact = (c, levels) => !c || !c.level ? 0 : hasDuesOverride(c) ? Number(c.duesOverride) : levelDues(c.level, levels);
// ── Fiscal year ──  Settings → Organization → "Fiscal year starts" (1 = January).
const fiscalStartMonth = () => Math.min(12, Math.max(1, Number((ORG_INFO || {}).fiscalStartMonth) || 1));
function fiscalYearRange(offset = 0, ref = new Date()) {
  const sm = fiscalStartMonth();
  let y = ref.getFullYear(); if (ref.getMonth() + 1 < sm) y -= 1; y += offset;
  const start = new Date(y, sm - 1, 1); const end = new Date(y + 1, sm - 1, 0);
  return { from: todayISO(start), to: todayISO(end), year: y, label: sm === 1 ? String(y) : `FY ${y}–${String(y + 1).slice(2)}` };
}
const fiscalYearOf = (iso) => { const d = dayStart(iso); if (!d) return null; const sm = fiscalStartMonth(); return d.getMonth() + 1 < sm ? d.getFullYear() - 1 : d.getFullYear(); };

// ── exports ──
export { levelDues, duesForContact, fiscalStartMonth, fiscalYearRange, fiscalYearOf };
