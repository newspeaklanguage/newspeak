#!/usr/bin/env python3
"""Label the amplets of Emmanuel documents: amplet: [code] becomes
amplet: [code] label: #aN, numbered in document order (eq:lib-amplet-label).

Run from tool/:
  python3 emmanuel-label-amplets.py [--write] ZIP...

Each ZIP is an Emmanuel document zip; its source (NAME/NAME.ems) is
rewritten, and so are the sources of the documents nested in its
documents/ folder, each numbered on its own. Every other entry is copied as
it is. Numbering starts after the greatest aN a document already uses, and
an amplet that has a label keeps it, so running this again changes nothing.
Without --write, nothing is written: what would change is reported.

The source is lexed as Emmanuel lexes it (Section 2 of the semantics): text
mode, where \\\\, \\[ and \\] are escapes and [\\ opens a bracket of messages;
and code mode, where strings and (nested) comments hide brackets, [\\ opens a
markup literal, \\] closes the bracket, and \\\\ is Newspeak's modulo. Only an
amplet: send in code mode whose argument is a block, [...], is labelled;
any other (an amplet: in prose, or a refused one with another argument) is
reported and left alone.
"""
import io
import re
import sys
import zipfile

LABEL = re.compile(r"a([0-9]+)$")


def lex_code_end(src, i):
    """The index just after the block literal that starts at src[i] == '[' in
    code mode, or None if it does not close in this bracket."""
    depth = 0
    stack = ["code"]
    j = i
    while j < len(src):
        mode = stack[-1]
        c = src[j]
        if mode == "code":
            if src.startswith("(*", j):
                j = skip_comment(src, j)
                continue
            if c == "'":
                j = skip_string(src, j)
                continue
            if src.startswith("[\\", j):
                stack.append("text")
                j += 2
                continue
            if src.startswith("\\\\", j):
                j += 2
                continue
            if src.startswith("\\]", j):
                if len(stack) == 1:
                    return None
                stack.pop()
                j += 2
                continue
            if c == "[":
                depth += 1
            elif c == "]":
                depth -= 1
                if depth == 0 and len(stack) == 1:
                    return j + 1
            j += 1
        else:
            if c == "\\" and j + 1 < len(src) and src[j + 1] in "\\[]":
                if src[j + 1] == "]":
                    stack.pop()
                j += 2
                continue
            if src.startswith("[\\", j):
                stack.append("code")
                j += 2
                continue
            j += 1
    return None


def skip_string(src, j):
    j += 1
    while j < len(src):
        if src[j] == "'":
            if src.startswith("''", j):
                j += 2
                continue
            return j + 1
        j += 1
    return j


def skip_comment(src, j):
    depth = 0
    while j < len(src):
        if src.startswith("(*", j):
            depth += 1
            j += 2
        elif src.startswith("*)", j):
            depth -= 1
            j += 2
            if depth == 0:
                return j
        else:
            j += 1
    return j


def amplet_sends(src):
    """(index of amplet:, index after its argument or None) for each amplet:
    keyword in code mode, in source order."""
    out = []
    stack = ["text"]
    j = 0
    while j < len(src):
        mode = stack[-1]
        c = src[j]
        if mode == "text":
            if c == "\\" and j + 1 < len(src) and src[j + 1] in "\\[]":
                if src[j + 1] == "]" and len(stack) > 1:
                    stack.pop()
                j += 2
                continue
            if src.startswith("[\\", j):
                stack.append("code")
                j += 2
                continue
            j += 1
            continue
        if src.startswith("(*", j):
            j = skip_comment(src, j)
            continue
        if c == "'":
            j = skip_string(src, j)
            continue
        if src.startswith("[\\", j):
            stack.append("text")
            j += 2
            continue
        if src.startswith("\\\\", j):
            j += 2
            continue
        if src.startswith("\\]", j):
            stack.pop()
            j += 2
            continue
        if src.startswith("amplet:", j) and (j == 0 or not (src[j - 1].isalnum() or src[j - 1] == "_")):
            k = j + len("amplet:")
            while k < len(src) and src[k] in " \t\n":
                k += 1
            end = lex_code_end(src, k) if k < len(src) and src[k] == "[" and not src.startswith("[\\", k) else None
            out.append((j, k, end))
            j = k
            continue
        j += 1
    return out


def label_source(src):
    """The source with its unlabelled block amplets labelled, how many were
    labelled, and the amplet: sends left alone, as snippets."""
    sends = amplet_sends(src)
    used = [int(m.group(1)) for m in (LABEL.match(l) for l in re.findall(r"label:\s*#(\w+)", src)) if m]
    n = max(used, default=0)
    edits, skipped = [], []
    for start, arg, end in sends:
        if end is None:
            skipped.append(src[start:start + 40].replace("\n", " "))
            continue
        rest = src[end:]
        if re.match(r"\s*label:", rest):
            continue
        n += 1
        edits.append((end, " label: #a%d" % n))
    out = src
    for at, text in reversed(edits):
        out = out[:at] + text + out[at:]
    return out, len(edits), skipped


def label_zip(data, path, report):
    """The zip data with its documents labelled, and whether it changed."""
    z = zipfile.ZipFile(io.BytesIO(data))
    buf = io.BytesIO()
    changed = False
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as w:
        for info in z.infolist():
            body = z.read(info.filename)
            if info.filename.endswith(".ems") and info.filename.count("/") == 1:
                src = body.decode("utf-8")
                new, count, skipped = label_source(src)
                report.append((path + ":" + info.filename, count, skipped))
                if count:
                    # The rewrite only adds text: taking it away gives the source back.
                    assert re.sub(r" label: #a[0-9]+(?=[\s.\\])", "", new) == re.sub(r" label: #a[0-9]+(?=[\s.\\])", "", src)
                    body = new.encode("utf-8")
                    changed = True
            elif info.filename.endswith(".zip"):
                inner, inner_changed = label_zip(body, path + ":" + info.filename, report)
                if inner_changed:
                    body = inner
                    changed = True
            w.writestr(info, body)
    return buf.getvalue(), changed


def main():
    args = sys.argv[1:]
    write = "--write" in args
    paths = [a for a in args if a != "--write"]
    report = []
    rewritten = 0
    for p in paths:
        data = open(p, "rb").read()
        new, changed = label_zip(data, p, report)
        if changed and write:
            open(p, "wb").write(new)
        rewritten += changed
    total = sum(c for _, c, _ in report)
    for name, count, skipped in report:
        for s in skipped:
            print("LEFT %s: %s" % (name, s))
    print("%d documents, %d sources, %d amplets %s, %d zips %s" % (
        len(paths), len(report), total, "labelled" if write else "to label",
        rewritten, "rewritten" if write else "to rewrite"))


if __name__ == "__main__":
    main()
