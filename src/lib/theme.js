// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──
const T_DARK = {
  accent: "#3b82f6", accentFill: "#2f6fd6", accentSoft: "rgba(59,130,246,0.15)", accentBorder: "rgba(59,130,246,0.35)",
  green: "#22c55e", greenSoft: "rgba(34,197,94,0.15)",
  orange: "#fb923c", orangeSoft: "rgba(251,146,60,0.15)",
  purple: "#a78bfa", purpleSoft: "rgba(167,139,250,0.15)",
  red: "#f87171", redSoft: "rgba(248,113,113,0.15)",
  teal: "#22d3ee", tealSoft: "rgba(34,211,238,0.15)",
  bg: "#0f172a", surface: "#1e293b", surfaceAlt: "#334155",
  border: "#334155", borderMid: "#475569",
  text: "#f1f5f9", textMuted: "#94a3b8", textDim: "#64748b",
  fontDisplay: "'Nunito','Segoe UI',sans-serif", fontBody: "'Inter','Segoe UI',sans-serif",
  radiusSm: 6, radiusMd: 10, radiusLg: 14,
  shadow: "0 1px 4px rgba(0,0,0,0.3), 0 0 0 1px rgba(255,255,255,0.04)",
  shadowMd: "0 4px 16px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.04)",
};
const T_LIGHT = {
  accent: "#0F6CBD", accentFill: "#0F6CBD", accentSoft: "rgba(15,108,189,0.10)", accentBorder: "rgba(15,108,189,0.25)",
  green: "#16a34a", greenSoft: "rgba(22,163,74,0.10)",
  orange: "#c2410c", orangeSoft: "rgba(194,65,12,0.10)",
  purple: "#7c3aed", purpleSoft: "rgba(124,58,237,0.10)",
  red: "#dc2626", redSoft: "rgba(220,38,38,0.10)",
  teal: "#0891b2", tealSoft: "rgba(8,145,178,0.10)",
  bg: "#f8fafc", surface: "#ffffff", surfaceAlt: "#f1f5f9",
  border: "#e2e8f0", borderMid: "#cbd5e1",
  text: "#0f172a", textMuted: "#64748b", textDim: "#94a3b8",
  fontDisplay: "'Nunito','Segoe UI',sans-serif", fontBody: "'Inter','Segoe UI',sans-serif",
  radiusSm: 6, radiusMd: 10, radiusLg: 14,
  shadow: "0 1px 4px rgba(15,23,42,0.08), 0 0 0 1px rgba(15,23,42,0.04)",
  shadowMd: "0 4px 16px rgba(15,23,42,0.10), 0 0 0 1px rgba(15,23,42,0.04)",
};
// Accent color themes — pick one, works with either light or dark mode. Every
// component reads colors from T.accent (text, links, icons), T.accentFill (behind white
// text: buttons, counts), T.accentSoft and T.accentBorder, so
// swapping just these three (derived from one hex per mode) recolors the
// whole app without touching individual screens. 40 hue families at 9°
// steps; each is paired with a base background variant by index (see buildTheme).
const ACCENT_THEMES = [
  // Hestia's own look since 0.9.122: blue for anything you can press, so red is left for problems and
  // deleting. fill is the button shade; the others get theirs from fillFor().
  { id: "hestia", label: "Hestia Blue", swatchDark: "#5b9bff", swatchLight: "#1f5fbf", dark: "#8fbcff", light: "#1f5fbf", fill: "#2f6fd6" },
  { id: "crimson", label: "Crimson", swatchDark: "#e05252", swatchLight: "#a11717", dark: "#e05252", light: "#a11717" },
  { id: "vermilion", label: "Vermilion", swatchDark: "#e06752", swatchLight: "#a12c17", dark: "#e06752", light: "#a12c17" },
  { id: "rust", label: "Rust", swatchDark: "#e07c52", swatchLight: "#a14017", dark: "#e07c52", light: "#a14017" },
  { id: "copper", label: "Copper", swatchDark: "#e09252", swatchLight: "#a15517", dark: "#e09252", light: "#a15517" },
  { id: "amber", label: "Amber", swatchDark: "#e0a752", swatchLight: "#a16a17", dark: "#e0a752", light: "#a16a17" },
  { id: "marigold", label: "Marigold", swatchDark: "#e0bd52", swatchLight: "#a17e17", dark: "#e0bd52", light: "#a17e17" },
  { id: "gold", label: "Gold", swatchDark: "#e0d252", swatchLight: "#a19317", dark: "#e0d252", light: "#a19317" },
  { id: "honey", label: "Honey", swatchDark: "#d9e052", swatchLight: "#9aa117", dark: "#d9e052", light: "#9aa117" },
  { id: "chartreuse", label: "Chartreuse", swatchDark: "#c4e052", swatchLight: "#85a117", dark: "#c4e052", light: "#85a117" },
  { id: "lime", label: "Lime", swatchDark: "#aee052", swatchLight: "#70a117", dark: "#aee052", light: "#70a117" },
  { id: "pear", label: "Pear", swatchDark: "#99e052", swatchLight: "#5ca117", dark: "#99e052", light: "#5ca117" },
  { id: "moss", label: "Moss", swatchDark: "#84e052", swatchLight: "#47a117", dark: "#84e052", light: "#47a117" },
  { id: "fern", label: "Fern", swatchDark: "#6ee052", swatchLight: "#32a117", dark: "#6ee052", light: "#32a117" },
  { id: "sage", label: "Sage", swatchDark: "#59e052", swatchLight: "#1ea117", dark: "#59e052", light: "#1ea117" },
  { id: "jade", label: "Jade", swatchDark: "#52e060", swatchLight: "#17a125", dark: "#52e060", light: "#17a125" },
  { id: "emerald", label: "Emerald", swatchDark: "#52e075", swatchLight: "#17a139", dark: "#52e075", light: "#17a139" },
  { id: "mint", label: "Mint", swatchDark: "#52e08b", swatchLight: "#17a14e", dark: "#52e08b", light: "#17a14e" },
  { id: "spearmint", label: "Spearmint", swatchDark: "#52e0a0", swatchLight: "#17a163", dark: "#52e0a0", light: "#17a163" },
  { id: "seafoam", label: "Seafoam", swatchDark: "#52e0b6", swatchLight: "#17a177", dark: "#52e0b6", light: "#17a177" },
  { id: "teal", label: "Teal", swatchDark: "#52e0cb", swatchLight: "#17a18c", dark: "#52e0cb", light: "#17a18c" },
  { id: "turquoise", label: "Turquoise", swatchDark: "#52e0e0", swatchLight: "#17a1a1", dark: "#52e0e0", light: "#17a1a1" },
  { id: "aqua", label: "Aqua", swatchDark: "#52cbe0", swatchLight: "#178ca1", dark: "#52cbe0", light: "#178ca1" },
  { id: "cyan", label: "Cyan", swatchDark: "#52b6e0", swatchLight: "#1777a1", dark: "#52b6e0", light: "#1777a1" },
  { id: "sky", label: "Sky", swatchDark: "#52a0e0", swatchLight: "#1763a1", dark: "#52a0e0", light: "#1763a1" },
  { id: "cerulean", label: "Cerulean", swatchDark: "#528be0", swatchLight: "#174ea1", dark: "#528be0", light: "#174ea1" },
  { id: "azure", label: "Azure", swatchDark: "#5275e0", swatchLight: "#1739a1", dark: "#5275e0", light: "#1739a1" },
  { id: "cobalt", label: "Cobalt", swatchDark: "#5260e0", swatchLight: "#1725a1", dark: "#5260e0", light: "#1725a1" },
  { id: "sapphire", label: "Sapphire", swatchDark: "#5952e0", swatchLight: "#1e17a1", dark: "#5952e0", light: "#1e17a1" },
  { id: "indigo", label: "Indigo", swatchDark: "#6e52e0", swatchLight: "#3217a1", dark: "#6e52e0", light: "#3217a1" },
  { id: "iris", label: "Iris", swatchDark: "#8452e0", swatchLight: "#4717a1", dark: "#8452e0", light: "#4717a1" },
  { id: "violet", label: "Violet", swatchDark: "#9952e0", swatchLight: "#5c17a1", dark: "#9952e0", light: "#5c17a1" },
  { id: "amethyst", label: "Amethyst", swatchDark: "#ae52e0", swatchLight: "#7017a1", dark: "#ae52e0", light: "#7017a1" },
  { id: "plum", label: "Plum", swatchDark: "#c452e0", swatchLight: "#8517a1", dark: "#c452e0", light: "#8517a1" },
  { id: "orchid", label: "Orchid", swatchDark: "#d952e0", swatchLight: "#9a17a1", dark: "#d952e0", light: "#9a17a1" },
  { id: "magenta", label: "Magenta", swatchDark: "#e052d2", swatchLight: "#a11793", dark: "#e052d2", light: "#a11793" },
  { id: "fuchsia", label: "Fuchsia", swatchDark: "#e052bd", swatchLight: "#a1177e", dark: "#e052bd", light: "#a1177e" },
  { id: "berry", label: "Berry", swatchDark: "#e052a7", swatchLight: "#a1176a", dark: "#e052a7", light: "#a1176a" },
  { id: "raspberry", label: "Raspberry", swatchDark: "#e05292", swatchLight: "#a11755", dark: "#e05292", light: "#a11755" },
  { id: "rose", label: "Rose", swatchDark: "#e0527c", swatchLight: "#a11740", dark: "#e0527c", light: "#a11740" },
  { id: "ruby", label: "Ruby", swatchDark: "#e05267", swatchLight: "#a1172c", dark: "#e05267", light: "#a1172c" },
];
// Base palette variants — this is the actual fix for "themes look too dark or
// too light depending on the room/monitor": until now every dark theme shared
// ONE fixed background (#0f172a) and every light theme shared ONE fixed
// background (#f8fafc), with only the accent color changing. These vary the
// real structural tokens (background, surfaces, borders, text contrast) so
// there's a genuinely different look to reach for — a dimmer, lower-contrast
// theme for a bright room with glare, true black for OLED screens, a warm
// cream instead of stark white, etc. Each of the 40 named accents below gets
// assigned one of these 5 (cycling through), so variety in mood/brightness is
// spread evenly across the whole list rather than living on a separate axis.
const DARK_BASES = [
  { label: "Midnight", bg: "#0f172a", surface: "#1a2536", surfaceAlt: "#28374e", border: "#33435a", borderMid: "#4a5d78", text: "#f1f5f9", textMuted: "#a9b7cb", textDim: "#94a5bc" },
  { label: "Charcoal", bg: "#1c1c1e", surface: "#2c2c2e", surfaceAlt: "#3a3a3c", border: "#3a3a3c", borderMid: "#48484a", text: "#f2f2f7", textMuted: "#98989d", textDim: "#6e6e73" },
  { label: "Dimmed", bg: "#22272e", surface: "#2d333b", surfaceAlt: "#373e47", border: "#444c56", borderMid: "#545d68", text: "#cdd9e5", textMuted: "#909dab", textDim: "#768390" },
  { label: "True Black", bg: "#000000", surface: "#121212", surfaceAlt: "#1e1e1e", border: "#2a2a2a", borderMid: "#3a3a3a", text: "#f5f5f5", textMuted: "#a0a0a0", textDim: "#707070" },
  { label: "Deep Slate", bg: "#0b1120", surface: "#161f32", surfaceAlt: "#212c42", border: "#2a3652", borderMid: "#3d4b6b", text: "#e8edf7", textMuted: "#8b96ad", textDim: "#5c6780" },
];
const LIGHT_BASES = [
  { label: "Paper White", bg: "#f8fafc", surface: "#ffffff", surfaceAlt: "#f1f5f9", border: "#e2e8f0", borderMid: "#cbd5e1", text: "#0f172a", textMuted: "#64748b", textDim: "#94a3b8" },
  { label: "Warm Cream", bg: "#faf6ef", surface: "#fffdf9", surfaceAlt: "#f3ecdf", border: "#e6dcc8", borderMid: "#d4c6a8", text: "#2b2418", textMuted: "#7a6d54", textDim: "#a89878" },
  { label: "Soft Gray", bg: "#f2f2f4", surface: "#fafafb", surfaceAlt: "#e7e7ea", border: "#d6d6db", borderMid: "#b8b8c0", text: "#1c1c1f", textMuted: "#6b6b72", textDim: "#9a9aa2" },
  { label: "Bright Daylight", bg: "#ffffff", surface: "#ffffff", surfaceAlt: "#f5f5f7", border: "#dcdce0", borderMid: "#c4c4ca", text: "#000000", textMuted: "#55555a", textDim: "#8a8a90" },
  { label: "Sand", bg: "#f6f1e9", surface: "#fdfbf7", surfaceAlt: "#ede4d3", border: "#ddd0b8", borderMid: "#c4b393", text: "#33291c", textMuted: "#7d6f57", textDim: "#a8977a" },
];
// Build the final theme: pick the accent's index to determine BOTH its color
// AND which base variant it's paired with (cycling through the 5 bases so
// variety spreads evenly across all 40 rather than clustering). Falls back to
// index 0 for an unrecognized/legacy saved id instead of rendering a blank or
// mismatched theme.
// Contrast (WCAG): small gray text and white-on-color buttons are nudged until they can be read.
const rgbOf = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexOf = (a) => "#" + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const lum = (h) => { const [r, g, b] = rgbOf(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
function towards(hex, target, against, ratio) {
  let out = hex;
  for (let i = 1; i <= 20 && contrast(out, against) < ratio; i++) { const a = rgbOf(hex), b = rgbOf(target); out = hexOf(a.map((v, k) => v + (b[k] - v) * (i / 20))); }
  return out;
}
const fillFor = (th, hex) => th.fill || towards(hex, "#000000", "#ffffff", 4.5);
// the background goes with the theme's place in the list; Hestia Blue is on the first one
const baseIndex = (id) => { const i = ACCENT_THEMES.findIndex((t) => t.id === id); return i <= 0 ? 0 : (i - 1) % 5; };
const built = new Map(); // a theme is built once, not on every draw
function buildTheme(dark, accentId) {
  const key = (dark ? "d:" : "l:") + accentId;
  if (!built.has(key)) built.set(key, makeTheme(dark, accentId));
  return built.get(key);
}
function makeTheme(dark, accentId) {
  let idx = ACCENT_THEMES.findIndex((t) => t.id === accentId);
  if (idx === -1) idx = 0;
  const th = ACCENT_THEMES[idx];
  const baseDefaults = dark ? T_DARK : T_LIGHT;
  const variant = (dark ? DARK_BASES : LIGHT_BASES)[baseIndex(th.id)];
  const hex = dark ? th.dark : th.light;
  const { label: _l, ...variantTokens } = variant;
  const v = variantTokens;
  const textMuted = towards(v.textMuted, v.text, v.surfaceAlt, 4.7), textDim = towards(v.textDim, v.text, v.surface, 4.6);
  return { ...baseDefaults, ...v, textMuted, textDim, accent: towards(hex, dark ? "#ffffff" : "#000000", v.surface, 4.5), accentFill: fillFor(th, hex), accentSoft: hex + "26", accentBorder: hex + "59" };
}
function baseVariantFor(dark, accentId) {
  return (dark ? DARK_BASES : LIGHT_BASES)[baseIndex(accentId)];
}

// Crimson was the starting theme until 0.9.122, so a saved "crimson" from before means nobody chose one.
const LOOK = 2;
const themeFromSettings = (s) => (s.accentTheme === "crimson" && !(s.look >= 2) ? "hestia" : s.accentTheme);

// ── exports ──
export { T_DARK, T_LIGHT, ACCENT_THEMES, DARK_BASES, LIGHT_BASES, buildTheme, baseVariantFor, themeFromSettings, LOOK };
