#!/bin/sh
# Issue 73: a DeferredContentComposer's content keeps its state (an expanded toggle) across an update.
# Builds DeferredUpdateProbeApp on Eurasia (tool/eurasia_probe.py: the probe deferredupdateprobe, served on a
# port of its own) and drives it with deferred-update-probe.mjs in a headless Chrome it starts.
set -eu
cd "$(dirname "$0")/.."
NODE=${NODE:-node}
CHROME=${CHROME:-"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"}
B=$(mktemp -d)
"$CHROME" --headless=new --disable-gpu --no-sandbox --no-first-run --remote-debugging-port=9222 \
  --user-data-dir="$B/profile" about:blank > "$B/chrome.log" 2>&1 &
CHROME_PID=$!
trap 'kill $CHROME_PID 2>/dev/null; wait $CHROME_PID 2>/dev/null; rm -rf "${B:?}" || true' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -s http://localhost:9222/json/version > /dev/null && break; sleep 1; done
python3 tool/eurasia_probe.py run deferredupdateprobe "$NODE" tool/deferred-update-probe.mjs | tee "$B/probe.txt"
! grep -q FAILED "$B/probe.txt" && tail -1 "$B/probe.txt" | grep -qx done
