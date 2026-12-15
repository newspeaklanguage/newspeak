// Issue 73: drive DeferredUpdateProbeApp (newspeak) in headless Chrome over CDP (port 9222): expand the toggle in
// the deferred content, update the presenter (nsUpdate), and check the content is new and the toggle still expanded.
// Each check prints ok or FAILED, then done. Run by tool/deferred-update-probe.sh.
const url = process.argv[2];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const targets = await (await fetch('http://localhost:9222/json/list')).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.onopen = r);
let id = 0; const pending = new Map(); const logs = [];
ws.onmessage = m => { const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  else if (d.method === 'Runtime.consoleAPICalled') logs.push(d.params.args.map(a => a.value ?? a.description).join(' '));
  else if (d.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + JSON.stringify(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)); };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.enable');
await send('Page.navigate', { url });
const evalJS = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
let ready = false;
for (let i = 0; i < 120 && !ready; i++) { await sleep(500); ready = await evalJS('window.nsReady === true && document.body.innerText.includes("Toggle")'); }
if (!ready) { console.log('FAILED: the app never became ready'); console.log(logs.join('\n')); process.exit(1); }
await sleep(1500);
const out = await evalJS(`(async () => {
  const res = []; const sleep = ms => new Promise(r => setTimeout(r, ms));
  const check = (name, cond, seen) => res.push((cond ? 'ok: ' : 'FAILED: ') + name + ' (' + JSON.stringify(seen) + ')');
  const text = () => document.body.innerText;
  const img = () => document.querySelector('[data-fragment~=ToggleComposer] > div > img');
  for (const t of ['mousedown', 'mouseup', 'click']) img().dispatchEvent(new MouseEvent(t, { bubbles: true }));
  await sleep(500);
  check('the toggle in the deferred content expands', text().includes('Expanded content'), text());
  nsUpdate(); await sleep(1500);
  check('an update reaches the deferred content', text().includes('Deferred 1') && text().includes('Count 1'), text());
  check('and the toggle is still expanded (issue 73)', text().includes('Expanded content') && img().src.includes('Open'), text());
  nsUpdate(); await sleep(1500);
  check('and after a second update', text().includes('Deferred 2') && text().includes('Expanded content'), text());
  return res.join('\\n');
})()`);
console.log(typeof out === 'string' ? out : 'FAILED: the checks threw (' + JSON.stringify(out) + ')'); if (logs.length) console.log(logs.filter(l => !l.startsWith('eurasia:')).join('\n'));
console.log('done');
process.exit(0);
