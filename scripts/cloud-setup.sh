#!/bin/bash
# Cloud environment setup script for Claude Code on the web.
# Paste this into the environment's "Setup script" box (docs/SETUP.md step 3).
# Runs once as root on Ubuntu 24.04, then the result is cached. Must finish in about 5 minutes.
set -u
export DEBIAN_FRONTEND=noninteractive
# Libraries the Tauri 2 Linux build needs, so `cargo check` can compile the app crate.
apt-get update -y > /tmp/setup-apt.log 2>&1
apt-get install -y --no-install-recommends \
    libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev \
    libssl-dev libxdo-dev build-essential curl wget file pkg-config >> /tmp/setup-apt.log 2>&1
# Headless browsers for the contract tests (WebKit stands in for macOS, Chromium for Windows).
# Runs after apt, because it also uses apt and two apt runs cannot share the lock.
npx --yes playwright@latest install --with-deps chromium webkit > /tmp/setup-playwright.log 2>&1
echo "setup finished; logs in /tmp/setup-apt.log and /tmp/setup-playwright.log"
exit 0
