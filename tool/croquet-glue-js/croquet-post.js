// <psoup-only> the JS deploy gets its own header (newspeak tool/croquet-glue-js/header.js)
/* Croquet integration for the Newspeak runtime, linked in via --post-js.
   Extracted verbatim from the working hand-maintained croquetpsoup.js (the tail
   following the emscripten glue), which was the only copy that ever ran. */
// </psoup-only>
/* From the Primordial Soup (psoup) repository,
   https://github.com/newspeaklanguage/primordialsoup (meta/croquet-post.js),
   where this file was kept until psoup was retired (2026).

   Copyright 2008, the Newspeak project authors.

   Licensed under the Apache License, Version 2.0 (the "License"); you may not
   use this file except in compliance with the License. You may obtain a copy
   of the License at http://www.apache.org/licenses/LICENSE-2.0 */
/* THIS FILE IS CANONICAL for both platforms. The copy that a Croquet JS deploy
   ships (DeploymentManager.ns, JSPackager>>croquetSupportScript) is GENERATED
   from it by the newspeak repository's tool/mirror-croquet-glue.py - never edit
   that copy by hand. Lines between <psoup-only> and </psoup-only> are dropped
   there; everything from <startup> to the end of the file is replaced by
   tool/croquet-glue-js/startup.js. After editing this file, run the script
   (its --check mode reports a stale copy). */
var theModel;
var theView;
var localViewId;

function replaceUndefined(obj, seen = new Map()) {
    // Check if the current value is an object and not null
    if (obj && typeof obj === 'object') {
        // If we've already seen this object, return its previously processed copy to avoid infinite recursion
        if (seen.has(obj)) {
            return seen.get(obj);
        }
        
        // Create a copy of the object or array
        let copy = Array.isArray(obj) ? [] : {};
        
        // Store the copy in the Map before processing further to handle cyclic references
        seen.set(obj, copy);
        
        // Recursively process each key/value pair, including inherited properties
        for (let key in obj) {
            // Replace `undefined` with an empty object
            if (obj[key] === undefined) {
                copy[key] = {};
            } else {
                // Recursively process the value
                copy[key] = replaceUndefined(obj[key], seen);
            }
        }
        return copy;
    }
    
    // Return the value if it's not an object (base case)
    return obj;
}

function printJSObjectTree(obj, indent = 0) {
    // Create a string of spaces for indentation
    const indentString = ' '.repeat(indent);

    // Check if the current value is an object and not null
    if (obj && typeof obj === 'object') {
        // If it's an array, print each element
        if (Array.isArray(obj)) {
            console.log(indentString + '[Array]');
            obj.forEach((item, index) => {
                console.log(indentString + `  [${index}]`);
                printJSObjectTree(item, indent + 4);
            });
        } else {
            // If it's an object, print each key/value pair
            console.log(indentString + '{Object}');
            for (let key in obj) {
                if (true) {
                    console.log(indentString + `  ${key}:`);
                    printJSObjectTree(obj[key], indent + 4);
                }
            }
        }
    } else {
        // If it's not an object, just print the value
        console.log(indentString + obj);
    }
}

function sanitizeKeydownEvent(kde) {
    return {
        key: kde.key,
	metaKey: kde.metaKey,
	ctrlKey: kde.ctrlKey,
	shiftKey: kde.shiftKey,
	altKey: kde.altKey
    }

}
function storeModelAndView(m, v) {
    theModel = m;
    theView = v;
    croquetInitDone = true;
}

function newspeakFragmentData(fid, data) {
    return {fid: fid, data: data}
}

/* A CodeMirror change record, as published: where, and what was put there.
   NOT what was removed - CodeMirror records the deleted text too, and for
   select-all-and-paste that is the whole old document. Nothing reads it. */
function nsCodeMirrorChange(change) {
    return {from: nsCursorPos(change.from.ch, change.from.line),
	    to:  nsCursorPos(change.to.ch, change.to.line),
	    text: change.text
	   }
}

/* Editors publish EDITS, never text (newspeak
   CROQUET_EDITOR_DIFF_SYNC_DESIGN_2026-09-18.md). Until 2026-09-18 every change
   event carried the editor's full text; over 8KB each one took the Data-API
   detour, about a second, strictly in order, and typing in a large class source
   lagged without bound.

   What replaces the text is the SHADOW: per editor, the document as the ordered
   event stream defines it. Every client applies every change event to it, in
   session order, its own echoes included, so the shadows are identical
   everywhere by construction - the invariant that a full-text setValue on every
   client used to buy. Synchronized responses read the shadow; the visible
   editor of the client that is typing may be ahead of it.

   A CodeMirror.Doc understands the same positions and the same replaceRange as
   the editor. The shadows live HERE, in JavaScript, keyed by fragment id (which
   survives same-kind adoption), rather than being driven by alien sends from
   Newspeak, whose call semantics differ between psoup and NS2JS. */
const nsShadows = new Map();

// Diagnostics: the last few hundred shadow operations, for the probes and the console.
const nsShadowLog = [];
function nsShadowNote(op, fid, detail) {
    nsShadowLog.push(op + ' ' + fid + ' ' + detail);
    if (nsShadowLog.length > 400) nsShadowLog.splice(0, 200);
}

function nsShadowInit(fid, text) {
    nsShadowNote('init', fid, 'len=' + (text == null ? 0 : String(text).length) + (nsShadows.has(fid) ? ' (replaces len=' + nsShadows.get(fid).getValue().length + ')' : ''));
    nsShadows.set(fid, new CodeMirror.Doc(text == null ? '' : String(text)));
    return true;
}

// From the visible editor's text, without taking the text through Newspeak.
function nsShadowInitFrom(fid, cm) { return nsShadowInit(fid, cm.getValue()); }

function nsShadowHas(fid) { return nsShadows.has(fid); }

/* ------------------------------------------- the SELECTION OF RECORD

   A synchronized command may READ the selection: "Evaluate Selection" does
   (Debugging.ns evaluateResponse), and like every synchronized action it runs
   on every client. Until multiple cursors that worked by accident -- every
   client held the same selection, because a remote one was applied as its own.
   That is exactly the behaviour multiple cursors removes, and removing it
   stopped Evaluate Selection working anywhere but the client that invoked it
   (typing-test's syncRandom phase caught it, 2026-09-22).

   So the selection a COMMAND reads is kept here, deterministically, exactly as
   the shadow keeps the text a command reads. The range is published only at the
   moments a command might be about to read it -- on blur, and before a keydown
   action -- never on a caret move, so presence keeps its volume win. Every
   client stores it, and the TEXT is computed from the SHADOW document, so every
   client answers the same string at the same event position no matter what its
   own user has selected meanwhile.

   The visible editor's selection is never touched. That is the user's cursor,
   and it is now theirs alone. */
const nsShadowSels = new Map();

function nsShadowSelSet(fid, sel) {
    if (!sel || !sel.anchor || !sel.head) return false;
    nsShadowSels.set(fid, {anchor: sel.anchor, head: sel.head});
    return true;
}

function nsShadowSelHas(fid) { return nsShadowSels.has(fid); }

// Empty when nothing is selected, so the caller falls back to the current
// line exactly as it always did.
function nsShadowSelText(fid) {
    const doc = nsShadows.get(fid), sel = nsShadowSels.get(fid);
    if (!doc || !sel) return '';
    const a = sel.anchor, h = sel.head;
    const forward = a.line < h.line || (a.line === h.line && a.ch <= h.ch);
    return doc.getRange(forward ? a : h, forward ? h : a);
}

function nsShadowDrop(fid) { if (nsShadows.has(fid)) nsShadowNote('drop', fid, ''); nsShadowSels.delete(fid); return nsShadows.delete(fid); }

// null when there is no shadow: the caller falls back to the visible editor.
function nsShadowText(fid) {
    const doc = nsShadows.get(fid);
    return doc ? doc.getValue() : null;
}

function nsReplaceRanges(target, changes, origin) {
    for (const c of changes) {
	target.replaceRange(c.text.join('\n'), c.from, c.to, origin);
    }
}

// changes: the records of one published event, each relative to the document
// the one before it left. Answers false when there is no shadow to apply to.
function nsShadowApply(fid, changes) {
    const doc = nsShadows.get(fid);
    if (!doc) { nsShadowNote('apply-NO-SHADOW', fid, ''); return false; }
    nsReplaceRanges(doc, changes, 'croquet');
    nsShadowNote('apply', fid, changes.length + ' record(s) -> len=' + doc.getValue().length);
    return true;
}

// A PROGRAMMATIC partial edit (an untagged replaceSelection: an evaluation's
// result put into the text) reaches the shadow as the raw CodeMirror record.
// Every client makes it for itself, in lockstep, so it is never published.
function nsShadowApplyOne(fid, change) {
    const doc = nsShadows.get(fid);
    if (!doc) return false;
    doc.replaceRange(change.text.join('\n'), change.from, change.to, 'croquet');
    return true;
}

// The same records applied to a VISIBLE editor, as one operation, tagged
// 'croquet' so that the publishing hooks leave them alone. CodeMirror keeps
// this client's own cursor where it belongs.
function nsApplyChanges(cm, changes) {
    cm.operation(() => nsReplaceRanges(cm, changes, 'croquet'));
    return true;
}

function nsShadowMatches(fid, cm) {
    const doc = nsShadows.get(fid);
    return !!doc && doc.getValue() === cm.getValue();
}

// Bring a visible editor back to the shadow - after another client's edits
// arrived while this one had edits of its own in flight. Local, no network.
// Answers whether anything had to change.
function nsResyncFromShadow(fid, cm) {
    const doc = nsShadows.get(fid);
    if (!doc) return false;
    const text = doc.getValue();
    if (cm.getValue() === text) return false;
    const cursor = cm.getCursor();
    cm.setValue(text);
    cm.setCursor(cursor, null, {origin: 'croquet', scroll: false});
    return true;
}

// This client's clock, in ms, for LOCAL decisions only (how long an echo has
// been awaited); it must never reach replicated state. Both take an argument
// because Newspeak cannot call a JavaScript function of none.
function nsNowPlus(ms) { return Date.now() + ms; }
function nsIsPast(deadline) { return Date.now() > deadline; }

// The records of one flush window, per editor, not yet published. Kept here,
// by fragment id, so that same-kind adoption needs no handoff.
const nsPendingEdits = new Map();
function nsPendingAdd(fid, change) {
    let list = nsPendingEdits.get(fid);
    if (!list) { list = []; nsPendingEdits.set(fid, list); }
    list.push(nsCodeMirrorChange(change));
    return list.length;
}
function nsPendingHas(fid) { return nsPendingEdits.has(fid); }
function nsPendingDrop(fid) { return nsPendingEdits.delete(fid); }
// Answers the records (an empty array when there are none) and forgets them.
function nsPendingTake(fid) {
    const list = nsPendingEdits.get(fid) || [];
    nsPendingEdits.delete(fid);
    return list;
}

