// Drives EmmanuelDeckProbeApp (the IDE) for document-corpus.py, one document
// to a page: node document-corpus.mjs <debugging port> <page url> <work dir>
// Reads a job (JSON) from each line of its input, and writes a line when its
// result is in work/results (see document-corpus.py for what is recorded).
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";

const [port, url, work] = process.argv.slice(2);
const origin = new URL(url).origin;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sha = (s) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const write = (kind, path, ext, data) => {
  const file = join(work, kind, path + ext);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
};

// corpusTop(name) and corpusInto(folder, name) choose a document, as its place in
// the zip does: the one loaded, then a document carried by the one chosen
// ('documents'), or a slide of it ('contents'); corpusOut is then 'found' or
// not. corpusResolve(n) leaves in corpusOut what n means to that document
// (Document>>namespace): 'absent', or the kind, a newline, and the source.
const SETUP = `| doc | platformHolder js global at: #corpusTop put: [:n |
  doc:: namespacing Root at: n asSymbol ifAbsent: [ nil ].
  platformHolder js global at: #corpusOut put: (doc isNil ifTrue: [ 'none' ] ifFalse: [ 'found' ]). nil ].
platformHolder js global at: #corpusInto put: [:folder :n |
  | next |
  next:: [ folder = 'contents' ifTrue: [ | found | doc presentation slides do: [:s | s name asString = n ifTrue: [ found:: s ] ]. found ]
    ifFalse: [ doc namespace at: n asSymbol ifAbsent: [ nil ] ] ] on: Error do: [:e | nil ].
  doc:: next.
  platformHolder js global at: #corpusOut put: (doc isNil ifTrue: [ 'none' ] ifFalse: [ 'found' ]). nil ].
platformHolder js global at: #corpusResolve put: [:n |
  | v out |
  v:: doc isNil ifTrue: [ namespacing Root at: n asSymbol ifAbsent: [ nil ] ] ifFalse: [ doc namespace at: n asSymbol ifAbsent: [ nil ] ].
  out:: [ v isNil ifTrue: [ 'absent' ] ifFalse: [
    v isKindOfClass ifTrue: [ 'class
' , (platformHolder mirrors ClassMirror reflecting: v) mixin declaration source ] ifFalse: [
      v isKindOfDocument ifTrue: [ | s | s:: 'document
' , v contents. v moduleSources do: [:m | s:: s , '
' , m ]. s ] ifFalse: [ 'other' ] ] ] ] on: Error do: [:e | 'error ' , e printString ].
  platformHolder js global at: #corpusOut put: out. nil ].
platformHolder js global at: #corpusKeys put: [:ignored |
  | out | out:: List new. namespacing Root keys do: [:k | out add: k asString , ' ' ].
  platformHolder js global at: #corpusOut put: (out inject: '' into: [:a :b | a , b ]). nil ]`;

async function connect(target) {
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener("open", resolve));
  let nextId = 1;
  const pending = new Map();
  const lines = [];
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  ws.addEventListener("message", (event) => {
    const m = JSON.parse(event.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === "Runtime.consoleAPICalled") lines.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
    else if (m.method === "Runtime.exceptionThrown") lines.push("EXCEPTION " + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    else if (m.method === "Inspector.targetCrashed") lines.push("CRASHED");
    else if (m.method === "Page.javascriptDialogOpening") {
      lines.push("DIALOG " + m.params.message);
      send("Page.handleJavaScriptDialog", { accept: false });
    }
  });
  const js = async (expression) => {
    const r = await Promise.race([send("Runtime.evaluate", { expression, returnByValue: true }), sleep(300000)]);
    if (!r) throw new Error("no answer in 300 s: " + expression.slice(0, 80));
    if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description ?? "error").slice(0, 500));
    return r.result?.result?.value;
  };
  return { ws, send, js, lines };
}

async function until(test, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = await test(); if (v) return v; await sleep(50); }
  return null;
}

