#!/bin/sh
# served.sh <url> <file>: waits until GitHub's file server gives this file, whole, six times in a row, for up to five minutes.
# HACS's check downloads hacs.json from there and calls it invalid when it gets nothing, with no reason logged; the server
# answers "503 Backend.max_conn reached" when it is too busy (four commits so far). Once wasn't enough: on 28 December 2026 it
# was served between two of those, and the check's own download got the next one.
n=0
for i in $(seq 1 60); do
  s=$(curl -sS -o /tmp/served.txt -w '%{http_code}' "$1" || true)
  if [ "$s" = 200 ] && cmp -s /tmp/served.txt "$2"; then
    n=$((n + 1)); [ "$n" -ge 6 ] && { echo "served $n times in a row"; exit 0; }
    sleep 2
  else
    n=0; echo "$i: status $s"; head -c 120 /tmp/served.txt 2>/dev/null || true; echo; sleep 10
  fi
done
echo "::warning::GitHub isn't serving $2: if the check calls it invalid, that is why"
