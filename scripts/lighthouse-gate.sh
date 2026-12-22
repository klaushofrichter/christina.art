#!/usr/bin/env bash
# Run Lighthouse (the engine behind Google's PageSpeed Insights) against a URL,
# in its default mobile mode, and fail if any category drops below its floor.
#
#   scripts/lighthouse-gate.sh http://localhost:8080/      # the image a PR ships
#   scripts/lighthouse-gate.sh https://christinaschwarz.art/  # the live site
#
# Needs a Chrome: CHROME_PATH, or google-chrome on PATH (GitHub's runners have
# one). Leaves the median run's full report in lighthouse-report.report.html,
# with the JSON beside it.
#
# Floors (set in scripts/lighthouse-summary.js), measured 2026-11-08 on this
# site (98/100/100/100 locally, 100 live):
# performance has room for slower shared runners; the others must be perfect,
# because a drop there is always a real defect (a contrast slip, a missing
# robots.txt, a console error), never noise.
#
# Lighthouse runs three times. Performance is judged on the
# MEDIAN run, as Lighthouse's own docs advise for its run-to-run variance: on
# 2026-11-08 one live run on a busy GitHub runner measured 830 ms of blocking
# time (score 81) while three runs from elsewhere measured 0-60 ms (100).
# Every other category must hold in EVERY run. The reports kept are the
# median run's.
set -euo pipefail

URL="${1:?usage: lighthouse-gate.sh URL}"
OUT=lighthouse-report
RUNS=3

CHROME_PATH="${CHROME_PATH:-$(command -v google-chrome || command -v chromium || true)}"
[ -n "$CHROME_PATH" ] || { echo "::error::no Chrome found for Lighthouse"; exit 1; }
export CHROME_PATH

for n in $(seq 1 "$RUNS"); do
  npx --yes lighthouse@12 "$URL" \
    --quiet \
    --chrome-flags="--headless=new --no-sandbox" \
    --only-categories=performance,accessibility,best-practices,seo \
    --output=json --output=html --output-path="./$OUT-run$n"
done

# The verdict: scores against the floors and what lost points. Its exit code
# is this script's. It keeps the median run's report and drops the others.
node "$(dirname "$0")/lighthouse-summary.js" "./$OUT" "$RUNS"
