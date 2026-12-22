/* Two independent Chrome clients on the local reflector and file server.
   Default: the Eurasia IDE. A late joiner must follow workspace navigation
   and evaluation, then receive edits typed with the raw pane closed.
   Check recorded events as well as text: matching stale views can otherwise
   look synchronized. Viewer mode tests replay and reverse navigation.

     croquet-probes/run.sh ampleforth-sync-probe.js [viewer|js]
     croquet-probes/run.sh ampleforth-sync-probe.js samples counter

   The samples checkout is served on port 8186, files on 8080. The second
   client of each small sample enters via an old bookmark.

   N (12 characters), CADENCE_MS (120). NS_PAGE or NS_SNAPSHOT selects
   the legacy snapshot page. */
const { spawn } = require('child_process');
const http = require('http');
const WebSocket = require('ws');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SESSION = 'ample-' + process.pid + '-' + Date.now();
const JS = process.argv[2] === 'js';
const SITE = process.argv[2] === 'samples';
const APP = SITE ? process.argv[3] : process.argv[2];
const VIEWER = APP === 'viewer';
const PAGE = VIEWER ? 'eurasia-croquet.html?app=viewer&docName=About&sessionId='
                : !JS && !process.env.NS_PAGE && !process.env.NS_SNAPSHOT
                ? 'eurasia-croquet.html?app=ide&sessionId='
                : JS ? 'CroquetJSIDE-TEST.html?sessionId='
                : (process.env.NS_PAGE || 'croquetpsoup-test.html') + '?snapshot=' +
                  (process.env.NS_SNAPSHOT || 'CroquetHopscotchWebIDE-TEST.vfuel') + '&sessionId=';
const siteBase = 'http://localhost:8186/samples/';
const siteParams = '&sessionId=' + SESSION +
  '&pwd=test&reflector=ws://localhost:9090&files=http://localhost:8080/files';
const URL = SITE ? siteBase + 'eurasia-croquet.html?app=' + APP + siteParams
  : 'http://localhost:8080/' + PAGE + SESSION +
    '&pwd=test&appId=org.newspeaklanguage.evprobe&apiKey=none&reflector=ws://localhost:9090&files=/files';
const N = Number(process.env.N || 12), CADENCE = Number(process.env.CADENCE_MS || 120);
const sleep = ms => new Promise(r => setTimeout(r, ms));
function getJson(port, path) { return new Promise((res, rej) => { http.get({host:'127.0.0.1',port,path}, r => { let b=''; r.on('data',c=>b+=c); r.on('end',()=>{try{res(JSON.parse(b))}catch(e){rej(e)}}); }).on('error', rej); }); }
const CM = "document.querySelectorAll('.CodeMirror')[document.querySelectorAll('.CodeMirror').length-1].CodeMirror";
/* Any element whose own trimmed text is exactly the label; the last match is
   the innermost, which is the one a person would hit. Hopscotch renders
   controls as several kinds of node (button:, link:, image buttons), so this
   deliberately does not restrict the tag. */
