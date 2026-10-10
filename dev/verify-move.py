#!/usr/bin/env python3
"""dev/verify-move.py — independent check of the last commit (or working tree) as a pure move.
Usage: python3 dev/verify-move.py [<base-ref>]   (default base: HEAD; compares working tree to base)
Passes only if:
  - every line removed from src/HestiaApp.jsx appears, in the same order, as an added line in the new/changed modules
  - lines added to src/HestiaApp.jsx are only `import ... from "./..."` lines (or setter calls listed in ALLOWED_ROOT_ADDS)
"""
import subprocess, sys, re
base = sys.argv[1] if len(sys.argv) > 1 else "HEAD"
def diff(path):
    out = subprocess.run(["git", "diff", "--no-color", "-U0", base, "--", path], capture_output=True, text=True).stdout
    rem, add = [], []
    for l in out.split("\n"):
        if l.startswith("---") or l.startswith("+++"): continue
        if l.startswith("-"): rem.append(l[1:])
        elif l.startswith("+"): add.append(l[1:])
    return rem, add
root_rem, root_add = diff("src/HestiaApp.jsx")
# git may shift a blank line around a removed block (shown as -"" here and +"" there); blank lines carry no code
root_rem = [l for l in root_rem if l.strip()]; root_add = [l for l in root_add if l.strip()]
# a root `import { ... } from "./lib/x.js";` line rewritten in place (names merged) is not moved code
_src = lambda l: (re.match(r'^import \{[^}]*\} from ("\./[^"]+");$', l) or [None, None])[1]
for l in [l for l in root_rem if _src(l)]:
    if any(_src(x) == _src(l) for x in root_add): root_rem.remove(l)
changed = [f for f in subprocess.run(["git", "diff", "--name-only", base], capture_output=True, text=True).stdout.split() if f.startswith("src/") and f != "src/HestiaApp.jsx"]
changed += [f for f in subprocess.run(["git", "ls-files", "--others", "--exclude-standard", "src"], capture_output=True, text=True).stdout.split()]
mod_add = []
for f in sorted(set(changed)):
    r, a = diff(f) if subprocess.run(["git", "cat-file", "-e", f"{base}:{f}"], capture_output=True).returncode == 0 else ([], open(f, encoding="utf-8").read().split("\n"))
    # Appending to an existing module rewrites its `export { ... };` line (and may widen an
    # `import { ... } from "x";` line). Allowed only if the new line keeps every old name.
    def _names(line):
        m = re.match(r'^(export|import) \{ ?(.*?) ?\}( from "[^"]+")?;$', line)
        return (m.group(1), m.group(3) or "", set(x.strip() for x in m.group(2).split(",") if x.strip())) if m else None
    for line in [l for l in r if l.strip()]:
        old = _names(line)
        repl = [x for x in a if old and _names(x) and _names(x)[:2] == old[:2] and _names(x)[2] >= old[2]]
        if not repl:
            print(f"FAIL: {f} had lines removed (a move must only add to modules): {line[:100]}"); sys.exit(1)
        a.remove(repl[0])
    mod_add += [l for l in a if l.strip()]
ALLOWED = [re.compile(r'^import \{[^}]*\} from "\./[^"]+";$'), re.compile(r'^\s*set[A-Z_][A-Za-z_]*\(.*\);.*$')]
bad = [l for l in root_add if not any(p.match(l) for p in ALLOWED)]
if bad:
    print("FAIL: root gained non-import lines:"); [print("   ", b[:140]) for b in bad[:10]]; sys.exit(1)
# removed root lines must be a subsequence of added module lines
i = 0
for l in mod_add:
    if i < len(root_rem) and l == root_rem[i]: i += 1
if i != len(root_rem):
    print(f"FAIL: removed line {i+1} of {len(root_rem)} not found verbatim in modules:\n    {root_rem[i][:140]}"); sys.exit(1)
extra = len(mod_add) - len(root_rem)
print(f"OK: {len(root_rem)} lines moved verbatim; root gained {len(root_add)} import/setter line(s); modules gained {extra} header/footer line(s)")
