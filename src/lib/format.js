// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
// LOCAL calendar date as YYYY-MM-DD. Never use new Date().toISOString().slice(0,10)
// for a calendar date — that is the UTC date, which in Texas is already
// "tomorrow" from 6–7 PM onward. Used everywhere a record is stamped with
// "today" (join dates, donations, payments, receipt years, due-today checks),
// so a gift recorded on the evening of Dec 31 lands in the right tax year.
// Accepts nothing (= now), a Date, or a YYYY-MM-DD string (returned as-is —
// parsing that string with new Date() would treat it as UTC midnight and
// shift it back a day).
function todayISO(d) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d)) return d.slice(0, 10);
  const x = d ? new Date(d) : new Date();
  if (isNaN(x)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
}
const humanBytes = (b) => { if (b == null) return ""; if (b < 1024) return b + " B"; if (b < 1048576) return (b / 1024).toFixed(0) + " KB"; return (b / 1048576).toFixed(1) + " MB"; };
// "$2,275.00" (0.9.115: was "$2275.00"). Negative amounts read "-$5.00".
const money = (n) => { const v = Number(n) || 0; const s = Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ","); return (v < 0 && s !== "0.00" ? "-$" : "$") + s; };
const fmtDate = (iso) => { if (!iso) return ""; if (!/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return String(iso); const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m-1]} ${+d}, ${y}`; };
// Parse a YYYY-MM-DD string to LOCAL midnight. new Date("YYYY-MM-DD") parses as
// UTC midnight, which in US Central is 6-7pm the PREVIOUS day — that shifted
// renewal/expiry dates by a day in comparisons. Returns null for bad input.
const dayStart = (iso) => {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
};
// ── Date normalization for payments/donations ────────────────────────────────
// Historically three date formats got stored on payment/donation records:
//   "2026-08-12"      ISO (RenewModal — the standard going forward)
//   "Aug 12, 2026"    pretty label (old donation modals)
//   "Aug 12"          pretty label with NO YEAR (old membership join flow)
// toISODate() converts anything decidable to ISO; yearless strings return null
// (the year is genuinely unknowable — Settings → Import & Export has a fix-up
// tool that reports them). fmtAnyDate() renders ISO prettily and passes any
// legacy string through unchanged, so nothing displays worse than before.
const MONTH_IDX = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const toISODate = (s) => {
  if (!s) return null;
  const str = String(s).trim();
  let m = str.match(/^(\d{4})-(\d{2})-(\d{2})/);            // ISO
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = str.match(/^([A-Za-z]{3,9})\.? (\d{1,2}), (\d{4})$/); // "Aug 12, 2026"
  if (m) { const mo = MONTH_IDX[m[1].slice(0, 3).toLowerCase()]; if (mo) return `${m[3]}-${String(mo).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`; }
  m = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);        // "8/12/2026"
  if (m) return `${m[3]}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  return null; // includes yearless "Aug 12" — undecidable
};
const fmtAnyDate = (s) => { const iso = toISODate(s); return iso ? fmtDate(iso) : (s || ""); };
// normalize a US phone number to "(318) 344-0931". Leaves non-standard input untouched so we never mangle extensions or intl numbers.
const fmtPhone = (raw) => {
  if (!raw) return "";
  const digits = String(raw).replace(/\D/g, "");
  // 11-digit US with leading country code 1
  const d = digits.length === 11 && digits[0] === "1" ? digits.slice(1) : digits;
  if (d.length !== 10) return raw; // not a standard 10-digit number — leave as typed
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
};
// is a phone already in the standard "(409) 555-0142" format?
const isStdPhone = (v) => !v || /^\(\d{3}\) \d{3}-\d{4}$/.test(v);
// does a 10-digit number hide inside this value (i.e. it COULD be normalized)?
const phoneNormalizable = (v) => { if (!v) return false; const dg = String(v).replace(/\D/g, ""); const d = dg.length === 11 && dg[0] === "1" ? dg.slice(1) : dg; return d.length === 10 && !isStdPhone(v); };
// basic email shape check
const looksLikeEmail = (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
// Merged VALUES are HTML-escaped. The body is trusted (the user wrote it in
// the editor), but contact data isn't necessarily — a name that arrived via CSV
// import could contain markup, and the preview/print paths render the merged
// result as HTML. letterBodyPlainText() decodes these entities again for the
// email path, so plain text round-trips cleanly.
const escHtml = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const decodeEntities = (t) => String(t || "").replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'").replace(/&amp;/gi, "&");
const ymd = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
const parseYMD = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(y, m - 1, d); };
const fmtTime12 = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); const ap = h < 12 ? "am" : "pm"; const h12 = h % 12 || 12; return `${h12}:${String(m).padStart(2, "0")}${ap}`; };
// expand a user event (with optional recurrence) into dated instances within [from,to]
// Advance a date by `months`, landing on `targetDay` of the resulting month but
// clamped to that month's last day — so a "monthly on the 31st" event lands on
// Feb 28/29, Apr 30, etc., instead of JS's default overflow into the next month.
function addMonthsClamped(date, months, targetDay) {
  const y = date.getFullYear();
  const m = date.getMonth() + months;
  const targetY = y + Math.floor(m / 12);
  const targetM = ((m % 12) + 12) % 12;
  const lastDay = new Date(targetY, targetM + 1, 0).getDate(); // day 0 of next month = last day
  const day = Math.min(targetDay || date.getDate(), lastDay);
  return new Date(targetY, targetM, day);
}
const sameDayD = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

// ── exports ──
export { money, todayISO, fmtDate, dayStart, MONTH_IDX, toISODate, fmtAnyDate, fmtPhone, isStdPhone, phoneNormalizable, looksLikeEmail, escHtml, decodeEntities, humanBytes, ymd, parseYMD, fmtTime12, addMonthsClamped, sameDayD };