// The page's text once it has not changed for a second (at most 20 s).
async function settledText(p) {
  // The IDE's pages say when the image was built, which is no news.
  const plain = (s) => s.split("\u0000")[0].replace(/^(Newspeak WebIDE on Eurasia).*$/gm, "$1");
  const read = () => p.js("document.body.innerText + '\\u0000' + document.querySelectorAll('*').length");
  let last = await read(), since = Date.now(), end = Date.now() + 20000;
  while (Date.now() - since < 1000) {
    if (Date.now() > end) return { text: plain(last), settled: false };
    await sleep(100);
    const now = await read();
    if (now !== last) { last = now; since = Date.now(); }
  }
  return { text: plain(last), settled: true };
}

async function boot(p) {
  for (const domain of ["Runtime", "Page", "Inspector"]) await p.send(domain + ".enable");
  await p.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await p.send("Browser.setDownloadBehavior", { behavior: "deny" });
  await p.send("Storage.clearDataForOrigin", { origin, storageTypes: "all" });
  await p.send("Page.navigate", { url });
  if (!(await until(() => p.lines.includes("deck-probe-ready"), 180000))) throw new Error("the IDE did not start: " + p.lines.join("\n").slice(0, 2000));
  const r = await p.js(`window.deckResult = null; deckEval(${JSON.stringify(SETUP)}); deckResult`);
  if (typeof (await p.js("typeof corpusKeys")) !== "string" || (await p.js("typeof corpusKeys")) === "undefined") throw new Error("setup: " + r);
}
const keys = async (p) => new Set((await p.js("corpusKeys(0); corpusOut")).trim().split(" "));
// What each of names means in the page: {name: [kind, digest]}, absent names left out.
async function resolve(p, names) {
  const raw = await p.js(`(() => { const r = {}; for (const n of ${JSON.stringify(names)}) { corpusResolve(n); if (corpusOut !== 'absent') r[n] = corpusOut; } return r; })()`);
  return Object.fromEntries(Object.entries(raw).map(([n, s]) => {
    const kind = s.startsWith("error ") ? s.split("\n")[0] : s.split("\n", 1)[0];
    return [n, [kind, sha(s)]];
  }));
}

async function recordIDE(p, job) {
  await boot(p);
  // Only what a document carries can change, so only that is digested.
  const all = await keys(p);
  const names = job.known.filter((n) => all.has(n));
  writeFileSync(join(work, "ide.json"), JSON.stringify(await resolve(p, names), null, 1));
}