// An event in the edit format (changes), as opposed to the full-text format
// of sessions recorded before 2026-09-19 (textBeingAccepted + change).
function nsIsEditEvent(e) { return !!e && Array.isArray(e.changes); }

/* One published edit event applied to a VISIBLE editor that did not send it:
   the records, as one operation.

   The sender's selection is NOT applied. Until multiple cursors (2026-09-21) it
   was, which is why every participant shared one cursor: a remote selection
   became the receiving client's own. A remote caret is now DRAWN instead, off
   the ephemeral presence channel (nsPresenceDraw), and this client's own cursor
   is left where its user put it. An event recorded before the change still
   carries e.selection; ignoring it is safe for lockstep by the same argument
   that let the sender skip its own echo -- applying a selection sets the
   visible editor's selection and nothing else: no response, no render, no
   minted ids. */
function nsApplyEdits(cm, e) {
    cm.operation(() => {
	nsReplaceRanges(cm, e.changes, 'croquet');
    });
    return true;
}

/* The payload of one published edit event: the records, and who sent them.

   It no longer carries the sender's selection. Carrying it put every caret
   move a user made onto the SYNCHRONIZED stream, where publishEventAndData
   calls addEvent and the event is retained in newspeakEvents and persisted
   forever -- and the only thing that read it was the code that made everybody
   share one cursor. Carets now travel on the ephemeral presence channel, which
   retains nothing, so multiple cursors cost the session LESS than one did. */
function nsCodeMirrorEdits(changes, sender, seq) {
    return {changes: changes, sender: sender, seq: seq};
}

// The payload of the selection of record (see nsShadowSelSet). Read at
// publication, when the editor holds exactly the document the records lead to.
function nsCurrentSelection(cm, sender) {
    const r = cm.listSelections()[0];
    return {anchor: nsSelectionPos(r.anchor), head: nsSelectionPos(r.head), sender: sender};
}

/* A selection position always goes out with a NUMERIC column. CodeMirror lets a
   column be left out to mean "end of line" (its own selectAll builds
   Pos(lastLine) with no ch), and an undefined value does not survive
   publication: replaceUndefined turns it into {}. In practice CodeMirror
   reports clipped positions to beforeSelectionChange, so this is a guard, not
   a fix for anything observed: a column past the end is clipped to the end of
   the line, and IS a number. */
const NS_END_OF_LINE = 1000000000;
function nsSelectionPos(p) {
    return {line: p.line, ch: (typeof p.ch === 'number') ? p.ch : NS_END_OF_LINE};
}

function nsCodeMirrorSelectionChange(change) {
    return {anchor: nsSelectionPos(change.ranges[0].anchor),
	    head: nsSelectionPos(change.ranges[0].head)};
}

/* ---------------------------------------------------------------- presence

   Multiple cursors (CROQUET_PRESENCE_DESIGN_2026-09-21.md). Each participant
   has at most ONE presence record: the editor they are focused in (layer a)
   and their caret or selection inside it (layer b). A focus change MOVES that
   record; it never adds a second cursor for the same participant.

   Nothing here is ever recorded. The model's presence handler republishes
   without addEvent, exactly like the dormant mouse family, so presence crosses
   the reflector, reaches every client, and leaves newspeakEvents untouched.
   That matters because the reflector's limit is retained-message VOLUME since
   the last snapshot (REQU_SNAPSHOT 60000, MAX_MESSAGES 100000), not a rate.

   Presence is drawn HERE, in raw DOM, and never through Hopscotch. Fragment
   ids are minted from per-type counters and ARE the Croquet event addresses,
   so a presenter tree whose shape varied with client-local state would diverge
   the session (chat-id-divergence-probe.js asserts it does not). markText and
   setBookmark touch only CodeMirror's own decoration layer, and the echo probe
   showed that neither publishes anything. */

// viewId -> {fid, anchor, head, marks}. Remote participants only; this
// client's own caret is the real one CodeMirror already draws.
const nsPresence = new Map();

/* fid -> the VISIBLE CodeMirror of that editor. No fragment id reaches the
   DOM, so the glue cannot find an editor on its own. Kept current by
   HopscotchForCroquet's CodeMirrorFragment: createVisual and
   updateVisualsFromSameKind: register, noticeDisposal drops. Registering at
   shadow creation instead would go stale, because an adopting fragment keeps
   the lineage's id but builds a NEW editor while the shadow is left alone.
   Unlike the shadow, this IS dropped at disposal: the visible editor is gone. */
const nsEditors = new Map();

function nsEditorRegister(fid, cm) {
    nsEditors.set(fid, cm);
    // A participant may already be sitting in this editor: an editor rebuilt
    // by a re-render must come back with the cursors it had.
    nsPresenceRedraw();
    return true;
}

function nsEditorDrop(fid) {
    // The marks belong to the departing editor's document. Forget them, or a
    // later redraw would clear marks that by then belong to another editor.
    for (const r of nsPresence.values()) if (r.fid === fid) r.marks = [];
    return nsEditors.delete(fid);
}

// Client-local rendering, so this does not have to agree between clients --
// but it costs nothing to make it agree, and a participant keeps one colour.
function nsPresenceHue(viewId) {
    let h = 0;
    for (let i = 0; i < viewId.length; i++) h = (h * 31 + viewId.charCodeAt(i)) >>> 0;
    return h % 360;
}

function nsPresenceCaretWidget(viewId, hue) {
    const el = document.createElement('span');
    el.className = 'ns-presence-caret';
    el.style.cssText = 'position:relative;display:inline-block;width:0;';
    const bar = document.createElement('span');
    bar.style.cssText = 'position:absolute;top:-0.1em;height:1.2em;left:-1px;width:2px;'
	+ 'background:hsl(' + hue + ',70%,45%);';
    bar.title = 'participant ' + viewId.slice(0, 6);
    el.appendChild(bar);
    return el;
}

function nsPresenceClear(r) {
    for (const m of r.marks) { try { m.clear(); } catch (err) { /* editor gone */ } }
    r.marks = [];
}

function nsPresenceDraw(viewId, r) {
    const cm = nsEditors.get(r.fid);
    if (!cm || !r.head) return;
    const hue = nsPresenceHue(viewId);
    const a = r.anchor, h = r.head;
    if (a && (a.line !== h.line || a.ch !== h.ch)) {
	const forward = a.line < h.line || (a.line === h.line && a.ch <= h.ch);
	r.marks.push(cm.markText(forward ? a : h, forward ? h : a,
				 {css: 'background:hsla(' + hue + ',70%,55%,0.28)'}));
    }
    // insertLeft so that text typed AT a remote caret lands after it rather
    // than pushing the caret along.
    r.marks.push(cm.setBookmark(h, {widget: nsPresenceCaretWidget(viewId, hue), insertLeft: true}));
}

// Layer (a): a ring around each editor somebody is focused in, nested when
// several are. The wrapper element is CodeMirror's own, outside the presenter
// tree.
function nsPresenceDrawFocus() {
    for (const cm of nsEditors.values()) {
	const w = cm.getWrapperElement();
	if (!w) continue;
	const rings = [];
	for (const [viewId, r] of nsPresence) {
	    if (nsEditors.get(r.fid) === cm) {
		rings.push('inset 0 0 0 ' + (2 * (rings.length + 1)) + 'px hsl('
			   + nsPresenceHue(viewId) + ',70%,45%)');
	    }
	}
	w.style.boxShadow = rings.join(', ');
    }
}

/* Every cursor update for one arriving event goes inside cm.operation, for
   every editor touched: measured, an un-batched create+clear cycle cost 41.2ms
   on a FORTY-line document and 1.6ms inside an operation. Batching is a
   correctness-of-performance requirement here, not a refinement. The redraw
   itself is coalesced into a promise turn so that a burst of arrivals repaints
   once. */
let nsPresenceRedrawPending = false;

function nsPresenceRedraw() {
    if (nsPresenceRedrawPending) return true;
    nsPresenceRedrawPending = true;
    Promise.resolve().then(() => {
	nsPresenceRedrawPending = false;
	try { nsPresenceRedrawNow(); }
	catch (err) { console.error('Presence redraw failed:', err); }
    });
    return true;
}

function nsPresenceRedrawNow() {
    // Nested operations, one per live editor: a record's OLD marks may live in
    // a different editor from its new ones, and both must batch.
    const cms = Array.from(new Set(nsEditors.values()));
    const body = () => {
	for (const [viewId, r] of nsPresence) {
	    nsPresenceClear(r);
	    nsPresenceDraw(viewId, r);
	}
	nsPresenceDrawFocus();
    };
    const nest = i => (i === cms.length) ? body() : cms[i].operation(() => nest(i + 1));
    nest(0);
}

function nsPresenceChanged(p) {
    // Our own record would draw a second caret on top of the real one.
    if (!p || !p.viewId || p.viewId === localViewId) return;
    let r = nsPresence.get(p.viewId);
    if (!r) { r = {fid: null, anchor: null, head: null, marks: []}; nsPresence.set(p.viewId, r); }
    r.fid = p.fid;
    r.anchor = p.anchor;
    r.head = p.head;
    nsPresenceRedraw();
}

// A participant left. No heartbeat and no timeout: the model hears view-exit
// from Croquet itself (see viewExited).
function nsPresenceGone(viewId) {
    const r = nsPresence.get(viewId);
    if (!r) return;
    nsPresenceClear(r);
    nsPresence.delete(viewId);
    nsPresenceRedraw();
}

// View ids do not survive a snapshot restore, and the view constructor runs
// again on one. Records kept across it would be cursors for nobody.
function nsPresenceReset() {
    for (const r of nsPresence.values()) nsPresenceClear(r);
    nsPresence.clear();
    nsPresenceRedraw();
    return true;
}

function nsPresenceCount() { return nsPresence.size }

/* Outbound. A focus change goes out AT ONCE -- it is rare, bounded by how fast
   a person navigates. A caret movement is DEBOUNCED: it goes out only once the
   caret has come to REST, so continuous typing publishes nothing at all and a
   pause publishes one event. Traffic is therefore proportional to pauses, not
   to keystrokes, which is the whole reason presence can afford to exist (see
   the volume limit above). An unchanged record publishes nothing. */
const NS_PRESENCE_DWELL_MS = 300;
let nsPresenceDwellTimer = null;
let nsPresenceLastSent = '';

function nsPresenceSend(fid, anchor, head) {
    const p = {viewId: localViewId, fid: fid, anchor: anchor, head: head};
    const key = JSON.stringify(p);
    if (key === nsPresenceLastSent) return false;
    nsPresenceLastSent = key;
    nsPublish('nspresence_', 'presence_post', p);
    return true;
}

