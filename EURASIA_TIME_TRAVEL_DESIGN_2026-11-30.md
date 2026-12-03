# Eurasia: a time-travelling debugger

**Date:** 2026-11-30
**Status:** Draft. Tier 1 built (command line and browser) and tier 2's stops
inside a turn built, 2026-12-02 (section 11); contract-v9 merged into
eurasia's `main`.
**Context:** `EURASIA_M7_SNAPSHOTS_REPLAY_DESIGN_2026-11-18.md` (recording,
checkpoints, replay); `VM_KERNEL_CONTRACT_DESIGN_2026-11-09.md` section 5
(the nondeterminism ledger); `VM_KERNEL_OPERATIONS_2026-11-10.md` section 9,
which leaves replay control "to the time-travel design";
`EASTASIA_DESIGN_2026-11-23.md` section 3 (contract version 9);
`eurasia/docs/SNAPSHOT_FORMAT.md` (format 9, on the branch).

## 1. The question

Eurasia records and replays. How do we show that to a programmer as a
debugger that goes back in time? Specifically:
- What is the UI?
- What can the IDE do in its own VM?
- What needs a second VM, controlled from outside, perhaps through remote
  mirrors?

## 2. What exists

From M7, on `main`:
- **A recording host** wraps the real one and logs every input and output
  at the `Host` boundary. A **replaying host** answers inputs from the log
  and never touches a real host. The first output that differs is reported
  as **divergence**, with its log position.
- **Checkpoints** are taken mid-turn, are cohort-wide and include paused
  stacks. They travel in the log, so a log is self-contained. The browser
  keeps the last K (`keep=k`, default 2).
- A session recorded in the browser replays natively with every output
  identical, from its start or from a checkpoint.
- **Restore into a new host** brings the whole IDE back: windows,
  histories and open debuggers. Aliens are dead and get rebuilt.
- **Gaps:**
  - Replay exists only natively (`eurasia --replay`); eurasia-web exports
    recording but not replay.
  - Recording a run restored from a checkpoint is refused.

From `contract-v9` (section 4 says what it changes here):
- identity hashes are numbered on first request;
- snapshot format 9, with a canonical node order;
- weak clearing is a logged input, at clearing points;
- recordings replay across Eurasia and Eastasia (`eastasia/scripts/agree.sh`).

## 3. Where the debugger can live

### 3.1 Not in the VM being rewound

Restoring a checkpoint replaces the whole cohort: the heap, every actor,
and so the IDE and its debugger too. Rewinding one actor alone is not
possible:
- actors share one arena;
- far references and promise records tie their states together.

An in-image undo log of writes would be a different mechanism. It would
cost on every store, and it would not reuse M7.

So **inside the IDE**, in its own VM, one can:
- record;
- take checkpoints;
- save the log;
- show what the log contains.

**Going back in time means another VM**, started from a checkpoint and
replayed forward. Replay never needs a real host, so that VM can run in any
of three places:
- a second wasm instance in the page;
- a Web Worker (no DOM is needed; `web/run-node.mjs` already runs the VM
  without one);
- natively, under `eurasia` or `eastasia`.

### 3.2 The controller

A **controller** outside the target VM owns:
- the log;
- the checkpoints;
- the target's lifecycle: restore, replay to a moment, stop, go live,
  discard.

This settles the question left open in `VM_KERNEL_OPERATIONS` section 9.
**Replay control is a host-side tool, not a kernel operation.**

The debugger's UI can then live in one of two places:
- **Inside the target, once it goes live.** Replay to the moment, then
  restore into a new host. The ordinary IDE and debugger come up at that
  moment, with local, synchronous mirrors. Sections 6 and 7.
- **In a separate IDE**, which keeps its place while the target moves,
  through remote mirrors. Section 8.

## 4. What contract version 9 changes

### 4.1 Object identity across moments has to be built

Up to format 8 every object carried its allocation sequence number. That
named an object across replays for free: the object born at allocation *n*
is the same in every replay.

