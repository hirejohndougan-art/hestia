#!/bin/bash
# dev/mutate-check.sh <file> <python-replace-old> <python-replace-new> <test>
# Breaks moved code on purpose, rebuilds the test bundle, runs one suite, expects FAILURE, then restores.
cd "$(dirname "$0")/.." || exit 2
f="$1"; cp "$f" /tmp/mutate.bak
python3 -c "import sys; s=open(sys.argv[1],encoding='utf-8').read(); assert s.count(sys.argv[2])>=1, 'pattern not found'; open(sys.argv[1],'w',encoding='utf-8').write(s.replace(sys.argv[2],sys.argv[3],1))" "$f" "$2" "$3" || { cp /tmp/mutate.bak "$f"; exit 2; }
./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/tmp/hb.js --loader:.jsx=jsx --jsx=automatic --loader:.woff2=file --loader:.webp=dataurl --minify --define:process.env.NODE_ENV='"production"' --log-level=error
python3 -c "
html=open('index.html',encoding='utf-8').read(); b=open('/tmp/hb.js',encoding='utf-8').read()
open('dev/tests/test.html','w',encoding='utf-8').write(html.replace('<script type=\"module\" src=\"/src/main.jsx\"></script>','<script>\n'+b+'\n</script>'))"
tf=dev/tests/$4.js; [ -f dev/tests/$4.mjs ] && tf=dev/tests/$4.mjs
res=$(TZ=UTC timeout 300 node $tf 2>&1); code=$?
res=$(echo "$res" | grep -v "agent-proxy\|connect_rejected\|^For details\|:443")
cp /tmp/mutate.bak "$f"
./dev/build-test.sh  # never leave the mutated build behind for later runs
# caught = the suite exited non-zero, crashed, printed a FAIL, or the sweep saw problems/errors
if [ $code -ne 0 ] || echo "$res" | grep -q "^FAIL\|^CRASH\|Error:\|problems: [1-9]\|runtime errors: \[\""; then echo "CAUGHT (exit $code): breaking it made $4 fail -- $(echo "$res" | grep -m1 "^FAIL\|^CRASH\|Error\|problems: [1-9]\|runtime errors: \[\"" | cut -c1-110)"; exit 0; else echo "NOT CAUGHT: $4 still passed with the code broken"; exit 1; fi
