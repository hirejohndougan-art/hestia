#!/bin/bash
# dev/build-test.sh — bundle src into dev/tests/test.html (what the browser suites load)
cd "$(dirname "$0")/.." || exit 2
./node_modules/.bin/esbuild src/main.jsx --bundle --outfile=/tmp/hb.js --loader:.jsx=jsx --jsx=automatic --loader:.woff2=file --loader:.webp=dataurl --minify --define:process.env.NODE_ENV='"production"' --log-level=error || exit 1
python3 -c "
html=open('index.html',encoding='utf-8').read(); b=open('/tmp/hb.js',encoding='utf-8').read()
open('dev/tests/test.html','w',encoding='utf-8').write(html.replace('<script type=\"module\" src=\"/src/main.jsx\"></script>','<script>\n'+b+'\n</script>'))"
