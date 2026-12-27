#!/usr/bin/env python3
"""One running image on several hosts: PortableHostProbeApp (newspeak), carried
from host to host as it saves itself.

  python3 tool/portable-images/host.py IMAGE [ROUTE ...]

IMAGE is the probe's base image (eurasia/scripts/build.sh portablehost, or a
scratch build of it). A ROUTE is a string of w (Eurasia in headless Chrome)
and n (Eastasia), one letter a hop: wnnww and nwn by default. Each hop is a
new page or a new process, started from the image the one before it saved.
Each route has its own temporary directory, browser profile and origin, so a
host visited twice finds what it kept. The status is 0 when every hop of
every route finished and nothing failed.
"""

import http.server
import json
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

NEWSPEAK = pathlib.Path(__file__).resolve().parent.parent.parent
EURASIA = pathlib.Path(os.environ.get("EURASIA", NEWSPEAK.parent / "eurasia")).resolve()
EASTASIA = pathlib.Path(os.environ.get("EASTASIA", NEWSPEAK.parent / "eastasia")).resolve()
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
WASM = EURASIA / "target/wasm32-unknown-unknown/release/eurasia_web.wasm"
TIMEOUT = 40  # seconds a hop may take
PAGE = b"""<!DOCTYPE html><meta charset="utf-8">
<script src="vendor/buffer-6.0.3.bundle.min.js"></script><script>window.Buffer = window.buffer.Buffer;</script>
<script src="jszip.min.js"></script>
<script src="vendor/isomorphic-git-1.38.4.umd.min.js"></script>
<script src="vendor/lightning-fs-4.6.2.min.js"></script>
<script type="module">
import {run} from './eurasia.mjs';
const get = async (path) => new Uint8Array(await (await fetch(path)).arrayBuffer());
let sent = Promise.resolve();
const say = (path, body) => { sent = sent.then(() => fetch(path, {method: 'POST', body})); };
window.addEventListener('unhandledrejection', (e) => say('log', 'FAILED: ' + e.reason));
run(await get('eurasia_web.wasm'), await get('image'), {
  jit: 1,
  print: (line) => say('log', line),
  onSaveImage: (name, bytes) => say('saved', bytes),
}).catch((e) => say('log', 'FAILED: ' + e));
</script>"""
KINDS = {".mjs": "text/javascript", ".js": "text/javascript", ".wasm": "application/wasm"}


class Site(http.server.BaseHTTPRequestHandler):
    """The page, what it loads (the server's image), and what it sends back."""

    def do_GET(self):
        name = urllib.parse.urlparse(self.path).path.lstrip("/")
        body = None
        if name == "":
            body = PAGE
        elif name == "image":
            body = self.server.image.read_bytes()
        elif name == "eurasia_web.wasm":
            body = WASM.read_bytes()
        elif ".." not in name:
            for root in (EURASIA / "web", EURASIA / "web/libs"):
                if (root / name).is_file():
                    body = (root / name).read_bytes()
                    break
        self.send_response(404 if body is None else 200)
        self.send_header("Content-Type", KINDS.get(pathlib.Path(name).suffix, "text/html"))
        self.end_headers()
        self.wfile.write(body or b"")

    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        if self.path == "/saved":
            self.server.saved.write_bytes(body)
        else:
            self.server.lines.append(body.decode())
        self.send_response(200)
        self.end_headers()

    def log_message(self, *args):
        pass


def forget_secret():
    """Remove the probe's own secret (and nothing else) from the Keychain, which every route shares."""
    subprocess.run(["security", "delete-generic-password", "-s", "Newspeak", "-a", "ns_probe_portable_key"],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def finished(lines, hop):
    return f"hop {hop} done" in lines


def native_hop(directory, image, saved, hop):
    """A new process of Eastasia in directory/native, stopped when the hop is over."""
    log = directory / f"native{hop}.log"
    home = directory / "native"
    home.mkdir(exist_ok=True)
    kept = home / "portable-host.eus"
    with open(log, "w") as out:
        process = subprocess.Popen([EASTASIA / "target/release/eastasia", "--app", image], cwd=home,
                                   stdout=out, stderr=out, env=dict(os.environ, NEWSPEAK_IMAGES=str(NEWSPEAK)))
    try:
        end = time.time() + TIMEOUT
        while time.time() < end and process.poll() is None and not finished(log.read_text().splitlines(), hop):
            time.sleep(0.1)
    finally:
        process.kill()
        process.wait()
    if kept.exists():
        shutil.move(kept, saved)
    return log.read_text().splitlines()


def web_hop(server, chrome_port, image, saved, hop):
    """A new page of the route's origin, in the route's browser."""
    server.image, server.saved, server.lines = image, saved, []
    devtools = f"http://127.0.0.1:{chrome_port}/json"
    page = urllib.request.Request(f"{devtools}/new?http://localhost:{server.server_port}/", method="PUT")
    target = json.load(urllib.request.urlopen(page))["id"]
    end = time.time() + TIMEOUT
    while time.time() < end and not (finished(server.lines, hop) and saved.exists()):
        time.sleep(0.1)
    urllib.request.urlopen(f"{devtools}/close/{target}").read()
    return list(server.lines)


def travel(route, first):
    directory = pathlib.Path(tempfile.mkdtemp(prefix=f"portable-{route}-"))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Site)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    chrome = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--no-first-run", "--mute-audio",
                               "--remote-debugging-port=0", f"--user-data-dir={directory / 'profile'}",
                               "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    good = True
    forget_secret()
    try:
        port_file = directory / "profile/DevToolsActivePort"
        while not (port_file.exists() and port_file.read_text().strip()):
            if chrome.poll() is not None:
                raise SystemExit("Chrome did not start")
            time.sleep(0.1)
        port = int(port_file.read_text().split()[0])
        image = first
        for hop, host in enumerate(route):
            saved = directory / f"hop{hop}.eus"
            lines = (native_hop(directory, image, saved, hop) if host == "n"
                     else web_hop(server, port, image, saved, hop))
            print("\n".join(f"{route}: {line}" for line in lines), flush=True)
            if not finished(lines, hop) or not saved.exists():
                print(f"{route}: FAILED: hop {hop} did not finish")
                good = False
                break
            good = good and not any(line.startswith("FAILED") for line in lines)
            image = saved
    finally:
        chrome.terminate()
        chrome.wait()
        server.shutdown()
        forget_secret()
        if good:
            shutil.rmtree(directory, ignore_errors=True)
        else:
            print(f"{route}: kept {directory}")
    return good


if __name__ == "__main__":
    start = pathlib.Path(sys.argv[1]).resolve()
    results = [travel(route, start) for route in (sys.argv[2:] or ["wnnww", "nwn"])]
    print("ok: every route" if all(results) else "FAILED")
    sys.exit(0 if all(results) else 1)
