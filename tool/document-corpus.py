#!/usr/bin/env python3
"""Record how every document in dev/web/docs loads, resolves names, looks and
saves (DOCUMENT_NAMESPACES_PLAN_2026-12-25.md, section 7, step 0), and compare
two such records.

  python3 document-corpus.py record DIR [--docs DOCS] [--only NAME,...] [--workers N]
  python3 document-corpus.py compare DIR1 DIR2

record loads each .zip under DOCS (default ../../docs, copied first to
DIR/docs, so that the record says what it is a record of) by itself in a fresh
IDE (EmmanuelDeckProbeApp, the probe deckprobe, built from this tree), in
headless Chrome, and writes DIR/results/PATH.json:

  load      loaded, or why it did not
  root      the names the load added to Root, and removed from it, and the
            IDE's own classes whose source it changed
  names     for the document and each document nested in it, what each name in
            its source and classes resolves to: the kind, a digest of its
            source, and whether that is the IDE's own
  shown     the text its viewer shows, the slides' of a presentation included,
            and the errors reported on the console
  saved     the files a save writes, nested zips opened, with their digests,
            and how they differ from those it was loaded from

and DIR/screens/PATH.jpg, DIR/saved/PATH.zip. Only the server of the probe
can be reached from the page. The documents are only read. Run again on the same DIR,
it records only the documents that have no result there. A whole pass takes
tens of minutes: each document has an IDE to itself, which takes 10 s to boot.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile

TOOL = Path(__file__).resolve().parent
sys.path.insert(0, str(TOOL))
import eurasia_probe

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
NODE = os.environ.get("NODE", "node")
PROCESSES = []  # The Chromes and drivers started, to stop if this is stopped.
WORD = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def sha(data):
    return hashlib.sha256(data if isinstance(data, bytes) else data.encode()).hexdigest()[:16]


def nested(data, path=""):
    """The documents in a zip: (path, {file: bytes}) for it and for each zip in
    it, outermost first; a file is named without the document's own folder."""
    archive = zipfile.ZipFile(io.BytesIO(data))
    files, inner = {}, []
    for entry in archive.namelist():
        if entry.endswith("/") or "__MACOSX" in entry or entry.endswith(".DS_Store"):
            continue
        name = entry.split("/", 1)[-1]
        content = archive.read(entry)
        if name.endswith(".zip") and name.split("/")[0] in ("documents", "contents"):
            inner.append((name, content))
        else:
            files[name] = content
    yield path, files
    for name, content in inner:
        try:
            yield from nested(content, path + "!" + name[:-4])
        except zipfile.BadZipFile:
            yield path + "!" + name[:-4], {"BAD ZIP": content}


def tree(data):
    return {(p + "!" if p else "") + f: sha(c) for p, files in nested(data) for f, c in files.items()}


def carried_names(documents):
    out = set()
    for path, files in documents:
        if path:
            out.add(path.rsplit("/", 1)[-1])
        for f in files:
            if f.startswith("classes/"):
                out.add(f.split("/")[-1].split(".")[0])
    return out


