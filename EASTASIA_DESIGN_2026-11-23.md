# Eastasia: a high-performance native Newspeak VM, design

**Date:** 2026-11-23
**Status:** Draft for discussion. Sections marked **Decided** record Gilad's
decisions of 2026-11-23; everything else is a proposal. Nothing is
implemented.
**Context:** Eurasia (`NEW_VM_IMPLEMENTATION_PLAN_2026-11-17.md`,
`EURASIA_COMPILER_DESIGN_2026-11-19.md`, the arena and nursery designs,
`EURASIA_M7_SNAPSHOTS_REPLAY_DESIGN_2026-11-18.md`), the kernel contract
(`VM_KERNEL_CONTRACT_DESIGN_2026-11-09.md`,
`VM_KERNEL_OPERATIONS_2026-11-10.md`, `formal-semantics/kernel-semantics.tex`),
`BYTECODES_V5_SPEC_2026-07-13.md` and `eurasia/docs/SNAPSHOT_FORMAT.md`.

## 1. What Eastasia is

**Decided.**

- **A new VM**, not Eurasia's native build grown up. It shares Eurasia's
  contract: the snapshot format, V5 bytecode, the kernel operations and
  natives, and the formal semantics.
- **Native only.** It is not for the browser, and WebAssembly is not a
  concern. Eurasia remains the browser VM.
- **Primarily for interactive applications**, though general purpose. So it
  needs a foreign function interface, first on macOS, and a GUI (section
  10).
- **Written in Rust, the optimizing compiler included.** The compiler runs
  while the program runs and its speed matters. A second reason: a compiler
  in Newspeak would allocate in an actor's heap at times that depend on
  tiering, which would make compilation observable to the program. A Rust
  compiler on its own thread touches no actor heap.
- **Images are portable** between Eurasia and Eastasia.
- **The technique is Strongtalk's**, restated for Newspeak and for present
  hardware: an interpreter that gathers type feedback, and an adaptive
  optimizing compiler that inlines on that feedback and deoptimizes when it
  was wrong.

**Proposed: the two VMs also agree on everything a program can observe**
(section 3), so that a replay log recorded on one replays on the other, a
Croquet session can mix browser and native replicas, and Eurasia can serve
as the test oracle for Eastasia's optimizer. Section 3 revises the contract
so that this costs almost nothing.

## 2. What the optimizer may assume

**Decided** (Gilad's corrections, 2026-11-23). This section is the ground
rule for every optimization below.

- **Only local variables are statically bound.** Everything else is a send.
- **A lexical send is dynamically bound.** Mixin nesting fixes the *level*
  of an implicit-receiver or outer send for a program version. The lookup
  then runs on the enclosing object at that level, whose class may be a
  subclass of the lexically visible one and may override the member.
- **Imports are not a concept the VM has.** What exists is slots. Imports
  conventionally use immutable slots, but that is a convention.
- **Immutable slots are not constants.** A reflective store can change one,
  and that is not a program change.
- **Nested classes are firmer**: a nested class changes only by a reflective
  program change. But the accessor is a send to the enclosing object, and
  class-hierarchy inheritance lets a subclass of the outer class override
  the nested class.

Consequences for the design:

- Every binding beyond a local is a **speculation under a guard**, never a
  fact. The guard for an outer send is on the **enclosing object's class**,
  since that is what its target depends on.
- **Slot values are loaded, not folded.** A getter inlines to a load, and
  feedback on the class of what was loaded does the rest. Because nothing
  is folded, a reflective slot store needs no hook into compiled code.
  Folding a particular slot of a particular object can be added later for a
  site a profile singles out; it would need an identity guard on the holder
  and a dependency the reflective store invalidates.

## 3. The contract, revised for two VMs

Two things the present contract makes observable are expensive for an
optimizing VM to reproduce: the identity hash as an allocation sequence
number, and weak clearing tied to the collector's schedule. With those two
revised, agreement between the VMs is nearly free, because the rest
(arithmetic, floats, strings, large integers, insertion-ordered
collections) is shared Rust code or already contract.

These revisions change Eurasia and `kernel-semantics.tex` too.

### 3.1 Identity hash on first request

**Decided. Done in Eurasia** (branch `contract-v9`, not yet merged).

- Today: `identityHash(o) = h(seq(o))`, and every object carries its
  sequence number. Every allocation the VM makes on the program's behalf
  (messages, argument arrays, activation handles) is numbered, so a second
  VM must make exactly the same hidden allocations in the same order, and
  an optimizer that elides an allocation must still spend its number.
- Revised: an object has no hash until one is asked for. The first request
  takes the next value of a **per-actor hash counter** and stores it; `h`
  stays as it is. The order of first requests is determined by the program,
  so the hash is the same on both VMs, at any tier, in replay.
- A snapshot stores the hash of each object that has one, and each actor's
  counter.
- The optimizer may then elide allocations freely.
- The number is `2^61 + actor * 2^40 + count`. An image older than format
  version 9 keeps each object's sequence number as its hash number (they
  are below `2^61`), so its hashed collections stay valid.
- **A class is numbered when it is made**, from the same counter. That is
  how classes "keep sequence numbers" (3.3) with no second counter and no
  extra field.
- **To settle for parallel actors:** two actors may ask first for the hash
  of an object they share (a value, a program object). Which one numbers it
  is then a race. Proposed: the first request for an object outside the
  asking actor's heap is a logged input, like a message delivery (section
  8). Eurasia runs one actor at a time and has no race.

### 3.2 Weak clearing as logged input

**Decided** (confirmed 2026-11-24). This reverses M7's decision not to log
clearings. **Built in both VMs, 2026-11-24** (Eurasia: branch
`contract-v9`); see "As built" below, which fixes *where* clearing may
happen more than the bullets here say: only at clearing points.
**Clearing points confirmed by Gilad, 2026-11-24.** For replicated Croquet
model code the rule below stands (no weak references); clearing points
would allow dropping it later, given a contract-fixed budget, exact
clearing at every point and a per-actor clock. Not built.

- Today: collections fall on an allocation schedule that checkpoints save,
  so replay clears at the same points. That fixes the collector's schedule
  and forbids clearing from a concurrent or incremental collection.
- Revised: when a weak reference clears or an ephemeron fires is an
  **input**, recorded in the replay log. A replaying VM applies the log: it
  clears what the log says, when the log says. That is always sound,
  because the object is unreachable in the replay exactly as it was in the
  recording.
- The log must name the weak object. Weak arrays and ephemerons are few, so
  they take a number from a per-actor counter at creation, as classes do.
- Croquet model code must not observe weak references, the same rule
  Croquet imposes in JavaScript. Replicas have no shared log.
- The collector is then free: its schedule, its generations and whether it
  runs concurrently are invisible.

**As built.**

- **Clearing points.** A weak reference clears, and an ephemeron is
  mourned, only at a clearing point:
  - an explicit collection (`vm garbageCollect`);
  - the first safepoint at which the allocation counter has advanced by
    the **budget** the clearing point before announced.