const click = label => `(function(){var m=Array.from(document.querySelectorAll('*')).filter(e=>(e.innerText||'').trim()===${JSON.stringify(label)});if(!m.length)return 'NOBTN';var e=m[m.length-1];['mousedown','mouseup','click'].forEach(t=>e.dispatchEvent(new MouseEvent(t,{bubbles:true,cancelable:true,view:window})));return 'C'})()`;
/* The live view: the document body's contenteditable host. */
const LIVE = "document.querySelector('[data-fragment=EditorFragment][contenteditable=true]')";
const LIVE_TEXT = `(${LIVE}?${LIVE}.innerText.replace(/\\s+/g,' ').trim():'(none)')`;
const EVENTS = "(typeof theModel==='undefined'||!theModel?-1:theModel.newspeakEvents.length)";
const live = [];
function bail(why) {
  console.log('BAIL: ' + why);
  for (const b of live) { console.log('  ' + b.tag + ' console tail: ' + b.log.slice(-6).join(' || ')); try { b.proc.kill(); } catch (e) {} }
  process.exit(1);
}
setTimeout(() => bail('overall deadline passed'), Number(process.env.DEADLINE_MS || 420000)).unref();
async function browser(tag) {
  const profile = '/tmp/cq-amp-'+tag+'-'+SESSION;
  let port;
  const proc = spawn(CHROME, ['--headless=new','--remote-debugging-port=0','--remote-allow-origins=*','--user-data-dir='+profile,'--no-first-run','--window-size=1400,1000','--disable-gpu','--disable-background-timer-throttling','--disable-renderer-backgrounding','about:blank'], {stdio:'ignore'});
  let page; for (let i=0;i<300;i++){ try { port = Number(require('fs').readFileSync(profile+'/DevToolsActivePort','utf8').split('\n')[0]); const t=await getJson(port,'/json'); page=t&&t.find(x=>x.type==='page'); if(page)break;}catch(e){} await sleep(300); }
  if (!page) { try { proc.kill(); } catch (e) {} bail('no page target on port ' + port); }
  const ws = new WebSocket(page.webSocketDebuggerUrl,{perMessageDeflate:false});
  await new Promise(r=>ws.on('open',r));
  let id=0; const pending=new Map(); const log=[];
  const send=(m,p)=>new Promise(res=>{const mid=++id;pending.set(mid,res);ws.send(JSON.stringify({id:mid,method:m,params:p||{}}));});
  ws.on('message',raw=>{try{const m=JSON.parse(raw); if(m.id&&pending.has(m.id)){pending.get(m.id)(m.result);pending.delete(m.id);return;}
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'log') {
      const line = m.params.args.map(x => x.value || x.description).join(' ');
      if (/Exception in a callback|MessageNotUnderstood|Emmanuel editor:|Eurasia failed/.test(line)) log.push(line);
    }
    if(m.method==='Runtime.consoleAPICalled'&&(m.params.type==='error'||m.params.type==='warning'))log.push('['+m.params.type+'] '+m.params.args.map(x=>x.value!==undefined?String(x.value):(x.description||x.type)).join(' ').slice(0,200));
    if(m.method==='Runtime.exceptionThrown')log.push('[THROWN] '+((m.params.exceptionDetails.exception||{}).description||'').slice(0,300));}catch(e){}});
  await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setFocusEmulationEnabled',{enabled:true});
  const ev = async e => { const r = await send('Runtime.evaluate',{expression:e,returnByValue:true}); if (r&&r.exceptionDetails) return 'EVAL-THREW: '+((r.exceptionDetails.exception||{}).description||r.exceptionDetails.text); return r&&r.result&&r.result.value; };
  const b = { proc, ev, send, log, tag };
  live.push(b);
  return b;
}
async function waitFor(b, pred, ms) { const t0=Date.now(); while (Date.now()-t0<ms){ if (await b.ev(pred)===true) return true; await sleep(500); } return false; }
async function boot(b) {
  await b.send('Page.navigate',{url:URL});
  if (!await waitFor(b, "!!(document.body && document.body.innerText.includes('Workspaces'))", 150000)) bail(b.tag + ' never showed the home page');
  console.log(b.tag + ' booted'); await sleep(4000);
}
const MAKE = "(ide documents freshDocumentNamed: #ProbeDoc source: '[\\paragraph\\]Probe body.[\\endParagraph\\]')";
const OPEN = 'ide browsing navigateTo: (ide documents DocumentSubject onModel: ' + MAKE + ')';
const TAIL = "document.body.innerText.slice(-260)";
async function openDocument(a, b) {
  // Headless clients need focus emulation and a real blur. Croquet records
  // the selection on blur, and Evaluate Selection reads that shared range.
  await a.ev(`(function(){
    const cm = ${CM};
    cm.focus();
    cm.execCommand('selectAll');
    cm.replaceSelection(${JSON.stringify(OPEN)}, null, '+input');
    cm.execCommand('selectAll');
    cm.getInputField().blur();
  })()`);
  if (!await waitFor(b, `${CM}.getValue() === ${JSON.stringify(OPEN)} &&
      theModel.newspeakEvents.some(e => e.eventSpec === 'model_codeMirror_beforeSelectionChange')`, 30000))
    bail('workspace text or selection did not reach B');
  if (await a.ev(click('Evaluate Selection')) === 'NOBTN')
    bail('missing Evaluate Selection control');
  for (const client of [a, b]) {
    if (!await waitFor(client, `${LIVE_TEXT} === 'Probe body.'`, 60000))
      bail(client.tag + ' did not open the document: ' + await client.ev(TAIL));
  }
}
/* Type into the live view: focus the contenteditable and put the caret at the
   very end, then send real key events, so the browser inserts the characters
   itself exactly as it does for a person - which is the whole point, that
   insertion being what no Newspeak event describes. */
