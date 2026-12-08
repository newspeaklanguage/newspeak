// Loads a document zip into the IDE (EmmanuelDeckProbeApp) in a headless
// Chrome over the DevTools protocol, opens it in its editor, and checks one
// way an amplet's presenter must keep its state:
//   node emmanuel-amplet-state-probe.mjs <port> <page url> <zip> <name> <check> [split]
// check is evaluate (the BankAccount exemplar: evaluating in withdraw: keeps
// the method open and shows each result), accept (ReplacingREPLs: an edit to
// squared: accepted in its amplet is shown, and the amplet that uses it
// follows), or tiles (typing in the editor while a second presentation of the
// document is open keeps the amplet in both). With split, the IDE is split
// side by side first, so that the document is shown twice in one window.
// Prints RESULT lines; run by emmanuel-amplet-state-probe.py, which starts
// Chrome, builds the snapshot and judges them.
import { readFileSync } from "node:fs";
const [port, url, zip, name, check, split] = process.argv.slice(2);

const targets = await (await fetch(`http://localhost:${port}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve));
let nextId = 1;
const pending = new Map();
const consoleLines = [];
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === "Runtime.consoleAPICalled") consoleLines.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  else if (m.method === "Runtime.exceptionThrown") consoleLines.push("EXCEPTION " + JSON.stringify(m.params.exceptionDetails).slice(0, 500));
});
const send = (method, params = {}) => { const id = nextId++; ws.send(JSON.stringify({ id, method, params })); return new Promise((r) => pending.set(id, r)); };
const js = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result?.result?.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const click = async (x, y) => { for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); };
const center = (expr) => js(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
const result = (label, ok, detail) => console.log(`RESULT ${ok ? "PASS" : "FAIL"} ${label}${detail ? ": " + detail : ""}`);

await send("Runtime.enable");
await send("Page.enable");
await send("Emulation.setFocusEmulationEnabled", { enabled: true });
await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Page.navigate", { url });
for (let i = 0; i < 1200 && !consoleLines.includes("deck-probe-ready"); i++) await sleep(100);
if (!consoleLines.includes("deck-probe-ready")) { console.error("the IDE did not start:\n" + consoleLines.join("\n")); process.exit(1); }
const b64 = readFileSync(zip).toString("base64");
await js(`window.deckResult = null; JSZip.loadAsync(Uint8Array.from(atob(${JSON.stringify(b64)}), c => c.charCodeAt(0))).then(z => deckLoad(z, ${JSON.stringify(name)}))`);
for (let i = 0; i < 600 && !(await js("window.deckResult")); i++) await sleep(100);
console.log("LOAD " + (await js("window.deckResult")));
await js(`deckOpen(${JSON.stringify(name)})`);
await sleep(6000);

// The tiles of the window (with no split, the window itself), and the visible
// amplets in each that show text matching a pattern.
const TILES = `(() => { const hs = [...document.querySelectorAll('.HopscotchShellContentHolder')]; return hs.length > 1 ? hs.slice(1) : hs; })()`;
const ampletsShowing = (pattern) => js(`${TILES}.map(h => [...h.querySelectorAll('[data-amplet]')].filter(a => a.offsetParent !== null && ${pattern}.test(a.innerText)).length).join(',')`);
if (split) {
  const s = await center(`[...document.querySelectorAll('[title="split side by side"]')].pop()`);
  await click(s[0], s[1]);
  await sleep(4000);
}

// The CodeMirror of a method, in the first tile, found by a pattern of its text.
const editor = (pattern) => `[...${TILES}[0].querySelectorAll('.CodeMirror')].map(e => e.CodeMirror).find(c => ${pattern}.test(c.getValue()))`;

if (check === "evaluate") {
  // Open withdraw: with its disclosure, as a user does.
  // The disclosure image level with the method's name opens it.
  const w = await js(`(() => { const a = [...${TILES}[0].querySelectorAll('a')].find(e => e.innerText.trim() === 'withdraw:' && e.offsetParent);
    a.scrollIntoView({block: 'center'}); const ar = a.getBoundingClientRect(); const y = ar.y + ar.height / 2;
    const imgs = [...${TILES}[0].querySelectorAll('img')].filter(i => /disclosure/.test(i.getAttribute('src') || '') && i.offsetParent);
    const img = imgs.filter(i => i.getBoundingClientRect().x < ar.x).sort((p, q) => Math.abs(p.getBoundingClientRect().y + p.getBoundingClientRect().height / 2 - y) - Math.abs(q.getBoundingClientRect().y + q.getBoundingClientRect().height / 2 - y))[0];
    const r = img.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await click(w[0], w[1]);
  await sleep(3000);
  const shown = () => js(`(() => { const t = ${TILES}[0].innerText.replace(/\\s+/g, ' '); const i = t.indexOf('balance - amount )'); return i < 0 ? null : t.slice(i + 18, i + 60); })()`);
  let ok = true;
  for (const [expr, expect] of [["balance - amount", /^\s*-?\d+/], ["amount > balance", /^\s*-?\d+ (true|false)/]]) {
    // Select the expression with the mouse, and click Evaluate Selection beside the method.
    const sel = await js(`(() => { const c = ${editor("/Overdraft/")}; if (!c) return null; window.probeEditor = c; const v = c.getValue(); const i = v.indexOf(${JSON.stringify(expr)});
      c.getWrapperElement().scrollIntoView({block: 'center'}); const a = c.charCoords(c.posFromIndex(i), 'window'), b = c.charCoords(c.posFromIndex(i + ${expr.length}), 'window');
      return [a.left + 1, (a.top + a.bottom) / 2, b.left - 1, (b.top + b.bottom) / 2]; })()`);
    if (!sel) { result(`evaluate ${expr}`, false, "withdraw: is closed"); ok = false; break; }
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: sel[0], y: sel[1] });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: sel[0], y: sel[1], button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: sel[2], y: sel[3], button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: sel[2], y: sel[3], button: "left", clickCount: 1 });
    await sleep(300);
    const b = await center(`(() => { let n = window.probeEditor.getWrapperElement(), btn; while (n && !btn) { n = n.parentElement; btn = n && [...n.querySelectorAll('button')].find(x => x.innerText.trim() === 'Evaluate Selection'); } return btn; })()`);
    await click(b[0], b[1]);
    await sleep(3000);
    const after = await shown();
    const good = after !== null && expect.test(after);
    result(`evaluate ${expr}`, good, after === null ? "withdraw: closed" : `shows "${after.trim().slice(0, 20)}"`);
    ok = ok && good;
  }
  if (split) {
    const counts = await ampletsShowing("/instance of BankAccount/");
    result("the other tile keeps its amplet", counts === "1,1", `amplets per tile ${counts}`);
  }
}