- **What is logged** at each clearing point is one input event: the
  elements cleared (the WeakArray's hash number and the index), the
  ephemerons mourned (the hash number), and the budget to the next
  scheduled point. The recording VM chooses all three. A log's header has
  the budget the recording began with; a checkpoint has the clock.
- **Why points, and not any moment.** The log sits at the host boundary and
  is consumed in the order the VM meets it, so a replay must know *where*
  the next clearing is before it gets there. The allocation counter is the
  clock that both VMs already share (3.4). The cost: a collection between
  two clearing points may reclaim memory but not clear. A VM that wants to
  clear often announces a small budget; there is no lower limit.
- **In a replay** the VM asks the host at each clearing point, clears what
  the log says, and collects without clearing anything more. An object the
  recording's collector had not yet found dead stays reachable through its
  weak reference in both runs, so the two heaps are the same graph.
- **Weak objects are numbered when made**, from their actor's hash counter,
  as classes are. A reader numbers those of an older image.
- **Only a clearing point moves the clearing clock.** A checkpoint's
  collection, or any the VM makes for itself, does not. (It did: the first
  cross-VM replay under stress diverged at a checkpoint for that reason.)
- **Population queries no longer collect** (3.3): `allInstancesOf:`,
  `mixinApplicationsOf:` and `subclassesOf:` answer from the strong walk
  alone. They are therefore not clearing points, and a program can no
  longer rely on a query to clear weak references.
- **`Vm::collect_garbage`**, the embedder's call, clears and tells no
  host. A recorded run must not use it.
- **The log format is version 3.** An older log does not say what was
  cleared and is refused.
- **Checked** by `eastasia/scripts/agree.sh`: recordings of the kernel
  tests made on each VM with a clearing point every 997 or 1,499
  allocations replay on the other, which uses its own schedule, from the
  start and from a checkpoint; and on Eastasia with further collections of
  its own every 311 allocations. With the logged clears ignored, the replay
  diverges.
- **In the semantics** since 2026-11-24: `kernel-semantics.tex` (the
  allocation clock and its tick table, hash numbers, the canonical walk,
  clearing points with rules Clear-Scheduled and Clear-Explicit) and
  `gc-semantics.tex` (a closing subsection on what the kernel layer
  narrows). Not mechanized in SpecTec. The natives' tick counts are
  section 13 of `VM_KERNEL_OPERATIONS_2026-11-10.md`; the count for
  detaching frames is not yet a formula.
- **Not done:** a minor collection that keeps weak references, so a
  replay's clearing-point collections are full ones; the first hash of a
  shared object under parallel actors (3.1).

### 3.3 Population queries

**Decided.**

- **Classes keep sequence numbers**, assigned at creation (their hash
  numbers, 3.1). `mixinApplicationsOf:` and `subclassesOf:` answer in that
  order. With several actors the order is by actor, then by creation; it
  was by creation across actors (confirmed 2026-11-24).
- **`allInstancesOf:` answers in a canonical traversal order**: the order a
  walk from the roots reaches the instances, roots in role order and each
  object's references in slot order. The object graph determines it, so
  every VM agrees. This replaces allocation order in `eq:all-instances-of`.
- **Population queries answer strongly reachable objects only.** An object
  reachable only through an uncleared weak reference does not answer.
- The walk does not follow a weak array's elements or an ephemeron's key;
  it follows an ephemeron's value and finalizer at the ephemeron.
- **The roots beyond the roles** (confirmed 2026-11-24; to write into the
  semantics). Eurasia walks the roles, then the operand stack and frames, the actors' message
  loops and mailboxes, callbacks held by the host, and last the VM's own
  selector strings. An optimizing VM must present the same activations and
  temporaries, including values its code no longer needs, so every send
  site needs a full scope descriptor (7.4). That is the price of agreeing
  on reachability, and the debugger asks for it anyway.

Two things follow in Eastasia. An object the optimizer elided is still an
instance, so a query first brings the whole cohort to a safepoint and
materializes what optimized frames hold virtually; `commit:` needs the same
safepoint. And the query's walk is single-threaded and ordered, which is
acceptable for a reflective operation.

### 3.4 What else must change to match

**Decided as proposed: depth-first order, the logical allocation clock,
optional sections. The order and the sections are done in Eurasia**
(format version 9, `eurasia/docs/SNAPSHOT_FORMAT.md` on the branch).

- **Snapshot node order.** Nodes are written in sequence order today. With
  no sequence numbers, the writer uses the canonical traversal order of
  3.3, so the same heap still gives the same bytes on both VMs.
  - The order is what a VM *writes*, not a condition a reader checks. An
    image in another order (the packager's) is valid and loads.
  - **Proposed: the traversal is depth first**, in preorder. A loader lays
    objects out in file order, and Eurasia's full collection keeps that
    order for the life of the image, so the file order is the heap's
    locality. Depth first puts an object next to what it refers to first;
    breadth first separates parents from children. To measure on the IDE
    image against today's allocation order.
  - As built: the file's order follows every edge in the file, weak ones
    too, so it is defined by the file alone. `allInstancesOf:` uses the
    strong walk of 3.3. The two orders differ only where weak edges are.
  - Every save already walks what the roots reach (a snapshot collects
    into a copy first), so the order costs no extra pass if the save's own
    walk is the canonical one. The sort by sequence number at save and at
    load goes, and so does a byte or so per object of sequence delta.
- **A clock for checkpoints inside a turn.** The allocation counter was that
  clock. Proposed: keep a count of *logical* allocations for this purpose
  only. It is not stored in headers. An elided allocation still ticks it,
  which costs an add. Both VMs must then agree on the count, which brings
  back a weaker form of the hidden-allocation coupling of 3.1. The
  alternative is to checkpoint only at turn boundaries and host events,
  which need no clock. **Decided: the logical count.** Eurasia's
  allocation counter is already that count and stays as it is. What ticks
  it must now be written into the semantics as a list, since Eastasia has
  to tick for the same events.
- **The VM's own allocations do not tick it** (built 2026-11-24, both
  VMs). Found by running the IDE on Eastasia: the name string an alien
  send calls with was allocated when the lookup cache was filled, so the
  clock depended on cache behaviour, which differs between the VMs, and on
  Eastasia between runs, since its cache is indexed by addresses. Such a
  string, and a selector the VM sends itself, are now made off the clock.
  The rule for the list: an allocation ticks only if the program's
  semantics makes it, never a cache.
- **Optional sections.** A snapshot may carry a section a VM does not
  understand and skips (section 9, the inlining database). Today every
  section kind must be known.
- A **format version bump** for all of this: version 9. Its reader still
  reads version 8, which the Newspeak packager writes.

## 4. Strongtalk's techniques, and what becomes of each

| Strongtalk | Eastasia |
|---|---|
| Send bytecodes carry inline caches; the interpreter rewrites them | Bytecode is frozen and shared, so feedback lives in a side vector per method (section 6) |
| Type feedback from inline caches drives the compiler; static types are not used | The same. The typechecker's annotations are not consulted |
| Invocation counters; the recompilee is found by walking up the callers | The same, plus loop counters and on-stack replacement (section 7.5) |
| Inlining of methods and of blocks | The same. Block inlining is where most of the gain is |
| Customization by receiver class | Customization by *lineage* (section 5.3), since a nested class has one class object per enclosing instance |
| Uncommon traps and deoptimization through scope descriptors | The same (section 7.4) |
| Inline caches patched into the code | Caches in data. Patching code is expensive under W^X and needs cache flushes on ARM |
| Mixins in the VM's class model | Already Newspeak's model |
| Inlining database | Feedback carried in the snapshot (section 9) |
| Scavenging new space, card marking, compacting old space | The same per actor (section 5.4) |
| Compilation on the running thread | A compiler thread; actors keep running interpreted meanwhile |

## 5. The object model and memory

### 5.1 Values and references

- A value is one 64-bit word, as in the contract: low bit 0 is a 63-bit
  SmallInteger, low bit 1 a reference.
- **Proposed: a reference is a tagged address**, not an arena offset as in
  Eurasia. A field access is then one instruction (`[ref + offset - 1]`) on
  both ARM64 and x86-64. The snapshot holds node numbers, so this is
  invisible outside the VM. The cost is that the object layer of the
  runtime is `unsafe` Rust; it should be one module with a small interface.
- Floats stay boxed in the contract. **Open, deferred:** immediate floats
  would change the value encoding for both VMs. Unboxing inside optimized
  code needs no contract change and comes first.

### 5.2 Headers

Eurasia's header is three words: class, sequence number, and format, flags,
space and size. With 3.1 the sequence number goes.

**Proposed: two words.**

| word | holds |
|---|---|
| 0 | lineage id (section 5.3), class id, format, flags |
| 1 | the size of an indexable object; the hash number, or zero for none |

As built (stage 2): 24 bits each for the lineage id and the class id; 32
bits of size and a 32-bit hash field. A hash number is 62 bits, so the
field holds the common case, the count from the object's own actor, and
otherwise an index into a cohort table of full numbers (objects numbered
by another actor, or kept from an image older than version 9).

- A guard compares part of word 0 with a constant: one load, no load of the
  class object.
- A class id indexes a table of class objects. As built, the table is the
  cohort's, not an actor's: actors share objects, and whoever holds one
  must be able to find its class.
- One word is possible later (the hash kept beside the object only once it
  is asked for, the size only for indexable formats). Measure first.

### 5.3 Lineages

Each instance of an outer class has its own class objects for its nested
classes. Two such classes have the same mixins applied in the same order,
so they have the same methods, the same lookup results and the same slot
layout. They differ only in their enclosing objects.

- A **lineage** is that shared part: the sequence of mixins from a class up
  to the root. Lineages are interned in the program space and shared by
  every actor of a cohort.
- **Inline caches and guards test the lineage, not the class.** A site that
  sees the nested classes of a hundred enclosing instances sees one lineage.
- **Compiled code is customized by lineage** and holds no reference into
  any actor's heap, so one copy serves every enclosing instance and every
  actor.
- **An outer send** loads the receiver's class, then the enclosing object
  for the method's mixin application, then tests *that* object's lineage.
  Each class keeps its chain's enclosing objects in a flat vector, and the
  application's position in the chain is a constant for a lineage, so this
  is three loads and a compare. A hit binds the send to a known method.
- A program change that alters a mixin gives its applications new lineages.

This is the answer to ParserCombinators in section 18 of the compiler
design: many receiver classes, one enclosing lineage.

### 5.4 Heaps and collection

- **One heap per actor**, as in the semantics, collected independently.
  **One program space per cohort** for methods, mixins, lineages and
  compiled code; it changes only at `commit:`.
- **A nursery per actor**, allocated by bumping a pointer, sized to fit the
  second-level cache. A scavenge copies survivors; objects are promoted
  after surviving.
- **An old space** that is marked and compacted. With 3.2 its marking may
  later run concurrently.
- **A card-marking write barrier**: an unconditional byte store.
- **A large-object space** for objects too big to copy.
- **Precise roots.** Interpreter frames hold only values. Compiled frames
  have a stack map per call site.

**As built (stage 3, 2026-11-24; `eastasia-core/src/gc.rs` and the memory
layer of `object.rs`).**

- **Chunks.** Memory comes in chunks of 256 KB, aligned, so an object's
  chunk is its address with the low bits cleared. A chunk's header says
  whose it is and whether it is young, old or a large object's, and holds
  the collector's side tables. The header is 2.8% of the chunk.
- **A space** (an actor's, or the program's) is a nursery of young chunks,
  old chunks and large objects. Allocation bumps a pointer in the nursery.
  An object over 16 KB is large: it has a chunk of its own, is old from the
  start and is never moved.
- **A minor collection** copies the young objects that the roots and the
  old objects reach into the old chunks of their own space and empties the
  nursery. **An object is promoted the first time it survives.** Aging in a
  survivor space is a tuning matter, not built.
- **The write barrier** marks the card (512 bytes) of the object written,
  not of the slot: one byte store, the same for old and young objects. It
  is in the one function through which the interpreter and the natives
  write a field. A start table finds the first object of a marked card.
- **A full collection** marks, then slides the survivors down over the dead
  in address order, old objects first and the nursery's survivors after
  them. Where each object went is computed from a live bitmap and a count
  per card in the chunk header.
  - The mark is a header bit whose meaning flips at each full collection,
    so no pass clears marks.
  - A chunk in which everything is marked and before which nothing died is
    not walked. If that holds for every old chunk, only the nursery and the
    old objects with marked cards are scanned for references to update.
- **Memory goes back to the system**: chunks a full collection empties, a
  dead large object's chunk, and the part of a nursery the program did not
  use since the last collection.
- **The class table and the lineages do not keep classes or mixins alive.**
  A class's id and a lineage's id are freed when the class or a mixin dies,
  and reused.
- **Deviations from the list above, all deferred:**
  - Every space of the cohort is collected together, with the program
    stopped. Collecting one actor's heap alone waits for parallel actors
    (section 8).
  - The nursery is not sized to the cache. When to collect is still the
    interpreter's decision, forked from Eurasia: after as many allocations
    as there were live objects, a million at least. The nursery grows by a
    chunk whenever it is full. Each collection also flushes the
    interpreter's lookup cache and rebuilds its root list, so small
    nurseries wait for the interpreter work of section 6.
  - Marking is not concurrent.
- **Determinism.** What a collection keeps, and when a full one is due,
  must not depend on how memory is laid out, or a replay from a checkpoint
  would clear weak references at other points than the recording did. A
  checkpoint follows a full collection and a loaded image is sealed (all
  old, nothing dead); from there both depend only on what the program
  allocates and writes. `scripts/collector.sh` checks it.
- **Reflective queries forced full collections** until 3.2 was built:
  `allInstancesOf:`, `mixinApplicationsOf:` and `subclassesOf:` each
  collected first, 11,000 times in the kernel tests. They now walk and do
  not collect (3.2, "As built").

### 5.5 Stacks

- Each actor has its own stack, allocated by the VM. Interpreted and
  compiled frames both live on it; the machine's stack pointer points into
  it while Newspeak code runs, and the runtime switches to the thread's own
  stack when called.
- An actor is therefore not tied to a thread, a stack can be walked and
  checkpointed without the thread's cooperation, and return addresses are
  data the VM may rewrite (section 7.4).

## 6. The interpreter

- A V5 interpreter in Rust, sharing Eurasia's decoder and natives.
- **It gathers feedback.** Each method has a side vector with an entry per
  send site: the lineages seen and their targets, up to a small number,
  then megamorphic. The vector is per actor, so actors on different threads
  do not contend. The same entries are the interpreter's inline caches.
- **Counters** per method and per loop back edge.
- It is the fallback for everything: cold code, the debugger, detached
  activations, `continueAt:with:`, simulation roots, and frames the
  optimizer has given up on.
- **As built (2026-11-24; `eastasia-core/src/feedback.rs` and the send
  path of `interpreter.rs`).**
  - **A send site** is made the first time a send records something. It
    holds up to four cases: the receiver's lineage, the method, its header,
    an accessor's slot index, and where the receiver comes from. A fifth
    lineage makes the site megamorphic; its four cases stay.
  - **The site is the inline cache.** The inner loop tests the receiver's
    lineage, read from its header, against the site's cases. A miss goes to
    the lookup cache, which is now keyed by lineage too, and what that
    finds is recorded at the site.
  - **An outer or implicit-receiver send to an enclosing object** records
    the path, not the object: per level, how many superclasses up the
    mixin's application is, and the lineage the enclosing object must have
    (5.3). One case then serves every enclosing instance. Each case also
    remembers the last receiver's class id and the object found for it, so
    a repeated receiver costs one compare. Paths deeper than four levels
    are not recorded.
  - **Not recorded at a site** (the lookup cache serves them, and the site
    is flagged): `doesNotUnderstand:`, a method that is still young, a
    receiver whose class has no lineage.
  - **Counters:** activations per method, and loop turns per method, not
    yet per loop. Nothing reads them yet.
  - **Feedback lives with the method's code**, in the heap's code table,
    whose indices are now stable for a method's life. It is one per
    cohort, not yet per actor: there is one thread.
  - **Upkeep.** A minor collection leaves feedback alone: it names only old
    methods, and a lineage id that dies is not reused until feedback has
    been cleaned. A full collection in which an old object moved or died
    follows the methods and drops dead cases. A change to the program
    advances an epoch, and feedback of an earlier epoch is discarded when
    next used.
  - **The lookup cache survives minor collections** (its entries follow
    what moved). It is still flushed by a full collection.
  - **Measured, in runs per second** (release builds, `EurasiaBenchmarkApp`;
    Eurasia's native build is its interpreter):

    | benchmark | Eurasia | Eastasia before | Eastasia now |
    |---|---|---|---|
    | ClosureDefFibonacci | 25.0 | 19.6 | 23.5 | 176.4 |
    | ClosureFibonacci | 37.1 | 36.7 | 39.4 | 351.6 |
    | DeltaBlue | 102.8 | 94.8 | 103.7 | 226.7 |
    | MethodFibonacci | 51.3 | 46.4 | 50.4 | 484.5 |
    | NLRImmediate | 619.0 | 485.5 | 579.0 | 3322.0 |
    | NLRLoop | 147.0 | 132.4 | 145.1 | 1296.0 |
    | ParserCombinators | 7.8 | 6.9 | 7.7 | 23.0 |
    | Richards | 110.4 | 106.8 | 119.4 | 393.0 |
    | SlotRead | 72.2 | 68.5 | 66.7 | 1386.0 |
    | SlotWrite | 59.6 | 54.1 | 55.1 | 986.0 |
    | Splay | 155.3 | 146.8 | 170.0 | 339.3 |

    "Before" was built without Eurasia's release profile (link-time
    optimization, one code generation unit), which Eastasia's workspace
    lacked; part of the gain is that. On this suite the sites are 1,856
    with one lineage, 117 with several and 12 megamorphic.
  - **The interpreter is no faster than Eurasia's**, and slower where
    slots are read and written and closures made. It is the same loop over
    the same frames; feedback is for the compiler. What is slower has not
    been found: there is no instruction-level profile yet.
  - **Nursery size does not matter to it.** Scheduling a collection every
    30,000 to 400,000 allocations instead of every million changed no
    benchmark but Splay (down as the nursery shrinks) and cut memory held
    from 163 MB to 64 MB at the smallest. The default is still Eurasia's
    rule; `Vm::set_nursery_budget` (`EASTASIA_NURSERY`) sets it.
- **Open:** whether a baseline compiler is needed between the interpreter
  and the optimizer. Strongtalk had none. The lesson of the IDE on Eurasia
  (compiler design, section 19) is that event-driven programs spend much of
  their time in code that is warm but not hot. Decide from warm-up
  measurements, after section 9's database is in.

## 7. The optimizing compiler

### 7.1 Pipeline

1. V5 bytecode and the feedback vector become a graph in static single
   assignment form whose operations are still sends.
2. **Inlining**, driven by feedback: accessors, methods, and blocks passed to
   inlined methods. A block inlined at its only use is never allocated, and
   a non-local return from it is a jump.
3. **Guards.** Each speculation is a lineage test; the failing branch is an
   uncommon trap (7.4), not a slow path, so the code after it may assume
   the test held.
4. **Classical optimization** on the result: SmallInteger arithmetic with
   overflow checks, removal of repeated guards, removal of allocations that
   do not escape (closures, activation handles, floats).
5. Lowering to the back end, which emits machine code and its metadata:
   stack maps, scope descriptors and dependencies.

### 7.0 As built: the first cut (2026-11-24)

`eastasia-core/src/jit.rs`, and the runtime at "The compiler's runtime" in
`interpreter.rs`. Off unless `EASTASIA_JIT=n` (compile a method at its nth
activation or loop turn).

- **Compiled code runs over the interpreter's frames**, as Eurasia's
  baseline compiler does (its design, section 2). It uses the VM's operand
  stack and the frame the interpreter pushed, in the interpreter's layout.
  Wherever it calls out, the machine state is the interpreter's. **This is
  not yet the compiler of 7.1 and 7.4**: no values live in registers across
  a call, there are no scope descriptors, and (until the nineteenth step,
  below) there was no graph of our own.
  It is the first step that could be checked against everything section 3
  demands, and inlining can be built on it. **Confirmed** (Gilad,
  2026-11-24) as the base to build on.
- **What follows from that choice.** Collections, checkpoints inside a
  turn, population queries, the debugger and replay need nothing new.
  Leaving compiled code is a return to the interpreter's loop, which goes
  on at the frame's instruction: that is the uncommon trap. Every reachable
  instruction is an entry (fewer since the nineteenth step), so the loop
  enters a compiled method wherever the top frame is; a loop that becomes
  hot is entered at its next turn.
- **In line:** pushes, pops, stores, literals, branches on booleans,
  SmallInteger `+ - < > <= >= =` behind tag and overflow tests, and
  **accessor sends** where the site's feedback has one lineage: a test of
  the receiver's header against the lineage, then the slot read or written
  (with the card mark).
- **Method sends and returns in line** (added later the same day; Gilad
  confirmed the interpreter's frames as the base). Where a site's feedback
  has one lineage and it ran an ordinary method:
  - the code tests the receiver's lineage, then pushes the method's frame
    itself, field for field the frame the interpreter would push (the
    serial number included, so checkpoints agree), and calls the method's
    code directly;
  - a return writes the result where the receiver was, pops the frame and
    returns to the calling code. Where something holds the frame's
    activation, the code first marks the activation as returned, as the
    interpreter does (fourth step);
  - the callee's code address, method, literals and mixin come from a
    table the runtime keeps by code index, so a method can call itself and
    methods compiled later. The table holds nothing alive: after each
    collection its entries follow what moved, and those of dead methods
    are cleared;
  - the send falls back to the helper when the callee is not compiled yet,
    has more than 16 locals, or there is no room (frames, operand stack,
    or 10,000 nested compiled calls on the machine's stack).
- **Sites with several lineages, and some natives** (third step, same
  day). A send site is compiled from all the cases its feedback holds (up
  to four): the code tests the receiver's lineage against each in turn,
  and each case has its own action:
  - a getter or setter, a method that answers its receiver, or an ordinary
    method, as above;
  - the natives `at:`, `at:put:` and `size` on an Array (a test of the
    header, a bounds test, the card mark for a store), `==`, and
    `bitAnd:`, `bitOr:`, `bitXor:` of two SmallIntegers;
  - a receiver no case fits, or an action that meets what it does not
    cover (an index out of range, a frozen array, a byte array), goes to
    the helper, which does what the interpreter does.
  Sites the interpreter marked megamorphic still get their recorded cases.
- **Closures** (fourth step, same day):
  - `value`, `value:` and so on, where the site's feedback says the
    receiver is a closure. The code tests that the closure takes that many
    arguments and that its method's code is compiled, pushes the closure's
    frame, copies the closure's captured values onto the stack as locals,
    and calls the method's code at the closure's first instruction;
  - indirect locals (the boxed variables a closure shares with its
    method): a test that the box is an Array, a bounds test, and the card
    mark for a store;
  - **a non-local return** is still done by the interpreter, but the code
    it lands in goes on compiled. After a call in line comes back saying
    the callee left compiled code, the caller asks the runtime one
    question: is my frame on top, at the instruction after the send, with
    the stack as deep as I expect, and nothing due (a safepoint, a program
    change, stale lineages)? If so it goes on; otherwise it leaves too;
  - a closure's activation now counts toward its method's threshold.
    Before, a method that ran once and whose closure ran a million times
    was never compiled.
- **Allocation** (fifth step, same day). Compiled code allocates young
  objects itself:
  - the register block holds the nursery's next free address and the end
    of its chunk, and **an allowance**: how many objects may be allocated
    before something falls due at the allocation clock (a collection, a
    checkpoint). Code allocates in line only within the allowance, so a
    safepoint is still taken at exactly the allocation the interpreter
    would take it at; past the allowance the helper allocates;
  - whenever the runtime gets control (the helper, a return to it), it
    first takes over what the code allocated: the chunk's fill, the
    clock, the object counts. The runtime hands the room out again only
    when it lets compiled code go on;
  - the code writes every word of an object, header included. The first
    header word of a fresh activation, closure and Array is in the
    register block, refreshed after each collection (the mark bit and
    the class's ids are in it);
  - **closure creation**: the frame's activation, if nothing asked for
    it before, then the closure with its captured values;
  - **`basicNew`**: a table of 256 classes by address gives the header
    and slot count of a class whose instances are plain objects. A class
    not in it is entered by the runtime on the way to the helper, once it
    has had an instance; the table is emptied after each collection and
    each program change;
  - **`new:`** on the Array class, up to 1024 elements.
- **The non-local return** (sixth step, 2026-11-25). The code of a
  closure's `^` does what the interpreter does, itself:
  - it finds the home method's activation, from the closure outward
    through the activations that made it;
  - it walks the frames below its own for the one with that activation's
    serial number. A dead home, a frame of `ensure:` on the way, or one a
    return cannot pass (a simulation root, callback dispatch) sends it to
    the helper, which makes the upcall as before;
  - it tells the activations of the frames it pops that they are gone,
    puts the result where the home's receiver was, and returns a status
    of its own (*unwound*) to the code that called it;
  - code that gets *unwound* back from a call in line compares the top
    frame with its own: equal, and it goes on after the send as after an
    ordinary return; else its frame is gone and it passes the status on.
    No call to the runtime in either case. The runtime treats *unwound*
    as it treats a return in line.
- **Sends to enclosing objects** (seventh step, same day). A site whose
  feedback says the send runs with an object enclosing the frame's
  receiver (5.3) is compiled like any other, with the way out in the
  code: at each level, the object's class (its class id, then the class
  table, whose address is in the register block), a fixed number of
  superclass links, that class's enclosing object, and a test of its
  lineage. Then the getter, setter or method runs with the object found,
  as for a receiver on the stack. No memo: the walk is a few loads. A
  lineage that does not match goes to the helper.
- **Comparison of objects** (with the seventh step). The `==` calls
  that went to the helper were sends of `=` and the other selectors
  whose instruction has a SmallInteger path in line: when the operands
  were not SmallIntegers, that path went straight to the helper and
  never looked at the site's feedback. It now goes on to the site's
  cases (for most classes `=` is the identity native), and to the helper
  only after them.
- **Sites that learn after their method is compiled** (eighth step,
  2026-11-25). Two things, which only work together:
  - *Compiling again.* When a send from compiled code reaches the
    interpreter and its site records a lineage it had not seen (or
    becomes megamorphic), the method's code is marked stale. Each later
    call from that code to the helper counts; at 100 (or the compile
    threshold, if that is more) the method is compiled again from what
    its sites now know, at most four times. The new code replaces the
    old in the table of targets, so callers in line reach it at once;
    the helper sends the frame it was called for back to the loop, which
    enters the new code at the frame's instruction. Other frames in the
    old code finish there. Nothing else is discarded.
  - *A table for megamorphic sites.* A site that has seen more lineages
    than it has cases gets a number when its method is compiled (a new
    one at each compilation). After the cases, the code looks up (site
    number, receiver's lineage) in one table of 8192 entries, direct
    mapped, whose address is in the register block. An entry says what
    the send runs: a getter or setter and its slot, or a method by the
    index of its code and its count of locals; and, for a send that runs
    with the object one level out, the superclass links and that
    object's lineage. A hit does in line what a case would. A miss goes
    to the helper, and the interpreter, which records nothing more at a
    megamorphic site, writes the entry. The table holds no reference; it
    is cleared whenever compiled code is discarded.
  Giving every site a number, so that no recompilation is needed, was
  tried and measured: it works, but the lookup's code in every send made
  call-heavy methods 3 to 6 percent slower, wherever the code was put.
- **Arithmetic and comparison the first cut left out** (ninth step,
  2026-11-25). The profile's "`<` at a site with no feedback" was a
  misreading: instruction 178 is `*`. A common send of two SmallIntegers
  never reaches a site in the interpreter, so it records nothing, and
  the compiler took only `+`, `-` and the comparisons in line; `*`,
  `//`, `\\`, `<<`, `>>`, `&` and `|` each called the helper. All
  fourteen are now in line, with the interpreter's conditions: a result
  that is not a SmallInteger, a zero divisor, a shift out of range and
  (here only) a divisor of -1 go to the site's cases or the helper. A
  unit test runs the compiled code for each of the seven on 625 pairs of
  edge values against the interpreter's rule. Two more cases at sites:
  the comparison natives and `=` of a Float with a Float (the `<` and
  `>` calls were these), and `quo:` and `rem:` of two SmallIntegers.
- **`size` and `at:` of a String or ByteArray** (tenth step,
  2026-11-25). The two cases that took an Array in line now take these
  too: the size is the number of bytes, and `at:` answers the byte as a
  SmallInteger, under the same check of the index.
- **Array literals** (eleventh step, 2026-11-25). The two instructions
  that make an Array, of nils or of the operands on top, write it in the
  nursery as `new:` does; its size is in the instruction, so the stores
  are straight-line code. No room, or no allowance: the helper.
- **String concatenation** (twelfth step, 2026-11-25). `,` of a String
  with a String, when the result is at most 1024 bytes: the fresh
  String's header (which the register block now holds, as it does an
  Array's) and size are written in the nursery, and a small function of
  the runtime, called directly, copies the two bodies and zeroes what
  is left of the last word. Longer results, no room, no allowance: the
  helper.
- **`numArgs` and `valueWithArguments:`** (thirteenth step,
  2026-11-25). `numArgs` of a closure reads the count from the closure.
  `valueWithArguments:` is the code of `value:` with the arguments
  taken from an Array: the operand must be an Array whose size is the
  closure's count; its elements are copied onto the stack where
  arguments go, then the copied values, and the closure's compiled body
  is called. Anything else, or a body not compiled: the operands are
  put back and the helper runs the send.
- **Methods of SmallInteger** (fourteenth step, 2026-11-26). A case
  whose receiver is a SmallInteger and whose method is ordinary is now
  called in line like any other; the call never needed the receiver's
  header, only the compiler's choice of cases left it out.
- **Float arithmetic and `asFloat`** (fifteenth step, 2026-11-26).
  `+`, `-`, `*` and `/` of a Float with a Float or a SmallInteger, and
  `asFloat` of a SmallInteger: the fresh Float (its header is in the
  register block, like a String's) is written in the nursery, NaN made
  canonical as the native makes it. Another operand, no room, no
  allowance: the helper.
- **Through one helper:** every other instruction: sends to receivers no
  case fits, other natives, a non-local
  return that meets `ensure:` or cannot complete. The helper runs it as the interpreter would, on the
  interpreter's own fast path, then runs a compiled callee natively, and
  tells the compiled code whether it may go on.
- **Nothing compiled refers to the heap.** Literals, the receiver, nil,
  true and false are read through the frame and a small block of registers
  the runtime refreshes. Lineage ids are in the code as constants.
- **Invalidation** is of everything at once: a program change, or a full
  collection that gives lineage ids back. Code is unmapped when no compiled
  frame is left. While lineages in headers are stale, compiled code is not
  entered.
- **The clock.** A safepoint that falls due inside compiled code is taken
  where the interpreter would take it: the helper sends the code back to
  the loop before the next instruction.
- **Checked** (`scripts/agree.sh`, section "the compiler"): the kernel
  tests' outcomes; Eurasia's recordings replayed compiled, from the start,
  from a checkpoint and under collector stress with the heap verified; a
  recording made compiled, replayed on Eurasia; the IDE session; and, with
  `JIT_GATE=1`, replay with every method compiled at its first activation.
- **Measured**, runs per second, threshold 100:

  | benchmark | interpreted | accessors | method sends | several lineages, natives | closures | allocation | non-local return |
  |---|---|---|---|---|---|---|---|
  | ClosureDefFibonacci | 23.5 | 24.0 | 29.0 | 28.8 | 63.5 | 179.4 |
  | ClosureFibonacci | 39.9 | 39.7 | 39.1 | 39.6 | 337.6 | 353.6 |
  | DeltaBlue | 101.3 | 106.2 | 143.4 | 195.6 | 217.3 | 233.0 |
  | MethodFibonacci | 50.9 | 67.3 | 482.0 | 485.5 | 458.0 | 480.0 |
  | NLRImmediate | 577.4 | 568.4 | 729.2 | 721.0 | 1045.0 | 1578.0 |
  | NLRLoop | 144.8 | 189.8 | 207.1 | 310.6 | 711.0 | 929.0 |
  | ParserCombinators | 7.5 | 7.5 | 7.6 | 8.0 | 18.1 | 22.8 |
  | Richards | 116.7 | 120.6 | 169.0 | 285.7 | 345.0 | 404.5 |
  | SlotRead | 66.7 | 1215.0 | 1421.0 | 1372.0 | 1224.0 | 1404.0 |
  | SlotWrite | 53.3 | 999.0 | 935.0 | 967.0 | 890.0 | 983.0 |
  | Splay | 161.6 | 176.8 | 210.0 | 242.5 | 270.2 | 338.3 |

  One run each; the closures column was measured while the checks were
  running on the same machine, so part of the last step's gain is that
  the machine was idle (compare MethodFibonacci and the slot benchmarks,
  which the step does not touch). Against the interpreter:
  MethodFibonacci 9.5 times, NLRLoop 9.0, ClosureFibonacci 8.8,
  ClosureDefFibonacci 7.5, NLRImmediate 5.8, Richards 3.4,
  ParserCombinators 3.1, DeltaBlue 2.2, Splay 2.1. The sixth step
  moves only the two NLR benchmarks (NLRImmediate 2.1 times the fifth
  step's figure, NLRLoop 1.4); the rest are within a run's noise.
  The seventh step, measured against the sixth with both run back to
  back on a busy machine (so not in the table): Richards 382 to 765,
  DeltaBlue 221 to 275, Splay 318 to 358, the rest unchanged; with the
  comparison of objects, DeltaBlue 392, Splay 447, ParserCombinators
  22 to 26. The eighth step against the seventh, back to back, two runs
  each: DeltaBlue 415 to 735, Splay 456 to 526, ParserCombinators 26.8
  to 34.2, the rest within a run's noise. Helper calls over the whole
  benchmark run, 105 million to 67 million (counted without the
  profile, which slows the helper; the figures below are with it).
  The ninth step against the eighth, the same way: DeltaBlue 747 to
  779, Richards 792 to 826, Splay 539 to 557, ParserCombinators 34.7 to
  35.4, the rest within a run's noise. The tenth against the ninth:
  ParserCombinators 35.1 to 43.6, the rest unchanged. The eleventh
  against the tenth: ParserCombinators 43.0 to 46.0, the rest unchanged
  (Splay varies between 525 and 590 from run to run on either build).
  The twelfth against the eleventh: Splay 534 to 938, the rest
  unchanged. Helper calls over the whole run, counted without the
  profile: 23.6 million to 12.2 million. The thirteenth against the
  twelfth: ParserCombinators 46.9 to 59.4, the rest unchanged (Splay
  904 against 936, within what it varies by). The fourteenth against
  the thirteenth: nothing measurable (Splay 922 against 880, which it
  varies by). The fifteenth against the fourteenth: nothing measurable
  either (Splay 929 against 908); compiled code 2,103,320 to 2,118,796
  bytes over the run.
- **What still calls the helper** (`EASTASIA_JIT_PROFILE=1` counts its
  calls by kind; measured before the third step, 128 million calls):
  closure `value` 28 million, closure creation 19 million, returns from
  frames whose activation a closure holds 10 million, non-local returns 9
  million, indirect locals 9 million; then array access and `==` 21
  million and sites with several lineages 8 million;
  getters of enclosing objects 6 million. All but two of these are now
  in line. What is left after the fifth step (104 million calls): the
  non-local return itself, 54 million; `==` at sites the compiler does
  not yet take in line, 14 million (not yet understood); getters and
  methods of enclosing objects, 15 million; megamorphic sites, 5
  million; string concatenation, comparisons the arithmetic path does
  not catch, array literals. After the sixth step, 47 million: `==`
  12 million (still not understood), getters and methods of enclosing
  objects 13 million, megamorphic sites 5 million, string concatenation
  2 million, `size` and `at:` sites that fall to the helper 4
  million. After the eighth step, 31 million, no megamorphic site among
  them: `<` at sites that never record feedback 4 million (one site
  nearly all of it) and at sites that do 2.5 million, string
  concatenation 5 million, `size` and `at:` 3 million each, array
  literals 2.5 million, integer division 2 million, `>` 2 million,
  `valueWithArguments:` and `numArgs` 1.3 million each. After the
  ninth step (the profile now names the receiver's kind and the
  instruction), 14 million against 20 million in a run of the same
  length before it: string concatenation 5 million, `size` and `at:`
  of a String 1.9 million each, array literals 1.7 million,
  `valueWithArguments:` and `numArgs` 0.8 million each, a Float's
  `asString` 0.6 million, ordinary methods of SmallInteger (which no
  case calls in line) 0.6 million. After the tenth step the String
  `size` and `at:` calls are gone, and after the eleventh the array
  literals: 11 million left, of which string concatenation 5 million,
  `valueWithArguments:` and `numArgs` 1.9 million each. After the
  twelfth, 6 million: those two, a Float's `asString` 0.9 million,
  ordinary methods of SmallInteger 0.6 million. After the thirteenth,
  2.5 million, and entries into compiled code from the interpreter's
  loop fall from 345 thousand to 70 thousand: a Float's `asString` 0.8
  million, ordinary methods of SmallInteger 0.6 million, an Array's
  `replaceFrom:to:with:startingAt:` 0.4 million, Float division and
  `asFloat` 0.2 million each. After the fourteenth, 2.0 million, no
  method of SmallInteger among them. After the fifteenth, 1.6
  million: a Float's `asString` 0.9 million, an Array's
  `replaceFrom:to:with:startingAt:` 0.4 million, instruction 255 0.18
  million; nothing else above 35 thousand.
- **A fault found on the way.** The native that replaces a method's
  bytecode left the old compiled code and its table entry in place. It
  now discards compiled code, like any other program change.
- **Program changes: what is still being built changes nothing**
  (sixteenth step, 2026-11-26). Every change discarded all compiled
  code, all feedback and the lookup cache. Counted over the kernel
  tests at threshold 30 (`EASTASIA_JIT_STATS=1` now says how often code
  was discarded and why): of 129 thousand compilations, 122 thousand
  were of code thrown away by `header:` or a slot store on a method or
  mixin that the Newspeak compiler was still building, which nothing
  could yet have looked up. Such a change is now ignored. A method or
  mixin counts as known, and a change to it discards as before, if it
  is frozen, or lineages are stale, or:
  - a mixin: it is in a lineage. Lookups read only the mixins of the
    classes of the objects they meet, and those are all in lineages.
  - a method: it is among the methods of a mixin in a lineage (a lookup
    may have read its selector and access, whether or not it found it),
    or it has run, or looped, or has feedback or compiled code, or a
    frame is in it.
  `bytecode:` discards only if the method had compiled code. Kernel
  tests, compiled: 135 s to 44 s at threshold 1 (155 thousand
  compilations to 35 thousand), 118 s to 35 s at threshold 30; 12.5 s
  interpreted. The benchmarks change no program and are unchanged. What
  still discards, at threshold 30: 35 commits (19 thousand methods'
  code), 68 refreshes of lineages (2.7 thousand), 34 releases of a
  lineage (2.3 thousand).
- **A test whose output depends on the clock.** At threshold 30 the
  kernel tests sometimes print one timer callback's failure fewer than
  interpreted (`TimerTests`, a repeating timer): the build before this
  step does the same, one run in two. Thresholds 1 and 3, which the
  checks compare, have not shown it.
- **Dependencies for commits** (seventeenth step, 2026-11-27; 7.6). A
  commit discarded all compiled code, all feedback and the lookup
  cache, and so did the refresh of lineages that follows it.
  - **A lineage is the dependency.** Everything looked up, learned or
    compiled is keyed by lineage, and a lineage is its chain of mixins,
    whichever classes have it. A class given another mixin or
    superclass gets another lineage; what is known of the old one stays
    right and is simply no longer met. So refreshing lineages discards
    nothing; only what is kept by class (the headers of fresh objects)
    is read again.
  - **What a commit touches.** Before it forwards the old objects, a
    commit finds the mixins it touches: a mixin that is one of the old
    objects, or has a field that is, or a method that is, or a method
    with a field that is (not a literal: code reads literals as it
    runs), or whose enclosing mixin is touched, since sends to an
    implicit receiver look there. The lineages with a touched mixin in
    their chain are the ones for which what was looked up may be wrong.
  - **What goes.** Each compiled method records the lineages of the
    cases its sites were compiled from, and of the enclosing objects on
    the way to them. A commit discards the code that names a touched
    lineage, forgets the feedback cases that do, and empties the lookup
    cache and the table of megamorphic sites, which are cheap to fill.
    If SmallInteger's or Float's lineage is touched, everything goes as
    before: every method's arithmetic assumes them.
  - **Code that is running.** Compiled code is given a token (the
    discard epoch and its own number) and passes it when it asks
    whether it may go on after a call; a frame whose code was discarded
    leaves to the interpreter there, as before for all of them.
  - Still discarding everything: a write to a frozen method or mixin
    outside a commit, and the release of a lineage's id by a full
    collection.
  - Kernel tests, compiled: 44 s to 23 s at threshold 1 (35 thousand
    compilations to 8 thousand), 35 s to 17.5 s at threshold 30; 12.5 s
    interpreted. The 35 commits now discard 2.7 thousand methods' code
    at threshold 1 where they discarded all of it; the 34 releases of a
    lineage discard 5.3 thousand. The benchmarks are unchanged.
  - Compiled runs of the kernel tests are now compared with the
    interpreter's by test outcomes, as the agreement script does, and
    by replay of a recording, where the clock is input: the repeating
    timer of the note above now prints one line fewer at threshold 1
    every time.
- **A lineage's id released** (eighteenth step, 2026-11-27). A full
  collection that cleans the feedback gives the ids of dead lineages
  out again, and all compiled code was discarded for it: an id it
  tests may come to name another lineage. The heap now reports which
  ids it released, and the collection discards the code that names one,
  by the dependencies of the step before, and what megamorphic sites
  noted. Over the kernel tests at threshold 1 the 34 releases discard 5
  methods' code, where they discarded 5.3 thousand; 6.3 thousand
  compilations, from 8.2 thousand; 22 s. Splay, which collects in full
  as it runs, goes from 875 to 1020; the other benchmarks are
  unchanged.
  - **The test for it** has a method compiled for the instances of a
    class that then dies, and the first instance of another class take
    the id: it fails with the invalidation taken out. The agreement
    checks do not: they passed without it, since nothing in them has a
    released id reused under code that tests it.
  - **What the loop looks at.** The interpreter's loop looks for
    compiled code only when its fast path returns to it (after a
    collection, among others), not at each activation: a test that
    wants a method compiled must bring that about.
- **The graph** (nineteenth step, 2026-11-27). `graph.rs`: a method's
  bytecode becomes blocks of operations on values, in static single
  assignment form, and the code is generated from that. It is the
  first stage of 7.1 in its smallest form, over the interpreter's frames
  still.
  - **Values.** A value is the result of an operation, or what a slot of
    the frame (a local or an operand) held when its block was entered.
    Every block takes the slots it needs as parameters and every edge
    into it passes them, so a push, a pop, a store to a local or a `dup`
    is no operation at all: it only changes which value a slot names.
  - **Where the frame is needed.** An instruction that may call out (a
    send that is not SmallInteger arithmetic, an allocation, anything
    the helper runs) ends its block. It happens on the frame, as before:
    the code writes the slots to the frame, runs the instruction's code
    of the earlier steps unchanged, and the next block reads from the
    frame what it uses. What it calls may move objects or leave to the
    interpreter, and nothing yet tells the collector about a register.
    So values live in registers between two such instructions, and no
    further.
  - **The state at each way out.** Each point where the code can leave
    (the slow side of an arithmetic operation, a branch on a
    non-boolean, an instruction on the frame) carries the instruction
    and the value of every slot there: what the interpreter's frame must
    hold. This is the scope descriptor of 7.4 in the graph. Two analyses
    make it cheap: which slots the frame already holds on entry to a
    block, whichever way it is entered, so they are not written again;
    and which slots a block needs, so only those are read and passed.
  - **In registers now:** pushes, pops, stores, literals, the fourteen
    SmallInteger operations (operands other than SmallIntegers go to
    the frame and the site's cases, and the code goes on from the frame
    at the next instruction), branches on booleans, and returns. A
    return writes nothing to the dying frame.
  - **Entries.** The first instruction of each block, where the code
    reads the frame's slots, and every instruction that happens on the
    frame, where the frame holds everything. A frame the interpreter
    stopped at a push between two of those goes on interpreted to the
    next. Entries from the loop over the kernel tests are as many as
    before (50 thousand at threshold 1), so little is lost.
  - **One uncommon trap proper.** A push of a parameter the frame does
    not have used to call the helper and go on; it now leaves to the
    interpreter. It is not among the helper's forty most frequent calls
    over the kernel tests.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30: the
    interpreter's outcomes, and Eurasia's recording replays. With the
    analysis of what the frame holds broken on purpose, they fail. Two
    unit tests of the graph's shape.
  - **Measured**, runs per second at threshold 100, before and after:
    MethodFibonacci 464 to 568, NLRImmediate 3220 to 3830, NLRLoop
    1300 to 1585, ClosureDefFibonacci 168 to 201, ClosureFibonacci 334
    to 385, SlotWrite 930 to 1005, DeltaBlue 770 to 820, Richards 790
    to 846, ParserCombinators 57.6 to 60.7; SlotRead and Splay
    unchanged. Kernel tests compiled take as long as before (22 s at
    threshold 1, 17 s at 30); the code is 3 percent smaller.
- **Sends in the graph** (twentieth step, 2026-11-27). A send whose
  site has feedback is now a node of the graph, with its receiver and
  arguments as values, and no longer an instruction on the frame.
  - **Cases that need no frame** answer a value like any other: a
    getter, a setter, a method that answers its receiver, `at:`,
    `at:put:`, `size`, `==`, the bit operations, `quo:` and `rem:`, the
    Float operations and comparisons, `,`, `numArgs`, `basicNew`,
    `new:`, and an accessor found in the table of megamorphic sites.
    The receiver is tested in a register, the answer is passed to the
    next block in one, and the frame is not touched.
  - **Cases that call** (an ordinary method, a closure's `value`,
    `valueWithArguments:`) write the frame just before the call, after
    the receiver's lineage is tested, then run the code of the earlier
    steps. So does the helper's case. Once the frame is written, a way
    out needs no value from a register, so none is kept across a call.
  - **A send that can only call** (no case answers without the frame)
    passes nothing on in registers: the next block reads the frame.
    Without this, what the next block needed was read before the call
    and again after it.
  - **The slow side of SmallInteger arithmetic** is such a send too:
    `+` of two Floats now answers in a register.
  - **A send starts a block**, so it is an entry as before, and entries
    from the loop are as many.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30: the
    interpreter's outcomes, and Eurasia's recording replays. Two unit
    tests: the graph of a send by what its case is, and a getter run
    with the frame's operand slot never written and the helper never
    called.
  - **Measured**, runs per second at threshold 100, before and after:
    Richards 843 to 990, SlotWrite 1003 to 1152, ParserCombinators 60
    to 67, DeltaBlue 828 to 914, NLRLoop 1600 to 1640. **Two are
    slower:** ClosureFibonacci 382 to 364 and ClosureDefFibonacci 202
    to 190. With a closure's `value` on the frame from the start, as it
    was, ClosureFibonacci is back at 377 but DeltaBlue is at 883, and
    ClosureDefFibonacci stays at 190; the cause is not found. The others
    are unchanged. Kernel tests compiled take as long as before.
- **Inlining** (twenty-first step, 2026-11-27). Where a send's case
  calls a small method that itself needs no frame, the method's blocks
  are in the caller's graph and the send goes to them. No frame is
  pushed and nothing is called.
  - **Which methods.** An ordinary method of at most 64 bytes of code,
    called for the receiver itself (not an enclosing object), whose own
    sites have feedback and none is megamorphic, and which the graph can
    hold without a frame: pushes, stores, SmallInteger arithmetic,
    branches forward, returns, and sends with a case that answers
    without the frame (an accessor, a native in line). No closure, no
    loop, no instruction of the helper's, no send that only calls. One
    level: nothing is inlined into an inlined method. At most 8 methods
    offered and 16 inlined into one.
  - **Slots.** The method's slots follow the caller's, where the
    interpreter would have them: the receiver (in place, or put below
    the arguments for a send to the frame's receiver), the arguments,
    its locals, its operands. Its parameters and its receiver are the
    caller's values; its returns are edges to the block after the send,
    the answer where the receiver was. What the caller needs after the
    send stays in registers through the method.
  - **What the send still does:** it tests that the method's code is in
    the table of targets (its literals and mixin are read from there)
    and that a frame would fit, and takes the frame's serial number, so
    that every later frame has the number the interpreter would give it.
  - **Leaving (the uncommon trap of 7.4).** Each way out inside the
    method (operands that are not SmallIntegers, a receiver no case is
    for, a case that calls, no room to allocate) writes the stack, then
    pushes the method's frame as the interpreter would have at the send:
    the serial number taken then, the caller's frame at the instruction
    after the send, this one at the instruction that leaves. The helper
    runs that instruction and the code does not go on; the loop enters
    the method's own compiled code at its next entry.
  - **Leaving too often.** Each trap counts against the compiled method
    it happened in. At 100, that method's code is discarded and it is
    compiled again with nothing inlined. (By site, and with the new
    feedback, would be finer.)
  - **Dependencies:** the lineages of the inlined method's sites are
    the caller's too.
  - **A fault found on the way.** A method the code generator gave up
    on halfway left Cranelift's builder in a state that broke the next
    compilation. It never gave up halfway before; the builder is now
    made anew when it does.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30: the
    interpreter's outcomes, and Eurasia's recording replays; 550
    methods inlined at threshold 1, which leave 2 thousand times. With
    the serial number not taken, the replay fails at a checkpoint (the
    outcomes alone do not show it). Two unit tests run an inlined
    method: one that never touches the stack or the frames, and one
    that leaves, with every field of the frame it pushes checked.
  - **Measured**, runs per second at threshold 100, before and after:
    DeltaBlue 920 to 1120, ParserCombinators 67 to 72, Splay 1070 to
    1110, Richards 990 to 1020; the others unchanged. Kernel tests
    compiled take as long as before.
- **Inlined methods that call** (twenty-second step, 2026-11-28). An
  inlined method may now hold a send whose case calls a method or a
  closure.
  - **The call.** The stack is written, the inlined method's frame is
    pushed as the interpreter would have pushed it (the serial number
    it took when the code went to it), and the call is made from that
    frame exactly as from the frame compiled: the same guards, the same
    callee frame, the same handling of a callee that leaves or returns
    non-locally. If the call cannot be made (no compiled code, no
    room), the frame compiled is the top one again and the send goes
    the slow way.
  - **Coming back.** The call returned: the inlined method's frame is
    taken off again, and the code goes on in the method's next block
    from what the stack holds, as a block of the method compiled does
    after a call. If something took hold of the frame meanwhile (it
    has an activation) or the method's code is gone from the table,
    the frame stays and the interpreter goes on in it.
  - **The slow way no longer leaves.** A send in an inlined method
    that no case covers used to leave to the interpreter for good.
    Now the method's frame is pushed, the helper runs the send in it,
    and if the helper lets the code go on, the frame is taken off and
    the code goes on. Only a branch on a non-boolean still leaves, and
    only that counts against the method.
  - **At most one send that calls** in an inlined method. Each such
    send pushes the method's frame, so with two, calling the method
    costs less: with no limit DeltaBlue was 7% slower and the code
    three quarters larger; with one it is faster. (Keeping the frame
    pushed from the first call to the return would lift the limit.)
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30: the
    interpreter's outcomes, and Eurasia's recording replays; 2,500
    methods inlined at threshold 1 (550 before), none of which leaves.
    With the stack read from the wrong frame after the call, the
    outcomes differ and the replay fails. A unit test runs an inlined
    method that calls a compiled one and checks both frames. Not
    exercised by any test: the frame taken hold of during the call
    (removing that check changes no outcome).
  - **Measured**, runs per second at threshold 100, before and after:
    DeltaBlue 1130 to 1170, Richards 1035 to 1070, NLRImmediate 3880
    to 4035; the others unchanged.
- **Inlining in inlined methods** (twenty-third step, 2026-11-28). A
  send in an inlined method may have a method inlined in turn.
  - **Why.** The limit of one calling send was explained wrongly in
    the step before. Not rewriting the frame on a method's later calls
    changed nothing. What cost was this: a method compiled on its own
    has its small callees inlined; inlined itself, one level deep, it
    called them. One call saved, two made.
  - **How deep.** Three methods, and never a method into itself or
    into one it is inlined in. The methods offered are those the
    method's sites call, then those their sites call, 8 in all; the
    sends nearest the method compiled are tried first; 16 inlined at
    most.
  - **Frames.** Where code in a method inlined two deep leaves, calls,
    or sends through the helper, the frames of both inlined methods
    are pushed, the outer at the instruction after its send. Coming
    back from a call takes them all off, if none has been taken hold
    of and the code of each is still in the table.
  - **The limit is now two sends that call** in an inlined method.
    With one, the code is 1.5 MB for the benchmarks; with two, 1.8 MB
    and DeltaBlue 4% faster again; with no limit 2.5 MB and nothing
    gained.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30: the
    interpreter's outcomes, and Eurasia's recording replays; 3,450
    methods inlined at threshold 1. With only one frame taken off
    after a call from a method inlined two deep, the outcomes differ
    and the replay fails. Two unit tests: a method inlined in an
    inlined method that touches no frame, and one that leaves, with
    both frames checked.
  - **Measured**, runs per second at threshold 100, before and after:
    DeltaBlue 1155 to 1210, Splay 1095 to 1130, Richards 1075 to 1090;
    the others unchanged.
- **Shared locals in the graph** (twenty-fourth step, 2026-11-28). A
  local that closures share is kept in an Array, and reading or
  writing it was an instruction that happened on the frame: every
  value was written to the stack before it and read back after. It is
  now an operation on values: the Array is tested and the element read
  or written (with the write barrier) in line; an Array that is not as
  expected leaves to the interpreter.
  - This is what made ClosureFibonacci slower in the twentieth step:
    its closure reads the variable it is stored in before each of its
    two calls, and each read split the code around it.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30, and
    the replay. A unit test reads a shared local without the frame,
    and leaves on an Array too short. With the write barrier left out
    the kernel tests pass all the same; what fails is the kernel tests
    compiled at threshold 1 with a collection every 997 allocations
    and the heap verified (an old Array refers to a young object, its
    card clean). That run was not among the checks, and now is.
  - **Measured**, runs per second at threshold 100: ClosureFibonacci
    360 to 381 (382 before the twentieth step), ParserCombinators 74
    to 76; the others unchanged, ClosureDefFibonacci among them.
- **Closures' bodies inlined** (twenty-fifth step, 2026-11-28). Where
  a send of `value` has as its receiver a closure that the method
  compiled made, the closure's body is inlined at the send. Nothing is
  tested and nothing recorded by the interpreter: which closure it is
  follows from the bytecode.
  - **Why not what the site saw.** Recording the closure a site called
    would have saved three loads of some fifty instructions, and said
    nothing where it matters: in `do:` every caller passes another
    closure. Inlined into its caller, `do:` is called with a closure the
    caller made a few instructions before.
  - **Known closures.** For each block, the slots that hold a closure
    made by a given instruction of the method compiled, whichever way
    the block is reached: by an edge, or from the frame after an
    instruction that happened there (which changes no slot below its
    operands). This is a fact about the bytecode, so it holds for a
    frame the interpreter ran to that point too. An inlined method's
    parameters are the caller's values, so the knowledge goes into it.
    Counted before anything was built: of the sends of `value` in
    inlined methods in the kernel tests, 290 of 293 have such a
    receiver.
  - **The body as a scope.** Its code is the method compiled's, from
    the closure's start to its end; its receiver that method's; the
    slot of the send's receiver holds the closure; its first locals are
    the values the closure holds, read from it in the body's first
    block. Not inlined: a body that returns non-locally, makes a
    closure, or jumps back to its start. Where it leaves or calls, the
    frame pushed is a closure's: the method, literals, mixin and
    receiver of the frame compiled, and the closure.
  - **Loops in inlined methods** are now allowed, on one condition: no
    send of the method's own may call. What its sends call is inlined
    at once, closures' bodies first, and if a send still calls, the
    method is not inlined. (Without the condition NLRLoop was 21%
    slower: the loop was inlined, the body, which returns non-locally,
    was not, and every turn called it from pushed frames.)
  - **An inlined scope's frame is written once.** A scope's frame,
    taken off after a call, stays as it was: nothing else is pushed
    there while the scope runs, and whatever moves objects or the
    frames happens while it is on. So a flag per scope, cleared when
    the code goes to the scope, says whether the frame is written, and
    later calls only say where it goes on. Richards went from 1280 to
    1385 by this alone.
  - **Four deep**, not three. A body inlined in a loop's method is two
    deep before any send of its own, and at three its callees were
    called again: DeltaBlue 1120 at three, 1400 at four (the lesson of
    the twenty-third step, again).
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30, the
    replay, and the kernel tests compiled under collector stress with
    the heap verified; some 230 bodies inlined at threshold 1. With the
    flag not cleared, or the wrong held value read, outcomes differ and
    the replay fails. Two unit tests: a body inlined that touches no
    frame, and one that leaves, with the closure's frame checked.
  - **Measured**, runs per second at threshold 100, before and after:
    ClosureDefFibonacci 192 to 291, Richards 1130 to 1400, DeltaBlue
    1245 to 1410, ClosureFibonacci 390 to 405; NLRImmediate 4130 to
    4020 and Splay about 3% slower (not looked into); the others
    unchanged. The benchmarks' code is 2.2 MB (1.8 MB before).
- **Put off (2026-11-28): not making the closure at all** where every
  use of it is an inlined call. The allocation counter is the clock of
  safepoints, collections and checkpoints, so a closure never made
  would still have to count, and so would the activation the
  interpreter makes with a frame's first closure (once: a later
  closure of the same frame must not count it again); leaving the code
  would have to make both without counting. Identity hashes are not
  touched: they come from another counter, at first request. Workable,
  but it says what the counter means, and the gain is not measured
  (the closure is made once per call of the outer method, not once
  per turn of the loop). To be taken up again later.
- **Non-local returns in inlined bodies** (twenty-sixth step,
  2026-11-28). A closure's body that returns non-locally is inlined
  too, and its return is a return from the frame compiled.
  - **Why that is the home.** The closure was made by an instruction
    of the method compiled, in this frame. If the frame is a method's
    (it holds no closure), it is the closure's home, alive, and nothing
    is between but inlined methods and bodies. The code tests that,
    and that no inlined method between is one a return may not pass:
    `ensure:`, a simulation root (by role or by the mark on the
    method, read when the return happens), the callback dispatch.
    Anything else: the frames are pushed and the interpreter returns.
  - **32 scopes inlined into a method**, not 16: with more bodies
    inlined, 16 ran out and DeltaBlue lost 4%.
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30, the
    replay, and the kernel tests compiled under collector stress with
    the heap verified. With nil answered instead of the value, the
    outcomes differ and the replay fails. A unit test returns from a
    method's frame, and leaves from a closure's. Not exercised by the
    kernel tests: the frame compiled being a closure's (without that
    test nothing changes).
  - **Measured**, runs per second at threshold 100, before and after:
    NLRImmediate 4000 to 8300, NLRLoop 1675 to 3335; the others
    unchanged.
- **Tried and not kept (2026-11-28): sends that have not run, in
  inlined methods.** Counted first, why a method offered for inlining
  is turned down: it makes a closure (60 times in the benchmarks, 293
  in the kernel tests); a send in it has no feedback, typically a
  branch for an error (some 60 and 900); it has more than two sends
  that call (some 100 and 150); it has a loop with a send that calls
  (16 and 121). A send without feedback was then given to the helper
  in the inlined method's frame, counted, the code compiled again
  after a hundred. Right (kernel tests and replay at the three
  thresholds), and twice as many methods inlined, but nothing gained:
  no benchmark faster, NLRLoop 10% slower, the benchmarks' code 2.9 MB
  for 2.2, the kernel tests at threshold 1 29 s for 25. Code compiled
  early has many sends that have only not run yet. Taken out.
- **Closures made by inlined methods** (twenty-seventh step,
  2026-11-28). A method that makes a closure may be inlined, and so
  may a closure's body that makes one.
  - **Making it.** The inlined scope's frame is written (not pushed),
    and the closure is made in line as in the method compiled: the
    frame's activation first, if it has none, then the closure, which
    lands on the stack; the code goes on from the stack. With no room
    in the nursery the frame is pushed and the helper makes it.
  - **The activation.** A scope's frame may now have an activation of
    the code's own making. So a frame with one is taken off after a
    call all the same, and when the scope returns, by a return or a
    non-local return through it, a written frame's activation is told
    the frame is gone. (For a scope that makes no closure, an
    activation still means something took hold of the frame, and the
    frames stay.)
  - **Known, with its maker.** What a slot is known to hold is now the
    scope that made the closure and the instruction. The body is
    inlined only where that scope is still running; its code and
    receiver are those of the scope's method (its *home*: the scope
    itself, or for a body, the home of the scope that made it). A
    non-local return in such a body is a return from the home: an edge
    to the block after the home's send, the frames between checked as
    before.
  - **Alone it lost.** With only the making, NLRImmediate was 73%
    slower and Richards 20%: the method was inlined, its closure no
    longer known, the body called. The two belong together.
  - **Two faults of speed found by it**, both right in what they did.
    (1) A non-local return made by called code, down to a frame this
    code had pushed for an inlined scope, was passed on to this code's
    caller as if the frame compiled were gone; the frames were right,
    so the interpreter went on correctly, but every frame of a deep
    recursion was then entered from the loop one at a time (17 million
    entries from the loop in the benchmarks, for 90 thousand). The
    code now sees which of its frames the return came down to, and
    goes on after that scope's send. (2) What an inlined method's site
    learns after the method it is inlined in was compiled never
    reached that code: only the inlined method's own code was marked.
    One send of DeltaBlue's went to the helper 565 thousand times. A
    helper send from an inlined scope is now counted against the code
    it is in; at a thousand the code is compiled again (three times,
    then with nothing inlined).
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30, the
    replay, and the kernel tests compiled under collector stress with
    the heap verified; 380 bodies inlined at threshold 1 (250 before).
    With the wrong start stored in a closure made in line, or nil
    answered by a return to an inlined home, outcomes differ and the
    replay fails. A unit test builds the graph of a method inlined
    that makes a closure whose body returns non-locally, and compiles
    it; nothing runs a closure made in line outside the kernel tests.
  - **Measured**, runs per second at threshold 100, before and after
    (three runs each): NLRImmediate 8300 to 10060, NLRLoop 3330 to
    3760, ParserCombinators 79 to 82, Richards 1390 to 1436; DeltaBlue
    1392 to 1376, ClosureDefFibonacci 290 to 282, Splay 1134 to 1087
    (not looked into; Splay varies by as much between runs). The
    benchmarks' code is 2.7 MB (2.2 MB before).
- **What the twenty-seventh step cost, found and mostly given back**
  (twenty-eighth step, 2026-11-28). Measured with the builds
  interleaved, four rounds, medians: a run of one build after another
  differs by 2 to 4% from the same build run an hour later, which is
  the size of what was looked for.
  - **Not the cause:** counting the helper's sends in inlined scopes
    (with it off: the same numbers, and 796 thousand sends to the
    interpreter for 8 thousand).
  - **The check after a call for a non-local return come down to an
    inlined frame.** It is generated after every call made from an
    inlined scope, one test for each scope in the chain, each with a
    way back into the code; it hardly ever runs, and cost Splay 3% and
    ClosureDefFibonacci 1% all the same (marking it cold changed
    nothing: it is the ways back in that cost). Only a frame that made
    a closure is a home to return to, so the test is now generated
    only for a scope whose code makes one (for the frame compiled: if
    the code compiled does). A frame something else took hold of can
    be a home too; the return is then passed on as before the
    twenty-seventh step, and the interpreter goes on, rightly.
  - **A method that makes a closure, inlined where the closure's body
    is not.** Its frame is written for the closure as a call would
    push it, so nothing is saved, and it takes one of the scopes a
    graph may have. Such a method is now inlined, what its sends call
    inlined at once (as for a method with a loop), and taken out again
    if no body of a closure it makes was inlined. The benchmarks' code
    is 2.5 MB (2.7 MB).
  - **Checked.** Kernel tests compiled at thresholds 1, 3 and 30, the
    replay, the kernel tests compiled under collector stress with the
    heap verified. Without the rule, a unit test of a method that
    answers the closure it makes fails (two scopes for one); with the
    test for a landing never generated, the benchmarks enter code from
    the loop 17.9 million times for 93 thousand.
  - **Measured**, runs per second at threshold 100; step 26, step 27,
    now: DeltaBlue 1384, 1366, 1433; Splay 1103, 1022, 1074;
    ClosureDefFibonacci 286, 278, 278; ParserCombinators 78, 82, 80;
    NLRImmediate 8201, 9932, 9940; NLRLoop 3310, 3712, 3686; Richards
    1370, 1417, 1412; the others the same within 1%.
  - **Left:** Splay 3% and ClosureDefFibonacci 3% under step 26.
    ClosureDefFibonacci's `fib:` makes a closure and calls it, the
    body inlined, and the body's two sends of `fib:` each carry the
    test for a landing on `fib:`'s frame: that is the case the test is
    for. Not making the closure at all (put off) would take it away.
- **Looked at and not built (2026-11-29): choosing what to inline by
  how often a send runs.** A site keeps no count, so this needs one
  the interpreter adds to at every send. Measured first what it could
  give, with the limit on a graph's scopes varied. The limit of 32 is
  hardly ever reached: 654 scopes inlined in the benchmarks at 32, 656
  at 128, 646 at 16. So nearly everything that may be inlined is, and
  no order of choosing changes what is chosen. Speed: only DeltaBlue
  cares about the limit at all (1149 runs per second at 4, 1382 at 8,
  1448 at 32, 1441 at 128); the others are the same within noise from
  4 to 128. Size: 2.2 MB at 8, 2.5 MB at 32, so the size is not from
  how many are inlined either, but from what each inlined send and
  each call in an inlined scope carries (the frame record, the ways
  out). Counting sends would pay only for leaving cold sends out to
  save code, and nothing measured says the code's size costs speed.
- **Looked at and not built (2026-11-29): enclosing objects more than
  one level out at megamorphic sites.** Counted first what the helper
  is called for in the benchmarks, now 2.4 million calls. No send of
  that kind is among them: the one megamorphic entry is 5 thousand
  sends of `==` at one site. (The 62 thousand megamorphic sends
  counted before the twenty-eighth step were in a closure-making
  method then inlined, and are gone.) What the helper is called for:
  a native that turns a number into a string, 1.1 million times, and
  one that copies a range of an Array, 0.5 million (both Splay's:
  its keys and payloads); a method's native tried at its first
  instruction (bytecode 255), 0.4 million over a few methods; the
  clock the benchmarks' own loop reads, 70 thousand. Natives, that
  is, which the code does not do itself and does not call either.
- **Looked at and not built (2026-11-29): natives called from the
  code, not through the helper.** Timed in the helper, nested calls
  taken out: 3.06 million calls that ran a native took 698 ms, the
  natives themselves 457 ms of it. So the helper costs about 80 ns a
  call, 0.24 s of the benchmarks' 39 s; at most 4% of Splay if it all
  went, and nothing elsewhere.
- **Found by it (2026-11-29): the compiler makes the recorded IDE
  session slower.** Replaying `target/ide/session.eurl` (1344 events)
  takes 1.50 s interpreted; compiled, 7.1 s at threshold 5, 4.9 s at
  100, 2.8 s at 1000, 1.8 s at 10000. At 100: 977 methods compiled to
  8.0 MB, and of 3.6 s spent compiling, Cranelift takes 3.43 s, the
  graph 0.06 s, generating its input 0.14 s. With Cranelift's
  optimisation off it takes 2.58 s, the code the same size: it is the
  size of what it is given. A method's median is 14 bytecodes, 14
  blocks, 3.5 KB of code; over all, 204 bytes of code for a byte of
  bytecode, 3.5 ms a method. (A method of 21 bytecodes with nothing
  inlined: 3.2 KB.) The benchmarks never showed it: 238 methods, under
  a second in 39. A replay now prints the compiler's statistics
  (`EASTASIA_JIT_STATS`).
- **What a method costs to compile: measured, and the first cuts**
  (twenty-ninth step, 2026-11-29). The session at threshold 100.
  - **Cranelift's own times:** allocating registers 1.11 s, checking
    what it is given 1.01 s, its optimisations 0.47 s, the rest under
    0.1 s each. The check is on unless switched off, and is now off
    but in the unit tests: 3.45 s to 2.27 s.
  - **What it is given:** 309 thousand blocks and 2.04 million
    instructions for 977 methods; 316 blocks and 2100 instructions a
    method, whose median is 14 bytecodes.
  - **Whose instructions they are** (counted where they are
    generated, of 1.83 million with the two cuts below in): writing an
    inlined method's frame record 377 thousand (7615 times, 50 each);
    coming back to an inlined method after a call or the helper 289
    thousand (9545 times, 30 each); a call in line 247 thousand (3964
    times, 62 each); a send's cases 271 thousand (11083 sites); the
    blocks' own values 120 thousand; the helper's calls 99 thousand;
    the test for a landing 55 thousand; the rest under 51 thousand
    each. A send in an inlined method carries 80 instructions for its
    slow side alone, which is where the record and the coming back
    are nearly always: 36% of everything.
  - **Two cuts tried and not kept.** One table for the entries, where
    there are several with comparisons to choose between them; and
    after the helper ran an instruction for the frame compiled, the
    code entered again through the table with the instruction to go
    on at, so that the frame's addresses are read in one place and
    not after every such call. 2.04 to 1.83 million instructions, 309
    to 280 thousand blocks, and Cranelift only 2.27 s to 2.22 s; and
    the benchmarks paid for it where the helper is called most
    (DeltaBlue 1474 to 1338 runs per second, Splay 1169 to 1113,
    ClosureFibonacci 404 to 390; NLRLoop 3709 to 4008). Correct
    (kernel tests at the three thresholds, the replay, under stress).
  - **Where that leaves the session,** with the check off and the
    code as it was: 4.67 s to 3.55 s at threshold 100, 2.69 s to
    2.23 s at 1000; 1.50 s interpreted.
  - **What compiled code can give this session at all.** Time less
    time compiling: 1.19 s at threshold 100, 1.30 s at 1000, 1.44 s at
    10000 (122 methods), against 1.50 s. A fifth at the very most,
    were compiling free. Half of the interpreted session is the
    interpreter's loop; a tenth and more is the replay writing images
    for its checkpoints; the rest natives, allocation, collection. And
    at threshold 100 the code calls the helper 2.8 million times.
  - **Checked.** The code generated is the same to the byte (the
    benchmarks' 2.52 MB): unit tests (Cranelift checking), kernel
    tests compiled at thresholds 1 and 30, the session's replay at
    thresholds 100 and 1000.
- **The helper writes an inlined method's frames** (thirtieth step,
  2026-11-29). Counted first, in the session: of the instructions
  that write the frames and come back, three quarters are where an
  inlined method goes to the helper (493 thousand, 5980 places: 5442
  that go on, 538 that leave) and a quarter where it calls in line
  (132 thousand, 1566 places). The first is the cold one, and is now
  the runtime's.
  - **The code** stores each frame's serial number where the frame
    would be, and calls the helper with where a table is and which
    frames are written already; then, if the helper lets it, reads
    the frame's addresses and goes on. About 20 instructions for 90.
  - **The table** (`Pushed`, one row for each frame of a scope and
    of those it is inlined in) says what does not depend on the run:
    where the frame below goes on, the slots of its receiver and its
    first local, its arguments, whose method it runs, whether it is
    a closure's body, and what must hold for it to be taken off
    again. The receivers are read from the stack, which the code has
    written by then. The tables live as long as the code: retired and
    freed with it.
  - **The runtime** (`push_inlined`, `pop_inlined`; the helper is
    `Trap`) writes the frames, runs the instruction, and takes them
    off again unless the code of one is gone or something took hold
    of one; then it runs the next instruction too and the code
    leaves, as the code did for itself before.
  - **Which frames stay written.** Saying after the helper that every
    frame is written cost Richards 8% (1431 to 1313 runs per second)
    and NLRLoop a tenth, with the helper itself 44 ms of the 39 s:
    it is what the code carries for it. Found by taking the change
    apart with switches, after the position of the code in memory was
    ruled out. Now only a frame whose scope makes a closure is said
    to be written, since it may have an activation by now; any other
    has none (the runtime looked) and is written again if a call
    needs it.
  - **What it gives.** The session's code 8.04 MB to 6.36 MB; the
    session at threshold 100 3.55 s to 3.07 s, at 1000 2.23 s to
    2.04 s (1.50 s interpreted). Benchmarks, interleaved, before and
    now: NLRLoop 3440 and 4423, DeltaBlue 1458 and 1506, Splay 1148
    and 1186, ParserCombinators 80 and 83, ClosureDefFibonacci 281
    and 285, Richards 1426 and 1427; the rest within 1%.
  - **Checked.** Unit tests (the test's helper pushes the frames as
    the runtime does); kernel tests compiled at thresholds 1, 3 and
    30 with the replay; under collector stress; the session's replay
    at 100 and 1000. Control: the runtime giving a frame the wrong
    first local, and the kernel tests differ.
- **The threshold: measured, and 1000 chosen** (2026-11-30). A
  replay's statistics now give the time spent compiling.
  - **The session** (`target/ide/session.eurl`, three rounds
    interleaved; 1.46 s interpreted):

    | threshold | session | methods | code | compiling | the rest |
    |---|---|---|---|---|---|
    | 10 | 4.19 s | 1416 | 9.4 MB | 3.07 s | 1.12 s |
    | 30 | 3.80 s | 1223 | 8.1 MB | 2.68 s | 1.12 s |
    | 100 | 3.26 s | 977 | 6.4 MB | 2.08 s | 1.18 s |
    | 300 | 2.61 s | 625 | 4.1 MB | 1.35 s | 1.26 s |
    | 1000 | 2.18 s | 382 | 2.6 MB | 0.87 s | 1.31 s |
    | 3000 | 1.93 s | 246 | 1.6 MB | 0.55 s | 1.38 s |
    | 10000 | 1.65 s | 122 | 0.7 MB | 0.23 s | 1.42 s |
    | 30000 | 1.55 s | 49 | 0.3 MB | 0.11 s | 1.44 s |

    A method costs 2.2 ms to compile at every threshold. No threshold
    makes this session faster: it is 1.5 s of work, and what compiled
    code saves in it (the last column against 1.46 s) is at every
    threshold a fifth to a ninth of what compiling cost. So the
    compiling is paid back after five to nine times the session's
    work, about ten seconds of the IDE computing, whatever the
    threshold; the threshold chooses how much is spent and how much is
    then saved.
  - **Each step down, taken alone:** from 30000 to 10000 the further
    0.13 s of compiling saves 0.02 s a session; 10000 to 3000, 0.31 s
    for 0.04 s; 3000 to 1000, 0.32 s for 0.07 s (paid back in under
    five sessions, the best of them); 1000 to 300, 0.49 s for 0.05 s
    (ten sessions); 300 to 100, 0.73 s for 0.08 s; 100 to 30, 0.60 s
    for 0.06 s; 30 to 10, 0.39 s for nothing.
  - **The benchmarks** (two rounds interleaved, runs per second at
    100, 1000, 10000, 30000): DeltaBlue 1501, 1480, 1078, 631;
    Richards 1424, 1414, 1357, 1207; Splay 1122, 1125, 1092, 1071;
    NLRImmediate 9930, 9916, 9916, 7842; ClosureFibonacci 397, 388,
    389, 389; MethodFibonacci 572, 571, 562, 562; the rest within 1%.
    At 1000 nothing loses more than 2%; at 10000 DeltaBlue loses 28%,
    methods that run once or a few times a run staying interpreted
    for the seconds a benchmark lasts.
  - **Chosen: 1000.** The benchmarks keep what they have, the
    session's compiling falls from 2.08 s to 0.87 s, and it is where a
    further method compiled last pays back quickest. It is the value
    to give `EASTASIA_JIT`; the compiler is still off unless that is
    set (the checks' interpreted runs rely on it).
  - **Checked** (the statistic only): unit tests, kernel tests
    compiled at 1000 with the replay.
- **What a method costs: looked for, and the runtime calls**
  (thirty-first step, 2026-11-30). The session at threshold 1000: 382
  methods, 0.86 s compiling, Cranelift 0.79 s of it (register
  allocation 0.39 s, its optimisations 0.20 s, lowering and emission
  0.12 s).
  - **Nothing is wrong with what Cranelift is given.** A method is
    1756 instructions in 294 blocks, with 186 block parameters, 285
    branches and 33 calls: Cranelift does about 850 thousand
    instructions a second, which is its rate. Profiled, the time is in
    the register allocator's building of live ranges and its
    allocation loop, in no one place. So the cost is the size.
  - **Tried and not kept.** Cranelift's single-pass register
    allocator: 0.86 s to 0.56 s, the code twice the size and the
    benchmarks three to six times slower. Cranelift's optimisations
    off: 0.86 s to 0.63 s, the code the same size; the benchmarks
    between 4% slower (SlotWrite; Richards 3%, MethodFibonacci 2%) and
    3% faster (NLRLoop): left on, a trade to decide. Helpers called by
    a convention that preserves every register, each method compiled
    a second time that way and timed: 0.765 s and 0.756 s, nothing.
  - **Whose the instructions are** (counted in the emitter, of 671
    thousand): sends 500 thousand, 88 a send. In them, a call in line
    219 thousand (1620 calls, 135 each: 104 to test for room, write
    the callee's frame and call, the rest the inlined method's own
    frames around it); leaving to the helper 145 thousand (6727
    times, 21 each); reading the frame's addresses again after
    anything that may have moved them 131 thousand (9358 times, 14
    each), counted in the others too.
  - **Inlining is not it.** With no inlining at all a method is still
    1065 instructions and 1.35 ms (340 methods, 0.46 s).
  - **Built: the runtime pushes the frame of a call in line.** A send
    in line to a compiled method whose locals are a known number
    calls the runtime (`Invoke`: the target, the receiver, the frame,
    its first slot, the index of the method's code, and the send's
    shape in a word), which tests for room, moves the receiver under
    the arguments where it is not on the stack, writes the frame,
    calls the method's code and answers what it answered, or
    `NOT_CALLED` with nothing done, on which the code takes its slow
    side as before. A closure's `value` in line, whose locals are a
    value, is as it was. One more level of the machine's stack for
    each such call, Rust's.
  - **What it gives.** Instructions 671 to 593 thousand; the session's
    code 2.57 MB to 2.24 MB and its compiling 0.86 s to 0.77 s at
    threshold 1000, 6.36 MB to 5.51 MB and 2.08 s to 1.84 s at 100.
    Benchmarks at 1000, interleaved, before and now: DeltaBlue 1486
    and 1536, Richards 1422 and 1466, Splay 1126 and 1145;
    MethodFibonacci, which is nothing but such calls, 573 and 527;
    the rest within 1%.
  - **Checked.** Unit tests; kernel tests compiled at thresholds 1, 3
    and 30 with the replay; under collector stress; the session's
    replay at 100 and 1000. Control: the runtime giving the frame one
    argument too many, and the kernel tests differ.
- **Where the compiling falls, and another thread for it**
  (thirty-second step, 2026-11-30). The total says little of how a
  session feels; the time compiling in each top-level event of the
  recorded session does (1344 events, one run each).
  - **Measured: it comes in bursts.** One method is 1 ms at the
    median, 13 ms at the 99th percentile, 19 ms at most. But the first
    time a part of the IDE runs, many methods come due in one event.
    At threshold 1000, 10 events have more than 16 ms of compiling, 5
    more than 50 ms, the worst 166 ms (65 methods); at 100, 16, 8 and
    470 ms; at 10000, 4, 1 and 61 ms. Events that are 6, 12 and 51 ms
    interpreted are 52, 95 and 138 ms at 1000, and the session's
    longest, 389 ms, is 494 ms: the code does not pay for itself in
    the event that has it made. Cranelift's optimisations off would
    make those a quarter shorter, which is still a pause.
  - **Built: the compiler's thread.** Compiling is three parts. The VM
    gathers what the compiler reads into a `Job`, which holds nothing
    of the heap (the bytecode, the sites from feedback, the methods to
    inline, the layouts); it notes the lineages the code will rely on
    and gives the code its place among the compiled methods then,
    since the code holds that place as a constant. The compiler's
    thread, started with the first job, makes the machine code
    (`Generated`), with a Cranelift context of its own, in the order
    asked. The VM installs it: it alone touches the memory code runs
    in. Meanwhile the method runs interpreted, or in its old code if
    it is being compiled again.
  - **When the code is taken.** Where the VM looks for compiled code,
    it first takes what the thread has done, without waiting. Code
    for a method that is running compiled code is installed at once;
    code for a method with none waits until the method is next at an
    entry, where its frame names the method (so nothing holds a
    reference to a method across a collection). Dropped instead: code
    made before all compiled code was discarded (its epoch is old),
    code for a method since gone or sent back to the interpreter (the
    code table's entry no longer names the job), and code one of whose
    lineages a commit changed or a collection released meanwhile (the
    place was marked as an installed method's would be). What a site
    learns while its method is being compiled marks the method stale,
    as it does for installed code.
  - **Two switches.** `EASTASIA_JIT_WAIT`: the VM waits for each
    method's code where it asks, which is compiling as it was, the
    same in every run; the checks use it. `EASTASIA_JIT_LAG=n`, for
    testing: what the thread has done is taken only at every nth look
    for compiled code, and then all of it, waited for, so that much
    happens between asking and getting, the same in every run. The
    statistics count the code compiled and not used, by reason.
  - **What it gives.** At threshold 1000 the VM's own part of
    compiling (gathering, taking, installing) is 7 ms for the whole
    session and 1.6 ms in the worst event; at 100, 11 ms and 2 ms. The
    session takes 1.29 s, against 1.36 s interpreted and 2.18 s
    compiled where asked: compiled, it is now the faster. Fewer methods
    are compiled (354 for 382), the session ending with some on their
    way or not yet at an entry; why exactly was not looked into.
    Benchmarks at 1000, interleaved,
    waiting and not: the same within their spread (DeltaBlue 1558 and
    1583, Richards 1518 and 1508, Splay 1212 and 1204).
  - **Checked.** Unit tests, one for a job done on the thread; kernel
    tests at thresholds 1, 3 and 30 with the replay, waiting, not
    waiting, and with lags of 10, 1000 and 20000; under collector
    stress the same; not waiting, the kernel tests 48 times and the
    session's replay 32 times at four thresholds each, all the same.
    Controls, under lag: without the test of the epoch the kernel
    tests differ. Without the test that the lineages still hold they
    do not, at any lag tried, though the count shows such code made (2
    of 1772 methods at threshold 3, lag 1000): no test here has a
    commit change what a method being compiled relies on and then
    looks. That test stands on the argument, not on a failing run.
- **The threshold again: 1000 stands** (2026-11-30). Measured with
  compiling on its own thread.
  - **The session** (five rounds interleaved; 1.47 s interpreted in
    this run). In the background: the time, the processor time of
    both threads, the methods compiled. Waiting: the time and the
    methods.

    | threshold | background | both threads | methods | waiting | methods |
    |---|---|---|---|---|---|
    | 10 | 1.47 s | 2.85 s | 444 | 3.98 s | 1416 |
    | 30 | 1.48 s | 2.86 s | 450 | 3.61 s | 1224 |
    | 100 | 1.45 s | 2.80 s | 486 | 3.11 s | 977 |
    | 300 | 1.44 s | 2.45 s | 398 | 2.51 s | 625 |
    | 1000 | 1.38 s | 2.13 s | 350 | 2.14 s | 381 |
    | 3000 | 1.40 s | 1.88 s | 234 | 1.89 s | 246 |
    | 10000 | 1.44 s | 1.64 s | 120 | 1.64 s | 122 |

    The session no longer depends on the threshold: 1.38 to 1.48 s
    from 10 to 10000, 1000 the best by little.
  - **One thread does not keep up below about 300.** At 10 it
    compiles for 1.39 s of the 1.47 s and finishes 444 of the 1416
    methods asked for; at 100, 486 of 977. From 1000 up it does (350
    of 381, the rest still waiting at the end). Jobs are taken in the
    order asked, so below 300 a method that runs much waits behind
    ones that do not; the session is no slower for it, and the lower
    threshold costs only the second processor (2.85 s against 2.13 s).
    A replay leaves no time between events; a person does, so live
    the thread has more room than here.
  - **The benchmarks** (three rounds interleaved, in the background,
    runs per second at 10, 100, 300, 1000, 3000, 10000): DeltaBlue
    1555, 1593, 1595, 1537, 1540, 1221; Richards 1516, 1532, 1533,
    1524, 1501, 1462; Splay 1169, 1141, 1160, 1174, 1141, 1136; the
    rest within 2% at every threshold. From 10 to 3000 nothing differs
    by more than its spread; at 10000 DeltaBlue loses 21% and Richards
    4%, as before. Waiting at 1000: the same as the background (1570,
    1532, 1158).
  - **Chosen: 1000 still.** Nothing is gained below it, in the
    session or the benchmarks, and below 300 the thread is behind and
    the second processor busy the whole session; above it the
    benchmarks begin to lose. With one thread, taking jobs in another
    order or adding a thread would matter only below 300, where there
    is nothing to gain.
- **The compiler on unless told not to** (2026-11-30, Gilad's
  decision). `EASTASIA_JIT` unset is now 1000 (`JIT_THRESHOLD` in the
  command-line program); `EASTASIA_JIT=0` is the interpreter alone;
  any other number is the threshold, as before. The library's `Vm`
  still compiles nothing until given a threshold, so the unit tests
  are as they were. `scripts/agree.sh` and `scripts/collector.sh` set
  `EASTASIA_JIT=0` for their interpreted runs, and `agree.sh` ends
  with Eastasia told nothing: the kernel tests, a replay of Eurasia's
  recording, a recording replayed on Eurasia from the start and from
  a checkpoint, the IDE session.
  - **Checked.** Told nothing, the session's replay compiles 349
    methods and matches; told 0, none; genesis writes the same image
    either way. The unit tests, the agreement gate with its new last
    lines and `JIT_GATE=1`, and the collector's checks.
- **The runtime call from an inlined method: tried and not kept**
  (2026-12-01). A send in line from an inlined method writes that
  method's frames itself, calls the runtime (`Invoke`) and takes them
  off again. Tried: one runtime call for all of it, which pushes the
  frames from the table as the helper's does (`push_inlined`), calls
  the method, and takes them off (`pop_inlined`) when it returns in
  line; the code gives the serial numbers and which frames are
  written, and keeps the cold sides (a non-local return, code that
  left, frames that cannot come off).
  - **It was correct:** unit tests, kernel tests compiled at
    thresholds 1, 3 and 30 with the replay, under collector stress,
    the session's replay.
  - **What it gave.** The session's code 2.24 MB to 2.17 MB and its
    compiling 0.79 s to 0.76 s at threshold 1000; 5.51 MB to 5.29 MB
    and 1.89 s to 1.81 s at 100.
  - **What it cost.** Benchmarks at 1000, four rounds interleaved,
    before and with it: Richards 1532 and 1321 runs per second,
    ClosureDefFibonacci 297 and 237, ParserCombinators 84 and 81,
    DeltaBlue 1600 and 1562; the rest within 1%. Not what the code
    carries (saying only of frames whose scope makes a closure that
    they are written: the same, Richards 1309) and not leaving more
    (helper calls 3.19 and 3.10 million). A profile has the two
    runtime calls in 3885 samples where the one was in 2911: this
    call is on the path a program runs, where the helper's is not,
    and what the runtime reads from a table and from the stack the
    code has in registers and as constants.
  - **Not kept.** A thirtieth of the code and of the compiling, which
    no longer stops the program, against a seventh of Richards. The
    change is in `target/jit/invoke-inlined-not-kept.patch`.
- **Not making the closure: what there is to gain, measured**
  (2026-12-01; put off on 2026-11-28 with the gain unknown). Counted
  in the code compiled, at threshold 1000, with counters since taken
  out (`target/jit/closure-elision-probe.patch`).
  - **How many.** Over the benchmarks compiled code makes 835 million
    closures and 827 million activations for them. Of the closures,
    789 million (94%) have their body inlined and are taken by nothing
    else: no send that is not inlined, no other instruction, no
    return (the slow sides of the inlined sends apart). 481 million
    (58%) besides have no send that calls while a slot holds them.
    Over the IDE session: 88 thousand, 42 thousand and 7 thousand.
    The session has nothing to gain; this is for the benchmarks.
  - **What making them costs.** Each such closure and its activation
    written a second time, off the clock, as objects nothing refers
    to, and the time that adds taken as what the first costs: of a
    run, NLRImmediate 29%, ClosureDefFibonacci 20%, NLRLoop 11%,
    DeltaBlue 6%, Richards 5%, ParserCombinators 1%, the rest
    nothing. Not counted: the inlined method's frame, which is
    written for the closure's sake, and what a frame with an
    activation costs when it returns.
  - **What it takes.** The clock is the allowance compiled code
    counts down: a closure not made takes one from it, and one more
    for the frame's activation the first time. The values the closure
    would hold stay in variables, which the inlined body reads. The
    closure and the activation must be there, made off the clock,
    whenever anything but this code can see the frame: where the code
    leaves or the helper runs an instruction, and the activation also
    where the interpreter may go on in the frame, or it would count
    it a second time. Two sizes of it:
    - **No call while the closure is not made** (the 58%). Nothing
      runs but this code, so the only places are the code's own cold
      sides, each of which first asks the runtime to make what is not
      made. A frame that calls after its closure is dead makes the
      activation before the call.
    - **Across calls** (the 94%). While the method called runs, a
      collection, a checkpoint (whose image must be Eurasia's), a
      query of instances, a non-local return or the debugger may look
      at the frame: each must first make what the frame holds unmade,
      from a description kept for every send that calls (7.4).
  - **Decided (Gilad, 2026-12-01): left skipped.** It is for the
    benchmarks alone.
- **The Are We Fast Yet benchmarks** (2026-12-02). Sixteen programs
  and the collections they carry (`Som.ns`), converted from ns-next's
  Newspeak versions (github.com/b-strauss/ns-next, themselves from
  SOMns) into `newspeak/benchmarks/are-we-fast-yet`, the originals
  beside them in `orig/`. Converted by rule: `///` comments; a decimal
  literal, which here is an exact number, sent `asFloat`; `notNil`,
  which the kernel has not, written `isNil not`. Run by
  `newspeak/EurasiaAreWeFastYetApp.ns`, which measures as
  `EurasiaBenchmarkApp` does, to a thousandth of a run per second;
  with `verify` each benchmark runs once, and each checks its own
  result. `scripts/awfy.sh` builds the image (`target/awfy/base.eus`)
  and requires the sixteen results right and the same on Eurasia, on
  Eastasia interpreted and on Eastasia compiled at threshold 1.
  - **Measured**, runs per second, Eurasia, Eastasia interpreted,
    Eastasia as it runs by default (two runs, within 5% of each
    other), and the last over the interpreter:

    | benchmark | Eurasia | interpreted | compiled | times |
    |---|---|---|---|---|
    | Bounce | 466 | 458 | 4743 | 10.4 |
    | CD | 0.110 | 0.108 | 1.063 | 9.8 |
    | DeltaBlue | 0.919 | 0.923 | 5.249 | 5.7 |
    | DeltaBlueTon80 | 98.2 | 97.1 | 1498 | 15.4 |
    | Havlak | 0.178 | 0.174 | 1.736 | 10.0 |
    | Json | 58.1 | 60.8 | 610 | 10.0 |
    | List | 335 | 369 | 3381 | 9.2 |
    | Mandelbrot | 0.076 | 0.072 | 1.576 | 21.9 |
    | NBody | 0.210 | 0.204 | 2.403 | 11.8 |
    | Permute | 307 | 307 | 5859 | 19.1 |
    | Queens | 300 | 292 | 3213 | 11.0 |
    | Richards | 8.97 | 9.12 | 107.4 | 11.8 |
    | RichardsTon80 | 87.8 | 116.3 | 1516 | 13.0 |
    | Sieve | 544 | 549 | 15925 | 29.0 |
    | Storage | 391 | 385 | 3968 | 10.3 |
    | Towers | 155 | 157 | 1859 | 11.9 |

  - **What they show that the other eleven did not: natives the code
    does not take in line.** Over one run of the suite the code calls
    the helper 119 million times (3 million over the other
    benchmarks), nearly all of it in five programs and for a few
    natives (`EASTASIA_JIT_PROFILE`, calls in about 3.5 s each):
    - `=` of a String: DeltaBlue 8.0 million, CD 2.8 million, Json 1.7
      million. DeltaBlue, the least gained (5.7 times), compares the
      names of its strengths, which are symbols in SOMns.
    - `sqrt` of a Float: NBody 10.0 million, CD 0.2 million; `sin` and
      `cos` in CD, 0.1 million each.
    - `<` of a SmallInteger that is the frame's receiver (a method of
      the kernel's sending to self): Bounce 5.7 million.
    - `<` of a Float and `asInteger` of a Float: CD 0.4 million each.
    - `copyFrom:to:` of a String: Json 1.7 million; and a send with no
      arguments at a site with more lineages than cases, each
      answering its receiver: Json 0.9 million.
- **Three natives more in line** (thirty-third step, 2026-12-02),
  those the Are We Fast Yet benchmarks call most.
  - **A comparison of a SmallInteger with another at an ordinary
    send** (`SmallCompare`). The instructions for arithmetic compare
    in line already; a method of the kernel's that sends `<` to self
    does not use them, and went to the helper. Both tags zero, the
    words are compared as they are.
  - **`sqrt` of a Float** (`Sqrt`): the machine's, correctly rounded
    as the runtime's is, into a fresh Float.
  - **`=` of a String with a String** (`StringEquals`): the same
    object, or as many bytes and, by a call, the same ones. With
    anything but a String, the helper's.
  - **What it gives.** Calls of the helper in a run: Bounce 5.7
    million to 26 thousand, NBody 10.0 million to 0.1 million,
    DeltaBlue 8.0 million to 0.2 million. Runs per second, two rounds
    interleaved, before and now: DeltaBlue 4.92 and 10.79, NBody 2.16
    and 3.24, Bounce 4662 and 6327, Json 594 and 639, CD 1.021 and
    1.075; the other eleven within 2%. The first suite, three rounds:
    unchanged (its DeltaBlue 1511 and 1568, Splay 1204 and 1247,
    within their spread).
  - **Checked.** The unit tests (84), the agreement gate with the compiler
    (`JIT_GATE=1 sh scripts/agree.sh`), the collector checks, and
    `scripts/awfy.sh` (16 results right, the same on both VMs, compiled or
    interpreted). Under collector stress with the heap verified
    (`EURASIA_GC_STRESS=997`), compiled: the kernel tests as interpreted, and
    the sixteen Are We Fast Yet results right (twenty minutes; Mandelbrot and
    NBody make a float at every step). Controls, each made in the emitter and
    taken out again: `<` answered as `>` makes the Are We Fast Yet results and
    the kernel tests differ; `sqrt` answered as the absolute value makes the
    Are We Fast Yet results differ and leaves the kernel tests as they were;
    strings equal whenever they are of one size makes both differ. `<` answered
    as `<=` changed nothing anywhere, so nothing we run depends on `<` of two
    equal small integers sent to self.
- **Four natives more in line** (thirty-fourth step, 2026-12-02), the
  rest of what the Are We Fast Yet benchmarks call.
  - **A comparison of a Float with a SmallInteger** (`Compare`, which
    took only another Float): the SmallInteger as the Float nearest
    it, as the runtime compares them and as the arithmetic of a Float
    already took it.
  - **`asInteger` of a Float** (`Truncate`): toward zero, where the
    Float is above -2^62 and below 2^62, so that the whole part is a
    SmallInteger; anything else, and what is not a number, the
    helper's.
  - **`sin` and `cos` of a Float** (`Sine`, `Cosine`): a call of the
    runtime's own function, with no frame made and no native looked
    up, into a fresh Float.
  - **`copyFrom:to:` of a String** (`CopyString`), for an instance of
    String itself: positions that are SmallIntegers and within the
    String, and at most 1024 bytes; a fresh String filled by the call
    that fills a concatenation.
  - **What it gives.** Calls of the helper in one run of CD: 378
    thousand to 151 thousand. Runs per second, three rounds
    interleaved, before and now: Json 653 and 751, CD 1.109 and 1.135;
    the other fourteen and the first suite unchanged.
  - **Checked.** The agreement gate with the compiler
    (`JIT_GATE=1 sh scripts/agree.sh`), `scripts/awfy.sh`, and under
    collector stress with the heap verified, compiled, the kernel
    tests and the sixteen Are We Fast Yet results. Controls, each made
    in the emitter and taken out again: a comparison with a
    SmallInteger answered the other way, `asInteger` one more, and
    `sin` as `cos` make the Are We Fast Yet results differ;
    `copyFrom:to:` from the String's start makes the kernel tests
    differ. (Comparing with the SmallInteger negated changed nothing:
    CD compares with zero.) The working tree held another session's
    changes while these ran (the host for Objective-C), so the step
    was also built alone, on the commit before it and the contract's
    last commit: the quick checks pass on that too.
- **A frame's literals across a minor collection** (fixed 2026-12-02).
  A frame keeps its method's literals and mixin, so that a send does
  not go through the method. A full collection took them from the
  method again (it flushes the lookup cache, which does); a minor one
  did not, and a method made since the last collection is young, as
  are its literals and its mixin: if a minor collection fell while a
  frame of such a method was live, they moved and the frame kept where
  they had been.
  - **How it showed.** `scripts/collector.sh`, on a kernel image of
    that morning: the interpreter with a collection every 5003
    allocations stopped in MirrorBuilderTests
    (`testNewNestedClassSeenInSubclass`) with `invalid bytecode in
    OldNested at index 12`, a send whose selector the literals did not
    hold. Not at 997, 101, 5000 or 5004, and not on the image of the
    night before: it takes a class compiled, no collection, a method
    of it called, and a minor collection during the call. The two
    commits before stopped the same way on that image.
  - **The fix.** After a minor collection, every frame takes its
    literals and mixin from its method (`Vm::collect`).
  - **The check.** With `EASTASIA_GC_VERIFY`, after every collection
    each frame's literals and mixin are asserted to be its method's.
    Without the fix, the check stops the run at 5003 at the collection
    itself (collection 505, a frame of `OldNested`), before anything
    goes wrong.
  - **Checked.** The interpreted kernel tests under stress, the heap and
    the frames verified, pass at 5003, 997 and 101; without the fix the
    frame check stops the 5003 run at collection 505. Then the full
    checks, on the tree with the four natives: fmt, clippy, 97 unit
    tests, the agreement gate, the collector script (all three intervals
    and replay under stress), the Are We Fast Yet check (16 right), and
    both compiled stress runs (kernel tests and the sixteen benchmarks)
    the same as interpreted.
- **A SmallInteger with a Float** (thirty-fifth step, 2026-12-02).
  SmallInteger's `+`, `-` and `*` are natives that, given a Float, send
  it `addFromInteger:`, `subtractFromInteger:` or `multiplyFromInteger:`,
  each a kernel method `^x asFloat op self`. Compiled code now does that
  in line where the kernel's are as they were made.
  - **The recognition** (`float_from_integer`, at compilation): Float
    answers the selector with an ordinary method whose bytecode is
    exactly the parameter, `asFloat` sent to it, the receiver, the common
    send, the answer; `asFloat` of a SmallInteger and the operation of a
    Float are the natives; and the VM has the selector as a symbol
    already, since the native's first send of it makes the symbol, which
    a checkpoint keeps. The code relies on SmallInteger's lineage and
    Float's, which it noted already, so a change to any of these methods
    discards it.
  - **The code** (`Action::SmallFloat`): the operand must be a Float;
    room for two Floats is found before either is made; the first is the
    SmallInteger as a Float, the second the answer. Two, because the
    method makes two, and the allocation clock counts them. The method's
    frame is not pushed, but its serial number is taken, as for an
    inlined method: frames carry their serial numbers into a checkpoint.
  - **How the serial number showed.** The first version took none, and
    passed everything but one line of the agreement gate: the compiled
    replay of the IDE session, whose second checkpoint differed in 42
    bytes, the serial numbers of the frames, each short by the number of
    subtractions done in line (in `h:s:v:`, `1 - aFloat`). Nothing else
    in the checks does a SmallInteger with a Float and then compares a
    checkpoint.
  - **Measured.** CD's helper calls 158K to 108K (the 45K sends of `*`
    gone). No time gained that the measurement shows: CD 1.142 before,
    1.137 now, within the spread; the rest and the first suite unchanged.
  - **Control.** With the product made a sum, the Are We Fast Yet check
    fails at CD.
  - **Checked.** The agreement gate with the compiler
    (`JIT_GATE=1 sh scripts/agree.sh`), `scripts/collector.sh`,
    `scripts/awfy.sh`, and under collector stress with the heap
    verified, compiled, the kernel tests and the sixteen Are We Fast
    Yet results. The gate's compiled replay of the IDE session is the
    check that caught the serial number; the others passed without it.
- **State of play (2026-12-02): compiler work held.** Other sessions
  are working in this tree (the FFI, native Hopscotch), so the compiler
  stops here until they are done; nothing of it is uncommitted.
  - **Where it stands.** Thirty-five steps, the last the SmallInteger
    with a Float. The compiler is on by default at threshold 1000. All
    the checks pass on the last step: lint, 97 unit tests, the agreement
    gate with the compiler, the collector script, the sixteen Are We
    Fast Yet results, and the kernel tests and those results compiled
    under collector stress.
  - **What the last steps bought.** The four natives in line: Json 653
    to 751, CD 1.109 to 1.135. The SmallInteger with a Float: a third of
    CD's helper calls, no time. It is kept on the chance that it pays
    once CD's other calls are gone, and is to be taken out if it does
    not.
  - **Skipped by decision.** Closure elision (measured; Gilad,
    2026-12-01). Not to be started without asking.
  - **Next, when the work resumes:** in Json, the send with no arguments
    at a site with more lineages than cases. In CD, what the helper is
    still called for: sends to ordinary methods at sites with two
    lineages, a Float's `<=` and a SmallInteger's `asFloat` at sites the
    compiler does not take.
  - **To whoever touches the compiler next.** Code in line that stands
    for a method's activation owes a checkpoint everything the
    activation would have left: the allocation clock, a frame's serial
    number, and any symbol a native's send would have made. Only the
    gate's compiled replay of the IDE session shows a serial number
    missing; run the full gate, which takes over an hour, before a
    commit.
- **Resumed (2026-12-10), in a tree of its own.** The native work goes
  on in the main tree and runs its `target/release/eastasia`, so the
  compiler is worked on only in the git worktree
  `dev/web/eastasia-compiler`, branch `compiler`, cut from `main` at
  `d818188`, with its own `target/`. Nothing of the compiler is edited,
  built or committed in the main tree. The branch is merged into `main`
  on Gilad's word, after the full checks pass on it; what the native
  work needs fixed goes to `main` first and is merged into the branch.
- **Thirty-sixth: a method that answers its receiver, at a megamorphic
  site.** Json's send with no arguments at a site with more lineages
  than cases.
  - **What the profile showed.** Of Json's 2.11M helper calls, 2.10M
    came from one site: megamorphic, the selector numbered, no
    arguments, and every method found there one that answers its
    receiver (`MethodKind::ReturnSelf`). The site's table knew three
    kinds of entry, an ordinary method, a getter and a setter; for any
    other the compiled code called the helper each time.
  - **The code.** A fourth kind, `MEGA_ITSELF`, which
    `Vm::jit_note_mega` enters for such a method. On a hit the compiled
    lookup answers the receiver in line, whatever the arguments. No
    frame and no serial number: the interpreter pushes none for these
    methods and takes none.
  - **Measured.** Json 756, 756, 754 before; 797, 796, 798 now. Its
    helper calls 3.41M to about 20K. The rest of the suite within a
    run's noise.
  - **Control.** With the entry answering a constant in place of the
    receiver, the Are We Fast Yet check still passes: the benchmarks
    discard that answer. The kernel tests compiled (thresholds 30 and
    5, waiting for the compiler) do not: all 620 lines differ from
    Eurasia's, and agree on the real build.
  - **Checked.** In the worktree: the nine native scripts, lint, 110
    unit tests, the agreement gate with the compiler and the IDE
    session, the collector script, the sixteen Are We Fast Yet results,
    and the kernel tests and those results compiled under collector
    stress.
  - **Next:** CD's helper calls, as listed above. In the suite's
    profile, also 1.1M calls at megamorphic sites with one argument
    whose method is the identity native, and 126K at megamorphic sites
    with no arguments and a selector not numbered.
- **Where the time is, and the frame pushed in line again: tried and
  not kept** (2026-12-10).
  - **CD's helper calls are not its time.** A run makes 217 thousand,
    at about 1.1 runs a second.
  - **Sampled** (macOS `sample` on the running VM, the main thread, a
    few seconds of each benchmark, one run). In the compiled code
    itself: 54% (Havlak) to 99% (Mandelbrot). In the runtime's push of
    a frame for a call in line (`jit_invoke`, its own time): List 40%,
    Towers 27%, Json 22%, Storage 18%, Permute 16%, Queens 14%, Bounce
    and Richards 13%, Havlak 12%, CD 11%, DeltaBlue 8%; none in
    Mandelbrot, NBody and Sieve. In full collections: Havlak 24% and 5%
    more evacuating, DeltaBlue 11% and 3%, CD 2%. The interpreter and
    the helper do not show.
  - **Tried.** The frame written by the compiled code, as before the
    thirty-first step (`call_at` with the number of locals known),
    against the runtime's push, three rounds interleaved. Better:
    Permute 5880 to 6610, Towers 1880 to 1990, Storage 4430 to 4610,
    Queens 3240 to 3300. Worse: RichardsTon80 1530 to 1335, List 3380
    to 3060, CD 1.16 to 1.09, Richards 107 to 102, Json 803 to 765,
    Havlak 1.80 to 1.72, DeltaBlueTon80 1540 to 1510. Bounce and
    DeltaBlue the same.
  - **Why.** The routine is about seventy instructions with nothing
    idle in it; its samples fall on the loads of the limits, the first
    store into the new frame, the count of room, and the return from
    the callee. Its time is the push, wherever the push is done.
  - **Not kept.** What makes a call cheaper is not where its frame is
    written but a smaller frame, or no call.
- **A full collection passes the dead in runs** (2026-12-11; the
  collector's, found by the profile above).
  - **What a full collection cost.** About 17 ms each, whatever
    survived: Storage's one, with 15 thousand objects live, 7.1 ms
    planning, 4.1 ms following references and 6.6 ms sliding; Havlak's
    fifty, with 120 thousand live, 6.4, 4.6 and 6.4 ms, against 1 ms of
    marking. Each of the three walks goes through every object, the
    dead ones too, header by header, and a full collection comes when
    the old objects have doubled: most of what it walks is dead.
  - **Not the schedule.** A larger nursery (2, 4, 8 million
    allocations) promotes as much in Havlak and leaves the time
    compacting where it was or higher; the memory held goes from 74 MB
    to 164, 279 and 544 MB. What is walked in all is what was promoted
    and died, however it is divided among collections.
  - **The code** (`Chunks::plan`). The plan, which walks every object
    once to give the live ones their places, makes of each run of two
    or more dead objects one piece of filler, written over the first
    one's header. The following of references and the slide then pass
    the run in a step. The filler's mark bit is the one that means not
    marked: the tables still ask of a dead class whether it was marked.
  - **Measured.** Havlak's compacting 905 ms to 411 ms in a run that
    does more (71 full collections for 50); a collection 17 ms to
    about 5.5 (the plan 4.3 ms, following 0.8, the slide 0.3). Three
    runs each, medians: Havlak 1.80 to 2.07, DeltaBlue 11.40 to 11.87,
    CD 1.16 to 1.19; the rest within a run's noise.
  - **Control.** With the filler given the bit that means marked, the
    kernel tests under collector stress with the heap verified stop at
    the first full collection: "class id 366 is not its class's".
  - **Checked.** In the worktree: the nine native scripts, lint, 110
    unit tests, the agreement gate with the compiler and the IDE
    session, the collector script, the sixteen Are We Fast Yet results,
    and the kernel tests and those results compiled under collector
    stress.
- **Minor collections: looked at, nothing found to change**
  (2026-12-11). Havlak spends about 420 ms of a 4 s run in them,
  DeltaBlue about 200 ms.
  - **Where the time is.** In copying what survives, and nowhere else:
    of a collection's 7 ms in Havlak, 2 ms keep what the old objects
    written since the last one refer to (19 thousand such objects, 89
    thousand survivors) and 5 ms what those refer to (80 thousand
    more); the roots, the cards and the end are under 0.2 ms together.
    About 43 ns a survivor, one in six of what was allocated.
  - **Not the nursery's size.** At 131, 262 and 524 thousand
    allocations between collections, against a million: Havlak, CD,
    DeltaBlue, Storage, Json, List and Richards each within 6% of
    themselves, no size better throughout. The memory held follows the
    size: Havlak 23, 33, 41 and 75 MB.
  - **Tried and not kept.** Asking for the memory of everything an
    object refers to before keeping any of it (a prefetch): 43.6 ns a
    survivor against 43.9.
  - **So.** These survivors do survive, and are copied once. What is
    left is the copy's own cost, which nothing cheap brings down.
- **Thin frames: built, measured and not kept** (2026-12-11).
  - **The idea.** Of the thirteen fields the runtime writes for a call
    in line, compiled code never reads the callee's literals, mixin,
    argument count, code or where it goes on, and reads its method in
    few places; method, literals and mixin are those of the code the
    frame's `site_code` names, in the table of targets. A thin frame
    leaves them unwritten, marked by its `code`, and the runtime fills
    it in where it takes the frames back from compiled code
    (`jit_sync_frames`).
  - **What it took.** The fill-in cannot stop at the first frame
    written in full: an inlined method's frame, written in full, lies
    above the thin frame of the code it is inlined in. It goes down to
    the first frame whose serial number is older than the last
    fill-in. It must come before a trap takes the code's entry out of
    the table (`jit_trap`), or frames of that code are filled in from
    nothing: Havlak, compiled at threshold 1, ran a frame with no
    method. Compiled code reads its literals and mixin from the table
    (`Op::Literal`, `Op::Mixin`), and its method there where the frame
    is thin: making an activation, pushing an inlined closure's frame,
    and the non-local return's walk down the frames. The argument
    count stays written: the code reads it after every call.
  - **It was correct:** the kernel tests compiled at thresholds 1, 5,
    30 and 1000 and under collector stress with the heap verified, the
    sixteen Are We Fast Yet results, lint and the unit tests. The full
    gate was not run.
  - **What it gave.** Three rounds interleaved against the build
    without it, medians: List 3302 and 3341, Json 794 and 801, Towers
    1865 and 1875, DeltaBlue 11.45 and 11.95, Bounce 6533 and 6385;
    the other eleven within 1%. Nothing a run's noise does not give.
  - **The estimate was wrong.** It came from making the stores and
    loads to be saved a second time, as volatile ones, which slowed
    List 16% and Towers 8%: a volatile load and seven volatile stores
    cost more than the plain ones they stood for, which the processor
    runs beside the rest. Three loads and three stores fewer in some
    seventy instructions are not seen.
  - **Not kept.** The change is in
    `target/jit/thin-frames-not-kept.patch` in the compiler's
    worktree. With the frame in line (above), this closes the push of
    a frame as a place to gain: what is left is not making the call.
- **Against the other virtual machines** (2026-12-11). Until now the
  sixteen Are We Fast Yet benchmarks were measured on Eastasia against
  its own earlier builds only. Measured the same day on ns-next
  (`6f4f49ea`) and, for thirteen of them, SOMns
  (`~/newspeak/dev/ns-next-bench/RESULTS_2026-11-24.md`, "Are We Fast
  Yet"): Eastasia's geometric mean was 0.65 of ns-next's and 0.16 of
  SOMns's; furthest behind ns-next on List (0.26), Towers (0.36), CD
  (0.40), Mandelbrot (0.41) and Queens (0.42), ahead on Sieve,
  DeltaBlueTon80 and Havlak. List and Mandelbrot were taken apart:
  the compiled code written out (`EASTASIA_JIT_DUMP`, a switch kept
  as `target/jit/jit-dump-switch.patch` and not in the tree),
  disassembled, and each instruction given its share of a time
  profile's samples.
- **Compiler step 37: a method with no sends of its own is inlined**
  (2026-12-11).
  - **What was wrong.** A method was offered for inlining only if it
    had feedback, and feedback is made when a send in the method is
    first recorded. A method with no sends (`isNil`, one that answers
    `true`, `false`, `nil` or a literal) never has any, so the
    cheapest methods to inline were the ones never inlined. List's
    loop sends `isNil` twice a turn: each pushed a frame and called
    88 bytes of code that answer `false`, some 37 thousand calls a
    run beside the 5,600 the benchmark is about. The 38% of List in
    `jit_invoke` was those.
  - **The change.** `jit_sites`, asked for a method to inline, answers
    no sites for one without feedback where it answered nothing. A
    method without feedback that does have sends has run none of
    them: they are compiled as sites not reached are, and go to the
    interpreter if they are.
  - **What it gives.** Three rounds interleaved, medians, runs a
    second: List 3356 to 9786, RichardsTon80 1509 to 2143, Towers
    1860 to 2417, Richards 107 to 129, Json 798 to 876, Queens 3222
    to 3515, DeltaBlueTon80 1476 to 1568, Bounce 6525 to 6922, CD
    1.15 to 1.21, DeltaBlue 12.24 to 12.68; Havlak, NBody, Permute,
    Sieve and Storage within 1%, Mandelbrot 1.56 and 1.50. The mean
    against ns-next goes from 0.64 to 0.74. In List 51 methods are
    inlined where 32 were.
  - **Checked.** The kernel tests compiled at thresholds 1, 5, 30 and
    1000 and under collector stress, and the full gate: the nine
    native scripts, lint, the unit tests, agreement with Eurasia (620
    tests, replay, the recorded IDE session), the collector, and both
    runs compiled under stress. The gate's benchmark script could not
    build psoup's packager (its source moved under the run, psoup
    being retired): its comparison was run by hand on the image
    already packaged, sixteen results right, interpreted and
    compiled.
  - **Mandelbrot is another matter.** One compiled function, no
    calls. About three quarters of it is Float arithmetic: each
    operation checks both operands, checks that there is room, writes
    a header and stores a fresh Float, some 35 instructions and an
    allocation (1,400 minor collections a run, which cost 4 ms). The
    other quarter is the inner loop's condition, `notDone and:
    [iteration < 50]`: at every turn all sixteen slots are stored, a
    frame is pushed and a closure allocated for a block whose body is
    inlined, and the slots are read back. ns-next keeps Floats
    unboxed since 2026-12-10, to which it credits 75% on Mandelbrot,
    51% on NBody and 23% on CD. Neither is done here.
- **Compiler step 38: a closure is made from the values in hand**
  (2026-12-12).
  - **What was wrong.** The instruction that makes a closure happened
    on the frame: every slot was stored, the helper made the closure,
    and the next block read every slot back. With Floats kept as
    numbers (step 39) that also made a Float of every number at each
    such instruction, which undid the step.
  - **The change.** In the method compiled itself (not in a method
    inlined), the instruction is a node of the graph, `Op::Made`,
    whose operands are the values the closure copies. Its code
    allocates the closure in line from those values and goes on along
    an edge; if there is no room it writes the frame and lets the
    helper do it. The copied values are taken as objects.
  - **What it gives alone.** Mandelbrot 5%, Queens 6%, Richards 3%.
  - **Eliding the closure was measured and not built.** Writing the
    closure's words two more times each turn cost Mandelbrot 2.2%, so
    not writing them at all is worth 1 to 2%.
- **Compiler step 39: Floats kept as numbers** (2026-12-12).
  - **What is kept.** `Graph::kinds` marks each send that can only
    answer a Float: every case its feedback has is Float arithmetic,
    `asFloat`, `sqrt` or a Float answering itself, and none is
    megamorphic. An arithmetic send with such feedback and a receiver
    not known to be a Float is taken to answer one too, unless the
    method has been caught at it (below). A slot is a number at a
    block if it is one along every edge into it, the greatest such
    assignment. A number that something takes as an object (a
    receiver or argument of a send that is not Float arithmetic or a
    comparison, a stored or copied or returned value, a branch's
    condition) is made a Float where it is computed, as before, and
    kept as a number beside it.
  - **Its shape in the code.** A number is two values: the 64 bits in
    a floating-point register, and its shadow, the Float it came from
    or 0. A block takes two parameters for such a slot. Arithmetic on
    numbers is the machine's instruction and nothing else. A Float is
    made of a number only where the frame is written (before a call,
    or leaving the code) and where an edge goes to a block that takes
    the slot as an object; the shadow is used if there is one, so a
    Float read from a field and written back is the same object. One
    number in two slots gets one Float.
  - **Entering from the frame.** A block's entry from the frame
    checks each slot it takes as a number: tagged, and a Float. If
    one is not, the interpreter runs the instruction. Inlined
    methods' entries check too: the runtime jumps to them after
    taking frames off, with whatever a send answered. (Leaving this
    out was the one crash found: a SmallInteger read as a Float.)
  - **The guess, and being wrong.** A send compiled for Floats alone
    that meets two SmallIntegers calls `jit_not_float`: the code is
    discarded, the method is marked plain, and compiled again without
    the guess. One trip.
  - **The clock.** The contract counts allocations, and a Float not
    made is still counted: the same program must reach the same count
    on both VMs, compiled or not. Each number computed counts one,
    in a register (`owed`), after checking that the allowance has
    that many. `tally` moves the register's count to the VM's clock
    (allowance down, `elided` up) before anything can look at it: an
    allocation in line, every call out of the code, every return. The
    runtime takes `elided` off the objects it counts in the nursery.
    A Float made late, of a number already counted, is not counted
    again (`allocate_uncounted`; in line, `elided` goes down by one).
    Counting on the clock at every operation instead, as first built,
    was two loads and two stores an operation in a chain through
    memory: it left NBody 4% slower than before the step, and cost
    Mandelbrot 12% (2.09 where it is now 2.35).
  - **What it gives.** Three rounds interleaved against step 37, runs
    a second: Mandelbrot 1.44 to 2.35 (63%), CD 1.22 to 1.43 (18%),
    NBody 3.32 to 3.62 (9%), Queens 5%, DeltaBlue 3%; the others
    within 1%. The mean against ns-next goes from 0.74 to 0.77.
  - **Tried and dropped.** Making all a flush's Floats in one runtime
    call (Mandelbrot lost its whole gain; why was not found), and
    keeping the VM's registers in a reserved machine register (NBody
    alone 14% better, in the suite no better, Towers 15% worse).
    Cranelift keeps that pointer on the stack in these large
    functions and reloads it at most uses: 6% of Mandelbrot's samples
    are the reload. Open.
  - **Checked.** The kernel tests compiled at thresholds 1, 5, 30 and
    1000 and under collector stress with the heap verified; sixteen
    benchmark results right, interpreted and compiled; the clock at
    the end of all sixteen the same interpreted and compiled at
    thresholds 1 and 30 (373,512,931; the collector's report now
    prints it). Under heap verification the runtime checks that
    compiled code never allocated past a safepoint; a build with
    `tally` left out before allocations in line fails that check, and
    fails nothing else, so it is the check that guards the clock. A
    build that makes Floats off by one fails CD's result and not the
    kernel tests.
    The full gate passes: the native scripts, lint, the unit tests,
    agreement with Eurasia (620 tests, replay, the recorded IDE
    session), the collector, and both runs compiled under stress,
    the benchmarks' with the safepoint check on. (The deploy script
    was run by hand: the branch's copy predates its fix.)
- **Compiler step 40: the clock is looked at once for a run of
  numbers** (2026-12-12).
  - **What was left.** After step 39 each send that answers a number
    still loaded the allowance, compared and branched, and tested
    that the Float header is known. A build that counted nothing (not
    a correct one) put the bound at Mandelbrot 2.83 where step 39 gave
    2.35.
  - **Runs.** `Graph::runs` finds blocks that follow one another,
    each ending with a send that answers a number, each with no way
    in but from its predecessor and from the frame, and nothing
    before its send that allocates or calls. The first send of a run
    checks that the allowance covers what it counts and two for each
    send after it (two, because an operation on a SmallInteger and a
    Float counts the SmallInteger's Float too); a run is at most
    sixteen sends. The others only add to the register. A send that
    answers the Float it was given counts nothing, but makes the
    check if it is a run's first.
  - **From the frame.** A block inside a run can be entered from the
    frame, the first send's check not made. Its entry checks the
    allowance for the rest of the run, and if that fails the
    interpreter runs the instruction, as when a slot is not a Float.
  - **Why nothing between can take the allowance.** Making a Float of
    a number already counted leaves the allowance alone, in line or
    in the runtime (which reopens the window at the same count).
    Everything else between two sends of a run is a guard.
  - **The Float header's test is gone** where a number is kept: no
    Float is made there, and where one is made later the runtime
    makes it if the header is not known.
  - **What it gives.** Three rounds interleaved against step 37:
    Mandelbrot 1.44 to 2.89 (twice), NBody 3.32 to 3.99 (20%), CD
    1.21 to 1.45 (19%), Queens 6%; the others within 2.3%, Storage
    1.3% down. Against ns-next: Mandelbrot 0.75, NBody 0.94, the mean
    0.74 to 0.80.
  - **Checked.** As step 39, and the clock at the end of the sixteen
    benchmarks is the same again. A build whose first send checks for
    itself alone fails the safepoint check.
- **Compiler step 41: a closure that is only called in line is not
  made** (2026-12-12).
  - **Why.** The Newspeak compiler open-codes `ifTrue:` and the loops,
    not `and:` and `or:`: each `a and: [b]` makes a closure, and the
    first in a frame makes the frame's activation. Step 38 made them
    in line, but they were still made. CD has 54 such sends and
    Queens' test of a square is two nested ones. With every one in
    the benchmarks rewritten as a conditional (a probe; the sources
    are as they were) Queens went from 3756 to 12093, CD from 1.47 to
    2.57, and the mean against ns-next from 0.80 to 0.97: the bound.
  - **Which closures.** `Graph::lazies` picks a closure if it holds at
    most four values; wherever it goes the slot is known to hold it,
    and the slots of a block that hold it hold the same one; it is an
    operand only of sends whose every case is inlined, and the
    receiver only of a send that calls it with its body inlined; it
    is in no slot where a send calls a method or the helper runs an
    instruction; it is not answered, stored, held by another closure
    or passed out of the method that made it.
  - **What it is instead.** The values it holds, passed from block to
    block. Its body, inlined, reads them directly.
  - **The clock.** Where the interpreter makes the closure, the code
    counts it in the register of step 39, and the frame's activation
    with it if the frame has none, made or counted (a flag for each
    method in the graph). If the clock does not allow two, the closure
    is made as before.
  - **Where the code leaves.** Writing the frame for a trap or the
    helper makes the closure first: the runtime's `MakeClosure` gives
    the frame its activation if it has none and makes the closure
    from the values, neither counted, nothing collected. For a
    closure of an inlined method, that method's frame is written
    first. An activation counted and not made is made before anything
    may look at the frame: before every call from the method compiled
    (not at its return), where an inlined method's frame is written,
    and by the trap, which is told which frames.
  - **Coming back.** A block that takes such a closure is entered from
    the frame with the closure that was made on the way out, its
    values read from it; it is made at most once. Except a closure
    kept around a loop (a `do:` block): its blocks are not entered
    from the frame, and the interpreter goes on. Letting them be
    entered cost NBody 6% (its values became merges through the
    loop); refusing everywhere cost CD and DeltaBlueTon80, where
    sends inside an `and:` leave more often.
  - **Inlining.** A method inlined makes its closures the same way
    (before, on its frame); if one of them does not qualify, the
    graph is built again the old way. A method of at most eight bytes
    (`and:`, `or:`) may be inlined inside itself, and neither it nor
    the body it calls counts toward the depth of four or the count of
    thirty-two; twelve deep and 160 scopes at most. Room for the
    frames is checked once, where the method compiled's send goes to
    an inlined method, for the deepest inside it.
  - **What it gives.** Three rounds interleaved against step 40:
    Queens 3687 to 6604 (79%), Richards 33%, NBody 18%, CD 12%,
    RichardsTon80 10%, DeltaBlue 8%, Mandelbrot 7%, Towers 6%, List
    4%, Havlak 3%; Bounce 2.5% slower, the rest within 1.6%. Against
    ns-next the mean goes from 0.80 to 0.87, NBody to 1.11. (Measured
    again after the clock fix below; the same within noise as before
    it.)
  - **Short of the bound.** Queens is at 0.87 of ns-next where the
    rewritten source reached 1.58, CD at 0.55 where it reached 0.85.
    Each `and:` still enters two inlined methods (a check that the
    method's code is there, a serial number each) and counts on the
    clock; and `isInVoxel:motion:` compiles to 300 KB and leaves
    often. Open.
  - **Checked.** The kernel tests compiled at 1, 5, 30 and 1000 and
    under collector stress; sixteen benchmark results right; the clock
    at the end of all sixteen the same interpreted and compiled
    (373,512,931). A build that counts a closure again when it is
    made late ends with a different clock (226,213 more at threshold
    1), so closures are made late that often and the clock check
    sees it. Two unit tests entered the code at a send with the
    closure on the stack; they now run from the method's start, and
    one checks that the closure is never made, the other that it is
    made where the code leaves.
  - **A bug the full checks found.** The compiled replay of the
    stress log diverged at its fifth checkpoint, the clock two short.
    When the nursery has no room for compiled code to allocate in,
    `nursery_take` returned at once and dropped what the code had
    counted. A closure that is not made needs no room, so it is
    counted in exactly that state. Floats kept as numbers (step 39)
    are counted the same way, so the hole was there since then,
    unseen. Now what was counted goes onto the clock whether or not
    room was given. The benchmarks' clock check never met a window
    with no room; the stress replay does.
- **Compiler step 42: what is left of `and:` and `or:`** (2026-12-16).
  - **Why.** Step 41 left Queens at 0.87 of ns-next where the source
    with conditionals reached 1.58. Probe builds with one cost removed
    at a time: the flag that a frame's activation was counted and not
    made, 10 to 15% of Queens, CD and Richards.
  - **The activation, from the code alone.** The flag was a register for
    each inlined method, through every merge. What it says mostly
    follows from where the code is: a frame's first closure gives it its
    activation, which it keeps. So the bytecode is asked once, when the
    method is compiled, whether a frame at an instruction has made no
    closure, has made one, or may have (`Graph::turns`: a closure
    before it, in the same body, that no jump passes over). Where it is
    never open, nothing is kept: the first closure counts two, a later
    one counts one, and where the code leaves after the first, the
    frame is given its activation if it has none. With a loop it can be
    open, and the flag stays.
  - **The activation, made.** The runtime puts it where compiled code
    allocates, without closing and opening the nursery's window.
  - **True and false** are one object each: a send whose every case is
    for them compares the receiver with the two, not its header's
    lineage.
  - **A branch on a known boolean.** `a and: [b]` answers false where
    `a` is false, and that is then tested. The jump goes straight to
    where the branch goes, past the returns of the methods inlined
    between (`Graph::thread`).
  - **What it gives.** Three rounds interleaved against step 41: Queens
    6669 to 8139 (22%), RichardsTon80 14%, Richards 13%, Havlak 7%, CD
    5%, Towers 4%, DeltaBlueTon80 3%, List 3%, DeltaBlue 1.5%; the rest
    within 1%. Against ns-next the mean goes from 0.88 to 0.92, Queens
    to 1.07, Richards to 0.95.
  - **Open.** Queens reaches 1.58 with conditionals, CD 0.85 (now 0.58).
    Bounds for what is left of each send: the serial numbers 3 to 5%,
    counting on the clock 3 to 5%, the look at a frame on return 1 to
    2%. CD's `isInVoxel:motion:` is twice the code it is with
    conditionals and takes over twice the time, spread evenly, a fifth
    of it loads from the stack: what a closure not made holds is passed
    from block to block beside the locals it was copied from.
    That is not the cause (measured 2026-12-16, probes, CD, medians of
    five or six; with conditionals +43%). 70% of the values held are
    equal to another parameter of their block on every way in; passing
    one of each gives 2%. Of the method's 611 blocks (211 with
    conditionals) 280 are bodies compiled on their own, for closures
    that are never made, and what is inlined in them; leaving them out
    gives 1%, within the noise. Those two, the serial numbers, the clock
    and the look on return, all taken out together: 9%. The Floats that
    closures hold are allocated, 7 a call, and checked and loaded at
    each use; the version with conditionals made to do the same loses
    1%. The rest is not explained.
  - **A fault, found after the merge and fixed.** `thread` took away edges
    that `known` needs: the interpreter can stop at any instruction when
    its countdown polls, and go on in compiled code at the branch, having
    come the way that was taken away. A local that held a closure not
    made on one way and something else on the other was then taken to
    hold the closure, and what it holds loaded from whatever was there.
    No check ran into it; a graph built by hand shows it. `thread` now
    keeps each such way between blocks of the method compiled
    (`Graph::passed`), and `flows` has them. An inlined method's need not
    be kept: the interpreter comes back from it after the send, which
    `flows` had. A unit test fails without this. No benchmark is slower.
  - **Checked.** The benchmarks' answers and their clock (373,512,929)
    the same interpreted and compiled. No suite leaves an inlined method
    for the interpreter after its first closure: a build that forgets
    the activation there passes them all, and a small program written to
    do it. A unit test checks what the code tells the runtime there, and
    fails on that build. Two others check `turns` and `thread`.
    The full checks pass. `ffi.sh` and `scene.sh` need an awake, unlocked
    screen: with it locked, AppKit delivers no mouse events and tracks no
    menu, and five of their checks fail, on main's binary too.
- **Not done:** freeing the code a recompilation replaces before the
  next discard (a full region of code is in fact never unmapped, which
  recompilation makes more of); enclosing objects more than one level
  out at megamorphic sites; per-loop counters; on-stack replacement as such (entries at every
  instruction do its work); compiled code inside a
  callback that the host makes during a turn.

### 7.2 The back end

**Decided: Cranelift, if feasible. Checked 2026-11-23 against
cranelift-codegen 0.138: feasible, in one particular style.** We drive
`cranelift-codegen` directly and own the code memory; `cranelift-jit` does
not handle hardened macOS processes.

What it gives:

- **Stack maps for a moving collector** ("user stack maps"): marked values
  are spilled before each call and reloaded after it. Wasmtime's copying
  collector runs on this in production.
- Tail calls, on ARM64 and x86-64.
- Frame pointers always kept, each function's stack-slot layout exported,
  and a register reserved for the VM.
- Calls with an exceptional successor (`try_call`), and opaque tags on
  call sites that survive optimization.

What it does not give, and what that fixes in our design:

- **No record of where a value lives at a guard.** There is nothing like
  LLVM's deoptimization operands. So a failed guard branches to a cold
  block that calls the runtime with the interpreter state as arguments
  (7.4). The register allocator keeps those values alive only on the cold
  path.
- **Only calls are safepoints and deoptimization points.** No guards by
  trap.
- **Inline caches in data**, which is what 7.3 already says.
- Code quality is below LLVM's at full optimization, and Cranelift does no
  inlining for us. Ours is done on our own graph, so this matters less.
- The interface changes monthly, and nobody has shipped a deoptimizing
  compiler for a dynamic language on it. This is the main risk.

Fallback if the cold-path scheme costs too much: our own back end on
`regalloc2`, where live values can be made operands of the deoptimizing
instruction. The front and middle of the compiler, where Strongtalk's
knowledge is, do not depend on the choice.

Not yet checked: running Cranelift's code on a stack the VM owns (5.5).

### 7.3 Inline caches in compiled code

A send the compiler did not inline has a cache in data beside the code: a
lineage and a target. Polymorphic sites test a few entries in line.
Nothing in the code is patched after it is emitted.

### 7.4 Deoptimization

- **Scope descriptors** record, for each point where compiled code can
  stop, the interpreter frames it stands for: which methods, at which
  bytecode, with each value in a register, a stack slot, a constant, or an
  object not yet allocated.
- **An uncommon trap** calls the runtime, which replaces the compiled frame
  with those interpreter frames, allocating what was elided. With
  Cranelift (7.2) the trap is a cold block that passes the state as
  arguments, so the descriptor says which argument is which, not which
  register.
- **Invalidation** of frames up the stack (a program change, a broken
  dependency) rewrites their return addresses to a deoptimizing stub. The
  stack is the VM's own, so this patches data, not code. To check: return
  address protection (pointer authentication, shadow stacks) where the
  platform enforces it. With Cranelift, the state of a frame that is not on
  top must be readable too: either every send is a `try_call` whose handler
  block passes the state on, or the state at a send is kept in stack slots
  whose layout Cranelift exports. To measure which costs less.
- **Activation mirrors read through the descriptors** without deoptimizing.
  An exception's search for a handler is such a read. Only a write
  (`tempOf:at:put:`, `senderOf:put:`) deoptimizes the frame.
- **Checkpoints and population queries** see optimized frames through the
  same descriptors.

### 7.5 When to compile

- A method or loop counter crossing its threshold asks for compilation. The
  compiler looks up the callers for the outermost method that would inline
  the hot one.
- Compilation runs on a compiler thread. The actor continues interpreted,
  and enters the new code at its next call, or in a running loop by
  on-stack replacement.
- An uncommon trap that fires repeatedly causes recompilation with the new
  feedback.

### 7.6 Program changes

`commit:` is frequent in the IDE: every method edit is one. Flushing all
compiled code at each, as Eurasia does, would keep an optimizing VM
permanently cold.

- **Proposed: dependencies from the start.** Compiled code records what its
  inlining relied on: that lineage L answers selector S with method M. A
  commit invalidates only the code whose dependencies it breaks.
- **To settle:** the semantics describes `reclassify:as:` and
  `slotOf:at:put:` as one-command commits. Since slots are not folded, a
  slot store invalidates nothing. A reclassification changes an object's
  header under code that may already have tested it, so it must invalidate
  the frames that hold that object's guard, in the simplest form every
  optimized frame of the actor.
- **As built, 2026-12-04: `reclassify:as:` (native 183).** Ported from
  Eurasia's main (946f2b9), with its two failures (`wrongKind: 1`, the
  object is not an ordinary one; `wrongKind: 2`, the class is not an
  ordinary class, or a running activation's class would leave the
  object's chain). A moved object is forwarded everywhere, by the pass
  `commit:` uses. It counts as a program change and discards all
  compiled code: the simplest form, to narrow if reclassifying becomes
  frequent. `scripts/reclassify.sh` runs Eurasia's
  `EurasiaReclassifyProbe.ns` interpreted, compiled, with a collection
  every 101 allocations and the heap verified, and records and replays
  it on each VM and the other (Eurasia's main; the contract tree's VM
  does not implement 183). Controls: without the activation check the
  probe answers wrongly; without forwarding the VM aborts. Not checked:
  a reclassification of an object that compiled code is running on.
- **As built, 2026-12-09: `vm allClasses` (native 184).** As in the
  contract (8d861e8): the classes, not metaclasses, that the roots
  strongly reach, of every actor, in the order they were made, with no
  collection; `mixinApplicationsOf:` and `subclassesOf:` answer from
  the same walk (`reachable_classes`). The atomic installer asks once
  per install, so every program change uses it.
  `scripts/classchange.sh` runs Eurasia's `EurasiaClassChangeProbe.ns`
  as `reclassify.sh` runs its probe. Control: with half the classes
  withheld the probe fails.

## 8. Actors and processors

- An actor's heap, stack and feedback are its own, so **actors can run on
  different threads at once** with no shared mutable state but the program
  space, which is frozen between commits.
- A commit, a population query and a checkpoint bring the cohort to a
  safepoint.
- **Replay with parallel actors: log the deliveries** (Gilad's leaning,
  2026-11-23; I see no strong argument against). Eurasia runs one actor at
  a time in a fixed order, so message arrival order is determined. On
  several threads it is not, so the order of deliveries to each actor is an
  input, recorded as (receiving actor, sending actor, the sender's message
  count). The cost is a few bytes per message, only while recording, and a
  replay can still run actors in parallel: each waits for the delivery the
  log names next. Croquet model code runs in one actor, so it is
  unaffected.
- **What logging deliveries does not cover:** the operations that stop the
  cohort. A commit or a cohort-wide population query takes effect while
  other actors are in the middle of turns, and a replay must stop each at
  the same point. The logical clock of 3.4 can name the point, but stopping
  compiled code at an exact count is costly. Proposed: while recording,
  such an operation waits until every other actor is between turns, and
  the log records which turn. Not recording, it stops them at any
  safepoint.
- The first hash of a shared object is the other such input (3.1).

## 9. Snapshots and warm-up

- Eastasia reads and writes the shared format. Compiled code is never
  saved: a snapshot stays independent of the VM.
- **The inlining database.** An optional section holds feedback: for each
  hot method, the lineages its sites saw (as mixin chains, which are
  portable) and the inlining decisions taken. A restored image compiles its
  hot methods at once, on the compiler thread, instead of rediscovering
  them. Eurasia skips the section.

## 10. Interactive applications: the FFI and the GUI

### 10.1 What interactive use asks of the VM

- **Short pauses before throughput.** A frame is 8 to 16 ms. The nursery
  must scavenge in well under a millisecond, and old-space marking should
  become concurrent (3.2 allows it).
- **Fast start and fast warm-up**: loading a snapshot quickly, and the
  inlining database of section 9.
- **The UI actor runs on the main thread, driven by the Cocoa run loop**,
  as Eurasia's turns are driven by the browser's events.
- **Distribution.** Generating code on macOS needs the allow-jit
  entitlement. iOS forbids it, so if iOS is ever a target the interpreter
  must be good enough alone.
- **As built, 2026-12-09: callbacks run as turns do.** A native
  application's turn sits in the host's event loop (`NSApplication
  run`), so every event and every draw is a callback with that turn's
  frames under it. Such a callback ran by `step`, one instruction at a
  time with a collection check each, and was never compiled; only a
  callback with no frame under it used the fast loop, and none entered
  compiled code. Now every callback runs as the event loop runs a turn:
  the fast loop, which goes back to its caller when no frame is left
  above the callback's base (`Vm::frame_floor`), and compiled code,
  which never runs a frame under the one it was entered for. No
  checkpoint is taken inside a callback, as before, and only a callback
  with nothing under it polls the host for an interrupt. Under a step
  limit, or with `EASTASIA_STEP_CALLBACKS` (the old way, for
  measurement), a callback steps. `scripts/callbacks.sh` runs
  `EastasiaCallbackSpeedProbeApp.ns`, which works in a callback under
  main's frame and in a callback inside that one: the answers are the
  same stepped, interpreted, compiled and under collector stress, and
  the run takes 720 ms stepped and 64 ms compiled (process start
  included); the script fails unless stepped is three times slower.
  In the native IDE, typing 196 keys into a text field took 312 to
  517 ms (1.6 to 2.6 ms a key, the same however long the text) where
  the same binary with `EASTASIA_STEP_CALLBACKS` took 2722 to 3691 ms
  (14 to 19 ms a key, growing with the text); peak memory was 344 MB
  against 299 MB. Clicks driven from a timer were never stepped and are
  unchanged. The full checks pass with the change: the native scripts,
  agreement with the compiler gate and the IDE session, the collector,
  the benchmarks, and the kernel tests and benchmarks compiled under
  collector stress.
- **As built, 2026-12-09: what a host call was given stays alive.** A
  host call's receiver and arguments were held only by the Rust code
  making the call. A callback during the call could collect: the
  values went stale (objects move), and an Alien among them that
  nothing else held died, so its reference was reported released and
  the host freed an object it was still using (AppKit's
  `interpretKeyEvents:` with a fresh `NSArray` crashed the native IDE).
  They are now roots until the call returns (`Vm::in_flight`), last in
  the root order. `scripts/inflight.sh` runs
  `EastasiaInFlightProbeApp.ns`: an array only the call holds, as
  receiver and as argument, with two full collections in the callback;
  without the roots both checks fail. Eurasia's interpreter has the
  same shape at this point and may need the same.

### 10.2 The foreign function interface

Proposed, macOS first:

- **Objective-C first.** A Newspeak keyword selector is an Objective-C
  selector, and the Objective-C runtime answers each method's type
  signature. An Objective-C alien forwards a message it does not
  understand, as the JavaScript alien does, and needs no declarations.
- **C** functions need declared signatures, structures passed by value, and
  callbacks. A callback is a generated thunk, which is code written at run
  time and so subject to the same rules as compiled code.
- **Lifetimes.** An alien retains its object and releases it when
  finalized. Aliens die on restore, as in the contract.
- **Replay.** A foreign call is a host operation and is logged with its
  result. Memory read through a foreign pointer is logged too.
- **Speed.** A general call path first. Later the optimizer inlines the
  marshalling at hot call sites.

### 10.3 The GUI

**Decided:** Eastasia's GUI draws on a canvas, as Glamorous Toolkit does,
with the platform's own toolkit used only for the shell.

- **The model is a retained scene tree** in the manner of SVG: paths, text,
  images, groups, transforms and clips. Hopscotch gets a binding to that
  tree, beside its bindings to HTML5 and to Brazil.
- **Layout, hit testing, text editing and scrolling are Newspeak code** over
  the tree. This is the workload a fast VM is for.
- **The shell is AppKit, through the Objective-C bridge**: windows, menus,
  dialogs, the clipboard, and keyboard and input-method events.
- **The first renderer on macOS is CoreGraphics with CoreText**, through
  the FFI: no new dependency, and it exercises the FFI. A portable renderer
  on the graphics processor can replace it later behind the same tree; the
  candidates are to be assessed then.
- **To build ourselves:** text editing with input methods, accessibility,
  and scrolling. These are the costly parts of this route.

### 10.4 Documents and code editing

**Decided** (Gilad, 2026-11-23):

- **Emmanuel replaces the HTML in Ampleforth**, very soon.
- **Emmanuel then replaces CodeMirror** as the code editor.

So the IDE's ties to HTML (Ampleforth's editable HTML, CodeMirror, the
browser's editing events under the Emmanuel live editor) reduce to one: how
Emmanuel's presenters and its edit layer reach the screen and the keyboard.
Emmanuel's edit layer is specified apart from the DOM, and its blocks
render through presenters, so its native form is those presenters over the
scene tree, with carets, selection and key events supplied by the canvas
binding in place of the browser.

### 10.5 Order of work

1. On Eurasia, in the browser, now: Emmanuel in Ampleforth, then Emmanuel
   as the code editor. Both are planned regardless of Eastasia.
2. On Eurasia, in the browser: the scene tree, backed by SVG or a canvas
   element, and Hopscotch's binding to it. The IDE can be tried on it long
   before Eastasia runs.
3. On Eastasia: the Objective-C bridge, the AppKit shell, and the
   CoreGraphics renderer behind the same tree.

## 11. Testing

- **Eurasia is the oracle.** The same image and the same replay log, run on
  both, must give the same outputs and byte-identical checkpoints. This is
  the strongest test an optimizer can have, and it is the practical reason
  for section 3.
- Eurasia's gates carry over: every method compiled at its first
  activation; collection at every allocation; and, new here, deoptimization
  at every point that allows it.
- The kernel tests, the typechecker tests and the benchmark suite, as now.

## 12. Shared code

Eastasia and Eurasia should share crates, not fork them: the snapshot
reader and writer, the bytecode decoder, large integers, the float library,
the pure parts of the natives, the natives catalog and the replay log
format. Agreement on these is then by construction.

## 13. Stages

1. **The contract revision** (section 3) in the semantics, in Eurasia and
   in the snapshot format; the shared crates extracted.
   - Done on Eurasia's branch `contract-v9` (worktree
     `dev/web/eurasia-contract`, uncommitted): hash on first request,
     classes numbered at creation, canonical order for images and for
     `allInstancesOf:`, optional sections, format version 9 reading 8. The
     unit, kernel, reflection, web and replay tests pass.
   - Left: `kernel-semantics.tex`; weak clearing as logged input (3.2, not
     needed until the two VMs replay each other's logs); the packager
     writing version 9; the IDE image measured for load time and locality;
     the shared crates.
2. **A running VM**: object model, loader, interpreter with feedback,
   natives, one actor. It passes the kernel tests and agrees with Eurasia.
   - **Running, 2026-11-24**, in its own workspace, `dev/web/eastasia`
     (Eurasia's main branch is not to change yet; the workspace depends on
     the `contract-v9` worktree for the crates it shares).
   - Its own: tagged-address values, two-word headers with class id and
     lineage, a space per actor, the class table and the lineages.
   - Forked from Eurasia (decided 2026-11-24: fork, do not put Eurasia's
     heap behind a trait): the natives, the interpreter, replay, the image
     builder, the host and the command-line program. Eastasia's heap offers
     the interface Eurasia's has, so `natives.rs`, `replay.rs` and
     `builder.rs` are byte-for-byte copies; the interpreter is a copy with
     the wasm compiler's hooks cut out. The snapshot reader and writer,
     the bytecode decoder, large integers, roles and the host interface
     are used from Eurasia's crates, not copied.
   - `scripts/agree.sh` checks agreement with Eurasia: genesis writes the
     same base image byte for byte; the 620 kernel tests have the same
     outcomes and messages; a log recorded on either VM, with checkpoints,
     replays on the other from its start and from a checkpoint.
   - The kernel tests take 13 s on Eastasia and 21 s on Eurasia's
     interpreter (one run each, release builds).
   - **Feedback and lineage caches: done 2026-11-24** (section 6, "As
     built"). `scripts/agree.sh` and `scripts/collector.sh` pass with them;
     the heap check now covers feedback.
   - **Not yet:** frames are Eurasia's, not on a stack the VM owns; one
     thread; feedback is per cohort, not per actor. Snapshots and checkpoints are written
     by converting the heap to Eurasia's and using its collector and
     writer.
3. **Memory**: the generational collector, the barrier, checkpoints and
   replay.
   - **The collector is built, 2026-11-24** (section 5.4, "As built"):
     nursery, promotion, card marking, large objects, sliding compaction.
   - The kernel tests took 13.5 s and peaked at 105 MB resident (Eurasia:
     21 s and 99 MB; the stand-in collector it replaces: 13.3 s and 215 MB).
     Of the 13.5 s, 8.2 s were the 11,324 full collections that the tests'
     reflective queries force: 4.0 s marking, 4.2 s compacting. With
     feedback (section 6) they take 14.7 s: each of those collections now
     also walks the send sites, which adds a second in all.
   - `scripts/collector.sh`: the kernel tests with a collection every
     5003, 997 and 101 allocations (up to 23,000 minor and 19,000 full
     collections) have the same outcomes, with the heap checked before and
     after every collection (`EASTASIA_GC_VERIFY`); a recording made under
     stress replays under the same stress from its start and from three
     checkpoints.
   - `scripts/agree.sh` still passes: genesis byte for byte, the kernel
     tests, replay in both directions.
   - **Left in this stage:** checkpoints and snapshots written from
     Eastasia's own heap (they are still converted to Eurasia's); weak
     clearing as logged input (3.2), without which the two VMs agree only
     on programs that do not observe weak references between explicit
     collections. (The weak clearing log is since built, 3.2.)
   - **The IDE image runs** (2026-11-24), by replay: a session recorded in
     a browser on Eurasia's wasm build (the IDE started, classes browsed,
     two test suites run in it; 1,344 top-level events, four checkpoints)
     replays on Eastasia from the start and from each checkpoint, reaching
     Eurasia's digests, also with the heap verified and with extra
     collections. `scripts/agree.sh` replays `target/ide/session.eurl`
     when it is there. Eastasia has no host with a browser, so it has not
     run the IDE live.
4. **The compiler, first cut**: the back-end decision, the graph, guards and
   uncommon traps, inline caches, sends not inlined. MethodFibonacci and
   Richards.
   - **Begun 2026-11-24** (7.0, "As built"): Cranelift drives real machine
     code on Apple silicon; compiled code agrees with the interpreter and
     with Eurasia on every check; accessor sends, method sends and
     returns, sites with several lineages, some natives, closure
     calls and allocation are in line. MethodFibonacci is 9.4 times the
     interpreter, ClosureFibonacci 8.9, Richards 3.5. No graph of our own yet.
5. **Inlining**: methods and blocks, lineage customization, outer sends,
   on-stack replacement, invalidation by dependency.
6. **Then**: allocation removal, float unboxing, the inlining database,
   actors on several threads.

The FFI can start after stage 2, and the GUI work of 10.5 runs alongside
all of these, its first two steps on Eurasia.

## 14. Open questions

- **Settle:** the root order of the canonical walk (3.3), and the list of
  events that tick the logical clock (3.4), in the semantics.
- **Settle:** cohort-wide operations and the first hash of a shared object
  under recording with parallel actors (section 8).
- **Check:** Cranelift's code on a VM-owned stack, and the cost of passing
  interpreter state on cold paths (7.2). The first cut (7.0) sidesteps
  both: Newspeak frames are the interpreter's, in VM memory, and the
  machine's stack holds only the nesting of compiled calls.
- **Confirmed** (Gilad, 2026-11-24): compiled code over the interpreter's
  frames as the base for the optimizer (7.0).
- **Deferred:** immediate floats; a baseline compiler; a one-word header.
- **Benchmarks for interactive use.** The suite measures throughput. An
  interactive VM is judged by frame times and pauses: typing in an Emmanuel
  document, scrolling, opening a browser. These probes need defining.
- **The portable renderer** (10.3), and when a second platform matters.
- **Accessibility and input methods** on the canvas (10.3): how much, and
  when.
