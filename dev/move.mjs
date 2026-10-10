// dev/move.mjs — move top-level declarations out of src/HestiaApp.jsx into a module, UNCHANGED.
// Usage: node dev/move.mjs <target e.g. src/lib/format.js> name1 name2 ...  [--dry]
// Rules enforced:
//  - every moved declaration may only reference: other moved names, names already exported by
//    existing modules under src/ (it gets an import), or the root's npm/vendor imports.
//  - the declaration text (with its attached leading comments) is cut byte-for-byte; the module body
//    is exactly the cut text in original order. Proof: re-reading both files reconstructs the original.
//  - the root gets one import line listing the moved names it still references.
import fs from "fs";
import path from "path";
import { parse } from "@babel/parser";
import { depMap } from "./depmap.mjs";

const ROOT = "src/HestiaApp.jsx";
const args = process.argv.slice(2);
const dry = args.includes("--dry");
const target = args[0];
const names = args.slice(1).filter((a) => !a.startsWith("--"));
if (!target || !names.length) { console.error("usage: node dev/move.mjs <target> names..."); process.exit(2); }

const src = fs.readFileSync(ROOT, "utf8");
const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
const m = depMap(ROOT);
const byName = new Map(); m.forEach((d) => d.names.forEach((n) => byName.set(n, d)));

// existing module exports (name -> module path) by scanning src/**/*.js(x) except root
function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]); }
const exportsOf = new Map();
for (const f of walk("src").filter((f) => /\.(m?js|jsx)$/.test(f) && f !== ROOT && !f.includes("vendor"))) {
  const t = fs.readFileSync(f, "utf8");
  for (const mm of t.matchAll(/export \{([^}]*)\}/g)) mm[1].split(",").map((s) => s.trim()).filter(Boolean).forEach((n) => exportsOf.set(n, f));
}
// root's import statements (npm/vendor) -> reproduce as needed
const rootImports = new Map(); // localName -> import source text pieces
for (const node of ast.program.body.filter((n) => n.type === "ImportDeclaration")) {
  for (const s of node.specifiers) rootImports.set(s.local.name, { source: node.source.value, kind: s.type, imported: s.imported ? s.imported.name : null });
}

const moving = names.map((n) => { const d = byName.get(n); if (!d) { console.error("not a top-level declaration in root:", n); process.exit(1); } return d; });
const movingSet = new Set(moving);
// whole declarations only: if a declaration declares several names, all must be listed
for (const d of moving) for (const n of d.names) if (!names.includes(n)) { console.error(`'${n}' is declared together with ${d.names}; list all`); process.exit(1); }

const needFromModules = new Map(); const needExternal = new Set(); const bad = [];
for (const d of moving) for (const r of d.refs) {
  const rd = byName.get(r);
  if (rd && movingSet.has(rd)) continue;
  if (rootImports.has(r)) { needExternal.add(r); continue; }
  if (exportsOf.has(r)) { needFromModules.set(r, exportsOf.get(r)); continue; }
  bad.push(`${d.names[0]} -> ${r}`);
}
if (bad.length) { console.error("Cannot move; these references would be left behind in the root:\n  " + bad.join("\n  ")); process.exit(1); }
for (const d of moving) if (d.assigns && d.assigns.length) { console.error("moved code reassigns a global:", d.names, d.assigns); process.exit(1); }

