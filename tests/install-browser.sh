#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${PLAYWRIGHT_BROWSERS_PATH:?Set an absolute browser cache path}"
plan=$(node_modules/.bin/playwright install chromium --only-shell --dry-run)
target="$PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-1260"
url=https://cdn.playwright.dev/builds/cft/161.0.8219.4/linux64/chrome-headless-shell-linux64.zip
grep -Fq "$target" <<<"$plan"
grep -Fq "$url" <<<"$plan"
binary=chrome-headless-shell-linux64/chrome-headless-shell
if [[ -x "$target/$binary" ]]; then exit 0; fi
mkdir -p "$PLAYWRIGHT_BROWSERS_PATH"
temp=$(mktemp -d "$PLAYWRIGHT_BROWSERS_PATH/.install.XXXXXXXX")
trap 'rm -rf -- "$temp"' EXIT
archive=${1:-$temp/browser.zip}
if [[ $# == 0 ]]; then curl -qfsSL "$url" -o "$archive"; fi
echo "5a72bbd73f9031eaca95a604d8e0c2a88286bf35109f2036928ca28c0152a430  $archive" | sha256sum -c -
python3 -m zipfile -e "$archive" "$temp/unpacked"
chmod +x "$temp/unpacked/$binary"
mv -Tn "$temp/unpacked" "$target"
test -x "$target/$binary"