Under v9 objects carry nothing. Replay is still deterministic, so the
object is still the same in every replay, but nothing names it. Two rules
follow.

**Rule 1: the debugger never asks a replaying target for an identity
hash.** A first `identityHash` is now a mutation:
- it advances the actor's hash counter;
- it changes what the next checkpoint holds;
- the log records each checkpoint's digest, so the replay diverges there.

The same goes for anything that hashes indirectly, such as an inspector
keeping target objects in an identity-keyed collection. Remote handles live
in a table outside the target's heap. Rule 1 does not bind a target that
has gone live: it is no longer replaying.

**Rule 2: stable names are made in debug-mode replay** (section 8.3):
- an object allocated during the replay is named by its **birth tick**;
- an object that existed at the replay's starting checkpoint is named by
  its **canonical node index** in that checkpoint.

### 4.2 The time coordinate is in the contract

The allocation counter is a logical clock:
- an allocation the optimizer elides still ticks it;
- an allocation the VM makes for itself (selector strings, an alien send's
  name) does not;
- the ticks are written into `kernel-semantics.tex`, and the natives' tick
  counts are in `VM_KERNEL_OPERATIONS` section 13.

So **a moment is (log position, allocation count)**, and it is the same:
- in the interpreter and in compiled code;
- on Eurasia and on Eastasia.

It is coarse inside a loop that does not allocate. Section 9 discusses
that.

### 4.3 Debugger roots do no harm

Before v9, what a weak reference cleared depended on the collector seeing
an object unreachable. An object a debugger held in the target would stay
alive, its weak references would not clear, and the replay would diverge.
Now the log says what clears, and the replaying VM clears exactly that.

So the target may keep whatever the debugger holds, on one condition:
**debugger roots stay outside the canonical walk.** Otherwise
`allInstancesOf:` in the replayed program would see more instances.

### 4.4 The replay can be split across the two VMs

The same heap gives the same checkpoint bytes on either VM. So:
1. Eastasia, with its JIT, replays natively to a checkpoint near the
   moment;
2. Eurasia loads that checkpoint and steps and inspects in its interpreter,
   where every frame is already materialized.

Replay distance is where time travel spends its time, so this matters.
Eastasia could step too (it keeps full scope descriptors at send sites,
`EASTASIA_DESIGN` section 3.3), but stepping in Eurasia does not depend on
that.

### 4.5 Old recordings

Log format 3 refuses older logs, so recordings made before the merge are
gone. Format 8 images still load, and the Newspeak packager still writes
format 8.

## 5. Three tiers

| Tier | What it gives | Where the debugger lives | New machinery |
|---|---|---|---|
| 1 | Scrub a recorded session; open it live at any top-level event | inside the target, live | replay in wasm; a log index; a timeline page |
| 2 | Stop in the past at a breakpoint; reverse-continue; who wrote this slot | inside the target, live | moments; stop conditions; denser checkpoints |
| 3 | A debugger that stays put while time moves; object histories | a separate IDE | remote mirrors; object names across moments |

Each tier is useful on its own. We go on to the next only if the one before
leaves a real gap.

## 6. Tier 1: scrub and go live

**The UI.** A timeline of the log's top-level events: clicks, keys, timer
resumes, idle callbacks. The M7 test session had 395 of them.
- Each event has a label: its kind, plus whatever its arguments or the
  host requests around it show (an element, a key).
- Checkpoints are marked on the timeline.
- Choosing an event opens the target at that moment, in a new page or
  iframe, as a live IDE.

**Mechanism.** The controller:
1. picks the nearest checkpoint at or before the event;
2. restores it into a fresh VM;
3. replays to the event's log position;
4. calls `restored_into_new_host`, which kills the aliens, resets the lazy
   alien slots and sends the restore role;
5. runs on with a live host.

The IDE rebuilds its display, as it does after Save Image.

**Work:**
- **eurasia-web: replay to a position, then go live.** New exports: load a
  log, replay to a position (`replay::replay` with a stop position), then go
  live.
- **A log index**: the top-level events with kind, label and position, and
  the checkpoint positions. Native and wasm.
