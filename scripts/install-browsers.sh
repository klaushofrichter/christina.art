#!/usr/bin/env bash
# Install Playwright's browsers on a GitHub runner:
#
#   scripts/install-browsers.sh chromium webkit firefox
#
# `--with-deps` runs `apt-get update`, which also reads the Google Chrome
# source the runner image ships. One bad index there fails the whole job (it
# did, 2026-09-09, in art), so drop the source we don't use. The Chrome binary
# itself stays; Lighthouse uses it.
#
# Not cached: restoring the browsers saved about 10 s, and saving them after
# each dependency bump cost most of it again (measured 2026-12-22).
set -euo pipefail
sudo rm -f /etc/apt/sources.list.d/google-chrome.list \
           /etc/apt/sources.list.d/google-chrome.sources
npx playwright install --with-deps "$@"
