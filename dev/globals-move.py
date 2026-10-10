#!/usr/bin/env python3
"""dev/globals-move.py — one-off move of the app's shared mutable variables into src/lib/runtime.js.

An imported binding can't be assigned from another module, so each root assignment
`X = expr;` becomes a setter call `setX(expr);`. Readers are untouched (ES modules
give them the live value).

Proof (run automatically): undo the transform on the new files — inline runtime.js's
moved block back at its original spots, turn every `setX(expr)` back into `X = expr`,
drop the added import line — and require the result to equal the original root
byte-for-byte.
"""
import re, sys, subprocess
ROOT = "src/HestiaApp.jsx"; MOD = "src/lib/runtime.js"
orig = open(ROOT, encoding="utf-8").read()
L = orig.split("\n")

def find(pred, what):
    hits = [i for i, l in enumerate(L) if pred(l)]
    if len(hits) != 1: sys.exit(f"expected exactly one {what}, found {len(hits)}")
    return hits[0]

# ---- declaration blocks to move (line index ranges, inclusive), with their own comments
i_lv = find(lambda l: l.startswith("let LEVELS = "), "LEVELS decl")
i_on = find(lambda l: l.startswith("let ORG_NAME = "), "ORG_NAME decl")
i_oi = find(lambda l: l.startswith("let ORG_INFO = "), "ORG_INFO decl")
i_gs = find(lambda l: l.startswith("let GET_SNAPSHOT = "), "GET_SNAPSHOT decl")
i_ac = find(lambda l: l.startswith("let appConfirm = "), "appConfirm decl")
i_aa = find(lambda l: l.startswith("let appAlert = "), "appAlert decl")
i_pp = find(lambda l: l.startswith("let _printPreviewHandler = "), "_printPreviewHandler decl")
i_sp = find(lambda l: l.startswith("function setPrintPreviewHandler("), "setPrintPreviewHandler")
def with_comments(i):
    s = i
    while s > 0 and L[s - 1].startswith("//"): s -= 1
    return s
blocks = [
    (with_comments(i_lv), i_lv),
    (with_comments(i_on), i_oi),          # ORG_NAME comment + ORG_NAME + ORG_INFO
    (i_gs, i_gs),
    (with_comments(i_ac), i_aa),          # bridge comment + appConfirm + appAlert
    (with_comments(i_pp), i_sp),          # handler comment + let + setter
]
# sanity: blocks contain exactly the expected lines
for a, b in blocks:
    for l in L[a:b + 1]:
        if not (l.startswith("//") or re.match(r"^(let (LEVELS|ORG_NAME|ORG_INFO|GET_SNAPSHOT|appConfirm|appAlert|_printPreviewHandler) = |function setPrintPreviewHandler\()", l)):
            sys.exit("unexpected line in block: " + l[:100])
gone = set(i for a, b in blocks for i in range(a, b + 1))
moved = ["\n".join(L[a:b + 1]) for a, b in blocks]

# ---- assignments -> setter calls
SET = {"LEVELS": "setLEVELS", "ORG_NAME": "setORG_NAME", "ORG_INFO": "setORG_INFO", "GET_SNAPSHOT": "setGET_SNAPSHOT",
       "appConfirm": "setAppConfirm", "appAlert": "setAppAlert"}
out = []
i = 0; n_assign = 0
while i < len(L):
    if i in gone: i += 1; continue
    l = L[i]
    m = re.match(r"^(\s+)(LEVELS|ORG_NAME|ORG_INFO|GET_SNAPSHOT|appConfirm|appAlert) = (.*)$", l)
    if m:
        ind, name, rest = m.groups()
        sm = re.match(r"^(.*);( //.*)?$", rest)
        if sm and rest.count("(") == rest.count(")") and not rest.rstrip().endswith("{"):
            out.append(f"{ind}{SET[name]}({sm.group(1)});{sm.group(2) or ''}"); n_assign += 1; i += 1; continue
        # multi-line arrow ending at a line `<ind>});`
        j = i + 1
        while j < len(L) and L[j] != ind + "});": j += 1
        if j == len(L): sys.exit("could not find end of multi-line assignment: " + l)
        out.append(f"{ind}{SET[name]}({rest}"); out += L[i + 1:j]; out.append(ind + "}));"); n_assign += 1; i = j + 1; continue
    if re.match(r"^\s*(_printPreviewHandler) = ", l): sys.exit("unexpected direct assignment: " + l)
    out.append(l); i += 1
if n_assign != 6: sys.exit(f"expected 6 assignment sites, found {n_assign}")

# ---- module text
imports_needed = 'import { seedLevels } from "./giving.js";\n'
HEAD = "// ── moved verbatim from src/HestiaApp.jsx (dev/globals-move.py). Code below is unchanged. ──\n"
ADDED = ("\n// ── added by the restructure: an imported binding can't be assigned from another module, ──\n"
         "// ── so HestiaApp calls these setters where it used to write `X = value`.               ──\n" +
         "".join(f"function {s}(v) {{ {g} = v; }}\n" for g, s in SET.items()))
names = ["LEVELS", "ORG_NAME", "ORG_INFO", "GET_SNAPSHOT", "appConfirm", "appAlert", "_printPreviewHandler", "setPrintPreviewHandler"] + list(SET.values())
mod = imports_needed + "\n" + HEAD + "\n\n".join(moved) + "\n" + ADDED + "\n// ── exports ──\nexport { " + ", ".join(names) + " };\n"

# ---- root import: only names the root still uses
body = "\n".join(out)
used = sorted(n for n in names if re.search(r"(?<![\w.$])" + re.escape(n) + r"(?![\w$])", body))
imp = f'import {{ {", ".join(used)} }} from "./lib/runtime.js";'
last_imp = max(k for k, l in enumerate(out) if l.startswith("import "))
out.insert(last_imp + 1, imp)
new_root = "\n".join(out)

# ---- reverse proof
r = new_root.split("\n"); r.remove(imp)
rev = []
k = 0
while k < len(r):
    l = r[k]
    m = re.match(r"^(\s+)(set(?:LEVELS|ORG_NAME|ORG_INFO|GET_SNAPSHOT|AppConfirm|AppAlert))\((.*)$", l)
    if m:
        ind, s, rest = m.groups(); g = {v: q for q, v in SET.items()}[s]
        sm = re.match(r"^(.*)\);( //.*)?$", rest)
        if sm and not rest.endswith("{"):
            rev.append(f"{ind}{g} = {sm.group(1)};{sm.group(2) or ''}"); k += 1; continue
        j = k + 1
        while r[j] != ind + "}));": j += 1
        rev.append(f"{ind}{g} = {rest}"); rev += r[k + 1:j]; rev.append(ind + "});"); k = j + 1; continue
    rev.append(l); k += 1
# reinsert moved blocks at original positions (ascending)
for (a, b), text in zip(blocks, moved):
    rev[a:a] = text.split("\n")
if "\n".join(rev) != orig:
    sys.exit("PROOF FAILED: reversing the transform does not reproduce the original root")
# and the module's moved section is exactly the moved text
if "\n\n".join(moved) not in mod: sys.exit("PROOF FAILED: module body mismatch")

open(ROOT, "w", encoding="utf-8").write(new_root)
open(MOD, "w", encoding="utf-8").write(mod)
print(f"OK: moved {sum(b - a + 1 for a, b in blocks)} declaration lines to {MOD}; rewrote {n_assign} assignment sites as setter calls;"
      f" reverse transform reproduces the original root byte-for-byte. Root imports: {', '.join(used)}")
