#!/usr/bin/env python3
"""Check Hopscotch's ampleforthFragment: on the web: a page of help written as
markup expressions (MarkupViewProbeApp.ns).

Run from tool/:
  python3 markup-view-probe.py WORKDIR

Builds the probe markupview on Eurasia (eurasia_probe.py) and drives it in a
headless Chrome with markup-view-probe.mjs, which checks what the page shows,
that its amplets are run again on every refresh and keep their state, and that
the page stays in place. A picture of it goes to WORKDIR/markup-view.png.
The native build of the page is the probe native-markupview, run by eastasia.
"""
from pathlib import Path
import importlib.util
import subprocess
import sys

TOOL = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("corpus", TOOL / "emmanuel-corpus.py")
corpus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corpus)
sys.path.insert(0, str(TOOL))
import eurasia_probe


def main():
    if len(sys.argv) != 2:
        raise SystemExit("usage: markup-view-probe.py WORKDIR")
    work = Path(sys.argv[1]).resolve()
    work.mkdir(parents=True, exist_ok=True)
    images = eurasia_probe.build("markupview")
    with eurasia_probe.serve(images) as base:
        chrome = subprocess.Popen([corpus.CHROME, "--headless=new", "--disable-gpu", "--no-first-run",
                                   f"--remote-debugging-port={corpus.PORT}", f"--user-data-dir={work / 'chrome-profile'}",
                                   "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            corpus.wait_for_chrome()
            status = subprocess.run([corpus.NODE, str(TOOL / "markup-view-probe.mjs"), str(corpus.PORT),
                                     eurasia_probe.page(base, "markupview"), str(work / "markup-view.png")],
                                    timeout=120).returncode
        finally:
            chrome.terminate()
            chrome.wait()
    sys.exit(status)


if __name__ == "__main__":
    main()