function nsPresenceCancelDwell() {
    if (nsPresenceDwellTimer !== null) {
	clearTimeout(nsPresenceDwellTimer);
	nsPresenceDwellTimer = null;
    }
    return true;
}

// The caret moved inside the editor the user is already in. The selection is
// read when the timer fires, not now: what is worth publishing is where the
// caret came to rest.
function nsPresenceCaret(fid, cm) {
    nsPresenceCancelDwell();
    nsPresenceDwellTimer = setTimeout(() => {
	nsPresenceDwellTimer = null;
	try {
	    const r = cm.listSelections()[0];
	    nsPresenceSend(fid, nsSelectionPos(r.anchor), nsSelectionPos(r.head));
	} catch (err) { console.warn('Presence caret publish skipped:', err); }
    }, NS_PRESENCE_DWELL_MS);
    return true;
}

// The user moved INTO this editor. Published immediately, folding in any caret
// update still waiting in the dwell timer.
function nsPresenceFocus(fid, cm) {
    nsPresenceCancelDwell();
    const r = cm.listSelections()[0];
    return nsPresenceSend(fid, nsSelectionPos(r.anchor), nsSelectionPos(r.head));
}

/* CodeMirror's own selectAll command - Cmd-A, and execCommand('selectAll') -
   sets the selection with NO origin, so to the publishing hook
   (HopscotchForCroquet CodeMirrorFragment>>respondToBeforeSelectionChange:) it
   looked like a programmatic operation and stayed on the client that pressed
   it, while a mouse or shift-arrow selection ('*mouse', '+move') is published.
   A following synchronized Evaluate Selection then ran on that client alone
   (found by the determinism probe, 2026-09-17). The command is replaced, once,
   by one that tags its selection '*selectAll' and gives its end an explicit
   column (see nsSelectionPos). Done here, in JavaScript, so that both
   platforms run the same code. Answers whether CodeMirror was there to patch. */
function nsPatchSelectAll() {
    if (typeof CodeMirror === 'undefined' || !CodeMirror.commands) return false;
    if (!CodeMirror.commands.__nsSelectAllPublishes) {
	CodeMirror.commands.selectAll = function (cm) {
	    const last = cm.lastLine();
	    cm.setSelection(CodeMirror.Pos(cm.firstLine(), 0), CodeMirror.Pos(last, cm.getLine(last).length),
			    {origin: '*selectAll', scroll: false});
	};
	CodeMirror.commands.__nsSelectAllPublishes = true;
    }
    return true;
}

function nsPopstateData(event){
    return {state: event.state}
}

function nsCursorPos(ch, line) {
    return {ch: ch, line: line}
}

function nsCodeMirrorData(textBeingAccepted, change) {
    return {
	textBeingAccepted: textBeingAccepted,
	change: change
    }
}


function nsTextEditorData(textBeingAccepted, selectionStart, selectionEnd) {
    return {
	textBeingAccepted: textBeingAccepted,
	selectionStart: selectionStart,
	selectionEnd: selectionEnd
    }
}

function fileish(fd) {
    /* Why not just create a File object? Because the File API is not invertible; you cannot pass it the webkitRelativePath property. On the other hand,
some APIs we use (like JSZip) insist on taking File. So we probably will scrap this code. */
    buffer = fd.arrayBuff;
    
    return {
	name: fd.name,
	type: fd.type,
	lastModified: fd.lastModified,
	webkitRelativePath: fd.webkitRelativePath,
        arrayBuffer: function() {
            return Promise.resolve(buffer);
        },
        bytes: function() {
            return Promise.resolve(new Uint8Array(buffer));
        },
        slice: function(start = 0, end = buffer.byteLength) {
            const slicedBuffer = buffer.slice(start, end);
            return Promise.resolve(slicedBuffer);
        },
        stream: function() {
            const readableStream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array(buffer));
                    controller.close();
                }
            });
            return Promise.resolve(readableStream);
        },
        text: function() {
            const decoder = new TextDecoder();
            const text = decoder.decode(buffer);
            return Promise.resolve(text);
        }
    };
}

// The number of the last event processed by this client
var lastProcessedEvent = 0;

// convenience method to increment the processed event count. Easier to call from Newspeak.
function eventProcessed() {
    lastProcessedEvent++;
}

/* 
A map describing all the subscription handlers Newspeak has to Croquet events. 
Each entry lists the scope, event spec and handler for a given subscription. This is needed, so that we can replay them when Croquet creates a new view, which it does when it restores from a snapshot. At that point, all our existing subscriptions are gone, and we have to resubscribe. See replaySubscriptions()
*/
var newspeakSubscriptions = new Map();

function replaySubscriptions() {
    for (let s of newspeakSubscriptions.values()){
	theView.subscribe(s.scope, s.eventSpec, s.handler);
    }
}

/* Large-payload detour.

   The Croquet client SILENTLY DROPS any reflector message whose payload exceeds
   16KB (PAYLOAD_LIMIT_MAX in controller.js, with a console.warn). The event then
   reaches no model, no history, and no client's handler -- including the
   sender's, whose DOM already shows the local edit. Since the editor fragments
   publish their full buffer text on every keystroke, one large-enough editor
   (e.g. a document's raw view) permanently desynchronized the session at the
   first oversized keystroke.

   The cure is the one files already use (see FileChooserFragment in
   HopscotchForCroquet.ns): store the payload with the session Data API -- which
   puts the encrypted bytes on the file server -- and publish only the returned
   handle. On dispatch, fetch and decode before invoking the subscriber. Handles
   serialize through events, the model's event history and snapshots, so replay
   and late joiners work unchanged.

   Ordering: store and fetch are asynchronous, and editor events carry the full
   text, so applying a stale event after a newer one would regress the buffer.
   Both directions are therefore serialized through FIFO promise chains: a
   publish waits for the stores of all earlier publishes, and a dispatch waits
   for the fetches of all earlier dispatches. Events arrive at human input rate,
   so the queues cost nothing.

   Exemption: payloads that already contain DataHandles (the file events). A
   handle's fields live under Symbol keys, invisible to JSON, so a JSON detour
   would destroy it. Those payloads are file METADATA and stay far below the
   cap regardless. */

const NS_DETOUR_LIMIT = 8 * 1024;  // half of Croquet's hard 16KB cap, for margin

function nsIsDataHandle(x) {
    if (!x || typeof x !== 'object') return false;
    if (typeof Croquet !== 'undefined' && Croquet.Data) {
	if (x instanceof Croquet.Data) return true;
	// Duck-type fallback: toId() answers a non-empty id only for a real
	// handle; anything else returns '' or throws on the malformed URL.
	try { return Croquet.Data.toId(x) !== ''; } catch (e) { return false; }
    }
    return false;
}

function nsContainsDataHandle(x, depth = 0) {
    if (!x || typeof x !== 'object' || depth > 8) return false;
    if (nsIsDataHandle(x)) return true;
    for (const k in x) {
	if (nsContainsDataHandle(x[k], depth + 1)) return true;
    }
    return false;
}

/* Replicated randomness (see HopscotchForCroquet.ns Hopscotch>>syncRandom).
   A mulberry32 PRNG seeded from the session id, so every client starts from
   the same state. It stays replicated under one DISCIPLINE: draw from it only
   inside synchronized (Croquet-dispatched) event handlers, which run in
   identical order on every client and under replay. Croquet's own model-side
   Math.random patch is unavailable to us because our state mutates view-side
   (see the architecture comment in HopscotchForCroquet.ns). */
var nsSyncRandomState = 0;
var nsSyncRandomSeeded = false;

function nsSyncRandomSeed(sessionId) {
    // FNV-1a over the session id string.
    let h = 0x811c9dc5;
    for (let i = 0; i < sessionId.length; i++) {
	h ^= sessionId.charCodeAt(i);
	h = Math.imul(h, 0x01000193) >>> 0;
    }
    nsSyncRandomState = h >>> 0;
}

function nsSyncRandom() {
    nsSyncRandomState = (nsSyncRandomState + 0x6D2B79F5) >>> 0;
    let z = nsSyncRandomState;
    z = Math.imul(z ^ (z >>> 15), z | 1) >>> 0;
    z = (z ^ (z + Math.imul(z ^ (z >>> 7), z | 61))) >>> 0;
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
}

var nsPublishChain = Promise.resolve();

// The single outbound funnel: HopscotchForCroquet's publish:event:data: calls
// this instead of theView.publish directly.
// A synchronized-inbox post (HopscotchForCroquet synchronizedInbox:post:payload:):
// input that reached ONE client from outside the session, to be recorded once
// per (topic, id) by the model and applied everywhere from the record. The id
// travels beside the envelope's data, not inside it, so the model can read it
// even when the text has been detoured for size.
function nsSyncInboxPost(topic, id, text) {
    nsPublish('nssyncinbox_', 'syncInbox_post', {fid: topic, id: String(id), data: text});
}

function nsPublish(scope, eventSpec, data) {
    nsPublishChain = nsPublishChain.then(async () => {
	try {
	    if (!theView || !theView.session) {
		// The view is detached (rate-limit disconnect, dormancy). The
		// session will replay history on rejoin; publishing into the
		// void would only throw from session.data below.
		console.warn('nsPublish (' + scope + ' ' + eventSpec + ') dropped: view detached');
		return;
	    }
	    let payload = data;
	    // Only {fid, data} envelopes can carry something big; bare payloads
	    // (button clicks etc.) are fragment ids and stay tiny.
	    const isEnvelope = data && typeof data === 'object'
		  && 'fid' in data && 'data' in data;
	    if (isEnvelope
		&& JSON.stringify(data).length > NS_DETOUR_LIMIT
		&& !nsContainsDataHandle(data.data)) {
		const bytes = new TextEncoder().encode(JSON.stringify(data.data));
		const handle = await theView.session.data.store(bytes.buffer);
		// Keep every other field of the envelope (an inbox post carries its
		// message id beside the data, and the model needs it visible).
		payload = Object.assign({}, data, {data: {__nsDetouredPayload: true, handle: handle}});
	    }
	    // The publisher's label rides along for the divergence alarm's label
	    // check (nsCheckLabel): the model records it beside the event. A bare
	    // fragment id becomes {fid, label, bare: true}; the model's
	    // publishEvent unwraps it (nsBareFid). No label registered (a
	    // coordinated fetch, an inbox post, an old vfuel): payload unchanged.
	    const fid = isEnvelope ? data.fid : (typeof data === 'string' ? data : null);
	    const label = fid === null ? undefined : nsFragmentLabels.get(scope + fid);
	    if (label !== undefined) {
		payload = isEnvelope ? Object.assign({}, payload, {label: label})
		                     : {fid: data, label: label, bare: true};
	    }
	    theView.publish(scope, eventSpec, payload);
	} catch (err) {
	    console.error('nsPublish (' + scope + ' ' + eventSpec + ') failed; event not sent:', err);
	}
    });
}

