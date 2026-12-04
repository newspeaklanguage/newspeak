# Expat lifetime in Eurasia (design, 2026-12-02)

Status: DRAFT. Step 1 is implemented in Eurasia (newspeak 968a01f0; native
182 on contract-v9, 6c4b38e):
tombstones as `(nil, RELEASED_EXPAT)`, which needs no change to the
machine-state format; one expat per (object, owner); `vm releaseExpat:`
(native 182) and `platform js releaseExpat:`, `once:` and `once:or:`. psoup's
and NS2JS's `js` (Aliens) have the same three, doing nothing, so shared
libraries call them unchanged. Converted: every literal-block JS promise reaction
(`then:`, and `then:onError:`/`then:onRejected:` pairs through a
`promise:then:onError:` helper per module), `setTimeout:` and
`requestAnimationFrame:` in Host.ns, HopscotchForHTML5, HopscotchForCroquet,
HostForCroquet, HopscotchWebIDE, Browsing, Documents, Ampleforth,
AmpleforthEditor, EmmanuelHTMLPresenters, Telescreen, WebFiles, AIAccess
(including its re-arming timeout's `fire`), AI_IDE_Support, Repositories
and VCSIsomorphicGitBackendProvider; Hopscotch's interval teardowns
(LiveLabelFragment, TimerFragment). Not converted: per-render listeners and
observers, which never learn when their element is discarded (step 3, or
delegation); NoteTaker (untracked) and TelescreenApp's loadPresentations
sample. Step 2 is implemented in Eurasia (section 4.3; eurasia 79b6746). Step 3 is implemented (section 5.6; `Host::host_held` on contract-v9,
ec14ebc, merged into main as 8ac7192; the rest eurasia 69a7a31).

## 1. The problem

An **expat** is a Newspeak object handed to the host by reference. Today
only closures cross that way: when one crosses (`Vm::marshal_out`,
`Format::Closure`), the VM appends `(closure, owner)` to `Vm::expats`, and
the web host wraps the new number in a fresh JS function (`expat(id)` in
`web/eurasia.mjs`); any other object is refused. Every entry of `expats`
is a GC root (`Vm::roots`), and the table only grows: the interpreter's
own comment says "expat lifetime is open".

Nothing below depends on an expat being a closure, because other objects
may cross by reference later (a JS `Proxy` whose traps send to the
object, say). A closure is just the case with one way in: being called.
Below, "the expat's object" is whatever the table holds. An **entry
through** an expat is anything that makes the VM run Newspeak code with
that object, or hand it to running code: calling it, a proxy trap
sending to it, and, if the host ever unwraps a wrapper back into its
object when it crosses in (today it doesn't: a wrapper returned to the
VM becomes an Alien of the JS function), that unwrapping too.

Host references go the other way. Since `Host::released` (FFI design,
section 6) the VM tells the host, at a full clearing point, which
references no Alien holds, and the page drops those objects. That
reclaims host objects the program dropped, but not one that is in a
cycle through an expat:

```
DOM element --listener--> JS wrapper --(number)--> expats[n]   (VM root)
     ^                                                  |
     |                                                  v
  refs[r]  <--(number)--  Alien r  <--captured by--  closure
```

The JS collector sees `refs` as a root, the VM sees `expats` as a root,
and neither can see the whole loop. Emmanuel's NotePresenter attached a
listener per render and so kept every past rendering alive, about 14 MB
per re-render, until the IDE died ("capacity overflow"). The presenters
now delegate (`DelegatedEvents`), which avoids the leak but doesn't fix
its cause. Every `addEventListener:`, `then:` on a JS promise (Host.ns),
timer and observer that a program creates over and over is a leak.

## 2. Goals

- An expat the host can no longer reach is eventually freed, and so is
  what only it reaches.
- The cycle in section 1 is collected when the page drops the element.
- The program can't tell: no Alien ever names a dead host object, and an
  object the host can still reach is never freed.
- Recording and replay stay exact.
- The cost is paid only at full clearing points, and only when there are
  expats.

Not goals: collecting cycles that go through the host when the host has
no collector (the native host, Eastasia's C side). There, release is
explicit (section 3.3, section 7).

## 3. Step 1: a table with holes

### 3.1 Freeing a slot

`expats` becomes `Vec<Option<(Value, u32)>>` with a free list. `callback`
already answers `HostError::Dead` for a number that names nothing, and the
JS wrapper throws when the status is not 0, so calling a freed expat
fails cleanly in the host and the program never sees it.

A number may be **reused** only once the host can no longer call it,
that is, once its wrapper is gone (step 2). A number freed while a
wrapper may still exist (an explicit release, 3.3) is a tombstone: freed
in the VM, never reused, so that a late call answers `Dead` rather than
reaching another object.

### 3.2 One expat per object

The same closure crossing twice makes two expats and two wrappers today.
A map from object to number, keyed by identity hash (stable across
collections), makes it one. This also gives `removeEventListener` the
same JS function that `addEventListener` was given, which it needs to
work at all; today it silently removes nothing. It also gives the host
one wrapper per object, so JS `===` on two crossings of one object holds.

### 3.3 Explicit release

`vm releaseExpat: object` frees the object's expat (a tombstone, 3.1).
Libraries that know a callback's end call it:

- **Promise reactions.** Host.ns's `jsPromise then: [...]` passes two
  closures, of which at most one ever runs. The platform's promise bridge
  should release both when either runs.
- **Listeners.** A platform `removeEventListener:` releases after
  removing.
- **One-shot timers** release after firing.

This is the only release on hosts without a collector.

## 4. Step 2: the host says when a wrapper dies

### 4.1 The web host

`eurasia.mjs` registers each wrapper (a function today, any JS object a
later kind of expat crosses as) with a `FinalizationRegistry` under its
expat number. The wrapper must be the only thing in JS that names the
number, so that its death means the host can no longer enter through
it. The finalizer pushes the number onto a `dropped` list.
Nothing calls the VM from the finalizer.

### 4.2 Delivery at clearing points

Dropping an expat changes what the VM's roots reach, and weak arrays
and ephemerons can observe that, so a drop is an **input**. To keep
replay exact without a new kind of event, drops are delivered at
clearing points and logged in the clearing record:

- `Clearing` gains `dropped: Vec<u32>`.
- A new `Host` method `fn dropped_expats(&mut self) -> Vec<u32>` (default:
  empty) is called at the start of a clearing point, before the
  collection. The VM frees those slots (now reusable, 3.1).
- The Recorder logs them in the `Cleared` event; the Replayer returns the
  logged list. That is a log format change (`LOG_VERSION` + 1).

With only steps 1 and 2, every expat whose object doesn't, through an
Alien, keep its own wrapper alive is collected: timers, promise
reactions nobody released, and listeners whose closures don't capture
their element.

### 4.3 As built (2026-12-03; eurasia 79b6746)

- **VM.** A dropped expat becomes `(nil, FREE_EXPAT)` (`u32::MAX - 1`);
  `Vm::free_expats`, lowest first, is rebuilt from the table with the
  index, so it needs no format change and restores as it was. A closure
  crossing takes the lowest free number before growing the table. A drop
  of a tombstone frees it too; a drop of a free or unknown number is
  ignored. At a clearing point the live VM asks `host.dropped_expats()`
  before it collects and passes the list on in its `Clearing`; a replay
  takes it from the logged `Clearing` instead.
- **Log.** `Clearing::dropped`, after the cleared list in event 19.
  `LOG_VERSION` 4 → 5; older logs are refused, as before.
- **Web host.** `ffi_next_dropped()` (an import; -1 when none) feeds
  `dropped_expats`. `eurasia.mjs` holds each wrapper in a `WeakRef`
  (`Map` by number) and registers it with a `FinalizationRegistry`; the
  finalizer pushes the number only if no newer wrapper for it is alive,
  and making a wrapper anew takes its number off the pending list, so a
  number is never reported while a wrapper for it lives.
- **A JavaScript subtlety.** A `WeakRef`'s target stays alive until the
  job that made or read it ends, so a JavaScript collection in the same
  turn as the crossings frees none of them: the probe collects in a later
  turn and reads the result in the one after.
- **Measured.** `EurasiaExpatDropProbe` (web-tests.sh, interpreted and
  compiled, under `node --expose-gc`): of 1000 closures handed in turn
  to one JavaScript property, 1 object stays and the second 1000 reuse
  the freed numbers (1005 numbers in all, against 2004 without a
  JavaScript collection, the control, which keeps all 1000). Recorded
  with checkpoints, it replays from the start and from a checkpoint
  (replay-tests.sh). `controls.stats()` (and `window.eurasiaStats()` in
  ide.html; heap_stat 3 and 4) report live expats and numbers given out.
- **In the IDE** (before step 2): one round of browsing (Newspeak Source,
  Collections, List, home) left about 1600 expats and 5700 host
  references; about 1000 listeners were added, mostly Hopscotch's
  per-render hover and press listeners on image buttons and links, whose
  closures capture their element. That is the cycle of section 1, which
  step 2 alone does not free; step 3 does.
- **Eastasia.** `Host::dropped_expats` and `Clearing::dropped` are in
  `host.rs`/`replay.rs`, contract files, committed on contract-v9 (5ac6d41)
  and merged into main. First main's clock change (snapshot format 10, log
  format 4; a014b84) was carried to the contract (6b73e1a), so that both
  trees number log versions alike: both are now at log format 5. The
  contract tree's VM asks no host for drops.

## 5. Step 3: breaking the cycle

### 5.1 Idea

At a full clearing point the VM finds the Aliens that are alive **only
because the host may call an expat**, and tells the host. The host holds
those objects weakly. If the page drops the element, the JS collector
can now collect the element, its listener and the wrapper together; the
finalizer (step 2) drops the expat; the next full clearing point frees
the expat's object and its Aliens; `Host::released` frees their slots.

### 5.2 The two-phase mark

Done before the full collection, as a separate mark-only pass (the
collector's `Marker`):

1. **Phase 1:** mark from every root except the expats. Weak arrays and
   ephemerons are traced **as if strong** in both phases (5.4).
2. **Phase 2:** for each expat whose object is unmarked after phase 1
   (a *host-held* expat), mark from it. Each phase-2 object records the
   expat that reached it first. When a traversal from expat `e` reaches
   an object already marked by expat `f` in phase 2, `union(e, f)`
   (union-find). The resulting **groups** partition the host-held
   expats; each group gets the Alien references its traversals found.

Phase 1 objects stop phase 2: the live document model, reachable from
the roots, does not join every listener into one group. The cost is one
mark of the reachable heap plus a union-find, linear overall.

### 5.3 Telling the host, and the invariant

A new output-only `Host` method:

```rust
/// After a full clearing point: these expats are held only by the host,
/// in groups; each group's references are held only through it.
fn host_held(&mut self, groups: &[(Vec<u32>, Vec<u32>)]) { let _ = groups; }
```

Like `released`, the Recorder forwards it without logging, and the
Replayer and the native host ignore it.

The web host:

- Replaces `refs[r]` with a `WeakRef` for each reference in a group
  (values that cannot be weakly held stay strong).
- Keeps `groupOf[expat]`.
- **Before** any entry through a host-held expat (section 1), makes its
  group's references strong again. They stay strong until the next full
  clearing point re-runs 5.2. To make that hard to get wrong, every
  entry goes through one JS function, `enter(id, ...)`, which
  strengthens and then calls the VM. Today the only entry is the
  wrapper's call of `eurasia_callback`. A new kind of expat adds entries
  by calling `enter`, never the VM's exports directly.
- At each full clearing point, makes everything strong and applies the
  new report.

**Invariant:** while a reference is weak, no running Newspeak code can
reach its Alien. Proof sketch: only the group's expat objects reach the
group's phase-2 objects. Phase-1 objects can't reach them (or they would
be phase 1), nor can another group's (or the traversal would have
merged the groups). Running code gets hold of an expat's object only
through an entry, whatever kind of object it is, and every entry
strengthens the whole group first. So by the time Newspeak
code can marshal the Alien out, or store it where phase 1 will find it
next time, its object is strongly held again.

### 5.4 What could break the invariant

- **Weak arrays and ephemerons:** a weak array reachable from the roots
  could hand back an Alien that only an expat holds strongly. Tracing
  them as strong in both phases means such an Alien is phase 1, so its
  reference stays strong.
- **`vm allInstancesOf:`** walks from all roots, expats included, and so
  can reach anything. Before answering, the VM sends a "strengthen all"
  (`host_held(&[])` with a flag, or a separate method) and the host makes
  everything strong until the next full clearing point.
- **Other actors:** an expat runs in its owning actor; actors share no
  objects except through far references, which are roots of the
  receiving actor. No new hazard, but the walk is cohort-wide.
- **Snapshots** hold no expats and kill all Aliens on a restore into a new
  host, so they're unaffected.

### 5.5 Timing

Collecting a cycle takes a full VM clearing point (to weaken), a JS
collection (to drop), then another full VM clearing point (to free the
expat's object, then `released`). Entries in between only re-strengthen their
own group, so a live widget that gets mouse events doesn't keep a
detached rendering alive.

### 5.6 As built (2026-12-03; eurasia 69a7a31)

- **A correction to 5.3.** A `WeakRef` alone is not safe. A group's
  wrapper can be alive while its referenced object is not otherwise held
  (a closure JavaScript keeps, say in a global or a timer, that captures
  the Alien of an object nothing else holds). The JavaScript collector
  would then free the object, and the next entry would strengthen a dead
  reference. So each of the group's live wrappers also **keeps** the
  group's objects, as the key of a `WeakMap` entry whose value is the list
  of them: an ephemeron. The objects die only with all the group's
  wrappers, and a cycle (element, listener, wrapper, element) is still
  collected, because the ephemeron's key is only reached through its
  value. `Host::host_held`'s contract says so: the host must keep a
  group's objects while it can still enter through the group.
- **VM.** `Heap::host_held_groups` (gc.rs) does the two-phase mark on the
  heap just after the full collection, so it sees only live objects and
  needs no forwarding. Phase 1 notes the references it reaches. Phase 2
  records, per object, the first expat to reach it, in a `BTreeMap`.
  Besides traversals meeting, two Aliens of one reference also join their
  groups. Groups that weaken no reference are left out. Unit test:
  `host_held_expats_are_grouped_with_the_references_only_they_reach`.
- **When.** `Vm::report_host_held` runs at a full clearing point, after
  `released`, whenever the VM holds host references or last reported a
  group. An empty report means everything strong. `vm allInstancesOf:`
  sends one (only if the last report had groups) instead of a separate
  method. A replay (the host decides the clearing) reports nothing, and
  the Recorder forwards without logging, so the log format is unchanged.
- **Web host.** `ffi_host_held(ptr, len)` takes one run of numbers: per
  group, the count and numbers of its expats, then of its references. A
  weak reference's slot holds `WEAK`; `weakRefs` maps it to a `WeakRef`.
  One whose object died (so its whole group is unreachable) holds `DEAD`
  until the VM releases it; an operation on it answers "dead" (7). Every
  entry goes through `enter(id)`. The report first strengthens
  everything, then replaces `groupOf` and `keep`.
- **Grouping is conservative.** A host-held closure reaching a big
  structure joins every other closure that reaches any part of it. In the
  probe, a WeakArray of markers held only by a timer's closure merged all
  1000 cycles into one group that the pending timer kept alive, so the
  probe keeps it in a slot. Phase-1 objects stop the traversals, so this
  only happens with structures reachable from nothing but the host.
- **Tests.** `EurasiaExpatCycleProbe` (web-tests.sh, interpreted and
  compiled; also checked under `EURASIA_GC_STRESS`). Of 1000 objects, each
  in a cycle with its own closure, 1 stays and 3 host references are left
  at exit. An object only a JavaScript-held closure reaches survives a
  JavaScript collection, is stored by that closure, and survives another
  after the closure is dropped. `run()`'s `hostHeld` option (test-only;
  `EURASIA_HOST_HELD` in run-node.mjs) gives the controls, each of which
  goes red: `off` keeps all 1000 (1002 references); `nokeep` and
  `nostrengthen` each leave the stored Alien dead. Recorded with
  checkpoints, it replays from the start and from each checkpoint
  (replay-tests.sh).
- **Scheduling.** Only a full clearing point releases references and
  reports host-held groups, and the IDE went 24 rounds of browsing
  without one: its old objects did not double. A full clearing point is
  now also due when the host references plus live expats have doubled
  since the last one (`Vm::host_share`, at least 4096). With that, 60
  rounds made 4 reports instead of 1. Replay is unaffected: it takes its
  clearings from the log.
- **Measuring.** heap_stat 5-8 (`controls.stats()`: `hostHeld`,
  `groups`, `groupReferences`, `reports`) give the last report's
  host-held expats, groups, weakened references, and the number of
  reports; `weakReferences` counts the host's weak slots.
- **In the IDE: the history, not the VM.** The analysis works there:
  at a report, about 90% of live expats are host-held (36254 of 39698).
  But in a browsing loop (Newspeak Source, Collections, List, home)
  JavaScript collects almost none of the wrappers: live expats never fall
  (95K after 60 rounds) and host references keep growing (173K). A
  diagnostic (`Vm::retention_report`, `controls.retention()`, the
  shortest path from a root to each Alien the roots reach, tallied by
  its first and last objects) showed why. After 12 rounds, 16588 of the
  17832 Aliens the roots reach are held through `IDEWindow >
  SinglePageNavigationHistory > List`, under 12 distinct
  `ObjectPresenter`s, one per visit to List. Opening a class presents a
  fresh exemplar (`ClassSubject>>presenter` evaluates `:exemplar:`), so
  its `ObjectSubject` is never equal to the last one, `equalVisitOr:`
  finds no equal visit, and the history (and `ids`, whose keys are
  never erased) keeps every visit's presenter, with its whole rendering.
  A strong reference to any node keeps the node's detached DOM tree
  alive, and with it every listener in it. That is the IDE's history
  retaining what it was built to retain, on psoup as well. Control:
  the same loop without opening List. After 30 rounds the roots reach
  only 3639 Aliens, 3077 of them the one `NamespacePresenter`'s current
  rendering. Host references fall back at each full clearing point
  (21145, then 5439, 6923, 8478 over 90 rounds).
- **Open: a smaller leak on the JavaScript side.** In that control, the
  weakly held references still grow (1123, 2319, 3532 at the three
  reports), and so do live expats after each clearing point (5054,
  7736, 10634): about 40 references and 90 expats a round. These are
  not reached from the VM's roots, so something in JavaScript keeps
  their wrappers or elements alive. Next: a heap snapshot of the page
  (retainers of the weakly held objects).

## 6. Testing

Probes in the style of `EurasiaHostReleaseProbe`, run by `web-tests.sh`
under Node with `--expose-gc` so the probe can force a JS collection:

- **Leak:** 10000 times, make an element, add a listener whose closure
  captures it, and drop it. Expats and host references must stay
  bounded. The old wasm is the negative control.
- **Resurrection:** a listener on a detached-but-kept element stores its
  element's Alien in a global from inside the callback; force JS and VM
  collections; the stored Alien must still work.
- **Weak array:** a host object reachable only through an expat and a
  root weak array must survive.
- **Explicit release:** calling a released expat makes JS throw, and the
  number is not reused while the wrapper lives.
- **Replay:** record a run with drops, then replay it: `replay-tests.sh`
  must match, including the weak clearings.
- **GC stress and compiled code** (`EURASIA_GC_STRESS`, `EURASIA_JIT=1`) for
  each.

## 7. Eastasia

Eastasia is native only (Eastasia design: "not for the browser"), so it has
no JavaScript, no `platform js`, and never runs the JS libraries of 3.3.
Its host objects are C and Objective-C ones, through its FFI.

- Step 1 carries over: tombstones, one expat per object, and
  `vm releaseExpat:` (native 182). Libraries reach it through Eastasia's
  own FFI platform module, not `platform js`.
- Step 2's source of drops is the ObjC runtime: when it disposes an `@?`
  block, the host drops the block's expat. ObjC method expats are one per
  class (FFI design, section 5), so they need nothing.
- Step 3 does not apply. The C side has no collector to collect a cycle
  once its references are weakened; a cycle through ObjC is broken by
  releasing explicitly (step 1) or by the ObjC side disposing the block.
- The FFI design's "expats stay as they are: never released" changes to
  point here.

**As built in Eastasia's VM (2026-12-03): step 1, the VM's side.**

- **What.** `natives.rs` as the contract's (native 182). In the
  interpreter, as on Eurasia: a released expat is the tombstone
  `(nil, RELEASED_EXPAT)`, never reused; an index from (object, owner) to
  number, rebuilt after every collection (minor ones too), after `become:`
  and on restore, so an object crosses as one expat per actor; a call
  through a tombstone answers `HostError::Dead`. No format changes.
- **What the Mac host does with it.** A call of a released block or
  callback reports the failure on stderr and answers zero; nothing
  unwinds into Objective-C. The block, its descriptor and its libffi
  closure are still never freed: the release frees the Newspeak closure
  and what it alone reaches, not the native memory.
- **Not done** (as of the first commit; see the next entry). Freeing the
  host's block; `once:`/`once:or:` on Eastasia; a recording with
  releases replayed on Eurasia.
- **Checked.** `eastasia/scripts/expat.sh` runs
  `EastasiaExpatReleaseProbeApp.ns`: interpreted, compiled, with a
  collection every 101 allocations and the heap verified, recorded, and
  replayed from the start and from a checkpoint the probe takes between
  one closure's two crossings. Controls, each made in the interpreter
  and taken out again: a release that leaves the slot (the released
  block runs: 4 checks fail); no lookup in the index (the closure that
  crossed twice keeps its object and one block runs: 2 fail); no rebuild
  on restore (the replay from the checkpoint diverges). The full checks pass with it (2026-12-03): fmt, clippy 0, 110 unit tests, the agreement gate including the compiled replay of the recorded IDE session, the collector checks, the 16 Are We Fast Yet results, and the kernel tests and benchmarks under stress compiled.

**As built in Eastasia's Mac host (2026-12-03): blocks are freed, and their expats dropped.**

- **What.** `global block:signature:` now answers a heap block: built
  in clang's stack-block layout with a copy and a dispose helper and
  copied to the heap by `_Block_copy`. The host's table holds it while
  the VM has its Alien (as it holds any object); Objective-C retains it
  for as long as it wants. When the last of them lets go, the runtime
  calls the dispose helper, which frees the libffi closure and the
  `Imp` behind it; the runtime frees the block. One descriptor per
  signature is kept for good. So the native memory goes when nothing
  can call the block any more, whether or not its expat was released,
  and never while Objective-C can still call it: a call of a block
  whose expat was released still arrives, and still fails as dead.
- **`once:` and `once:or:`.** Eastasia runs the same platform class as
  Eurasia (`platform/Eurasia/Runtime.ns`), so they were there already;
  a closure is wrapped before it is made a block
  (`global block: (js once: [...]) signature: 'v'`). The native
  libraries make no blocks yet: their callbacks are methods
  (`addMethod:`), which live as long as their class, so there was
  nothing to convert.
- **Drops (step 2).** Eastasia has the contract's two commits (clock
  6b73e1a, drops 5ac6d41): `natives.rs` and `replay.rs` are the
  contract's, logs are format 5 and snapshots format 10. Its VM does
  with a dropped expat what Eurasia's main does (section 4.3): asks
  `Host::dropped_expats` before a collection it decides, takes the list
  from the clearing in a replay, makes the slot `(nil, FREE_EXPAT)` and
  gives the number out again, lowest first; a dropped tombstone is freed
  too. The Mac host counts, per expat, the closures it made that can
  still call it (blocks, methods, C callbacks). When a block is freed
  and the count reaches zero the expat is queued, and the queue is what
  `dropped_expats` answers; a block made for a queued expat takes it
  off the queue, since the VM has not heard yet and the number still
  names the same closure. A method's closure and a callback's are never
  freed, so an expat that has one is never dropped. The count and queue
  are shared and locked, because a block is freed on whatever thread
  lets go of it last. So a block's closure needs no `releaseExpat:` to
  be collected: one full collection frees the block (the Alien is
  gone), and the next clearing point hears of the drop.