- **The timeline page**, in JS, in the manner of `web/images.mjs`'s chooser,
  reached from `ide.html` when a log is loaded or kept.
- **Checkpoints spaced for scrubbing.** keep-2 bounds memory but makes a far
  event a long replay. Proposed: keep checkpoints dense near the present
  and sparser further back, such as one per power of two of distance,
  within a memory budget.

**Checks:**
- A session opened at event *k* shows what the original showed after
  event *k*: compare the outputs up to *k*.
- Negative control: a log tampered before *k* diverges.

**What it gives on its own:** "take me back to just before I clicked that".
That covers crashes and wedged images, and it needs no change to the IDE.

## 7. Tier 2: breakpoints in the past

**Moments.** A moment is (log position, allocation count), as in section
4.2. The replayer stops at the first safepoint at or after the moment.
Safepoints already run on the allocation counter, so this is a comparison
the VM already makes.

**Stop conditions:**
- a moment;
- a method activated;
- a slot of a named object written (section 8.3 for the naming);
- an exception signalled.

Conditions other than a moment are checked by the interpreter: run the
replay with the JIT off, or deoptimize the methods the condition names.

**Stopping.** The replayer pauses the running thread at the stop and goes
live. The paused stack is handed to the in-VM debugger by the existing
broken-thread mechanism (M6: pausing waits for a debugger in another
actor). The user then has the ordinary debugger, local and synchronous, on
a VM that is disposable: anything the user evaluates there perturbs only
that copy.

**Going backwards takes two passes:**
- **Reverse-continue:** pass 1 replays from a checkpoint to the present,
  noting the moment of the last time the condition held. Pass 2 replays to
  that moment and stops.
- **Reverse step:** the same, with "a step boundary in this frame" as the
  condition.
- **Who wrote this slot:** pass 1 watches the slot and notes the last
  write before now.

**The UI** adds to tier 1's timeline:
- step back and reverse-continue buttons in the debugger;
- a "stop here in the past" command on a breakpoint;
- the found moments marked on the timeline.

Each command restores and replays, so the debugger that comes up is a new
one at the new moment. The controller reopens it on the corresponding
frame.

**Rule 1 applies until the target goes live.** A stop condition must not
hash or allocate in the target. Conditions are evaluated by the VM, not by
Newspeak code running in the target.

## 8. Tier 3: a separate debugger IDE

### 8.1 Why

In tiers 1 and 2 each move in time brings up a new debugger, so nothing in
the UI persists across moments:
- a slot's value over time;
- two moments side by side;
- an object's history.

Tier 3 keeps the debugger in an IDE that does not move, driving the target
through remote mirrors.

### 8.2 Remote mirrors

Today's `Debugging` and `ActivationMirrors` assume local, synchronous
mirrors. The browser's main thread cannot block on a worker, so remote
mirrors answer promises.

**Proposed:**
- At each stop the controller fetches a shallow snapshot: frames, their
  temps and receivers, and each value's class and printed form. Presenters
  work on it synchronously.
- Expanding a node fetches more through `AsyncContentComposer`, the way
  async content already appears.
- The mirror protocol carries handles from section 8.3, never target
  identity hashes (rule 1).
- **Printing.** A printed form computed by running `printString` in the
  target perturbs it. The controller treats the target as dirty afterwards
  and restores before the next move. Printing done by the VM from the
  object's structure (class name, slots) needs no such care.

**Evaluating in the past** runs in the target in the same way: evaluate,
mark the target dirty, restore before the next navigation.

### 8.3 Naming objects across moments

In debug-mode replay only (the target is disposable):
- **Born during the replay:** the VM keeps a side table from birth tick to
  object for the allocations the replay makes. The birth tick is unique (one
  allocation per tick) and the same in every replay from any earlier
  checkpoint.
- **Present at the starting checkpoint:** the object's index in the
  canonical node order of that checkpoint. The VM can compute it by the
  canonical walk.
