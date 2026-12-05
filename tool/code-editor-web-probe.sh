#!/bin/sh
# Step 4 of native text editing (NATIVE_TEXT_EDITING_DESIGN_2026-12-03.md): the Newspeak code
# editor (HopscotchForHTML5's CodeEditorFragment, over TextEditing and TextLayout) in a browser.
# Stages the sources as tool/build.sh stages out/ (into a temporary directory, not out/), compiles
# CodeEditorWebProbeApp on PrimordialSoup/WebRuntime into a uniquely named snapshot, serves it from
# out/ (the :8080 server must be running), drives it with code-editor-web-probe.mjs in a headless
# Chrome it starts, and removes the snapshot. Writes code-editor-web.png (a screenshot) here.
set -eu
cd "$(dirname "$0")/.."
NEWSPEAK=$(pwd)
PRIMORDIALSOUP=$(cd "${PRIMORDIALSOUP:-$NEWSPEAK/../primordialsoup}" && pwd)
NODE=${NODE:-$HOME/software/emsdk-main/node/22.16.0_64bit/bin/node}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
B=$(mktemp -d)
NAME=CodeEditorWebProbe-$$
cp "$PRIMORDIALSOUP"/newspeak/*.ns "$B"/
cp ./*.ns ./*.png "$B"/
for dir in "$PRIMORDIALSOUP"/newspeak/platform/* ./platform/*; do
  [ -d "$dir" ] || continue
  mkdir -p "$B/platform/$(basename "$dir")"
  cp "$dir"/*.ns "$B/platform/$(basename "$dir")/"
done
(cd "$B" && "$PRIMORDIALSOUP/out/ReleaseX64/primordialsoup" "$PRIMORDIALSOUP/out/snapshots/WebCompiler.vfuel" \
  ./*.ns $(ls ./platform/*/*.ns) ./*.png PrimordialSoup/WebRuntime CodeEditorWebProbeApp "$NAME.vfuel" > build.log 2>&1) \
  || { grep -v '^\./' "$B/build.log" | head -20; exit 1; }
mv "$B/$NAME.vfuel" out/
"$CHROME" --headless=new --disable-gpu --no-sandbox --no-first-run --remote-debugging-port=9222 \
  --user-data-dir="$B/profile" about:blank > "$B/chrome.log" 2>&1 &
CHROME_PID=$!
trap 'kill $CHROME_PID 2>/dev/null; rm -f "out/$NAME.vfuel"; rm -rf "$B"' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s http://localhost:9222/json/version > /dev/null && break; sleep 1; done
SHOT=${SHOT:-tool/code-editor-web.png} "$NODE" tool/code-editor-web-probe.mjs "http://localhost:8080/primordialsoup.html?snapshot=$NAME.vfuel" | tee "$B/probe.txt"
tail -1 "$B/probe.txt" | grep -qx done
