// Drives MarkupViewProbeApp in a headless Chrome over the DevTools protocol:
// node markup-view-probe.mjs <port> <page url> <screenshot file>
// Run by markup-view-probe.py. Prints ok or FAILED for each check, then done.
import { writeFileSync } from "node:fs";
const [port, url, picture] = process.argv.slice(2);
const targets = await (await fetch(`http://localhost:${port}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((resolve) => ws.addEventListener("open", resolve));
let nextId = 1, failures = 0;
const pending = new Map(), lines = [];
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  else if (m.method === "Runtime.consoleAPICalled") lines.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
  else if (m.method === "Runtime.exceptionThrown") lines.push("EXCEPTION " + JSON.stringify(m.params.exceptionDetails).slice(0, 600));
});
const send = (method, params = {}) => new Promise((resolve) => { const id = nextId++; pending.set(id, resolve); ws.send(JSON.stringify({ id, method, params })); });
async function js(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
  return r.result?.result?.value;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = async () => (await js("document.body.innerText")).replace(/\s+/g, " ");
const check = (name, ok, saw) => { if (!ok) failures++; console.log(`${ok ? "ok" : "FAILED"}: ${name}${ok ? "" : ` (${saw})`}`); };
const press = async (label) => {
  await js(`(() => { const b = [...document.querySelectorAll('button')].find((e) => e.innerText.trim() === ${JSON.stringify(label)}); if (!b) throw 'no button ${label}'; b.click(); })()`);
  await sleep(400);
};
await send("Runtime.enable");
await send("Page.enable");
await send("Page.navigate", { url });
for (let i = 0; i < 300 && !lines.includes("markup-view-ready"); i++) await sleep(100);
await sleep(700);
let t = await text();
for (const s of ["Inline help: press the one marked Press.", "Help with markup", "to go on.", "One item", "Pressed 0 times", "More", "A string amplet: count 0", "The amplet failed: on purpose", "⚠noSuchMessage"]) check("shows " + s, t.includes(s), t);
check("the note is numbered and closed", (await js("document.querySelector('[data-note-marker]').innerText")) === "1" && !t.includes("The content of the note"), t);
check("the title is a heading", (await js("document.querySelector('h1').innerText")) === "Help with markup");
await js("document.querySelector('[data-fragment~=ToggleComposer] img, [data-fragment~=ToggleComposer] [data-fragment~=ImageFragment]').click()");
await sleep(400);
check("a toggle in an amplet expands", (await text()).includes("All of it"), await text());
await js("document.querySelector('[data-note-marker]').click()");
await js("(() => { window.article = document.querySelector('article'); })()");
await press("Press");
t = await text();
check("an amplet's action refreshes the amplets", t.includes("Pressed 1 times") && t.includes("count 1"), t);
check("the open note stays open", t.includes("The content of the note"), t);
check("the toggle stays expanded", t.includes("All of it"), t);
check("the page stays in place", await js("article.isConnected && article === document.querySelector('article')"));
const needy = await js("[...document.querySelectorAll('article')].map((a) => a.innerText).find((t) => t.includes('Needy:')) ?? ''");
console.log("blocks that need a document show: " + needy.replace(/\s+/g, " "));
check("blocks that need a document do not stop the rest", needy.includes("Needy end.") && needy.includes("a link"), needy);
const keepsFocus = async (field) => {
  await js(`(() => { window.field = ${field}; field.focus(); field.setSelectionRange(3, 5); })()`);
  await press("Refresh");
  return js("document.activeElement === field && field.selectionStart === 3");
};
const outside = await keepsFocus("[...document.querySelectorAll('input')].find((i) => i.value === 'outside')");
const inside = await keepsFocus("document.querySelector('article input')");
check("a text field keeps its focus as one outside markup does", inside === outside, `${inside}, outside ${outside}`);
console.log("a refresh keeps the focus of a text field: " + inside);
await press("Press"); await press("Refresh");
t = await text();
check("and again", t.includes("Pressed 2 times") && t.includes("count 2") && t.includes("All of it"), t);
const shot = await send("Page.captureScreenshot", { format: "png" });
writeFileSync(picture, Buffer.from(shot.result.data, "base64"));
await press("Vary");
t = await text();
check("another tree is shown in its place", t.includes("Longer help") && !t.includes("Help with markup"), t);
check("a labelled amplet keeps its state in it", t.includes("All of it"), t);
await press("Vary");
t = await text();
check("and back", t.includes("Help with markup") && t.includes("Pressed 2 times") && t.includes("All of it"), t);
const bad = lines.filter((l) => /EXCEPTION|not understood|doesNotUnderstand/i.test(l));
check("no exceptions", bad.length === 0, bad.join("\n"));
if (failures) console.log("console:\n" + lines.slice(-15).join("\n"));
console.log(failures ? `done, ${failures} FAILED` : "done");
process.exit(failures ? 1 : 0);