- **Across checkpoints:** an object named in checkpoint A has another index
  in checkpoint B. A replay that crosses B records the mapping: a birth
  tick or an A-index, to a B-index. The controller keeps these mappings, so
  a name survives being restored from a later checkpoint.

The side table and the mappings are debugger roots, outside the canonical
walk (section 4.3).

### 8.4 The UI

- An inspector whose values carry a time axis: a slot's history, as a list
  of (moment, value), found by one replay with a write watch.
- Two moments side by side.
- The timeline shared by every view; the debugger's frames, inspectors and
  object histories follow the selected moment.

## 9. Open questions

1. **Granularity inside loops that do not allocate.** The allocation count
   does not advance there, so moments cannot tell iterations apart.
   - Options: a replay-only counter of sends and back-jumps, kept by the
     interpreter in debug mode, or "step" defined as stopping on the next
     activation.
   - Recommended: the debug-mode counter, with the moment then (log
     position, allocation count, steps since). The contract need not know.
2. **Showing the target's screen mid-replay.** Its host requests are logged
   but not executed, so nothing is drawn until it goes live. They could be
   applied to a sandboxed DOM. A nice-to-have.
3. **Edit in the past and replay forward.** Change code at a moment, then
   feed the recorded inputs that followed until the first divergence; the
   divergence report shows where the fix changes behaviour. Inputs whose
   results depended on host requests stop making sense after the
   divergence. A stretch goal.
4. **Recording a live target.** Recording a run restored from a checkpoint
   is refused (M7). A target that went live is therefore not recorded. That
   is acceptable at first.
5. **Parallel actors.** The first hash of a shared object is to be logged
   (`EASTASIA_DESIGN` section 3.1). Until then Eurasia runs one actor at a
   time, and nothing here depends on it.
6. **Where the target runs in the browser.** A Worker keeps replay off the
   main thread, and the user interface stays responsive during long
   replays. Going live needs the DOM, so a live target is a page or an
   iframe: the Worker hands it a checkpoint at the moment. Recommended:
   replay in a Worker, go live in a new page.

## 10. Order of work

1. **Merge `contract-v9` into eurasia's `main`.**
   - Expect a small conflict in `interpreter.rs` with 905c3d9 and f2dd5c4
     (safepoints in callbacks, the SmallInteger fast path).
   - Rerun `replay-tests.sh`, `web-tests.sh` (EurasiaCallbackSafepointProbe)
     and `agree.sh`.
2. **Tier 1, native first:** `eurasia --replay LOG --to POSITION --live`
   restores, replays and goes live. Check: outputs up to the position match,
   with a tampered-log negative control.
3. **Tier 1 in the browser:**
   - replay exports in eurasia-web;
   - the log index;
   - the timeline page;
   - checkpoint spacing.
4. **Tier 2:**
   - moments and stop conditions in the replayer;
   - stop and go live onto the paused stack;
   - reverse-continue.
5. **Tier 3,** if tier 2 leaves a real gap:
   - birth-tick naming and checkpoint mappings;
   - the async mirror protocol;
   - a Worker target;
   - the time-axis inspector.

## 11. Progress

**2026-12-02. Step 1 done:** contract-v9 merged into eurasia's `main`
(`5a60769`).

**Step 2 done (eurasia d3c74e8):** native tier 1.
- `eurasia --events LOG` lists the top-level events and checkpoints by
  position.
- `eurasia --replay LOG [CHECKPOINT] --to POSITION [--save FILE] [--live]`
  replays from the last checkpoint before `POSITION`, stops before that
  top-level event, and takes the moment as a checkpoint: `--save` writes
  it, `--live` restores it into the command-line host and goes on.
  `POSITION` must be a top-level event's (not the start's) or the log's end.
- In `eurasia-core`: `replay_to`, `Log::top_level_events`,
  `Log::checkpoint_before` and `Log::clock_before`. The wasm side can reuse
  them for step 3.
- Checked in `replay-tests.sh` step 6, on the kernel tests recorded on wasm
  (40-odd timer resumes):
  - live from the middle resume prints exactly the rest of the recording;
  - the saved moment, run on its own, has the same outcomes;
  - a log altered before the moment diverges at the altered line and does
    not go live (the negative control);
  - a stop at a position that is no top-level event's, or at the start, is
    refused.
