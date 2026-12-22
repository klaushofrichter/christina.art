#!/usr/bin/env bash
# The version the next release of a day gets: YYYY.MM.DD.N.
#
#   printf '%s\n' v2026.12.22.1 v2026.12.22.2 | scripts/next-version.sh 2026.12.22
#   2026.12.22.3
#
# stdin lists the versions already taken (with or without the leading v): every
# release, and whatever /health reports live. The live one matters after a
# deploy that rolled out and then failed its smoke test: it cut no release, so
# counting releases alone would hand out its number again, and the next smoke
# test would take the old build for the new one.
set -euo pipefail
DATE="${1:?usage: next-version.sh YYYY.MM.DD < versions}"
last=$(sed -n "s/^v\{0,1\}${DATE//./\\.}\.\([0-9][0-9]*\)\$/\1/p" | sort -n | tail -n 1)
echo "${DATE}.$((${last:-0} + 1))"