var nsDispatchChain = Promise.resolve();

// Resolve a possibly-detoured event payload: fetch and decode if it is a
// handle envelope, otherwise pass it through. Shared by live dispatch and
// replay.
async function nsResolvePayload(e) {
    if (e && e.__nsDetouredPayload) {
	if (!theView || !theView.session) {
	    throw Error('view detached; cannot fetch detoured payload');
	}
	const buffer = await theView.session.data.fetch(e.handle);
	return JSON.parse(new TextDecoder().decode(buffer));
    }
    return e;
}

// The single inbound funnel: HopscotchForCroquet's
// subscribeFragment:scope:eventSpec:handler: calls this. It records the wrapped
// handler in newspeakSubscriptions -- so resubscription after a snapshot
// restore (replaySubscriptions) goes through the same wrapper -- and subscribes
// it. The RAW handler is recorded too: replayEvents must invoke handlers
// inline from its own chain thunks (see there), where calling the wrapped form
// would re-enqueue and decouple lookup order from execution order.
// Coordinated-fetch answers that arrived before anything was listening for
// them. A subscription for such a key is created when the APPLICATION issues
// that request, and it legitimately can come later than the recorded answer:
// the construct that issues it may sit in deferred content, which realizes
// across animation frames. Waiting for it inside the dispatch chain is not an
// option -- the chain is what delivers the events that drive the realization,
// so waiting there starves the thing being waited for, and one unmatched
// answer stalls every answer behind it. So the answer is kept here instead,
// and handed over the moment its subscriber registers. Keyed exactly as
// newspeakSubscriptions is, and cleared on delivery: each answer is consumed
// once.
const nsPendingCoordAnswers = new Map();

// ---- Fragment-id minting ledger (diagnostic) --------------------------------
//
// Every synchronized fragment takes its Croquet event address from a per-type
// counter incremented at construction, so clients agree on which widget an
// event refers to ONLY if they construct fragments in the same order and
// number (CROQUET_SCOPED_FRAGMENT_IDS_2026-08-18.md). A client that builds one
// extra widget skews every later id on that counter, and the failure surfaces
// much later and somewhere else -- as "no subscriber for nsbutton_/533", or as
// a click landing on the wrong widget.
//
// This records the minting sequence so two clients can be diffed directly: the
// first index at which their ledgers disagree IS the divergence, and the entry
// names the type and the presenter that was being built. Without it the only
// evidence is a consequence hundreds of events downstream, which is how this
// class of bug has been debugged so far -- badly.
//
// OFF by default. Recording costs a bridge crossing per fragment construction,
// and an IDE builds thousands per render, so this is not something to impose on
// every build. Off costs nothing at all: HopscotchForCroquet reads the flag once
// into a lazy slot, so a disabled ledger makes no crossings.
//
// Because it is read once, before the first fragment exists, it cannot be turned
// on from the console mid-session -- enable it and reload:
//     localStorage.setItem('ns_mint_ledger', 'on')
// or put &mintLedger=on in the page URL (what the probes do).
var nsMintLedgerOn = (function () {
    try { if (/[?&]mintLedger=on\b/.test(location.search)) return true } catch (e) {}
    try { return localStorage.getItem('ns_mint_ledger') === 'on' } catch (e) { return false }
})();
const NS_LEDGER_CAP = 100000;
const nsIdLedger = [];
const nsMintContext = [];
let nsLedgerTruncated = false;

function nsPushMintContext(label) { nsMintContext.push(label); }
function nsPopMintContext(ignored) { nsMintContext.pop(); }

function nsRecordMint(type, ordinal, scopePath) {
    if (nsIdLedger.length >= NS_LEDGER_CAP) { nsLedgerTruncated = true; return }
    nsIdLedger.push({t: type, o: ordinal, s: scopePath || '',
                     c: nsMintContext.length ? nsMintContext[nsMintContext.length - 1] : ''});
}

// Diffing API. A long session mints tens of thousands of ids, far too many to
// ship over CDP in one value, so: compare block hashes to find the first
// differing block, then slice just that block.
function nsLedgerCount() { return nsIdLedger.length }

function nsLedgerBlockHashes(step) {
    const n = step || 500, out = [];
    let h = 0x811c9dc5;
    for (let i = 0; i < nsIdLedger.length; i++) {
        const e = nsIdLedger[i], str = e.t + '/' + e.o + '/' + e.s + '/' + e.c;
        for (let j = 0; j < str.length; j++) { h ^= str.charCodeAt(j); h = (h * 0x01000193) >>> 0 }
        if ((i + 1) % n === 0) out.push({i: i + 1, h: h});
    }
    out.push({i: nsIdLedger.length, h: h});
    return out;
}

function nsLedgerSlice(from, to) { return nsIdLedger.slice(from, to) }

// Per-type totals -- the cheap top-level check, and what a live client can be
// asked for without shipping anything large.
function nsLedgerTotals() {
    const m = {};
    for (const e of nsIdLedger) m[e.t] = (m[e.t] || 0) + 1;
    return {counts: m, total: nsIdLedger.length, truncated: nsLedgerTruncated};
}

function nsLedgerReset() { nsIdLedger.length = 0; nsLedgerTruncated = false }

// Replay pacing. Live, consecutive events are separated by real time, so
// everything an event's handler sets in motion asynchronously -- the promise
// hops between a chat's Send and its coordinated completion request, a
// render's deferred content -- has run before the next event arrives. The
// replay chain is promise-driven, so without a pause those hops interleave
// with the dispatch of the FOLLOWING recorded events: a request went out after
// the recorded answer to it had already been dispatched ("holding early
// answer"), the UI passed through its states in a different order than the
// original, and the fragment ordinals drifted -- observed as orphaned
// keystrokes for nscodemirror_/21 right after a held answer (2026-09-13).
// One macrotask drains every promise continuation the handler spawned; one
// animation frame lets deferred content take its first step. ~17ms per event.
//
// A page that is not being painted - a background tab, a minimized or covered
// window, one on another desktop - gets NO animation frames, and its timers
// are throttled to one a second (one a minute after five minutes). A joiner
// in that state never got past its first recorded event (2026-09-17). There
// is nothing to pace for there either: Hopscotch drains a hidden page's
// deferred content whole, in a promise turn right after the handler
// (HopscotchForHTML5>>nextFrameDo:ifNoFrame:). So a hidden page takes one
// macrotask, from a MessageChannel, which is not throttled. A painted page
// races its frame against a timer, in case it is hidden while it waits.
function nsMacrotask() {
    if (typeof MessageChannel !== 'function') return new Promise(r => setTimeout(r, 0));
    return new Promise(r => {
	const c = new MessageChannel();
	c.port1.onmessage = () => { c.port1.close(); r(); };
	c.port2.postMessage(0);
    });
}

function nsPageIsPainted() {
    return typeof requestAnimationFrame === 'function' &&
	!(typeof document !== 'undefined' && document.hidden);
}

function nsReplayPace() {
    if (!nsPageIsPainted()) return nsMacrotask();
    return new Promise(r => setTimeout(r, 0)).then(() => new Promise(r => {
	let settled = false;
	const once = () => { if (!settled) { settled = true; r(); } };
	requestAnimationFrame(once);
	setTimeout(once, 250);
    }));
}

/* Divergence alarm.

   The invariant every synchronized fragment rests on: a recorded event's
   address (scope + fragment id + event kind) names a live, subscribed fragment
   on EVERY client. When a client has minted ids in a different order, an event
   lands on a fragment that is not there - and until now that was silent live:
   Croquet delivers to no one, the client's state quietly stops matching, and
   the failure surfaces hundreds of events later as a dead chat, debugged
   backwards. (Replay had its own "no subscriber" warning; this is the live
   counterpart.)

   The check is per event and deterministic - no digests, no timing races
   between concurrent users. The root model tells its own view about every
   event it records (nsEventRecorded, a local model-to-view publish: nothing
   crosses the reflector). The view counts how many events it EXPECTS per
   address and how many were actually DELIVERED to a handler; when, after a
   bounded wait for deferred realization, delivered lags expected, it reports
   the event: index, address, and whether the fragment was ever here (retired -
   a late event for something this client legitimately disposed of, e.g. a
   click racing a navigation - is a warning, not a divergence). nsDivergences
   keeps the reports for the probes. */
const nsExpectedDeliveries = new Map(), nsActualDeliveries = new Map();
const nsRetiredKeys = new Set();
const nsDivergences = [];
const NS_DELIVERY_WAIT_MS = 15000;

/* The alarm's second half: the label check. The delivery count above is
   silent when a fragment of the SAME kind happens to sit at the address -
   ids shifted by one inside a presenter, so a click recorded for Apply is
   delivered to Cancel (the ledger's finding of 2026-09-14). So each
   subscription registers what its fragment IS - its croquetLabel
   (HopscotchForCroquet): enclosing presenter, kind, and a button's or
   link's text - the publisher's label rides in the recorded event (nsPublish,
   publishEvent), and every client compares the two at the address on
   receipt: live from nsCheckDelivery once the event has been delivered,
   under replay from replayEvents before it is dispatched. Deterministic per
   event, like the count. Reported once, kind 'label'. An event recorded by a
   build without labels carries none and is not checked; nor is an address
   this client has no label for. Labels are kept for the session (an address
   is re-subscribed with its current label on every re-display; a retired
   one costs a few bytes). */
const nsFragmentLabels = new Map();   // subscriber scope (type marker + fid) -> label

// A bare payload as the model receives it: the fragment id itself, or the
// {fid, label, bare} wrapper nsPublish sends for a labelled publisher.
function nsBareFid(p) { return (p && typeof p === 'object' && p.bare) ? p.fid : p }
function nsBareLabel(p) { return (p && typeof p === 'object' && p.bare) ? p.label : undefined }

function nsCheckLabel(n, e, key) {
    if (e.label == null) return false;
    const mine = nsFragmentLabels.get(e.scope + e.fid);
    if (mine == null || mine === e.label) return false;
    nsDivergences.push({event: n, key: key, kind: 'label', scope: e.scope, fid: e.fid,
                        eventSpec: e.eventSpec, published: e.label, here: mine});
    console.error('Croquet DIVERGENCE: recorded event ' + n + ' (' + e.eventSpec + ' for ' +
        e.scope + e.fid + ') was published by "' + e.label + '" but the fragment at that ' +
        'address on this client is "' + mine + '": this client minted ids in a different ' +
        'order. Ledger (mintLedger=on) names the first differing mint; nsDivergences holds the report.');
    return true;
}

function nsNoteDelivered(key) {
    nsActualDeliveries.set(key, (nsActualDeliveries.get(key) || 0) + 1);
}