async function typeIntoLiveView(b, ch, n) {
  await b.send('Page.bringToFront');
  await b.ev(`(function(){
    const el = ${LIVE};
    el.focus();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    while (walker.nextNode() && !walker.currentNode.data.includes('Probe body')) {}
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    range.collapse(false);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  })()`);
  for (let i = 0; i < n; i++) {
    const t0 = Date.now();
    await b.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, unmodifiedText: ch, key: ch });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
    const rest = CADENCE - (Date.now() - t0); if (rest > 0) await sleep(rest);
  }
}
let fails = 0;
const ok = (name, pass, detail) => { if (!pass) fails++; console.log((pass ? '  PASS  ' : '  FAIL  ') + name + (detail ? '   ' + detail : '')); };
async function viewer() {
  const A = await browser('viewerA');
  const B = await browser('viewerB');
  const shows = title => 'document.body.innerText.includes(' + JSON.stringify(title) + ')';
  async function expectPage(b, title) {
    if (!await waitFor(b, shows(title), 45000)) bail(b.tag + ' expected ' + title + ', saw ' + await b.ev(TAIL));
    console.log(b.tag + ' shows ' + title);
  }
  await A.send('Page.navigate', {url:URL});
  await expectPage(A, SITE ? 'Some Newspeak programs' : 'About this Site');
  await A.ev(click(SITE ? 'Papers' : 'Bio'));
  await expectPage(A, SITE ? 'Emmanuel, a User' : 'Bio Blurb');
  await B.send('Page.navigate', {url:URL});
  await expectPage(B, SITE ? 'Emmanuel, a User' : 'Bio Blurb');
  await B.ev(click(SITE ? 'Talks' : 'Contact'));
  await expectPage(B, SITE ? 'Online Collaboration for Free' : 'Contact Information');
  await expectPage(A, SITE ? 'Online Collaboration for Free' : 'Contact Information');
}
async function ide() {
  const A = await browser('A'); await boot(A);
  await A.ev(click('Workspaces'));
  if (!await waitFor(A, "document.body.innerText.includes('Evaluate')", 40000)) bail('A never reached the workspace');
  const B = await browser('B'); await boot(B);
  if (!await waitFor(B, "document.body.innerText.includes('Evaluate')", 60000)) bail('B never followed A to the workspace');
  await sleep(3000);

  await openDocument(A, B);
  const evBefore = await A.ev(EVENTS);
  await typeIntoLiveView(A, 'z', N);
  console.log('typed ' + N + " 'z' into A's live view; settling...");
  let ta, tb, stable = 0, t0 = Date.now();
  while (Date.now() - t0 < 60000 && stable < 5) {
    await sleep(1000);
    const na = await A.ev(LIVE_TEXT), nb = await B.ev(LIVE_TEXT);
    stable = (na === ta && nb === tb && na === nb) ? stable + 1 : 0; ta = na; tb = nb;
  }
  const evAfter = await A.ev(EVENTS);
  console.log('A live view: ' + JSON.stringify(ta));
  console.log('B live view: ' + JSON.stringify(tb));

  const zs = s => (String(s).match(/z/g) || []).length;
  ok('LIVE-VIEW TYPING RECORDS EVENTS', evAfter > evBefore, 'events ' + evBefore + ' -> ' + evAfter);
  ok('B RECEIVES THE TYPED TEXT', tb === 'Probe body.' + 'z'.repeat(N), "B has " + zs(tb) + " 'z' of " + N);
  ok('LIVE VIEWS AGREE', ta === tb);
}

async function sample(app) {
  const tests = {
    counter: ["document.body.innerText.includes('increment')", click('increment'),
      "/^1\\b/.test(document.body.innerText.trim())"],
    demo: ["document.body.innerText.includes('Puck')", click('Puck'),
      "document.body.innerText.includes('Yet but three')"],
    font: ["!!document.querySelector('input[type=color]')",
      "(()=>{const c=document.querySelector('input[type=color]'); c.value='#123456'; c.dispatchEvent(new Event('input',{bubbles:true}))})()",
      "document.querySelector('input[type=color]').value==='#123456'"],
    gesture: ["!!document.querySelector('input[type=range]')",
      "(()=>{const s=document.querySelector('input[type=range]'); s.value='37'; s.dispatchEvent(new Event('input',{bubbles:true}))})()",
      "document.querySelector('input[type=range]').value==='37'"],
    todomvc: ["!!document.querySelector('.CodeMirror')",
      CM + ".replaceSelection('Test todo',null,'+input')", CM + ".getValue()==='Test todo'"],
  };
  const old = { counter: 'CounterApp', demo: 'HopscotchDemo', font: 'HopscotchFontDemo',
    gesture: 'HopscotchGestureDemo', todomvc: 'TodoMVCApp' };
  const bookmark = siteBase + 'croquetpsoup.html?snapshot=Croquet' + old[app] + '.vfuel' + siteParams;
  const [ready, act, changed] = tests[app];
  const a = await browser(app+'A'), b = await browser(app+'B');
  for (const client of [a,b]) {
    await client.send('Page.navigate', {url: client === a ? URL : bookmark});
    if (!await waitFor(client, ready, 25000)) bail(client.tag+' boot: '+await client.ev(TAIL));
    console.log(client.tag, 'booted');
  }
  const before = await a.ev(EVENTS);
  await a.ev(act);
  for (const client of [a,b]) {
    if (!await waitFor(client, '('+changed+') && '+EVENTS+' > '+before, 12000)) {
      console.log(await client.ev("JSON.stringify(theModel.newspeakEvents).slice(-420)"));
      bail(client.tag+' failed: '+await client.ev(TAIL));
    }
    console.log(client.tag, 'received edit');
  }
}

async function main() {
  console.log(SITE ? APP : PAGE);
  if (VIEWER) await viewer();
  else if (SITE && APP !== 'ide') await sample(APP);
  else await ide();
  for (const b of live) {
    ok(b.tag + ' no divergence', await b.ev('nsDivergences.length') === 0);
    ok(b.tag + ' clean console', b.log.length === 0, b.log.slice(-6).join(' | '));
    b.proc.kill();
  }
  process.exit(fails ? 1 : 0);
}
main().catch(e => bail('probe threw: ' + (e && e.stack || e)));
