#!/bin/bash
# dev/do-move.sh "<commit title>" <target> names...
# move -> independent verbatim proof -> record unit-snapshot keys for NEW exports only
# -> full regression -> commit. Stops (and leaves the tree for inspection) on any failure.
cd "$(dirname "$0")/.." || exit 2
title="$1"; shift
node dev/move.mjs "$@" 2>&1 | tail -1 | grep -q "^moving" || { node dev/move.mjs "$@" --dry 2>&1 | tail -3; echo "MOVE REFUSED"; exit 1; }
python3 dev/verify-move.py | tee /tmp/vm.txt | grep -q "^OK:" || { cat /tmp/vm.txt; echo "VERIFY FAILED"; exit 1; }
TZ=UTC node dev/tests/units.mjs --update | tail -1
./dev/run-all.sh > /tmp/ra.txt 2>&1; tail -10 /tmp/ra.txt; grep -q "ALL GREEN" /tmp/ra.txt || { echo "REGRESSION FAILED"; exit 1; }
n=$(grep -o "OK: [0-9]* lines" /tmp/vm.txt | grep -o "[0-9]*")
git add -A && git commit -qm "$title ($n lines, verbatim)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01HsbVDAYLpykifrULpUCvqC" && git log --oneline | head -1
