#!/usr/bin/env python3
"""Convert the Ampleforth document corpus to Emmanuel and report.

Run from tool/:
  python3 emmanuel-corpus.py WORKDIR [DOCS]

DOCS defaults to ~/newspeak/dev/web/ampleforth-html-docs (the HTML
documents; the Emmanuel ones are in ~/newspeak/dev/web/docs). Every document there (each *.zip
at any depth, and the documents nested in its documents/ and contents/
folders) is converted in a
headless Chrome by EmmanuelCorpusApp (see EmmanuelCorpusApp.ns), built on
Eurasia (eurasia_probe.py: the probe corpus, served on a port of its own).
WORKDIR gets the converted sources (sources/NAME.ems),
the raw results (results.json), and the report (report.md): which
constructs the library could not convert, how often and in how many
documents, which documents did not interpret cleanly, and the time of each
stage. The documents are only read.
"""
from pathlib import Path
import collections
import io
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile

TOOL = Path(__file__).resolve().parent
NEWSPEAK = TOOL.parent
sys.path.insert(0, str(TOOL))
import eurasia_probe
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
NODE = os.environ.get("NODE", "node")
PORT = 9333


def documents_in(name, data, out, slide=False):
    """The documents of a zip: its top-level HTML file, and those of the
    zips in its documents/ and contents/ folders (a presentation's slides
    are documents in contents/, and are converted as slides)."""
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return
    for entry in archive.namelist():
        parts = entry.split("/")
        if len(parts) == 2 and parts[1].endswith(".html"):
            out.append({"name": name, "html": archive.read(entry).decode("utf-8", "replace"), "slide": slide})
        elif len(parts) == 3 and parts[1] in ("documents", "contents") and parts[2].endswith(".zip"):
            documents_in(name + "/" + parts[2][:-4], archive.read(entry), out, parts[1] == "contents")


def wait_for_chrome():
    import urllib.request
    for _ in range(300):
        try:
            urllib.request.urlopen(f"http://localhost:{PORT}/json/version", timeout=1)
            return
        except OSError:
            time.sleep(0.2)
    raise SystemExit("Chrome did not start")


def report(results, work):
    kinds = collections.Counter()
    kind_docs = collections.Counter()
    examples = {}
    unclean, failures, disagree = [], [], []
    stages = collections.defaultdict(list)
    for r in results:
        name, res = r["name"], r["result"]
        if "failure" in res:
            failures.append((name, res["failure"]))
            continue
        seen = set()
        for kind, detail in res["losses"]:
            kinds[kind] += 1
            seen.add(kind)
            examples.setdefault(kind, detail)
        for kind in seen:
            kind_docs[kind] += 1
        if res.get("tokensAgree") is False:
            disagree.append(name)
        if not res["done"] or res["errors"] != 0:
            unclean.append((name, res["done"], res["errors"]))
        for stage in ("parse", "convert", "interpret"):
            stages[stage].append((res[stage], len(res["source"]), name))
        path = work / "sources" / (name.replace("/", "__") + ".ems")
        path.write_text(res["source"])
    lines = ["# Emmanuel corpus conversion", "",
             f"{len(results)} documents; {len(results) - len(failures)} converted; "
             f"{len(results) - len(failures) - len(unclean)} interpret without errors; "
             f"{len(failures)} failed.", "",
             "## What the library could not convert", "",
             "| kind | occurrences | documents | example |", "|---|---|---|---|"]
    for kind, count in kinds.most_common():
        example = str(examples[kind]).replace("|", "\\|").replace("\n", " ")[:90]
        lines.append(f"| {kind} | {count} | {kind_docs[kind]} | `{example}` |")
    lines += ["", "## Time per stage (ms)", "", "| stage | total | median | max (document, source size) |",
              "|---|---|---|---|"]
    for stage, values in stages.items():
        ms = sorted(v[0] for v in values)
        worst = max(values)
        lines.append(f"| {stage} | {sum(ms):.0f} | {ms[len(ms) // 2]:.1f} | {worst[0]:.0f} ({worst[2]}, {worst[1]} chars) |")
    lines += ["", f"The direct tokenizer disagrees with the reference on {len(disagree)} documents."]
    lines += [f"- {n}" for n in disagree]
    if unclean:
        lines += ["", "## Documents that did not interpret cleanly", ""]
        lines += [f"- {n}: " + ("did not interpret" if not d else f"{e} errors") for n, d, e in unclean]
    if failures:
        lines += ["", "## Failures", ""]
        lines += [f"- {n}: {f[:300]}" for n, f in failures]
    (work / "report.md").write_text("\n".join(lines) + "\n")
    print("\n".join(lines[:4]))


def run(work, docs_dir):
    """Convert every document under docs_dir in headless Chrome; answers the
    results, and writes the report and sources into work."""
    work = Path(work).resolve()
    (work / "sources").mkdir(parents=True, exist_ok=True)
    docs = []
    for z in sorted(docs_dir.glob("**/*.zip")):
        documents_in(str(z.relative_to(docs_dir).with_suffix("")), z.read_bytes(), docs)
    (work / "documents.json").write_text(json.dumps(docs))
    print(f"{len(docs)} documents")
    images = eurasia_probe.build("corpus")
    with eurasia_probe.serve(images) as base:
        convert(work, eurasia_probe.page(base, "corpus"))
    results = json.loads((work / "results.json").read_text())["results"]
    report(results, work)
    return results


def convert(work, url):
    profile = work / "chrome-profile"
    chrome = subprocess.Popen([CHROME, "--headless=new", "--disable-gpu", "--no-sandbox", "--no-first-run",
                               f"--remote-debugging-port={PORT}", f"--user-data-dir={profile}", "about:blank"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        wait_for_chrome()
        subprocess.run([NODE, str(TOOL / "emmanuel-corpus.mjs"), str(PORT),
                        url, str(work / "documents.json"), str(work / "results.json")], check=True)
    finally:
        chrome.terminate()
        chrome.wait()


def main():
    run(sys.argv[1], Path(sys.argv[2] if len(sys.argv) > 2 else Path.home() / "newspeak/dev/web/ampleforth-html-docs"))


if __name__ == "__main__":
    main()
