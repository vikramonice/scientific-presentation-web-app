#!/bin/sh
# Runs each browser test in its own process, four at a time. Needs a build in dist/.
export OUT=$(mktemp -d)
sed -n "s/^test('\([^']*\)'.*/\1/p" test/app.test.mjs | tr '\n' '\0' |
  xargs -0 -P 4 -I{} sh -c 'f=$(mktemp "$OUT/XXXXXX"); node --test --test-name-pattern "$1" test/app.test.mjs > "$f" 2>&1; c=$?; [ $c = 0 ] && echo "ok      $1" || { echo "FAILED  $1"; cat "$f"; exit 1; }' _ {}