function nsCheckDelivery(n) {
    const e = theModel && theModel.newspeakEvents[n];
    if (!e) return;
    // A coordinated answer this client never asked for is benign (see replayEvents).
    if (e.scope === 'nscoordfetch_') return;
    const key = e.scope + e.fid + e.eventSpec;
    nsExpectedDeliveries.set(key, (nsExpectedDeliveries.get(key) || 0) + 1);
    const expected = nsExpectedDeliveries.get(key);
    const started = Date.now();
    const poll = () => {
        if ((nsActualDeliveries.get(key) || 0) >= expected) { nsCheckLabel(n, e, key); return }
        if (Date.now() - started < NS_DELIVERY_WAIT_MS) { setTimeout(poll, 250); return }
        const retired = nsRetiredKeys.has(key);
        const report = {event: n, key: key, kind: 'delivery', scope: e.scope, fid: e.fid, eventSpec: e.eventSpec,
                        retired: retired, expected: expected, delivered: nsActualDeliveries.get(key) || 0};
        nsDivergences.push(report);
        const where = 'recorded event ' + n + ' (' + e.eventSpec + ' for ' + e.scope + e.fid + ')';
        if (retired) {
            console.warn('Croquet: ' + where + ' arrived for a fragment this client had retired; ' +
                'harmless if every client retired it too (a click racing a navigation), ' +
                'a divergence if not');
        } else {
            console.error('Croquet DIVERGENCE: ' + where + ' was never delivered on this client - ' +
                'no fragment here is subscribed at that address, so this client minted ids in a ' +
                'different order (or lost the fragment). Ledger (mintLedger=on) names the first ' +
                'differing mint; nsDivergences holds the report.');
        }
    };
    setTimeout(poll, 250);
}

function nsDivergenceCount() { return nsDivergences.length }

// label (optional): the subscribing fragment's croquetLabel, registered for
// the address for the alarm's label check (nsCheckLabel); nothing else reads it.
function nsSubscribe(scope, eventSpec, handler, label) {
    const wrapped = e => {
	nsNoteDelivered(scope + eventSpec);
	nsDispatchChain = nsDispatchChain.then(async () => {
	    try {
		handler(await nsResolvePayload(e));
	    } catch (err) {
		console.error('Newspeak dispatch (' + scope + ' ' + eventSpec + ') failed; event skipped:', err);
	    }
	});
    };
    const key = scope + eventSpec;
    if (label != null) nsFragmentLabels.set(scope, label);
    newspeakSubscriptions.set(key,
	{scope: scope, eventSpec: eventSpec, handler: wrapped, raw: handler, label: label});
    theView.subscribe(scope, eventSpec, wrapped);
    // An answer that outran this subscription is waiting; deliver it now, in
    // the chain, so it keeps its place relative to everything after it.
    if (nsPendingCoordAnswers.has(key)) {
	const held = nsPendingCoordAnswers.get(key);
	nsPendingCoordAnswers.delete(key);
	console.info('Croquet: delivering held answer for "' + key + '"');
	nsDispatchChain = nsDispatchChain.then(async () => {
	    try {
		handler(await nsResolvePayload(held));
	    } catch (err) {
		console.error('Newspeak deferred dispatch (' + scope + ' ' + eventSpec + ') failed:', err);
	    }
	});
    }
}

// The inbound funnel's inverse: HopscotchForCroquet calls this when a fragment
// lineage is disposed of (kind replacement or removal) or hands its
// subscription to a same-kind successor. Deleting the registry entry is the
// durable act -- replaySubscriptions resubscribes only what is here.
// view.unsubscribe is handler-specific (croquet >= 1.1), so removing this
// entry cannot disturb another subscription on the same scope; on a detached
// view the deletion above suffices.
function nsUnsubscribe(scope, eventSpec) {
    const key = scope + eventSpec;
    const entry = newspeakSubscriptions.get(key);
    if (!entry) return;
    newspeakSubscriptions.delete(key);
    nsRetiredKeys.add(key);
    if (theView && theView.session) {
	theView.unsubscribe(scope, eventSpec, entry.handler);
    }
}

/* Session persistence. Our session state is the recorded event history (the
   heap is reconstructible from it), and with a standalone --storage=none
   reflector that history lived ONLY in reflector RAM: ~10s after the last
   client disconnected the island was deleted, and the next join silently
   started a FRESH session under the same id -- history gone, later joiners
   unable to catch up. Croquet's designed answer is Model.persistSession: the
   root model periodically saves its essential state (encrypted, to the
   session's file server via files=), and a fresh island incarnation receives
   it in init(). The NS-PATCHed reflector remembers the pointer on local disk
   (see reflector.js SAVE), so sessions survive everyone leaving AND reflector
   restarts: connect from any device at any time.

   DataHandles (detour payloads, file events) do not survive JSON, so the
   collect/seed pair flattens them to ids (Croquet.Data.toId) and revives them
   (Data.fromId) -- the same convention Croquet's own serializer uses. */
function nsFlattenHandles(x, depth = 0) {
    if (!x || typeof x !== 'object' || depth > 12) return x;
    if (nsIsDataHandle(x)) return { __nsDataId: Croquet.Data.toId(x) };
    if (Array.isArray(x)) return x.map(e => nsFlattenHandles(e, depth + 1));
    const copy = {};
    for (const k in x) { if (Object.prototype.hasOwnProperty.call(x, k)) copy[k] = nsFlattenHandles(x[k], depth + 1); }
    return copy;
}

function nsReviveHandles(x, depth = 0) {
    if (!x || typeof x !== 'object' || depth > 12) return x;
    if (typeof x.__nsDataId === 'string') return Croquet.Data.fromId(x.__nsDataId);
    if (Array.isArray(x)) return x.map(e => nsReviveHandles(e, depth + 1));
    const copy = {};
    for (const k in x) { if (Object.prototype.hasOwnProperty.call(x, k)) copy[k] = nsReviveHandles(x[k], depth + 1); }
    return copy;
}

// Root model. See HopscotchForCroquet.ns for an overview of how
// things work.

class NewspeakCroquetModel extends Croquet.Model {
/*
Several things that are not evident from the Croquet docs.

When Croquet restores the model from a snapshot, a fresh instance of the root model class is instantiated. The instance's init() method is called (this seems to contradict the docs, which say init() is called only once per session). 

This of course implies that it explicitly resubscribes; we explictly unsubscribe the old model.

Now, the view-join event is  processed. 

Hence no snapshot state is available at that point. 

Note that a view-join can happen even without a snapshot.

Only afterward is the snapshot state restored in the new model. Next a new root view object is instantiated, with the new model as an argument. 
*/
    
    addEvent(e){
	this.newspeakEvents.push(e);
	// Local (model-to-view) notice for the divergence alarm, nsCheckDelivery.
	this.publish(this.sessionId, 'nsEventRecorded', this.newspeakEvents.length - 1);
	// Debounced persistence: one pending future per burst of events; the
	// flag is model state, so it snapshots/restores consistently.
	if (!this.persistPending) {
	    this.persistPending = true;
	    this.future(10000).doPersistTick();
	}
    }

    doPersistTick() {
	this.persistPending = false;
	this.persistSession(() => ({
	    version: 1,
	    newspeakEvents: nsFlattenHandles(this.newspeakEvents),
	    coordinatedFetches: nsFlattenHandles(this.coordinatedFetches),
	    syncInboxSeen: this.syncInboxSeen,
	    timers: this.timers
	}));
    }

    // label: the publisher's croquetLabel when nsPublish attached one; recorded
    // beside the event for the alarm's label check, absent otherwise so an
    // event's record keeps its old shape.
    publishEventAndData(scope, eventSpec, data, fid, label) {
	const e = {scope: scope, eventSpec: eventSpec, fid: fid, data: data};
	if (label != null) e.label = label;
	this.addEvent(e);
	this.publish(scope + fid, eventSpec, data);
    }

    // p: a bare fragment id, or {fid, label, bare: true} from a publisher
    // with a registered label (nsPublish).
    publishEvent(scope, eventSpec, p) {
	const fid = nsBareFid(p);
	const e = {scope: scope, eventSpec: eventSpec, fid: fid, data: fid};
	if (nsBareLabel(p) != null) e.label = nsBareLabel(p);
	this.addEvent(e);
	this.publish(scope + fid, eventSpec);
    }
    
