#!/bin/bash
# dev/run-all.sh — full regression for Hestia. Exit 0 only if everything passes.
cd "$(dirname "$0")/.." || exit 2
fail=0
echo "== parse";   ./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/dev/null --loader:.jsx=jsx --jsx=automatic --loader:.woff2=dataurl --loader:.webp=dataurl --log-level=error || fail=1
node --check electron/main.js && node --check electron/preload.js || fail=1
# (the summary line is "✖ N problems (E errors, W warnings)"; before 2026-10-13 this matched " 0 errors"
#  anywhere, including the "0 errors and 6 warnings potentially fixable" line, so real errors passed)
echo "== lint";    out=$(./node_modules/.bin/eslint --config eslint.audit.mjs src 2>&1); sum=$(echo "$out" | grep -E "problems? \(" | tail -1); echo "${sum:-no problems}"; echo "$sum" | grep -qE "\(([1-9][0-9]*) errors?" && { echo "$out" | grep -B3 " error "; fail=1; }
echo "== raw escapes"; node dev/raw-escapes.mjs | tail -1; node dev/raw-escapes.mjs > /dev/null || fail=1
echo "== bundle";  ./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/tmp/hb.js --loader:.jsx=jsx --jsx=automatic --loader:.woff2=file --loader:.webp=dataurl --minify --define:process.env.NODE_ENV='"production"' --log-level=error || fail=1
python3 -c "
html=open('index.html',encoding='utf-8').read(); b=open('/tmp/hb.js',encoding='utf-8').read()
open('dev/tests/test.html','w',encoding='utf-8').write(html.replace('<script type=\"module\" src=\"/src/main.jsx\"></script>','<script>\n'+b+'\n</script>'))"
echo -n "== units: "; ures=$(TZ=UTC node dev/tests/units.mjs 2>&1); echo "$ures" | grep -c "^PASS" | tr -d '\n'; echo " modules match snapshot"; echo "$ures" | grep -q "^FAIL\|Error" && { echo "$ures" | grep -A5 "^FAIL\|Error"; fail=1; }
for t in sweep2 newlook help feat3 f89 f89b merge pos cal rt grants events letters mailings vault documents reports inventory volunteers tasks settings membership desktop mainproc extras undo notifications sorting family reportorder theme quickwins mailhistory history cards giftextras reportsui visitors grantlib-ui connections doccenter doctext claude vaultundo security drawer monthend claudeserver claudefind claudeupdate claudedata mergelinks sharedocs followup followup2 menus review1-alerts review1-choices review1-claude review1-claudeserver review1-closelog review1-files review1-import review1-import2 review1-inflight review1-restore review1-saveretry review1-searchopen review1-shell review1-sleep review1-small review1-switch review1-vaultpage review1-vaultundo review1-wrongfile review2-contacts review2-gifts review2-lib review2-membership review2-people review2-register review2-reports review3-desk review3-docs review3-mail review3-main review3-print review4-combine; do
  res=$(timeout 560 node dev/tests/$t.js 2>&1 | grep -v "agent-proxy\|connect_rejected\|^For details\|:443")
  p=$(echo "$res" | grep -c "^PASS"); f=$(echo "$res" | grep -c "^FAIL\|^CRASH")
  if [ "$t" = sweep2 ]; then pr=$(echo "$res" | grep "^problems:"); er=$(echo "$res" | grep "^runtime errors:"); echo "== $t: $(echo "$res" | grep '^screens scanned') | $pr | $er"; [ "$pr" = "problems: 0" ] && [ "$er" = "runtime errors: []" ] || fail=1
  else echo "== $t: $p passed, $f failed"; [ "$f" = 0 ] && [ "$p" -gt 0 ] || { echo "$res" | grep "^FAIL\|^CRASH"; fail=1; }; fi
done
# the built app in real Electron (0.9.114), when the Electron binary and a virtual screen are there
if [ -x node_modules/electron/dist/electron ] && command -v xvfb-run > /dev/null; then
  ./node_modules/.bin/vite build > /tmp/hestia-vite.log 2>&1 || { echo "== vite build failed"; tail -5 /tmp/hestia-vite.log; fail=1; }
  res=$(timeout 300 xvfb-run -a node dev/electron-smoke.js 2>&1 | grep -v "agent-proxy\|connect_rejected\|^For details\|:443")
  p=$(echo "$res" | grep -c "^PASS"); f=$(echo "$res" | grep -c "^FAIL\|^CRASH")
  echo "== electron-smoke: $p passed, $f failed"; [ "$f" = 0 ] && [ "$p" -gt 0 ] || { echo "$res" | grep "^FAIL\|^CRASH"; fail=1; }
else echo "== electron-smoke: skipped (no Electron binary or xvfb-run)"; fi
[ $fail = 0 ] && echo "ALL GREEN" || echo "SOMETHING FAILED"
exit $fail