// spans with attached leading comments (start of first leading comment)
const nodes = ast.program.body;
const spans = moving.map((d) => {
  const node = nodes.find((n) => n.loc.start.line === d.start);
  // Attached comments: only the block that touches the declaration (no blank line between),
  // walking upward. A banner separated by a blank line stays where it is.
  let start = node.start;
  const lc = node.leadingComments || [];
  for (let i = lc.length - 1; i >= 0; i--) {
    const gap = src.slice(lc[i].end, start);
    if (/\n[ \t]*\n/.test(gap)) break; // blank line between -> stop
    const ls = src.lastIndexOf("\n", lc[i].start - 1) + 1;
    if (/\S/.test(src.slice(ls, lc[i].start))) break; // comment trails other code on its line -> not ours
    start = lc[i].start;
  }
  // extend start back to beginning of its line, and end through the newline
  while (start > 0 && src[start - 1] !== "\n") start--;
  let end = node.end; while (end < src.length && src[end] !== "\n") end++; end++;
  return { start, end, names: d.names };
}).sort((a, b) => a.start - b.start);
for (let i = 1; i < spans.length; i++) if (spans[i].start < spans[i - 1].end) { console.error("overlapping spans", spans[i - 1].names, spans[i].names); process.exit(1); }

const body = spans.map((s) => src.slice(s.start, s.end)).join("");
let rest = ""; let pos = 0; for (const s of spans) { rest += src.slice(pos, s.start); pos = s.end; } rest += src.slice(pos);

// module header: external + module imports
const rel = (to) => { let r = path.relative(path.dirname(target), to).replace(/\\/g, "/"); if (!r.startsWith(".")) r = "./" + r; return r; };
const hdr = [];
const extBySrc = new Map(); for (const n of needExternal) { const i = rootImports.get(n); const s = i.source.startsWith(".") ? rel(path.join(path.dirname(ROOT), i.source)) : i.source; if (!extBySrc.has(s)) extBySrc.set(s, []); extBySrc.get(s).push({ n, ...i }); }
// never import from the module we're writing into (appending case)
for (const [s] of [...extBySrc]) if (s.startsWith(".") && path.resolve(path.dirname(target), s) === path.resolve(target)) extBySrc.delete(s);
// refuse circular imports: no module we import may (transitively) import the target
{
  const seen = new Set();
  const deps = (f) => { if (seen.has(f) || !fs.existsSync(f)) return; seen.add(f);
    for (const m of fs.readFileSync(f, "utf8").matchAll(/^import [^;]*? from "(\.[^"]+)";/gm)) deps(path.resolve(path.dirname(f), m[1])); };
  for (const [s] of extBySrc) if (s.startsWith(".")) deps(path.resolve(path.dirname(target), s));
  for (const [, f] of needFromModules) deps(path.resolve(f));
  if (seen.has(path.resolve(target))) { console.error("Cannot move: this would create a circular import with " + target); process.exit(1); }
}
for (const [s, list] of extBySrc) {
  const def = list.find((x) => x.kind === "ImportDefaultSpecifier"); const named = list.filter((x) => x.kind === "ImportSpecifier").map((x) => x.imported === x.n ? x.n : `${x.imported} as ${x.n}`);
  hdr.push(`import ${[def ? def.n : null, named.length ? `{ ${named.join(", ")} }` : null].filter(Boolean).join(", ")} from "${s}";`);
}
const modBySrc = new Map(); for (const [n, f] of needFromModules) { if (!modBySrc.has(f)) modBySrc.set(f, []); modBySrc.get(f).push(n); }
for (const [f, list] of modBySrc) hdr.push(`import { ${list.sort().join(", ")} } from "${rel(f)}";`);
const exportedNames = moving.flatMap((d) => d.names);
const HEAD_MARK = "// ── moved verbatim from src/HestiaApp.jsx (dev/move.mjs). Code below is unchanged. ──\n";
const FOOT_MARK = "\n// ── exports ──\n";
const existing = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
let modText;
if (existing) {
  // append: keep existing header imports, add any new ones, append body before exports, extend export list
  const fi = existing.lastIndexOf(FOOT_MARK); if (fi < 0) { console.error("target exists but has no export footer"); process.exit(1); }
  const before = existing.slice(0, fi); const expLine = existing.slice(fi + FOOT_MARK.length);
  const oldExp = (expLine.match(/export \{([^}]*)\}/) || [, ""])[1].split(",").map((s) => s.trim()).filter(Boolean);
  // merge named imports into an existing `import { ... } from "s";` line instead of adding a duplicate
  let merged = before; const newHdr = [];
  for (const h of hdr) {
    if (merged.includes(h)) continue;
    const m = h.match(/^import \{ (.*) \} from "([^"]+)";$/);
    const esc = m && m[2].replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
    const re = m && new RegExp(`^import \\{ ?([^}]*?) ?\\} from "${esc}";$`, "m");
    const em = re && merged.match(re);
    if (em) { const all = new Set([...em[1].split(",").map((s) => s.trim()).filter(Boolean), ...m[1].split(",").map((s) => s.trim())]); merged = merged.replace(re, `import { ${[...all].sort().join(", ")} } from "${m[2]}";`); }
    else newHdr.push(h);
  }
  const hi = merged.indexOf(HEAD_MARK);
  modText = merged.slice(0, hi) + newHdr.map((h) => h + "\n").join("") + merged.slice(hi) + body + FOOT_MARK + `export { ${[...oldExp, ...exportedNames].join(", ")} };\n`;
} else {
  modText = (hdr.length ? hdr.join("\n") + "\n\n" : "") + HEAD_MARK + body + FOOT_MARK + `export { ${exportedNames.join(", ")} };\n`;
}