async function recordDocument(p, job, result) {
  const ide = JSON.parse(readFileSync(join(work, "ide.json"), "utf8"));
  const t0 = Date.now();
  await boot(p);
  p.lines.length = 0;
  const t1 = Date.now();
  const before = await keys(p);
  const b64 = readFileSync(job.zip).toString("base64");
  const name = JSON.stringify(job.name);
  await p.js(`window.deckResult = null; deckLoad(Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0)), ${name})`);
  result.load = (await until(() => p.js("window.deckResult"), 300000)) ?? "no answer in 300 s";
  const after = await keys(p);
  result.root = { added: [...after].filter((k) => !before.has(k)).sort(), removed: [...before].filter((k) => !after.has(k)).sort() };
  const t2 = Date.now();
  // What the names mean to each document, asked before anything is shown.
  const known = new Set(job.known), carried = new Set(job.carried);
  const describe = (n, found) => !found[n] ? (before.has(n) && after.has(n) && !carried.has(n) ? "the IDE's" : "absent")
    : ide[n] && ide[n][1] === found[n][1] ? "the IDE's" : found[n].join(" ");
  // What was the IDE's before the load, and no document brings, is still.
  const asked = (n) => carried.has(n) || (after.has(n) ? !before.has(n) : known.has(n));
  const inRoot = await resolve(p, job.carried.filter((n) => before.has(n)));
  result.root.changed = job.carried.filter((n) => before.has(n) && describe(n, inRoot) !== "the IDE's");
  result.names = {};
  for (const [path, words] of Object.entries(job.words)) {
    await p.js(`corpusTop(${name})`);
    let at = await p.js("corpusOut");
    for (const step of path.split("!").slice(1)) {
      const cut = step.indexOf("/");
      if (at === "found") at = await p.js(`corpusInto(${JSON.stringify(step.slice(0, cut))}, ${JSON.stringify(step.slice(cut + 1))}); corpusOut`);
    }
    const mine = words.filter((w) => after.has(w) || known.has(w) || carried.has(w));
    const found = await resolve(p, mine.filter(asked));
    const own = result.names[path || job.name] = Object.fromEntries(mine.map((w) => [w, describe(w, found)]));
    if (at !== "found") own["(this document)"] = "not found";
  }
  const t3 = Date.now();
  if (result.load === "loaded " + job.name) {
    const shown = result.shown = { slides: [] };
    try { await p.js(`deckView(${name})`); } catch (e) { shown.failure = String(e).split("\n")[0].slice(0, 300); }
    const s = await settledText(p);
    shown.text = s.text;
    if (!s.settled) shown.unsettled = true;
    const shot = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 60 });
    if (shot.result) write("screens", job.path, ".jpg", Buffer.from(shot.result.data, "base64"));
    const slides = `((namespacing Root at: #${job.name}) presentation slides)`;
    const count = Object.keys(job.words).filter((w) => /^!contents\/[^!]*$/.test(w)).length;
    for (let k = 1; k <= count; k++) {
      const r = await p.js(`window.deckResult = null; deckEval(${JSON.stringify(`browsing navigateTo: (documents DocumentViewerSubject onModel: (${slides} at: ${k}))`)}); deckResult`);
      if (String(r).startsWith("failed")) { shown.slides.push(r); continue; }
      const t = await settledText(p);
      shown.slides.push(t.settled ? t.text : "UNSETTLED " + t.text);
      const shot = await p.send("Page.captureScreenshot", { format: "jpeg", quality: 60 });
      if (shot.result) write("screens", job.path + "-slides/" + String(k).padStart(2, "0"), ".jpg", Buffer.from(shot.result.data, "base64"));
    }
    shown.console = p.lines.splice(0).map((l) => l.slice(0, 300));
    const t4 = Date.now();
    await p.js(`window.deckResult = null; deckZip(${name})`);
    const zip = await until(() => p.js(`(() => { const r = window.deckResult; if (!r) return null; if (typeof r === 'string') return r;
      let s = ''; for (let i = 0; i < r.length; i += 32768) s += String.fromCharCode(...r.subarray(i, i + 32768)); return 'zip:' + btoa(s); })()`), 300000);
    if (zip?.startsWith("zip:")) write("saved", job.path, ".zip", Buffer.from(zip.slice(4), "base64"));
    else result.saved = { failure: zip ?? "no answer in 300 s" };
    result.saveConsole = p.lines.splice(0).map((l) => l.slice(0, 300));
    result.time = { boot: t1 - t0, load: t2 - t1, names: t3 - t2, show: t4 - t3, save: Date.now() - t4 };
  } else result.console = p.lines.splice(0).map((l) => l.slice(0, 300));
}

for await (const line of createInterface({ input: process.stdin })) {
  const job = JSON.parse(line);
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" })).json();
  const p = await connect(target);
  const result = {};
  try {
    if (job.path === "IDE") await recordIDE(p, job);
    else await recordDocument(p, job, result);
  } catch (e) {
    if (job.path === "IDE") { console.error(e); process.exit(1); }
    result.driver = String(e).slice(0, 600);
  }
  if (job.path !== "IDE") write("results", job.path, ".json", JSON.stringify(result));
  p.ws.close();
  await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`);
  console.log("done");
}
