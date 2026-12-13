#!/usr/bin/env python3
"""Check that the presenters in an Emmanuel document's amplets keep their
state, and that a view never shows another view's presenter.

Run from tool/:
  python3 emmanuel-amplet-state-probe.py WORKDIR

The IDE is built with EmmanuelDeckProbeApp on Eurasia (eurasia_probe.py: the
probe deckprobe, served on a port of its own) and run in a headless Chrome by emmanuel-amplet-state-probe.mjs, once for
each check, on documents of docs/:

- HowIsAProgrammerLikeAPathologist, whose amplet shows a BankAccount
  exemplar: evaluating twice in its withdraw: method keeps the method open
  and shows each result, in one window and in a window split in two. An
  amplet's presenter used to be made on a fresh subject (a fresh exemplar)
  at each refresh, so an evaluation closed the method and showed nothing.
- ReplacingREPLs: an edit to squared: accepted in its amplet is shown, and
  the amplet that uses it (cubed: 3) follows. A kept subject used to hold the
  method as it was, so the amplet went on showing the old source.
- HowIsAProgrammerLikeAPathologist, split in two: typing in one tile keeps
  the amplet in both, while typing and after. Subjects kept by the document,
  not by each view, made two views share one presenter, whose visual moved
  between them.

Exits non-zero if any check fails.
"""
from pathlib import Path
import importlib.util
import re
import subprocess
import sys

TOOL = Path(__file__).resolve().parent
DOCS = TOOL.parent.parent / "docs"
spec = importlib.util.spec_from_file_location("corpus", TOOL / "emmanuel-corpus.py")
corpus = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corpus)
sys.path.insert(0, str(TOOL))
import eurasia_probe

CHECKS = (
    ("HowIsAProgrammerLikeAPathologist", "evaluate", False),
    ("HowIsAProgrammerLikeAPathologist", "evaluate", True),
    ("ReplacingREPLs", "accept", False),
    ("HowIsAProgrammerLikeAPathologist", "tiles", True),
)


def run(work, url, name, check, split):
    """The RESULT lines of one check."""
    chrome = subprocess.Popen([corpus.CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
                               f"--remote-debugging-port={corpus.PORT}", f"--user-data-dir={work / 'chrome-profile'}",
                               "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        corpus.wait_for_chrome()
        args = [corpus.NODE, str(TOOL / "emmanuel-amplet-state-probe.mjs"), str(corpus.PORT),
                url, str(DOCS / (name + ".zip")), name, check] + (["split"] if split else [])
        out = subprocess.run(args, capture_output=True, text=True, timeout=300).stdout
    finally:
        chrome.terminate()
        chrome.wait()
    return out


def main():
    work = Path(sys.argv[1]).resolve()
    work.mkdir(parents=True, exist_ok=True)
    images = eurasia_probe.build("deckprobe")
    failed = False
    with eurasia_probe.serve(images) as base:
        url = eurasia_probe.page(base, "deckprobe")
        for name, check, split in CHECKS:
            out = run(work, url, name, check, split)
            results = re.findall(r"^RESULT (PASS|FAIL) (.*)$", out, re.M)
            if not results:
                print(f"FAIL {name} {check}{' split' if split else ''}: no results\n{out}")
                failed = True
            for verdict, detail in results:
                print(f"{verdict} {name} {check}{' split' if split else ''}: {detail}")
                failed = failed or verdict == "FAIL"
            if "ERRORS" in out:
                print(out[out.index("ERRORS"):].rstrip())
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