- **The clock.** As in the contract: the VM keeps a `Clock`, saved in a
  checkpoint; natives read time through it; a restore into a new host
  goes on from the latest reading; a wakeup is handed to the host in
  host time.
- **Not done.** A method's closure and a C callback's
  (`callback:signature:`) are never freed: nothing says when C has
  stopped holding a function pointer. Step 3 does not apply (no host
  collector, so no cycle through the host that weakening would free: an
  Objective-C object that holds a block whose closure holds its Alien
  stays, as any retain cycle does). The contract tree's own interpreter
  still stubs 182 and drops nothing, so a recording with releases or
  drops replays on Eurasia's main only.
- **Checked.** The probe also wraps closures with `once:` and
  `once:or:` (the first call runs, later ones and the pair's other do
  nothing, and what they captured is collected), lets go of all its
  blocks at the end, and checks that the closure of a block it never
  released is collected after two collections. `expat.sh` counts the
  seven freed blocks in the host's trace (`EASTASIA_FFI_TRACE`), with
  and without a collection every 101 allocations, reads there that a
  last closure takes number 0 again, and replays the recording on
  Eurasia's main (when built) from the start and from the checkpoint.
  Unit test `blocks_and_callbacks_are_closures`: two blocks freed when
  the VM lets go; one an array still holds is not freed and still runs;
  an expat with two blocks is dropped after the second, not if made a
  block again first, and is reported once. Controls: a block that keeps
  the count it was made with (the unit test fails, the script reports 0
  of 7); `EASTASIA_FFI_KEEP` (nothing freed: the drop check fails);
  drops ignored by the VM (the drop check fails); freed numbers not
  given out (the script's number check fails). The contract tree's
  Eurasia diverges on the recording at the first release, which shows
  the replay on main tells. Full checks 2026-12-04 (with the Alien-send
  change below and native 183): fmt and clippy clean, 110 unit tests,
  `agree.sh` with the compiler's gate, `collector.sh`, the 16 Are We
  Fast Yet results and the two stress runs, `ffi.sh`, `scene.sh`,
  `expat.sh` and `reclassify.sh` all pass.
- **The recorded IDE session.** A session recorded in a browser showed
  a hole in the contract: a not-understood send to an Alien was cached
  either as a plain `doesNotUnderstand:` (three allocations) or as the
  VM's shortcut (one), according to whether the kernel's
  `hostNamesFully` was known when the cache entry was made, so the
  allocation clock depended on when a lookup cache evicts. Contract
  9df947c (log format 6) closes it: until the host has been asked, such
  a send is not cached at all. Eastasia has the same (`AlienSend::
  Unasked`), and flushes its lookup cache on a restore into a new host.
  `eastasia/target/ide/session.eurl` is now a format 6 session of 8206
  events; it replays on Eastasia interpreted and compiled, with the
  heap verified, and on Eurasia's main. `agree.sh` replays it on main
  (the contract tree's VM stubs 182) and from checkpoint 2 only if the
  log has one; this one has none.

## 8. Order and open questions

The steps add up; none replaces an earlier one:

| Step | Needs | What only it does |
|---|---|---|
| 1 | — | Freeing a slot, which 2 and 3 end in. One wrapper per object (a bug fix). Explicit release: the only release on a host without a collector (native, Eastasia's C side), and the prompt one for one-shot callbacks anywhere. |
| 2 | 1 | The signal that the host can no longer enter through an expat. Without it, step 3 weakens references that nothing ever frees. Alone, it collects expats that are not in a cycle after one JS collection. |
| 3 | 1, 2 | The cycle through the host. It only arranges for JS to drop the wrapper; step 2 turns that into a drop. |

So the order is 1, 2, 3, and stopping after any step leaves a consistent
system.

Open:

- **Names:** `vm releaseExpat:`, `dropped_expats`, `host_held`.
- **Where releases live:** whether the promise bridge and the listener
  helpers live in psoup's shared modules (and so need a psoup
  equivalent) or in Eurasia's platform only.
- **Whether step 3 is needed:** delegated events may make it rare enough
  to stay at steps 1 and 2. The leak probe will tell how common the
  cycle is in the IDE.