- A recording made on the command line has one top-level event: that host
  blocks, so timers are waited out inside the start. Moments come from
  recordings made on non-blocking hosts (the browser, Node).

**Step 3, browser tier 1 (2026-12-02, eurasia 6564a51).**
- **Shared with the command line:** `Log::index_lines` and
  `Log::check_stop` (eurasia-core), and `eurasia_snapshot::moment`, which
  replays a log to a moment and writes it as a checkpoint. `eurasia
  --events` and `--replay --to` now use them.
- **wasm:** `eurasia_timeline()` decodes a log and answers its index;
  `eurasia_moment(to, from)` answers the moment, or the divergence.
- **`web/replay.mjs`:** runs them in a VM instance of its own whose host
  imports all throw, since a replay must never reach a host. In-thread
  for Node, in a Worker (`web/replay-worker.mjs`) for pages.
- **`web/timeline.mjs`:** the panel (every event and checkpoint, and an
  Open button per event). Opening a moment keeps it in the origin private
  file system (directory `eurasia-moments`, the last five) and opens
  `ide.html?moment=name` in a new tab, where it goes on live.
- **Where it shows:**
  - In a recording IDE (`ide.html?record=n`), `eurasiaTimeline()` or
    Ctrl-Shift-T shows the session's own timeline.
  - `timeline.html` shows a saved log's (file picker, or `?log=url`;
    `?ide=` names the IDE page, `eurasia-timeline.html?ide=eurasia-ide.html`
    in out/).
- **Checked:**
  - `replay-tests.sh` step 6 on wasm: the same index as the command line,
    and a byte-identical moment, which run under Node prints the rest of the
    recording. A log altered before the moment is refused with the
    divergence, and so is a bad position.
  - By hand in the browser pane:
    - a recording IDE's timeline listed 529 events;
    - a moment opened from it came up live (a click opened an inspector);
    - the moment before the click on Workspaces showed the Home page while
      the recording page showed Workspaces;
    - `timeline.html` loaded a saved log.
- **Limits:**
  - Labels are raw: an idle callback shows as its expat number and
    arguments, not as "click on Workspaces".
  - A recording IDE keeps two checkpoints (`keep=2`), so the timeline covers
    only the stretch since the older one.
  - The automated pane blocks the new tab (a popup), so `openMoment` falls
    back to opening the moment in the same tab. A user's own click opens a
    new tab.
  - Ctrl-Shift-T is free on macOS. On Windows and Linux Chrome keeps it
    (reopen a closed tab), so `eurasiaTimeline()` is the way in there.

**Step 4, tier 2: stops inside a turn (2026-12-02, uncommitted).**
- **Where a stop may fall.** Only where no host operation is under way:
  in a turn, or in a callback from the host while the VM was idle (an
  event from the page). Most of the IDE's code runs in the latter. A
  callback made during a host operation sits on Rust frames waiting for
  that operation's result, which cannot be saved, so a hit there is not
  counted.
- **The rule** (`StopRule`, `Vm::set_stop_rule`): the nth activation (a
  hit) of a method with a selector, or the first safepoint at an
  allocation count. The check sits where the interpreter pushes a method
  frame and at both safepoint checks (turns, idle callbacks). Compiled
  code does not check: a replay runs interpreted.
  At the stop the VM takes the moment, a checkpoint with the stopped
  thread's frames, and the run ends with `VmError::Stopped`; `replay_to`
  reports `stopped` rather than a divergence.
- **Hits are numbered** from the log's first checkpoint, so they are the
  same in every replay. "Previous send" is hit n−1. Reverse-continue to
  the last send before an allocation count is a counting replay that stops
  there, then the stop at that hit.