def job(path, docs, known):
    """What the page is asked about the document of a zip."""
    data = path.read_bytes()
    try:
        documents = list(nested(data))
    except zipfile.BadZipFile:
        return None
    top = zipfile.ZipFile(io.BytesIO(data)).namelist()
    folder = next((n.split("/")[0] for n in top if re.match(r"^([^/]+)/\1\.(ems|html)$", n)), path.stem)
    words = {}
    for p, files in documents:
        text = "\n".join(c.decode("utf-8", "replace") for f, c in files.items()
                         if f.endswith((".ems", ".ns", ".class")))
        words[p] = sorted(set(WORD.findall(text)))
    return {"path": str(path.relative_to(docs).with_suffix("")), "zip": str(path), "name": folder,
            "words": words, "carried": sorted(carried_names(documents)), "known": known}


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def worker(number, work, url, jobs, lock, total):
    """One Chrome and one driver, taking jobs until there are none."""
    port = free_port()
    profile = work / f"profile-{number}"
    chrome = subprocess.Popen(
        [CHROME, "--headless=new", "--disable-gpu", "--no-first-run", "--mute-audio", "--window-size=1400,1000",
         "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", "--disable-background-timer-throttling",
         "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
         f"--remote-debugging-port={port}", f"--user-data-dir={profile}", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    PROCESSES.append(chrome)
    driver = None
    try:
        for _ in range(300):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1)
                break
            except OSError:
                time.sleep(0.1)
        driver = subprocess.Popen([NODE, str(TOOL / "document-corpus.mjs"), str(port), url, str(work)],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        PROCESSES.append(driver)
        while True:
            with lock:
                if not jobs:
                    break
                j = jobs.pop(0)
            driver.stdin.write(json.dumps(j) + "\n")
            driver.stdin.flush()
            line = driver.stdout.readline()
            if not line:
                raise RuntimeError(f"the driver died on {j['path']}")
            if j["path"] == "IDE":
                continue
            finish(work, j)
            with lock:
                total[0] += 1
                if total[0] % 25 == 0:
                    print(f"{total[0]} done", flush=True)
    finally:
        for p in (driver, chrome):
            if p:
                p.terminate()
                p.wait()
        shutil.rmtree(profile, ignore_errors=True)


def finish(work, j):
    """Add what a save wrote, from the zip the driver left, to the result."""
    out = work / "results" / (j["path"] + ".json")
    result = json.loads(out.read_text())
    saved = work / "saved" / (j["path"] + ".zip")
    if saved.exists():
        before, after = tree(Path(j["zip"]).read_bytes()), tree(saved.read_bytes())
        result["saved"] = {
            "files": after,
            "added": sorted(after.keys() - before.keys()),
            "removed": sorted(before.keys() - after.keys()),
            "changed": sorted(k for k in after.keys() & before.keys() if after[k] != before[k])}
    out.write_text(json.dumps(result, indent=1, sort_keys=True))


def stopped(*ignored):
    """Stopped from outside: stop what was started, and end (serve's cleanup
    runs as the threads fail)."""
    for p in PROCESSES:
        p.terminate()
    raise SystemExit("stopped")


def record(args):
    signal.signal(signal.SIGTERM, stopped)
    work = Path(args.dir).resolve()
    docs = work / "docs"
    source = Path(args.docs).resolve()
    if not docs.exists():
        for z in source.glob("**/*.zip"):
            target = docs / z.relative_to(source)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(z, target)
    for d in ("results", "saved", "screens"):
        (work / d).mkdir(parents=True, exist_ok=True)
    zips = sorted(docs.glob("**/*.zip"))
    known = set()
    for z in zips:
        try:
            known |= carried_names(list(nested(z.read_bytes()))) | {z.stem}
        except zipfile.BadZipFile:
            print(f"not a zip: {z}")
    known = sorted(known)
    jobs = [j for j in (job(z, docs, known) for z in zips) if j]
    if args.only:
        only = args.only.split(",")
        jobs = [j for j in jobs if j["path"].split("/")[-1] in only]
    # Those already recorded are left, so that a stopped run can be continued.
    jobs = [j for j in jobs if not (work / "results" / (j["path"] + ".json")).exists()]
    # The largest first, so that the last to finish are short.
    jobs.sort(key=lambda j: -Path(j["zip"]).stat().st_size)
    images = eurasia_probe.build("deckprobe") if not args.image else {"deckprobe": Path(args.image)}
    revision = subprocess.run(["git", "-C", str(TOOL.parent), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
    (work / "about.json").write_text(json.dumps(
        {"newspeak": revision, "image": sha(images["deckprobe"].read_bytes()), "documents": len(jobs),
         "when": time.strftime("%Y-%m-%d %H:%M")}, indent=1))
    print(f"{len(jobs)} documents", flush=True)
    started = time.time()
    with eurasia_probe.serve(images, documents=docs) as base:
        url = eurasia_probe.page(base, "deckprobe")
        lock, total = threading.Lock(), [0]
        worker("ide", work, url, [{"path": "IDE", "known": known}], lock, total)
        with ThreadPoolExecutor(args.workers) as pool:
            for f in [pool.submit(worker, n, work, url, jobs, lock, total) for n in range(args.workers)]:
                f.result()
    print(f"{total[0]} documents in {time.time() - started:.0f} s")


def results(d):
    root = Path(d) / "results"
    return {str(p.relative_to(root).with_suffix("")): json.loads(p.read_text()) for p in sorted(root.glob("**/*.json"))}


def differences(a, b, path=""):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(a.keys() | b.keys()):
            yield from differences(a.get(k), b.get(k), f"{path}/{k}")
    elif a != b:
        yield path, a, b


def compare(args):
    a, b = results(args.dir), results(args.other)
    count = 0
    for name in sorted(a.keys() | b.keys()):
        if name not in a or name not in b:
            print(f"{name}: only in {args.dir if name in a else args.other}")
            count += 1
            continue
        found = [d for d in differences(a[name], b[name]) if not d[0].startswith("/time")]
        if found:
            count += 1
            print(f"{name}:")
            for path, x, y in found[:args.limit]:
                print(f"  {path}: {str(x)[:160]!r} -> {str(y)[:160]!r}")
            if len(found) > args.limit:
                print(f"  and {len(found) - args.limit} more")
    print(f"{count} of {len(a.keys() | b.keys())} documents differ")
    return 1 if count else 0


def main():
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    r = commands.add_parser("record")
    r.add_argument("dir")
    r.add_argument("--docs", default=str(TOOL.parent.parent / "docs"))
    r.add_argument("--only")
    r.add_argument("--image")
    r.add_argument("--workers", type=int, default=6)
    c = commands.add_parser("compare")
    c.add_argument("dir")
    c.add_argument("other")
    c.add_argument("--limit", type=int, default=12)
    args = parser.parse_args()
    sys.exit(record(args) if args.command == "record" else compare(args))


if __name__ == "__main__":
    main()
