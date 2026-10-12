// dev/raw-escapes.mjs — find \uXXXX escapes in JSX text and JSX attribute strings, where
// React shows them literally (JS strings/template literals are fine). Exit 1 if any.
import fs from "fs"; import path from "path";
import { parse } from "@babel/parser"; import traverseMod from "@babel/traverse";
const traverse = traverseMod.default || traverseMod;
const files = []; const walk = (d) => fs.readdirSync(d).forEach((f) => { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : /\.jsx$/.test(f) && files.push(p); }); walk("src");
let n = 0;
for (const f of files) {
  const src = fs.readFileSync(f, "utf8"); const ast = parse(src, { sourceType: "module", plugins: ["jsx"] });
  traverse(ast, {
    JSXText(p) { if (/\\u[0-9a-fA-F]{4}|\\u\{/.test(p.node.extra ? p.node.extra.raw : p.node.value)) { n++; console.log(`${f}:${p.node.loc.start.line} JSX text: ${src.slice(p.node.start, p.node.end).trim().slice(0, 80)}`); } },
    JSXAttribute(p) { const v = p.node.value; if (v && v.type === "StringLiteral" && /\\u[0-9a-fA-F]{4}/.test(src.slice(v.start, v.end))) { n++; console.log(`${f}:${v.loc.start.line} attribute: ${src.slice(v.start, v.end).slice(0, 80)}`); } },
  });
}
console.log(n ? `${n} raw escape(s) found` : "no raw escapes"); process.exit(n ? 1 : 0);
