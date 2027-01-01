#!/bin/sh
# The one way to run the tests, locally and in CI. Each runner writes JUnit into tests/.results/, and the
# result of the run comes from those reports (tests/lib/report.js), not from what the runners print.
#   sh tests/run.sh                  the self-test, the rules, the library and the Python units (seconds)
#   sh tests/run.sh --ha             also the API test and every browser suite, on a fresh test Home Assistant:
#                                    its config rebuilt from tests/e2e/config and started new, as in CI
#   --keep                           with --ha: use the test Home Assistant as it is (started if it isn't running)
#   sh tests/run.sh --only PATTERN   only the suites whose names match (a grep -E pattern), e.g. 'static|e2e-ui'
#   --size                           also the size test (1,000 automations; slow)
#   --ref                            the reference home on a Home Assistant of its own (tests/reference: a whole invented
#                                    household opened and tried, with what it took kept in tests/.results/reference.json)
#   --changed [BASE]                 only the suites that look at what is new since BASE (origin/main): tests/affected.js
#                                    (FB_SUITES="a b c": only those of the suites asked for, as CI hands them on)
# Suites: selftest static wiring import problems sandbox builder tpl replace kit ver_diff snapshot_yaml clock link store writer homesnap identity recorder joined boardsync drafts confirm services start offered judge claims frames drag drawer tune steps uses health cause impact bundles labels change router home looked pairs loose tpltrue outline timeline inspector laywork offload compare rules fnmap early fnlog palette explore activity evidence reference merge stopped demo backend diff tplha | board-smoke board-a11y board-layout
# board-snapshots board-leak board-draw board-gallery board-hostile, and by feature: board-builders canvas compare deploy edit explore functions
# go health history home import labels map palette panel problems replace rules sandbox shell snaps studio undo versions
# (the board on the fake Home Assistant) | core-compare core-delete core-pause core-recorded core-restart core-sequences core-snapshots core-versions (the board on Home Assistant's core) | with --ha: apitest e2e-isolation e2e-contract e2e-ui e2e-regress
# e2e-tools e2e-sync e2e-sandbox e2e-versions e2e-entities e2e-builder e2e-privacy (e2e-size). Exits 1 if anything failed.
cd "$(dirname "$0")/.."
HA=; KEEP=; SIZE=; REF=; ONLY=
while [ $# -gt 0 ]; do
  case "$1" in
    --ha|--e2e) HA=1 ;;
    --keep) KEEP=1 ;;
    --size) SIZE=1 ;;
    --ref) REF=1 ;;
    --changed)
      case "${2:-}" in ""|--*) BASE=origin/main ;; *) BASE="$2"; shift ;; esac
      FB_SUITES="$(node tests/affected.js --names "$BASE")" || exit 1 ;;
    --only) shift; ONLY="$1" ;;
    *) ONLY="$1" ;;
  esac
  shift
done
# FB_OUT: another results folder (the mutants runner gives each mutant its own)
R="${FB_OUT:-$PWD/tests/.results}"
rm -rf "$R"; mkdir -p "$R"
export FB_RESULTS="$R"
WANT=""
want() {
  if [ -n "$FB_SUITES" ] && [ "$1" != selftest ]; then case " $FB_SUITES " in *" $1 "*) ;; *) return 1 ;; esac; fi
  [ -z "$ONLY" ] || echo "$1" | grep -qE "$ONLY"
}
# run <suite> <command...>: its screen output goes to <suite>.log, its exit code to <suite>.exit
run() {
  name="$1"; shift
  WANT="$WANT $name"
  t0=$(date +%s)
  # (0.36.11) each suite is named as it starts and has a time limit (FB_LIMIT seconds, 30 minutes): the weekly run
  # stood still for over an hour on Dec 9 with nothing to say which suite it was in. One that runs out fails with its
  # log, and the rest still run.
  echo "  $name …"
  if command -v timeout > /dev/null 2>&1; then timeout -k 30 "${FB_LIMIT:-1800}" "$@" > "$R/$name.log" 2>&1; else "$@" > "$R/$name.log" 2>&1; fi
  code=$?
  [ "$code" = 124 ] && echo "$name: stopped after ${FB_LIMIT:-1800} s (FB_LIMIT)" >> "$R/$name.log"
  echo $code > "$R/$name.exit"
  echo $(( $(date +%s) - t0 )) > "$R/$name.secs"
}
nodetest() { run "$1" node --test --test-reporter=junit --test-reporter-destination="$R/$1.xml" --test-reporter=spec --test-reporter-destination=stdout "tests/$1.test.js"; }