    init(options, persisted) {  // runs when a new session is initiated OR when a new shapshot is deserialized. Thus, not the right place to start up Newspeak

	// If we had a prior model (every time this runs except the first)
	// then we get rid of its subscriptions
	if (theModel) theModel.unsubscribeAll();
	// A list of all events ever sent to the model
	this.newspeakEvents = [];

	// Leaf fragment support; issues: scope differs by fragment class (no such thing as nsFragmentId)
	this.subscribe(this.sessionId, 'onMouseDown', this.mouseDown);
	this.subscribe(this.sessionId, 'onMouseEnter', this.mouseEnter);
	this.subscribe(this.sessionId, 'onMouseMove', this.mouseMove);
	this.subscribe(this.sessionId, 'onMouseOut', this.mouseOut);
	this.subscribe(this.sessionId, 'onMouseOver', this.mouseOver);
	this.subscribe(this.sessionId, 'onMouseUp', this.mouseUp);
	this.subscribe(this.sessionId, 'onTouchCancel', this.touchCancel);
	this.subscribe(this.sessionId, 'onTouchEnd', this.touchEnd);
	this.subscribe(this.sessionId, 'onTouchMove', this.touchMove);
	this.subscribe(this.sessionId, 'onTouchStart', this.touchStart);
	this.subscribe(this.sessionId, 'onWheel', this.wheel);

	// Presence (multiple cursors), ephemeral exactly as the mouse family
	// above: the handlers republish WITHOUT addEvent, so presence crosses
	// the reflector to every client and leaves nothing in newspeakEvents to
	// persist or replay. view-exit is published publishFromModelOnly, so
	// only a MODEL handler ever sees it -- a view subscription silently
	// never fires (view-exit-shape-probe.js).
	this.subscribe('nspresence_', 'presence_post', this.presence_post);
	this.subscribe(this.sessionId, 'view-exit', this.viewExited);

	this.subscribe('nsbutton_', 'button_click', this.button_click);
	this.subscribe('nsImagebutton_', 'image_button_click', this.image_button_click);
	this.subscribe('nshyperlink_', 'hyperlink_click', this.hyperlink_click);
	this.subscribe('nshyperlinkImage_', 'hyperlink_image_click', this.hyperlink_image_click);
	this.subscribe('nscheckbox_', 'checkBox_checked', this.checkBox_checked);
	this.subscribe('nscheckbox_', 'checkBox_unchecked', this.checkBox_unchecked);	
	this.subscribe('nsradiobutton_', 'radioButton_released', this.radioButton_released);
	this.subscribe('nsradiobutton_', 'radioButton_pressed', this.radioButton_pressed);	
	this.subscribe('nscodemirror_', 'codeMirror_beforeChange', this.codeMirror_beforeChange);
	this.subscribe('nscodemirror_', 'codeMirror_change', this.codeMirror_change);
	this.subscribe('nscodemirror_', 'codeMirror_keydown', this.codeMirror_keydown);
	this.subscribe('nscodemirror_', 'codeMirror_accept', this.codeMirror_accept);
	this.subscribe('nscodemirror_', 'codeMirror_cancel', this.codeMirror_cancel);
 	this.subscribe('nscodemirror_', 'codeMirror_beforeSelectionChange', this.codeMirror_beforeSelectionChange);	
	this.subscribe('nstexteditor_', 'textEditor_accept', this.textEditor_accept);
	this.subscribe('nstexteditor_', 'textEditor_change', this.textEditor_change);
	this.subscribe('nstexteditor_', 'textEditor_cancel', this.textEditor_cancel);
	this.subscribe('nstogglecomposer_', 'toggleComposer_toggle', this.toggleComposer_toggle);
	this.subscribe('nspicker_', 'picker_pick', this.picker_pick);
	this.subscribe('nscolorpicker_', 'colorPicker_pick', this.color_picker_pick);
	this.subscribe('nsdatepicker_', 'datePicker_pick', this.date_picker_pick);
	this.subscribe('nstimepicker_', 'timePicker_pick', this.time_picker_pick);
	this.subscribe('nsslider_', 'slider_pick', this.slider_pick);
	this.subscribe('nsdropdownmenu_', 'dropDownMenu_click', this.dropDownMenu_click);
        this.subscribe('nsmenu_', 'menu_click', this.menu_click);
        this.subscribe('nsshell_', 'shell_userBack', this.shell_userBack);
        this.subscribe('nsshell_', 'shell_activeMenuBlurred', this.shell_activeMenuBlurred);	
	this.subscribe('nsfilechooser_', 'fileChooser_click', this.fileChooser_click);
	this.subscribe('nsmediacreator_', 'mediaCreator_setFile', this.mediaCreator_setFile);

	// Coordinated once-per-session fetches (see HopscotchForCroquet.ns
	// coordinatedFetch:via:ifSuccess:ifFailure:; Documents uses keys like
	// 'document:<name>' for transclusions). Maps fetch key ->
	// {status: 'fetching'}, {status: 'loaded', handle} or
	// {status: 'failed', reason}. A plain object, so it snapshots without
	// custom serializers. Like newspeakEvents, the reset here is the
	// fresh-session default; a snapshot restore overwrites it.
	this.coordinatedFetches = {};
	this.subscribe('nscoordfetch_', 'coordinatedFetch_request', this.coordinatedFetch_request);
	this.subscribe('nscoordfetch_', 'coordinatedFetch_await', this.coordinatedFetch_await);
	this.subscribe('nscoordfetch_', 'coordinatedFetch_loaded', this.coordinatedFetch_loaded);
	this.subscribe('nscoordfetch_', 'coordinatedFetch_failed', this.coordinatedFetch_failed);

	// Synchronized inbox (HopscotchForCroquet synchronizedInbox:post:payload:):
	// topic -> {id: true} for every delivery recorded, so a message posted by
	// several local clients - or re-sent by a reconnecting stream - is
	// delivered once. Persisted with the history, like coordinatedFetches.
	this.syncInboxSeen = {};
	this.subscribe('nssyncinbox_', 'syncInbox_post', this.syncInbox_post);

	// Synchronized timers (see HopscotchForCroquet.ns TimerFragment). Maps
	// fragment id -> {remaining} while a countdown runs, then PERMANENTLY
	// {status: 'done'} - completed entries must survive so that a fragment
	// re-realization (late-joiner replay, document revisit) cannot restart
	// the countdown. Ticks run on the model's own future queue, so they
	// pace on teatime - identically on every client - and each tick is
	// recorded, so late joiners replay the same stream. Pending future
	// messages ride in snapshots.
	this.timers = {};
	this.subscribe('nstimer_', 'timer_start', this.timer_start);
	this.subscribe('nstimer_', 'timer_stop', this.timer_stop);

	// Debounce flag for persistence (see addEvent/doPersistTick).
	this.persistPending = false;

	// Seed from persisted session data (a previous island incarnation --
	// see the persistence comment above). Runs only for a genuinely fresh
	// island: on a snapshot restore, the restored state overwrites all of
	// this anyway.
	if (persisted && persisted.version === 1) {
	    this.newspeakEvents = nsReviveHandles(persisted.newspeakEvents) || [];
	    this.coordinatedFetches = nsReviveHandles(persisted.coordinatedFetches) || {};
	    this.timers = persisted.timers || {};
	    this.syncInboxSeen = persisted.syncInboxSeen || {};
	    // Countdowns that were mid-flight when the previous island died:
	    // their pending future ticks died with it, so reschedule.
	    for (const fid in this.timers) {
		const t = this.timers[fid];
		if (t && t.status !== 'done' && t.interval) this.future(t.interval).timer_tick(fid, t.interval);
	    }
	}
    }
    // Where a participant is looking and where their caret sits. Republished
    // to the views and DELIBERATELY not recorded: addEvent is what pushes onto
    // newspeakEvents, and presence must cost the session no retained volume.
    presence_post(p){
	this.publish('nspresence_', 'presence_changed', p);
    }

    /* A participant left; their cursor goes everywhere it was drawn, with no
       heartbeat and no timeout. Croquet hands this handler the bare viewId
       STRING unless the client supplied viewData at Session.join -- neither
       platform does (meta/croquet-post.js and tool/croquet-glue-js/startup.js
       both join without it) -- but presence is exactly the feature that would
       tempt someone to start passing a display name or colour, at which point
       the payload silently becomes {viewId, viewData}. Both shapes accepted so
       that the day someone does, cursors do not quietly stop being cleaned up. */
    viewExited(p){
	this.publish('nspresence_', 'presence_gone',
		     (p && typeof p === 'object') ? p.viewId : p);
    }

    // same issues with scope for these methods
    mouseDown(fid){
	console.log('MouseDown ' + fid);
	this.publish(fid, 'model_mouseDown');
    }
    mouseEnter(fid){
	console.log('MouseEnter ' + fid);
	this.publish(fid, 'model_mouseEnter');
    }
    mouseMove(fid){
	console.log('MouseMove ' + fid);
	this.publish(fid, 'model_mouseMove');
    }
    mouseOut(fid){
	console.log('MouseOut ' + fid);
	this.publish(fid, 'model_mouseOut');
    }
    mouseOver(fid){
	console.log('MouseOver ' + fid);
	this.publish(fid, 'model_mouseOver');
    }
    mouseUp(fid){
	console.log('MouseUp ' + fid);
	this.publish(fid, 'model_mouseUp');
   }
   touchCancel(fid){
	console.log('TouchCancel ' + fid);
	this.publish(fid, 'model_touchCancel');
   }
   touchEnd(fid){
	console.log('TouchEnd ' + fid);
	this.publish(fid, 'model_touchEnd');
   }	
   touchMove(fid){
	console.log('TouchMove ' + fid);
	this.publish(fid, 'model_touchMove');
   }
   touchStart(fid){
	console.log('TouchStart ' + fid);
	this.publish(fid, 'model_touchStart');
   }
   wheel(fid){
	console.log('Wheel ' + fid);
	this.publish(fid, 'model_wheel');
   }    // end leaf methods
    button_click(fid){
	this.publishEvent('nsbutton_', 'model_button_click', fid);
    }
    image_button_click(fid){
	this.publishEvent('nsImagebutton_', 'model_image_button_click', fid);
    }
    hyperlink_click(fid){
	this.publishEvent('nshyperlink_', 'model_hyperlink_click', fid);
    }
    hyperlink_image_click(fid){
	this.publishEvent('nshyperlinkImage_', 'model_hyperlink_image_click', fid);
    }
   