// root import line: names the remaining root still references
const restAst = parse(rest, { sourceType: "module", plugins: ["jsx"], errorRecovery: true });
const used = new Set(); const want = new Set(exportedNames);
(function scan(n) { if (!n || typeof n !== "object") return; if (Array.isArray(n)) return n.forEach(scan); if ((n.type === "Identifier" || n.type === "JSXIdentifier") && want.has(n.name)) used.add(n.name); for (const k in n) if (k !== "loc" && k !== "start" && k !== "end") scan(n[k]); })(restAst.program);
const importLine = `import { ${[...used].sort().join(", ")} } from "${"./" + path.relative("src", target).replace(/\\/g, "/")}";\n`;
let newRoot = rest;
if (used.size) {
  const rel2 = "./" + path.relative("src", target).replace(/\\/g, "/");
  const existingImp = new RegExp(`^import \\{([^}]*)\\} from "${rel2.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}";\\n`, "m");
  const em = newRoot.match(existingImp);
  if (em) { const all = new Set([...em[1].split(",").map((s) => s.trim()).filter(Boolean), ...used]); newRoot = newRoot.replace(existingImp, `import { ${[...all].sort().join(", ")} } from "${rel2}";\n`); }
  else { const lastImp = [...newRoot.matchAll(/^import .*;\n/gm)].pop(); const at = lastImp.index + lastImp[0].length; newRoot = newRoot.slice(0, at) + importLine + newRoot.slice(at); }
}

// PROOF: module body (between HEAD_MARK and FOOT_MARK, minus previously-moved text) + rest == original, span by span
const check = (() => { let rebuilt = ""; let p = 0; let bi = 0; for (const s of spans) { rebuilt += src.slice(p, s.start); const t = src.slice(s.start, s.end); if (body.slice(bi, bi + t.length) !== t) return false; rebuilt += t; bi += t.length; p = s.end; } rebuilt += src.slice(p); return rebuilt === src && bi === body.length; })();
if (!check) { console.error("PROOF FAILED: moved text does not reconstruct the original"); process.exit(1); }
const movedLines = body.split("\n").length - 1;
console.log(`${dry ? "[dry] " : ""}moving ${exportedNames.length} names, ${movedLines} lines -> ${target}; root keeps importing ${used.size}; module imports: ${hdr.length} lines`);
if (!dry) { fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, modText); fs.writeFileSync(ROOT, newRoot);
  fs.mkdirSync("dev/moves", { recursive: true }); fs.writeFileSync(`dev/moves/${Date.now()}-${path.basename(target)}.moved.txt`, body); }
