#!/bin/sh
# Step 4 of native text editing (NATIVE_TEXT_EDITING_DESIGN_2026-12-03.md): the Newspeak code
# editor (HopscotchForHTML5's CodeEditorFragment, over TextEditing and TextLayout) in a browser.
# Builds CodeEditorWebProbeApp on Eurasia (tool/eurasia_probe.py: the probe codeeditorprobe,
# from this tree, served on a port of its own; psoup built it until it was retired), drives it
# with code-editor-web-probe.mjs in a headless Chrome it starts, and writes code-editor-web.png
# (a screenshot) here.
set -eu
cd "$(dirname "$0")/.."
NODE=${NODE:-node}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
B=$(mktemp -d)
"$CHROME" --headless=new --disable-gpu --no-sandbox --no-first-run --remote-debugging-port=9222 \
  --user-data-dir="$B/profile" about:blank > "$B/chrome.log" 2>&1 &
CHROME_PID=$!
# Stop Chrome and wait for it before removing its profile; the cleanup never decides the status.
trap 'kill $CHROME_PID 2>/dev/null; wait $CHROME_PID 2>/dev/null; rm -rf "${B:?}" || true' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s http://localhost:9222/json/version > /dev/null && break; sleep 1; done
python3 tool/eurasia_probe.py run codeeditorprobe env SHOT="${SHOT:-tool/code-editor-web.png}" "$NODE" tool/code-editor-web-probe.mjs | tee "$B/probe.txt"
tail -1 "$B/probe.txt" | grep -qx done