- **Live, stopped** (`Vm::stop_for_debugger`): restored into a new host,
  the stopped thread's frames leave the stack as detached activations (as
  an unhandled exception's do). The restore handler is sent `stoppedAt:`
  with the top one, after `restored`. `Actors>>ImageHandler>>stoppedAt:`
  hands it to the handler of last resort with an `Error` ("Stopped at a
  moment of a recorded session"). The IDE's opens its debugger on the
  thread, where it can be stepped (`resume_activation`). Refused, with the
  reason, when there is no restore handler; the IDE installs one only once
  it has started, so a stop in its startup cannot go to a debugger, and
  the page says so rather than run on.
- **A moment taken in an idle callback** has the callback boundary as its
  bottom frame. Restored and continued without a stop, the boundary's
  return ends it as an idle callback's end does (the actor's loop drains
  what it queued).
- **Command line:** `eurasia --stop LOG (--at-send S [--hit N |
  --last-before A] | --at-allocation A) [--save FILE] [--live]`.
- **wasm:** `eurasia_stop`, `eurasia_stop_info`, `eurasia_stop_on_start`.
- **Browser:** the timeline's stop form (send n of a selector, Previous,
  Next) opens the moment with `?stopped`.
- **Checked:**
  - `replay-tests.sh` step 7, `EurasiaStopProbe`:
    - hit 3 goes to the debugger with `visit:` and 3;
    - reverse-continue from hit 4 lands on hit 3;
    - an allocation stop lands between hits;
    - a hit beyond the log, a send before none, and a log altered before
      the stop are refused;
    - inside an idle callback (`EurasiaCallbackSafepointProbe` on wasm),
      the moment continues to the probe's result;
    - on wasm, the stop is byte-identical to the native one.
  - By hand in the browser pane, an IDE session recorded with a click on
    Workspaces, stopped at `enterSubject:` send 4: the IDE came up with its
    debugger on the thread (`enterSubject:` in `IDEWindow`, `s` an
    `AllWorkspacesSubject`, under `navigateToWorkspaces` and the
    hyperlink's callback). "over" stepped it.
- **Limits:**
  - Selectors are a blunt breakpoint: no class, no condition on arguments.
  - The stopped thread cannot be continued to the end of its event as if
    nothing had happened: the host objects it was using belong to the old
    page.
  - Slot watchpoints ("who wrote this slot") are not built.

**Found: the monotonic clock does not continue across a restore.**
- A checkpoint holds its pending timers' wakeups in the clock of the VM
  that took it, but not the time it was taken. A host restoring it starts
  its own clock: the command line from 0, the browser from
  `performance.now()` (`web/eurasia.mjs` line 251 computes a timer's
  delay as wakeup minus now).
- So a timer pending at the moment waits about as long as the original run
  had been going, and timers can fire in an order the recording did not
  have. Seen with `--save`: the saved moment's run printed two lines fewer
  than going live (same test outcomes).
- `--live` avoids it: the live host's clock starts at the last reading the
  replay gave (`Log::clock_before`).
- **The same applies to Save Image in the browser today** (found by reading
  the code, not tested): a page open for an hour, saved with a timer
  pending, restores with that timer an hour away.
- **Fixed 2026-12-02** (decided by Gilad): snapshot format 10, log format
  4.
  - The VM keeps a `Clock`: the shift from the host's clock to the
    program's, and the latest time the program has read. A checkpoint saves
    both.
  - A restore into a new host sets the shift so that time goes on from that
    latest reading; times handed back to the host (`Waiting`, `wait_until`)
    are shifted back.
  - `--live` no longer needs a clock of its own.
  - Checks:
    - `EurasiaClockProbe` saves its image 300 ms into its run with a timer
      pending. Its restored run in a new process must find the clock gone
      on and the timer on time. With the restart disabled it reports "the
      clock went back" (the negative control).
    - A saved moment run on its own now prints exactly what `--live`
      prints.
  - A format 9 or older checkpoint has no clock; restored into a new host,
    its earliest pending timer comes due at once.
  - Older logs are refused ("Record again"): their checkpoints are format 9,
    whose digests a replay writing format 10 cannot match.
  - **Eastasia must follow:** it shares the snapshot crate's
    `MachineState`, and its VM must shift its clock the same way.