if (check === "accept") {
  const sq = editor("/^\\s*squared: x/");
  const edited = await js(`(() => { const c = ${sq}; if (!c) return false; c.getWrapperElement().scrollIntoView({block: 'center'}); c.focus(); const v = c.getValue(); const i = v.lastIndexOf('x * 2'); c.setSelection(c.posFromIndex(i), c.posFromIndex(i + 5)); c.replaceSelection('x * x'); window.probeEditor = c; return true; })()`);
  if (!edited) { result("accept squared:", false, "no squared: editor"); process.exit(0); }
  await sleep(800);
  const a = await js(`(() => { let n = window.probeEditor.getWrapperElement(), img; while (n && !img) { n = n.parentElement; img = n && [...n.querySelectorAll('img')].find(i => i.offsetParent && i.closest('.CodeMirror') === null && i.getBoundingClientRect().width < 30); } if (!img) return null; img.scrollIntoView({block: 'center'}); const r = img.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await click(a[0], a[1]);
  await sleep(4000);
  const text = await js(`(() => { const c = ${sq}; return c ? c.getValue().replace(/\\s+/g, ' ') : null; })()`);
  result("accepted squared: is shown", text !== null && /\^x \* x/.test(text), `editor shows "${text && text.slice(-14)}"`);
  const label = await js(`/\\b27\\b/.test(${TILES}[0].innerText)`);
  result("cubed: 3 follows the new squared:", label, label ? "27" : "no 27");
}

if (check === "tiles") {
  const before = await ampletsShowing("/instance of BankAccount/");
  const p = await center(`[...${TILES}[0].querySelectorAll('p')].find(n => n.textContent.trim().startsWith('What you get is an object inspector'))`);
  await click(p[0] - 200, p[1]);
  await sleep(400);
  const seen = [];
  for (const ch of "Hello") { await send("Input.insertText", { text: ch }); await sleep(250); seen.push(await ampletsShowing("/instance of BankAccount/")); }
  await sleep(3000);
  const after = await ampletsShowing("/instance of BankAccount/");
  const typed = await js(`${TILES}.every(h => h.innerText.includes('Hello'))`);
  result("typing reaches both tiles", typed, typed ? "" : "a tile lacks the typed text");
  result("the amplet stays in both tiles", before === "1,1" && seen.every((c) => c === "1,1") && after === "1,1",
         `before ${before}, while typing ${seen.join(" ")}, after ${after}`);
}

const errors = consoleLines.filter((l) => /EXCEPTION|Emmanuel editor/.test(l));
if (errors.length) console.log("ERRORS\n" + errors.slice(0, 5).join("\n"));
process.exit(0);
