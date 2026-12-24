// dev/tests/units.mjs — direct snapshot test of every export in src/lib/*.js.
//
// Calls each exported function with a fixed set of sample arguments (time and
// randomness frozen) and compares every result to dev/tests/units.snapshot.json.
// Constants are snapshotted as JSON. This covers helpers the screen tests never
// reach (letter bodies, barcodes, CSV, label layouts...).
//
//   node dev/tests/units.mjs            -> PASS/FAIL per module
//   node dev/tests/units.mjs --update   -> record new keys (never changes existing ones
//                                          unless --force is also given)
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdtempSync } from "fs";
import { join, resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";
import { createRequire } from "module";
import { tmpdir } from "os";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const snapFile = join(root, "dev/tests/units.snapshot.json");
const mods = readdirSync(join(root, "src/lib")).filter((f) => /\.jsx?$/.test(f)).sort();

// Build one CJS bundle exposing every module as a namespace.
const dir = mkdtempSync(join(tmpdir(), "hunits-"));
const entry = join(dir, "entry.js");
writeFileSync(entry, mods.map((m, i) => `import * as m${i} from ${JSON.stringify(join(root, "src/lib", m))};`).join("\n") +
  `\nmodule.exports = {${mods.map((m, i) => `${JSON.stringify(m)}: m${i}`).join(",")}};\n`);
const out = join(dir, "bundle.cjs");
execFileSync(join(root, "node_modules/.bin/esbuild"), [entry, "--bundle", "--platform=node", "--format=cjs", "--outfile=" + out,
  "--loader:.jsx=jsx", "--jsx=automatic", "--loader:.woff2=file", "--loader:.webp=dataurl", "--log-level=error"], { cwd: root });

// Freeze the clock and randomness so outputs are stable.
const FIXED = Date.UTC(2026, 5, 15, 16, 30, 0);
const RealDate = Date;
globalThis.Date = class extends RealDate {
  constructor(...a) { if (a.length === 0) super(FIXED); else super(...a); }
  static now() { return FIXED; }
};
let seed = 42; Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
process.env.TZ = "UTC";

// DOMPurify needs a DOM; give the bundle a jsdom window so safeHTML runs for real.
const req = createRequire(import.meta.url);
const { JSDOM } = req(join(root, "node_modules/jsdom"));
globalThis.window = new JSDOM("<!doctype html><html><body></body></html>").window;
const lib = req(out);

const c1 = { id: "c1", first: "Ann", last: "Alpha", type: "Individual", email: "ann@x.org", phone: "5551234567",
  spouse: "c2", addr: "12 Main St", address: { line1: "12 Main St", line2: "Apt 3", city: "Dickinson", state: "ND", zip: "58601" },
  city: "Dickinson", state: "ND", zip: "58601", tags: ["Member", "Volunteer"], level: "Individual", family: [], orgLinks: [{ contactId: "o1", title: "Board" }] };
const c2 = { id: "c2", first: "Bob", last: "Alpha", type: "Individual", email: "bob@", phone: "555-12", spouse: "c1",
  address: { line1: "12 Main St", city: "Dickinson", state: "ND", zip: "58601" }, city: "Dickinson", state: "ND", zip: "58601", tags: [], family: [] };
const o1 = { id: "o1", org: "Rotary Club", type: "Organization", tags: [], family: [] };
const don = { id: "d1", who: "Ann Alpha", contact: "c1", amt: 200, date: "2026-03-04", method: "In-kind", inkind: true, desc: "TV", fund: "General" };
const pay = { id: "p1", who: "Ann Alpha", contact: "c1", amt: 35, date: "2026-01-05", type: "Cash", src: "dues" };
const data = { contacts: [c1, c2, o1], donations: [don, { ...don, id: "d2", inkind: false, method: "Check", amt: 50 }], payments: [pay],
  levels: [{ name: "Individual", dues: 35 }], volunteers: [{ id: "v1", name: "Ann Alpha", email: "ann@x.org" }] };
const SAMPLES = [
  [], [c1], [c1, c2], [[c1, c2, o1]], [o1], [don], [[don, pay]], [data],
  ["Hello\nWorld <b>bold</b> see www.example.org & <span data-field=\"first\">Ann</span>"],
  ["2026-03-04"], ["03/04/2026"], ["(555) 123-4567"], ["HESTIA-123"], [1234.5], [0], [-7.25], [1536000],
  ["2026-01-31", 1], [new Date(2026, 0, 31), new Date(2026, 0, 31)], ["14:05"], [[{ a: 1, b: "x,\"y\"" }, { a: 2, b: "z" }]],
  [{ name: "Avery 5160" }], [{ x: 10, y: 20, w: 100, h: 50, src: "data:x" }], [[{ x: 10, y: 20, w: 100, h: 50, src: "data:x" }]],
];
const SKIP = new Set(["printNow", "downloadText", "exportLibraryXLSX", "downloadLibraryTemplate", "readSheetFile", "libraryWorkbook"]); // DOM side effects only

const ser = (v, depth = 0) => {
  if (typeof v === "function") return "[fn " + (v.name || "anon") + "]";
  if (v instanceof RealDate) return "Date(" + (isNaN(v) ? "invalid" : v.toISOString()) + ")";
  if (v && typeof v === "object" && depth < 6) {
    if (Array.isArray(v)) return v.map((x) => ser(x, depth + 1));
    if (v.$$typeof) return "[react element]";
    const o = {}; for (const k of Object.keys(v).sort()) o[k] = ser(v[k], depth + 1); return o;
  }
  if (typeof v === "number" && !isFinite(v)) return String(v);
  return v === undefined ? "[undefined]" : v;
};

const results = {};
for (const [mod, ns] of Object.entries(lib)) {
  for (const name of Object.keys(ns).sort()) {
    const v = ns[name];
    if (typeof v !== "function") { results[`${mod}:${name}`] = JSON.stringify(ser(v)); continue; }
    if (SKIP.has(name) || /^[A-Z]/.test(name) || /^use[A-Z]/.test(name)) continue; // components/hooks covered by screen tests
    SAMPLES.forEach((args, i) => {
      let r;
      try { r = ser(v(...structuredClone(args))); }
      catch (e) { r = "THROW " + String(e && e.message).slice(0, 120); }
      results[`${mod}:${name}#${i}`] = JSON.stringify(r);
    });
  }
}

const update = process.argv.includes("--update"), force = process.argv.includes("--force");
const snap = existsSync(snapFile) ? JSON.parse(readFileSync(snapFile, "utf8")) : {};
let fails = 0, added = 0, checked = 0;
const byMod = {};
for (const [k, v] of Object.entries(results)) {
  const mod = k.split(":")[0]; byMod[mod] = byMod[mod] || { n: 0, bad: [] };
  if (!(k in snap)) { if (update) { snap[k] = v; added++; } else { byMod[mod].bad.push(k + " (not in snapshot; run --update)"); fails++; } continue; }
  checked++; byMod[mod].n++;
  if (snap[k] !== v) { if (update && force) snap[k] = v; else { byMod[mod].bad.push(k + "\n    want " + snap[k].slice(0, 160) + "\n    got  " + v.slice(0, 160)); fails++; } }
}
for (const [mod, r] of Object.entries(byMod)) {
  if (r.bad.length) { console.log(`FAIL ${mod}: ${r.bad.length} mismatch(es)`); r.bad.slice(0, 5).forEach((b) => console.log("  " + b)); }
  else console.log(`PASS ${mod}: ${r.n} results match`);
}
if (update) { writeFileSync(snapFile, JSON.stringify(snap, null, 0).replace(/","/g, "\",\n\"")); console.log(`snapshot: +${added} new keys, ${Object.keys(snap).length} total`); }
process.exit(fails && !update ? 1 : 0);
