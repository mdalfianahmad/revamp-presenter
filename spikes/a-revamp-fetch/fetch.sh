#!/bin/sh
# THROWAWAY spike (US-005 spike a). Fetches a revamp.sg page as JSON and as HTML from outside any
# webview and prints status, content type and size. Bodies go to the directory given as $1
# (default: a new temporary directory). Never writes into tests/fixtures by itself.
set -eu
out="${1:-$(mktemp -d)}"
mkdir -p "$out"
url="https://www.revamp.sg/doa-before-studying"
for q in "?format=json" ""; do
  name=$([ -n "$q" ] && echo format-json.json || echo page.html)
  curl -s -o "$out/$name" -w "$url$q -> %{http_code} %{content_type} %{size_download} bytes\n" \
    --max-time 30 -A "RevampPresenter-spike/0.1" "$url$q"
done
echo "bodies in $out"