want selftest && run selftest node tests/selftest/run.js "$R"
for s in static wiring import problems sandbox builder tpl replace kit ver_diff snapshot_yaml clock link store writer homesnap identity recorder joined boardsync drafts confirm services start offered judge claims frames drag drawer tune steps uses health cause impact bundles labels change router home looked pairs loose tpltrue outline timeline inspector laywork offload compare rules fnmap early fnlog palette explore activity evidence reference merge stopped demo; do want "$s" && nodetest "$s"; done
# The suites on Home Assistant's own core (backend, diff, tplha) need its pytest-homeassistant, in venv314 with the
# Home Assistant the browser suites use (0.20.1: Home Assistant publishes it from 2026.12; before that it doesn't
# exist, so on the oldest supported version, FB_HA=min, they're skipped and say so)
PYT=""
venv314/bin/python -c 'import pytest_homeassistant' 2>/dev/null && PYT=venv314/bin/python
pysuite() {
  name="$1"; shift
  if [ -n "$PYT" ]; then run "$name" "$PYT" -m pytest -p no:cacheprovider -p no:respx "$@" --junitxml="$R/$name.xml"
  elif [ "$FB_HA" = "min" ]; then echo "$name: skipped (no pytest-homeassistant for this Home Assistant)"
  else WANT="$WANT $name"; echo "pytest-homeassistant is missing: sh tests/setup.sh backend" > "$R/$name.log"; fi
}
# (0.38.0rc24) FB_PY_K: only the backend cases whose names match (pytest's -k), as tests/mutants.js asks for the one
# case a mutant names: the whole suite for each of 500 mutants ran past the weekly job's time
want backend && pysuite backend tests/backend -q ${FB_PY_K:+-k "$FB_PY_K"}
# the sandbox against Home Assistant's own core, scenario by scenario (tests/diff; FB_DIFF_RANDOM=<n> FB_DIFF_SEED=<s>
# adds random ones)
want diff && pysuite diff tests/diff -q -c tests/diff/pytest.ini --rootdir tests/diff

# Template Studio held to Home Assistant's core (tests/tpl): the parse fixtures are its parser's, every value shown
# comes back from its renderer and is the template's own
want tplha && pysuite tplha tests/tpl -q -c tests/tpl/pytest.ini --rootdir tests/tpl

# pages <layer> <suite> ...: a layer of browser suites with no Home Assistant to start first, run at once as one Playwright
# run (tests/<layer>.config.js), a test on each processor. One exit code for the whole layer (<layer>.exit): report.js
# judges it with all of its suites at once; their time is the layer's
pages() {
  layer="$1"; shift
  PW=""
  for b in "$@"; do want "$layer-$b" && PW="$PW $layer-$b"; done
  [ -n "$PW" ] || return 0
  if [ "$(echo $PW | wc -w)" = $# ]; then MATCH=""; else MATCH="$(echo $PW | sed "s/$layer-//g; s/ /|/g")"; fi
  t0=$(date +%s)
  echo "  the $layer suites:$PW …"
  FB_SUITE="${MATCH:+($MATCH)}" npx playwright test -c "tests/$layer.config.js" > "$R/$layer.log" 2>&1
  echo $? > "$R/$layer.exit"
  WANT="$WANT$PW"
  echo $(( $(date +%s) - t0 )) > "$R/$layer.secs"
}
# the board on the fake Home Assistant (layer 3)
BOARD="smoke a11y layout snapshots leak draw gallery hostile builders canvas compare deploy early edit explore fnlog functions go health history home import labels map palette panel problems replace rules sandbox shell snaps studio undo versions"
pages board $BOARD
# the board on Home Assistant's own core, a new one for every test (layer 3 too: tests/core/README.md)
CORE="compare delete merge pause recorded restart saved sequences snapshots versions"
pages core $CORE

if [ -n "$HA" ]; then
  export FB_HA_CONFIG="${FB_HA_CONFIG:-$PWD/ha/config}"
  if [ -z "$KEEP" ]; then
    # the same start every time: a new config from tests/e2e/config, a new Home Assistant
    sh tests/start-ha.sh stop > /dev/null
    FB_FRESH=1 sh tests/setup.sh > "$R/setup.log" 2>&1 || { cat "$R/setup.log"; exit 1; }
    sh tests/start-ha.sh || exit 1
  elif ! curl -s -o /dev/null http://127.0.0.1:8123/api/; then sh tests/start-ha.sh || exit 1; fi
  # onboarding, the test users and their logins: setup, not a test (it used to be inside apitest.py)
  if ! node tests/e2e/hasetup.js > "$R/hasetup.log" 2>&1; then cat "$R/hasetup.log"; echo "Home Assistant isn't ready (tests/.results/hasetup.log)"; exit 1; fi
  want apitest && run apitest venv314/bin/python tests/e2e/apitest.py
  SUITES="isolation contract ui regress tools sync sandbox versions entities builder privacy"
  [ -n "$SIZE" ] && SUITES="$SUITES size"
  for s in $SUITES; do
    want "e2e-$s" || continue
    # Playwright Test, one suite at a time; each test starts from a snapshot and is put back after it
    run "e2e-$s" env FB_SUITE="$s" npx playwright test -c tests/playwright.config.js
  done
fi

# the reference home (tests/reference), on a Home Assistant of its own made for it: the whole household is in its config from
# the start (much of it can't be loaded into one that is running)
if [ -n "$REF" ] && want e2e-reference; then
  sh tests/start-ha.sh stop > /dev/null
  FB_FRESH=1 sh tests/setup.sh ref > "$R/setup-ref.log" 2>&1 || { cat "$R/setup-ref.log"; exit 1; }
  sh tests/start-ha.sh ref || exit 1
  if ! node tests/e2e/hasetup.js > "$R/hasetup-ref.log" 2>&1; then cat "$R/hasetup-ref.log"; echo "the reference home isn't ready (tests/.results/hasetup-ref.log)"; exit 1; fi
  run e2e-reference env FB_SUITE=reference FB_REF_CONFIG="$PWD/ha-ref/config" npx playwright test -c tests/playwright.config.js
  sh tests/start-ha.sh stop > /dev/null
fi

node tests/lib/report.js "$R" $WANT
code=$?
if [ "$code" = 0 ]; then echo "all passed"; else echo "failed (logs: tests/.results/<suite>.log)"; fi
exit $code
