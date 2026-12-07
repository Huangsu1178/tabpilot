#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="$(node -p "JSON.parse(require('fs').readFileSync('manifest.json','utf8')).version")"
OUT_DIR="$ROOT_DIR/dist"
OUT_ZIP="$OUT_DIR/tabpilot-v${VERSION}.zip"

mkdir -p "$OUT_DIR"
rm -f "$OUT_ZIP"

zip -r "$OUT_ZIP" \
  manifest.json \
  background.js \
  popup.html \
  popup.css \
  popup.js \
  options.html \
  options.css \
  options.js \
  lib/ \
  icons/ \
  -x "*.DS_Store"

echo "Built Chrome Web Store package: $OUT_ZIP"
ls -lh "$OUT_ZIP"
