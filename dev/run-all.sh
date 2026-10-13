#!/bin/bash
# dev/run-all.sh — full regression for Hestia. Exit 0 only if everything passes.
cd "$(dirname "$0")/.." || exit 2
fail=0
echo "== parse";   ./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/dev/null --loader:.jsx=jsx --jsx=automatic --log-level=error || fail=1
node --check electron/main.js && node --check electron/preload.js || fail=1
echo "== lint";    out=$(./node_modules/.bin/eslint --config eslint.audit.mjs src 2>&1 | tail -3); echo "$out" | tail -1; echo "$out" | grep -q " 0 errors" || { echo "$out"; fail=1; }
echo "== raw escapes"; node dev/raw-escapes.mjs | tail -1; node dev/raw-escapes.mjs > /dev/null || fail=1
echo "== bundle";  ./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/tmp/hb.js --loader:.jsx=jsx --jsx=automatic --minify --define:process.env.NODE_ENV='"production"' --log-level=error || fail=1
python3 -c "
html=open('index.html',encoding='utf-8').read(); b=open('/tmp/hb.js',encoding='utf-8').read()
open('dev/tests/test.html','w',encoding='utf-8').write(html.replace('<script type=\"module\" src=\"/src/main.jsx\"></script>','<script>\n'+b+'\n</script>'))"
echo -n "== units: "; ures=$(TZ=UTC node dev/tests/units.mjs 2>&1); echo "$ures" | grep -c "^PASS" | tr -d '\n'; echo " modules match snapshot"; echo "$ures" | grep -q "^FAIL\|Error" && { echo "$ures" | grep -A5 "^FAIL\|Error"; fail=1; }
for t in sweep2 feat3 f89 f89b merge pos cal rt grants events letters mailings vault documents reports inventory volunteers tasks settings membership desktop mainproc; do
  res=$(timeout 560 node dev/tests/$t.js 2>&1 | grep -v "agent-proxy\|connect_rejected\|^For details\|:443")
  p=$(echo "$res" | grep -c "^PASS"); f=$(echo "$res" | grep -c "^FAIL\|^CRASH")
  if [ "$t" = sweep2 ]; then pr=$(echo "$res" | grep "^problems:"); er=$(echo "$res" | grep "^runtime errors:"); echo "== $t: $(echo "$res" | grep '^screens scanned') | $pr | $er"; [ "$pr" = "problems: 0" ] && [ "$er" = "runtime errors: []" ] || fail=1
  else echo "== $t: $p passed, $f failed"; [ "$f" = 0 ] && [ "$p" -gt 0 ] || { echo "$res" | grep "^FAIL\|^CRASH"; fail=1; }; fi
done
[ $fail = 0 ] && echo "ALL GREEN" || echo "SOMETHING FAILED"
exit $fail
