"""Build and serve headless-browser probe applications on Eurasia.

The probes in tool/ (emmanuel-*-probe.py, emmanuel-corpus.py,
emmanuel-slide-survey.py, code-editor-web-probe.sh) drive an application in
a headless Chrome. psoup built them into out/*.vfuel and the :8080 server
served them through primordialsoup.html, until psoup was retired
(PSOUP_RETIREMENT_PLAN_2026-12-11.md, step 6). Now:

  image = build("deckprobe")[ "deckprobe" ]      # eurasia/scripts/build.sh deckprobe
  with serve({"deckprobe": image}) as base:       # a server of its own, not :8080
      url = page(base, "deckprobe")               # the IDE page, running that image

The probes are named in newspeak/EurasiaBuildList.ns (probesFor:) and built
only when named. build() can take another source tree (newspeak=DIR, e.g. a
copy with a variant of a module), as emmanuel-liveness-probe.py's variants
need. The page is eurasia's web/ide.html with ?snapshot=, so the probe has
the IDE page's libraries (JSZip, CodeMirror...) and globals; the drivers talk
to it over the DevTools protocol and through the window hooks the probe
applications set.

Run from anywhere; needs the eurasia checkout beside newspeak ($EURASIA) with
what its scripts/build.sh needs.
"""
from contextlib import contextmanager
from pathlib import Path
import os
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

TOOL = Path(__file__).resolve().parent
NEWSPEAK = TOOL.parent
EURASIA = Path(os.environ.get("EURASIA", NEWSPEAK.parent / "eurasia")).resolve()
WEB = EURASIA / "web"
WASM = EURASIA / "target" / "wasm32-unknown-unknown" / "release" / "eurasia_web.wasm"
PAGE_FILES = ["ide.html", "eurasia.mjs", "images.mjs", "replay.mjs", "replay-worker.mjs",
              "timeline.mjs", "custom-post.js"]


def build(*names, newspeak=None):
    """Build the named probes with eurasia's scripts/build.sh from the newspeak
    tree (this one, or newspeak=DIR); answers {name: base image path}."""
    env = dict(os.environ, EURASIA_NO_OUT="1", NEWSPEAK=str(Path(newspeak or NEWSPEAK).resolve()))
    result = subprocess.run(["sh", str(EURASIA / "scripts" / "build.sh"), *names],
                            env=env, capture_output=True, text=True)
    images = {n: EURASIA / "target" / "build" / n / "base.eus" for n in names}
    missing = [n for n, p in images.items() if not p.exists()]
    if result.returncode != 0 or missing:
        print(result.stdout[-3000:] + result.stderr[-3000:])
        raise SystemExit(f"building {', '.join(missing or names)} on Eurasia failed")
    return images


def variant_tree(directory, replacements):
    """A copy of the newspeak tree in directory (new or empty), made of
    symbolic links to this one's files, except that each file named in
    replacements ({name: path}, e.g. {"Ampleforth.ns": variant}) is that
    path's copy instead: a tree to build a probe from with build(...,
    newspeak=directory)."""
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    for entry in NEWSPEAK.iterdir():
        if entry.name in replacements or (directory / entry.name).exists():
            continue
        (directory / entry.name).symlink_to(entry)
    for name, path in replacements.items():
        shutil.copy(path, directory / name)
    return directory


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextmanager
def serve(images, documents=None):
    """Stage the IDE page, the VM, the libraries, the icons and the given
    images ({name: path}, served as probes/NAME.eus) in a temporary directory,
    and serve it on localhost with eurasia's scripts/serve-web.py; yields the
    base URL. The document zips in the directory documents, if given, are
    served beside the page, where the IDE looks for the server's documents. The server is stopped and the directory removed afterwards."""
    root = Path(tempfile.mkdtemp(prefix="eurasia-probe-"))
    try:
        for f in PAGE_FILES:
            shutil.copy(WEB / f, root / f)
        shutil.copy(WASM, root / "eurasia_web.wasm")
        shutil.copytree(WEB / "libs", root, dirs_exist_ok=True, ignore=shutil.ignore_patterns("README.md"))
        # The boot of a deployed document page, which Deploy for Web bundles from
        # beside the IDE's page (Host ideFileBytes:); eurasia's scripts copy it
        # from the newspeak checkout too.
        shutil.copy(NEWSPEAK / "deploy-boot.js", root / "deploy-boot.js")
        for png in NEWSPEAK.glob("*.png"):
            shutil.copy(png, root / png.name)
        (root / "probes").mkdir()
        for name, path in images.items():
            shutil.copy(path, root / "probes" / f"{name}.eus")
        if documents:
            shutil.copytree(documents, root, dirs_exist_ok=True)
        port = free_port()
        server = subprocess.Popen(["python3", str(EURASIA / "scripts" / "serve-web.py"), str(port), str(root)],
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            base = f"http://127.0.0.1:{port}"
            for _ in range(100):
                try:
                    urllib.request.urlopen(base + "/ide.html", timeout=1)
                    break
                except OSError:
                    time.sleep(0.1)
            else:
                raise SystemExit("the probe server did not start")
            yield base
        finally:
            server.terminate()
            server.wait()
    finally:
        shutil.rmtree(root, ignore_errors=True)


def page(base, name):
    """The URL of the page that runs probe name's image."""
    return f"{base}/ide.html?snapshot=probes/{name}.eus"


def main(argv):
    """python3 eurasia_probe.py run NAME COMMAND...: build probe NAME, serve
    it, run COMMAND with the probe page's URL as its last argument, and exit
    with COMMAND's status (code-editor-web-probe.sh uses it)."""
    if len(argv) < 3 or argv[0] != "run":
        raise SystemExit("usage: eurasia_probe.py run NAME COMMAND...")
    name, command = argv[1], argv[2:]
    images = build(name)
    with serve(images) as base:
        return subprocess.run([*command, page(base, name)]).returncode


if __name__ == "__main__":
    import sys
    sys.exit(main(sys.argv[1:]))
