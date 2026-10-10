// dev/depmap.mjs — top-level declaration map for a source file.
// For each top-level declaration: name, line range, and which OTHER top-level
// names it references. Usage: node dev/depmap.mjs src/HestiaApp.jsx [--json]
import fs from "fs";
import { parse } from "@babel/parser";
import traverseMod from "@babel/traverse";
const traverse = traverseMod.default || traverseMod;

export function depMap(file) {
  const code = fs.readFileSync(file, "utf8");
  const ast = parse(code, { sourceType: "module", plugins: ["jsx"] });
  const decls = [];
  for (const node of ast.program.body) {
    let n = node.type === "ExportDefaultDeclaration" || node.type === "ExportNamedDeclaration" ? node.declaration || node : node;
    let names = [];
    if (n.type === "FunctionDeclaration" || n.type === "ClassDeclaration") names = [n.id.name];
    else if (n.type === "VariableDeclaration") names = n.declarations.flatMap((d) => d.id.type === "Identifier" ? [d.id.name] : []);
    else if (n.type === "ImportDeclaration") names = n.specifiers.map((s) => s.local.name);
    decls.push({ names, type: node.type, kind: n.kind || n.type, start: node.loc.start.line, end: node.loc.end.line, node });
  }
  const topNames = new Set(decls.flatMap((d) => d.names));
  // references: identifiers in each decl that resolve to a top-level binding
  const fileAst = { type: "File", program: ast.program };
  const refs = new Map(decls.map((d) => [d, new Set()]));
  traverse(ast, {
    ReferencedIdentifier(path) {
      const name = path.node.name;
      if (!topNames.has(name)) return;
      const b = path.scope.getBinding(name);
      if (!b || b.scope.block.type !== "Program") return;
      // find owning top-level statement
      let p = path; while (p.parentPath && p.parentPath.node.type !== "Program") p = p.parentPath;
      const d = decls.find((x) => x.node === p.node);
      if (d && !d.names.includes(name)) refs.get(d).add(name);
    },
    // assignments to top-level bindings (e.g. LEVELS = levels) count as uses too
    AssignmentExpression(path) {
      const l = path.node.left; if (l.type !== "Identifier" || !topNames.has(l.name)) return;
      let p = path; while (p.parentPath && p.parentPath.node.type !== "Program") p = p.parentPath;
      const d = decls.find((x) => x.node === p.node); if (d) { refs.get(d).add(l.name); (d.assigns = d.assigns || new Set()).add(l.name); }
    },
  });
  return decls.map((d) => ({ names: d.names, kind: d.kind, start: d.start, end: d.end, lines: d.end - d.start + 1, refs: [...refs.get(d)].sort(), assigns: [...(d.assigns || [])] }));
}
if (process.argv[1] && process.argv[1].endsWith("depmap.mjs")) {
  const m = depMap(process.argv[2]);
  if (process.argv.includes("--json")) console.log(JSON.stringify(m, null, 1));
  else for (const d of m) console.log(`${String(d.start).padStart(6)}-${String(d.end).padEnd(6)} ${d.names.join(",").padEnd(28)} -> ${d.refs.join(" ")}`);
}