    checkBox_checked(fid){
//	console.log('model checkbox checked');
	this.publishEvent('nscheckbox_', 'model_checkBox_checked', fid);
    }
    checkBox_unchecked(fid){
//	console.log('model checkbox unchecked');	
	this.publishEvent('nscheckbox_', 'model_checkBox_unchecked', fid);
    }
    radioButton_released(fid){
	this.publishEvent('nsradiobutton_', 'model_radioButton_released', fid);
    }
    radioButton_pressed(fid){
	this.publishEvent('nsradiobutton_', 'model_radioButton_pressed', fid);
    }
    codeMirror_beforeChange(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_beforeChange', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    codeMirror_change(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_change', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    codeMirror_keydown(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_keydown', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    codeMirror_accept(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_accept', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    codeMirror_cancel(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_cancel', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    codeMirror_beforeSelectionChange(nsOptions){
	this.publishEventAndData('nscodemirror_', 'model_codeMirror_beforeSelectionChange', nsOptions.data, nsOptions.fid, nsOptions.label);
    }    
    textEditor_accept(nsOptions){
	this.publishEventAndData('nstexteditor_', 'model_textEditor_accept', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    textEditor_change(nsOptions){
	this.publishEventAndData('nstexteditor_', 'model_textEditor_change', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    textEditor_cancel(nsOptions){
	this.publishEventAndData('nstexteditor_', 'model_textEditor_cancel', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    toggleComposer_toggle(fid){
	this.publishEvent('nstogglecomposer_', 'model_toggleComposer_toggle', fid);
    }     
    picker_pick(nsOptions){
	this.publishEventAndData('nspicker_', 'model_picker_pick', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    color_picker_pick(nsOptions){
	this.publishEventAndData('nscolorpicker_', 'model_colorPicker_pick', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    date_picker_pick(nsOptions){
	this.publishEventAndData('nsdatepicker_', 'model_datePicker_pick', nsOptions.data, nsOptions.fid, nsOptions.label);
    }    
    time_picker_pick(nsOptions){
	this.publishEventAndData('nstimepicker_', 'model_timePicker_pick', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    slider_pick(nsOptions){
	this.publishEventAndData('nsslider_', 'model_slider_pick', nsOptions.data, nsOptions.fid, nsOptions.label);
    }     
    dropDownMenu_click(p){
	const fid = nsBareFid(p);
	this.publishEventAndData('nsdropdownmenu_', 'model_dropDownMenu_click', fid, fid, nsBareLabel(p));
    }
    menu_click(nsOptions){
	this.publishEventAndData('nsmenu_', 'model_menu_click', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    shell_userBack(nsOptions){
	this.publishEventAndData('nsshell_', 'model_shell_userBack', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    shell_activeMenuBlurred(fid){
	console.log('shell_activeMenuBlurred ' + fid);
	this.publishEvent('nsshell_', 'model_shell_activeMenuBlurred', fid);
    }     
    fileChooser_click(nsOptions){
	this.publishEventAndData('nsfilechooser_', 'model_fileChooser_click', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    mediaCreator_setFile(nsOptions){
	this.publishEventAndData('nsmediacreator_', 'model_mediaCreator_setFile', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    // Coordinated once-per-session fetches. Every client wanting the bytes
    // for a key publishes a request carrying its view id; the FIRST request
    // elects that view as the fetcher (reflector ordering is the election).
    // Answers -- loaded AND failed -- are recorded in newspeakEvents,
    // including repeat answers to late requests, so the per-client
    // processed-event counting stays exact, ensuring every client, and every
    // late joiner replaying history, consumes the same stored bytes or the
    // same failure. Only the election broadcast is NOT recorded (its
    // Newspeak-side handler is subscribed uncounted).
    //
    // A failure is an ANSWER, not a vacancy. Until 2026-09-13 a failure
    // deleted the entry "so a retry can re-elect"; a late joiner replaying
    // the request then found no entry, was elected, and fetched afresh --
    // a provider call the original never made, a reply the original never
    // saw, and a divergent history from there on (croquet-probes/
    // setup-latejoin-probe.js FAIL_TURN=1). A retry is a NEW request under
    // a NEW key -- every caller mints one per attempt (HostForCroquet
    // sharingKeyFor:/performKeyFor:) -- so nothing needs the old key back.
    coordinatedFetch_request(nsOptions){
	const name = nsOptions.fid;
	const entry = this.coordinatedFetches.hasOwnProperty(name) ? this.coordinatedFetches[name] : null;
	if (!entry) {
	    this.coordinatedFetches[name] = {status: 'fetching'};
	    this.publish('nscoordfetch_' + name, 'model_coordinatedFetch_fetch', nsOptions.data);
	} else if (entry.status === 'loaded') {
	    this.publishEventAndData('nscoordfetch_', 'model_coordinatedFetch_loaded', entry.handle, name);
	} else if (entry.status === 'failed') {
	    this.publishEventAndData('nscoordfetch_', 'model_coordinatedFetch_failed', entry.reason, name);
	}
	// status 'fetching': an answer is already on its way; ignore.
    }
    // A client that needs this answer but CANNOT produce it -- the agent bus is
    // the case: an agent is a process listening on one participant's machine,
    // so a client elsewhere must consume the reply without ever being elected
    // to fetch it. Unlike a request this never elects and never creates an
    // entry; it only asks for an answer that already exists, because a client
    // that starts waiting after the answer was broadcast would otherwise wait
    // forever (the broadcast reaches whoever is subscribed at that instant,
    // and the replay stash covers only clients replaying history).
    coordinatedFetch_await(nsOptions){
	const name = nsOptions.fid;
	const entry = this.coordinatedFetches.hasOwnProperty(name) ? this.coordinatedFetches[name] : null;
	if (entry && entry.status === 'loaded')
	    // NOT publishEventAndData: an await must add NOTHING to newspeakEvents.
	    // A late requester's answer is recorded (coordinatedFetch_request), and
	    // has to be, because its Newspeak handler is subscribed through
	    // subscribeFragment: and so advances the replay cursor. An await comes
	    // from a client that may itself be REPLAYING -- a joiner catching up
	    // through a bus chat asks here -- and appending to the history a client
	    // is walking skews that client's cursor and orphans events for
	    // everyone. So the answer rides its own unrecorded event, subscribed
	    // uncounted, and is private to whoever asked.
	    this.publish('nscoordfetch_' + name, 'model_coordinatedFetch_awaited', entry.handle);
	else if (entry && entry.status === 'failed')
	    // The failure, off the record for the same reason.
	    this.publish('nscoordfetch_' + name, 'model_coordinatedFetch_awaitedFailure', entry.reason);
	// No entry, or still fetching: the answer is yet to come and this
	// client is already subscribed for it.
    }
    coordinatedFetch_loaded(nsOptions){
	this.coordinatedFetches[nsOptions.fid] = {status: 'loaded', handle: nsOptions.data};
	this.publishEventAndData('nscoordfetch_', 'model_coordinatedFetch_loaded', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    coordinatedFetch_failed(nsOptions){
	// Recorded, like a loaded answer: a replaying client must meet the
	// failure where the original did, enter the same error state, and
	// replay the user's Retry -- not be elected to fetch in its place.
	this.coordinatedFetches[nsOptions.fid] = {status: 'failed', reason: nsOptions.data};
	this.publishEventAndData('nscoordfetch_', 'model_coordinatedFetch_failed', nsOptions.data, nsOptions.fid, nsOptions.label);
    }
    // Synchronized inbox: record one delivery per (topic, id). The delivery
    // is a recorded event under the topic's scope, so every client - and
    // every late joiner replaying - applies the input at the same position.
    syncInbox_post(nsOptions){
	const topic = nsOptions.fid, id = String(nsOptions.id);
	const seen = this.syncInboxSeen[topic] || (this.syncInboxSeen[topic] = {});
	if (seen[id]) return;
	seen[id] = true;
	this.publishEventAndData('nssyncinbox_', 'model_syncInbox_deliver', nsOptions.data, topic);
    }
    // Synchronized timers. Every client publishes start on realizing a timer
    // fragment; only the first registers (idempotent start). The count rides
    // in the start event and the model stops itself, so recorded history is
    // bounded per timer. The interval is clamped so a runaway caller cannot
    // flood the recorded history with ticks.
    timer_start(nsOptions){
	const fid = nsOptions.fid;
	if (this.timers.hasOwnProperty(fid)) {
	    const t = this.timers[fid];
	    // A start for a COMPLETED timer is a fragment re-realization -- a
	    // late joiner's replay, or a revisit of the containing document --
	    // never a new user intent (realization is not a user event, so it
	    // must be idempotent forever, not merely while running). Restarting
	    // here made a late joiner's replay restart everyone's countdown.
	    // Answer with a recorded final tick instead, so the new fragment's
	    // display converges to 0; an ACTIVE timer just ignores the repeat.
	    if (t.status === 'done') {
		this.publishEventAndData('nstimer_', 'model_timer_tick', 0, fid);
	    }
	    return;
	}
	const interval = Math.max(250, nsOptions.data.interval || 1000);
	const count = Math.max(1, nsOptions.data.count || 1);
	// interval is kept in the entry so a persisted-and-restored island can
	// reschedule a mid-flight countdown (see init).
	this.timers[fid] = {remaining: count, interval};
	this.future(interval).timer_tick(fid, interval);
    }
    timer_tick(fid, interval){
	const t = this.timers.hasOwnProperty(fid) ? this.timers[fid] : null;
	if (!t || t.status === 'done') return; // stopped or completed
	t.remaining -= 1;
	this.publishEventAndData('nstimer_', 'model_timer_tick', t.remaining, fid);
	if (t.remaining > 0) {
	    this.future(interval).timer_tick(fid, interval);
	} else {
	    this.timers[fid] = {status: 'done'};
	}
    }
    timer_stop(nsOptions){
	// Mark done rather than delete: a deleted entry would let a later
	// re-realization (replay, document revisit) restart the countdown.
	this.timers[nsOptions.fid] = {status: 'done'};
    }
}


NewspeakCroquetModel.register("NewspeakCroquetModel");

class NewspeakCroquetView extends Croquet.View {
    constructor(model, presenter) {
	super(model);
	console.log("croquet sessio id = " + this.sessionId);
	localViewId = this.viewId;
	// Seed once per client lifetime: this constructor ALSO runs on snapshot
	// restores, and reseeding then would reset a stream handlers already drew
	// from, breaking replication.
	if (!nsSyncRandomSeeded) { nsSyncRandomSeeded = true; nsSyncRandomSeed(this.sessionId); }
	this.presenter = presenter;
        storeModelAndView(model, this);
	this.subscribe(this.sessionId, 'nsEventRecorded', nsCheckDelivery);
	// Presence is the glue's own business, not a fragment's, so it does not
	// go through nsSubscribe: no Newspeak handler, nothing to replay, and
	// nothing for the divergence alarm to account for. Records from before
	// a snapshot restore are cursors for view ids that no longer exist.
	nsPresenceReset();
	this.subscribe('nspresence_', 'presence_changed', nsPresenceChanged);
	this.subscribe('nspresence_', 'presence_gone', nsPresenceGone);
        replaySubscriptions();
	this.replay();   	
// <psoup-only> Emscripten run dependency; the JS deploy gates on the Session.join promise instead
	if (croquetDepActive) {
	    removeRunDependency(croquetDepId);
	    croquetDepActive = false;
        }
// </psoup-only>
    }

// <psoup-only> no JS deploy predates the large-payload detour
    // Newspeak subscriptions arrive via nsSubscribe (above), which records the
    // wrapped handler in newspeakSubscriptions and subscribes it. This method
    // remains ONLY for compatibility with vfuels older than the large-payload
    // detour, whose subscribeFragment: calls it (followed by a direct
    // subscribe). Such handlers cannot resolve detoured payloads -- removing
    // this method entirely made a stale cached vfuel die at its first
    // subscription, during boot, with a blank screen.
    addSubscription(scope, eventSpec, handler) {
	newspeakSubscriptions.set(scope + eventSpec, {scope: scope, eventSpec: eventSpec, handler: handler});
    }
// </psoup-only>

    storedData() {return this.session.data}
    
    replayEvents(from) {
	// If Newspeak has not run yet (fresh client: this is the constructor's
	// replay), no fragment has subscribed and we cannot replay; Newspeak
	// will ask again after the first presenter is displayed.
	if (newspeakSubscriptions.size === 0) return;
	const total = theModel.newspeakEvents.length;
	for (var i = from; i < total; i++) {
	    const e = theModel.newspeakEvents[i];
	    // the key to find the handler is the event scope (indicating the
	    // type of fragment) followed by the fragment id
	    // followed by the eventSpec
	    const k = e.scope + e.fid + e.eventSpec;
	    const n = i;
	    // Enqueue on the dispatch chain; live events arriving meanwhile
	    // queue up behind and stay in order. The subscription lookup MUST
	    // happen inside the thunk, at execution time: the target fragment
	    // is typically constructed by an EARLIER replayed event (a
	    // navigation, an editor opening), or by deferred content that
	    // realizes across animation frames afterwards. A lookup at enqueue
	    // time -- or a synchronous loop, as this originally was -- runs
	    // before any of that construction and finds nothing.
	    // How long it is worth waiting for a subscriber depends on what kind
	    // of thing subscribes. A FRAGMENT's subscription appears when the
	    // fragment realizes, which trails the event by animation frames on a
	    // big page -- hence the wait. A coordinated-fetch scope has no
	    // fragment: it exists only if the application issued that request, so
	    // if it is absent now, nothing that happens later in this replay will
	    // conjure it, and waiting cannot help.
	    //
	    // Worse, waiting actively harms: the wait BLOCKS this chain, and the
	    // chain is what dispatches the events that would make the application
	    // issue its next request. One unmatched answer therefore starves the
	    // subscriptions for every answer behind it, turning a single mismatch
	    // into a cascade -- observed as nine 15s stalls in a row, two minutes
	    // of dead catch-up, and finally a client disconnected for overflowing
	    // its send-rate buffer while stalled.
	    //
	    // A missing coordinated answer is in any case benign: it is bytes this
	    // client never asked for.
	    //
	    // But "absent now" and "never coming" are not the same thing. A
	    // completion's request is issued by the CONTINUATION of the previous
	    // answer -- the tool round: answer arrives, the tool runs, its result
	    // is sent -- and that continuation is asynchronous, so at the moment
	    // the next recorded answer comes up in this loop the request for it
	    // may be a few promise hops away. Holding it and moving on dispatched
	    // the user's next keystrokes and Send BEFORE that round had closed, so
	    // the joiner sent a request whose history lacked the previous reply, a
	    // body nobody recorded, and got itself elected to fetch it (2026-09-13,
	    // croquet-probes/setup-latejoin-probe.js: 4-message body vs the
	    // original's 5). So: wait for the requester, bounded, THEN hold. The
	    // bound only bites for an answer this client will truly never ask for,
	    // which on a correct application is a bug in its own right.
	    const waitBudget = e.scope === 'nscoordfetch_' ? 10000 : 15000;
	    nsDispatchChain = nsDispatchChain.then(async () => {
		// Wait for the subscriber to appear while deferred content
		// drains (one action per animation frame; big pages take
		// seconds). The timeout only bites for events whose fragment
		// will never exist -- a genuinely diverged or stale session --
		// where slow catch-up beats wrong catch-up.
		let s = newspeakSubscriptions.get(k);
		let waited = 0;
		while (!s && waited < waitBudget) {
		    await new Promise(r => setTimeout(r, 100));
		    waited += 100;
		    s = newspeakSubscriptions.get(k);
		}
		if (!s) {
		    if (e.scope === 'nscoordfetch_') {
			// Not lost, just early: held for whoever asks for this
			// resource later in the replay. See nsPendingCoordAnswers.
			nsPendingCoordAnswers.set(k, e.data);
			console.info('Croquet replay: holding early answer for "' + k +
			    '" (event ' + n + ' of ' + total + ') until its requester subscribes');
			return;
		    }
		    console.warn('Croquet replay: no subscriber for key "' + k +
			'" (scope=' + e.scope + ' fid=' + e.fid + ' event=' + e.eventSpec +
			') after ' + waited + 'ms, event ' + n + ' of ' + total + ' - skipped');
		    return;
		}
		nsNoteDelivered(k);
		// The alarm's label check, before dispatch: a replayed event whose
		// publisher was labelled differently from the fragment here.
		nsCheckLabel(n, e, k);
		try {
		    // raw, not the wrapped handler: wrapped would re-enqueue at
		    // the chain's tail, decoupling execution from this slot.
		    // (s.raw missing means an old-vfuel handler registered via
		    // addSubscription; it is already raw.)
		    (s.raw || s.handler)(await nsResolvePayload(e.data));
		} catch (err) {
		    console.error('Croquet replay of "' + k + '" failed; event skipped:', err);
		}
		// Let this event's asynchronous fallout settle before the next
		// recorded event is dispatched. See nsReplayPace.
		await nsReplayPace();
	    });
	}
    }
    // Also called by Newspeak when it starts up the first time
    replay() {this.replayEvents(lastProcessedEvent)};
}

/**
Produce an object emulating window.localStorage. We want to have distinct
local storage per croquet session, so that apps and sessions don't step on each other's persistent state, invalidating the sync process.

Each such per-session object gets stored in regular local storage.
Therefore, we must JSONify and de-JSONify the data.
*/
function createSessionStorage(sessionId, {prefix = "app-session:"} = {}) {
  const storageKey = `${prefix}${sessionId}`;

  function load() {
    const raw = localStorage.getItem(storageKey);
    return raw ? JSON.parse(raw) : {};
  }

  function save(data) {
    localStorage.setItem(storageKey, JSON.stringify(data));
  }

  return {
    getItem(key) {
      const data = load();
      return data.hasOwnProperty(key) ? data[key] : null;
    },

    setItem(key, value) {
      const data = load();
      data[key] = String(value); // match localStorage behavior
      save(data);
    },

    removeItem(key) {
      const data = load();
      delete data[key];
      save(data);
    },

    clear() {
      save({});
    },

    key(index) {
      const keys = Object.keys(load());
      return keys[index] || null;
    },

    get length() {
      return Object.keys(load()).length;
    }
  };
}


/**
 * getURIParam(paramName)
 * 
 * Retrieves a named parameter from the current page's URL or, if not found, from localStorage.
 * 
 * Behavior:
 * 1. Checks the current URL's query string for the parameter.
 * 2. If found, stores the value in localStorage under the same key for persistence.
 * 3. If not found in the URL, attempts to retrieve the value from localStorage.
 * 4. Returns the value as a string if found, or null if not found in either place.
 * 
 * Design decisions:
 * - If the value is only found in localStorage, it is *not* written back to the URL.
 *   This avoids exposing potentially sensitive information in the address bar.
 * - The return value is consistently `null` when the parameter is not found, never `undefined`.
 * - This pattern supports one-time setup via query parameters, with silent persistence afterward.
 * 
 * Example usage:
 *   getURIParam("sessionId"); // "abc123" or null
 * 
 * Notes:
 * - If you want to force the value into the URL for bookmarking/sharing, you could extend
 *   this function later to support an optional `syncToURL` flag.
 */
function getURIParam(paramName) {
  const url = new URL(window.location.href);
  let value = url.searchParams.get(paramName);

  if (value !== null) {
    // Found in URL — persist to localStorage
    localStorage.setItem(paramName, value);
  } else {
    // Not in URL — try getting from localStorage
    value = localStorage.getItem(paramName);
  }
  return value;
}


// <psoup-only> the generated JS program defines the download helpers itself
async function saveBlobWithSaveFilePicker(fileName, fileBlob) {
    let fileHandle;
    let writableStream;

    try {
        // 1. Define options (suggested name)
        const options = { suggestedName: fileName };

        // 2. Open OS Save As dialog (MUST be called within user gesture)
        fileHandle = await window.showSaveFilePicker(options);

        // **CRUCIAL:** Immediately create the writable stream.
        // If the browser grants implicit write permission based on the user gesture,
        // it happens here. We skip the explicit requestPermission() call.
        writableStream = await fileHandle.createWritable();

        // 3. Write the Blob content
        await writableStream.write(fileBlob);

        // 4. Close the stream to finalize the file
        await writableStream.close();
        
        return { success: true };

    } catch (error) {
        // Handle common errors:
        // - AbortError (User cancelled the dialog)
        // - NotAllowedError (If implicit permission failed, as you saw)
        
        console.error('File saving failed:', error);
        
        // Return an error object for the Newspeak side to handle
        return { success: false, error: error.name || 'UnknownError', message: error.message };
    }
}

/**
 * Safely downloads a Blob, using showSaveFilePicker (FSAA) if available,
 * and falling back to the standard <a> tag download otherwise.
 *
 * @param {string} fileName - The desired name for the file (e.g., 'ActorsForJs.ns').
 * @param {Blob} fileBlob - The content to be saved as a Blob object.
 * @returns {Promise<object>} - A promise that resolves with a success/failure object.
 */
async function safeDownloadBlob(fileName, fileBlob) {
    // 1. Feature Detection: Check if the File System Access API is supported.
    if ('showSaveFilePicker' in window) {
        // --- A. USE FILE SYSTEM ACCESS API (for Chrome/Edge/etc.) ---
        try {
            const options = { suggestedName: fileName };
            
            // 2. Opens the OS Save As dialog (relies on active user gesture)
            const fileHandle = await window.showSaveFilePicker(options);

            // 3. Get the writable stream immediately (maintains transient activation)
            const writableStream = await fileHandle.createWritable();

            try {
                // 4. Write the content and close
                await writableStream.write(fileBlob);
            } finally {
                await writableStream.close();
            }
            
            return { success: true, method: 'FSAA' };

        } catch (error) {
            // Handle user cancellation (AbortError) or permission issues (NotAllowedError)
            console.error('FSAA Download failed (may be user cancelled):', error);
            // Treat user cancellation as a successful skip, otherwise an error.
            if (error.name === 'AbortError') {
                return { success: true, method: 'FSAA', message: 'User cancelled save.' };
            }
            return { success: false, method: 'FSAA', error: error.name || 'UnknownError' };
        }

    } else {
        // --- B. FALLBACK: USE STANDARD <a> TAG DOWNLOAD (for Firefox/Safari/etc.) ---
        
        console.warn('FSAA not supported. Falling back to standard download.');

        // 2. Create a temporary object URL for the Blob
        const url = URL.createObjectURL(fileBlob);
        
        // 3. Create and click a temporary anchor tag
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName; // This triggers the browser's automatic renaming behavior
        document.body.appendChild(a);
        a.click();
        
        // 4. Cleanup
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        
        return { success: true, method: 'Standard', message: 'Standard download started (may be renamed by browser).' };
    }
}
// </psoup-only>

// <startup> replaced wholesale in the JS deploy (tool/croquet-glue-js/startup.js)
const name = getURIParam("sessionId"); 
// or else Croquet.App.autoSession();
const apiKey = getURIParam("apiKey");// originates from croquet.io/keys
const appId = getURIParam("appId");
const password = getURIParam("pwd"); // Croquet.App.autoPassword();

 




// classes aren't stored in the global object, so assign them to
// variables so we can easily get them from Newspeak
var NSCroquetModel = NewspeakCroquetModel;
var NSCroquetView = NewspeakCroquetView;

// autoSleep: false -- by default the Croquet client disconnects a tab some
// seconds after it is hidden ("going dormant"). With --storage=none the
// reflector DELETES an island ~10s after its last client disconnects, so two
// users switching away from their tabs at the same time silently erased the
// whole session history: the waking clients rejoined a FRESH session under
// the same id, their heaps masking the loss, and every later joiner got a
// history that starts mid-stream and can never be reconstructed (seen as
// "new browser doesn't catch up", reflector log: "island ... deleted").
// A persistent IDE session must hold its connection while the tab exists.
Croquet.Session.join({ apiKey, appId, name, password, autoSleep: false, model: NewspeakCroquetModel, view: NewspeakCroquetView });


// {{MODULE_ADDITIONS}}



