# Eastasia's foreign function interface, design

Draft, 2026-12-02. Status: the six questions of section 9 were decided by
Gilad on 2026-12-02 ("go with your recommendations"); steps 1 to 6 are built
(sections 10.1 to 10.6). Extends section 10.2 of
`EASTASIA_DESIGN_2026-11-23.md`. It is the first step towards a native
Hopscotch: the FFI, then a live host on the Cocoa run loop, then a window
drawing a scene tree, then the fork of `HopscotchForHTML5`.

## 1. What it must do

macOS first. Native Hopscotch needs, from Newspeak:

- **Objective-C objects:** to make an `NSApplication`, `NSWindow`s and menus,
  and to send them messages.
- **Objective-C classes defined from Newspeak:** an `NSView` subclass whose
  `drawRect:`, mouse, key and `NSTextInputClient` methods are Newspeak
  closures; and delegates.
- **C functions with structures passed by value:** CoreGraphics and CoreText,
  for example `CGContextFillRect(ctx, CGRect)`.
- **Timers and the run loop:** the VM's timers have to wake the main thread.
- **Callbacks:** `drawRect:`, events, timer fires. These usually arrive while
  the VM is idle, and sometimes while a call is running (for example
  `display` calls `drawRect:` synchronously).

## 2. The starting point: the contract already has the shape

Eurasia's host interface (operation list, section 10; `eurasia_core::host`)
was written for JavaScript, but nothing in it is specific to JavaScript:

- A host object is an `Alien` (kernel role 33) holding a `u32` reference
  into the host's table. 0 is the host's undefined value and 1 its global
  object.
- There are eight operations, `HostOp::{Get, Set, Delete, Has, Call, Apply,
  New, InstanceOf}`, reaching the host through `Host::host_operation`. These
  are natives 140–148.
- Values cross as `HostValue`: `nil`, Booleans, numbers and Strings by value,
  everything else as a reference. A closure crosses as an expat, a
  host-callable function that runs as a sub-step of the turn or, when the VM
  is idle, starts a turn in its owner.
- Replay already covers all of this. The recorder logs each operation's
  result and each callback the host makes while the VM is idle, and the
  replayer answers from the log without any host. Section 13.5 says what
  each operation costs on the allocation clock.
- The operation list already says so: "The same operations, with
  `call:withArguments:` on a C function alien plus a signature describing
  the C types, cover native hosts."

**Proposal:** the native FFI is **a new host**, `MacHost`, that implements
`Host::host_operation` over the Objective-C runtime and libffi. It needs no
new natives and no new log events. The VM is unchanged, except for the
release of references (section 6), which an unchanged VM simply doesn't do.
It follows that:

- A GUI session recorded on the Mac replays headless on Eastasia, **and on
  Eurasia**. `agree.sh`'s cross-VM checks extend to GUI sessions for free.
- The interpreter, the compiler and the collector need nothing new.

## 3. What each operation means on the Mac

The receiver is one of five kinds of host object: an Objective-C object
(including classes), a C function, a structure value, a pointer, or the
global namespace.

| Operation | On an Objective-C object | On anything else |
|---|---|---|
| `Call key args` | Send the selector `key` (the full keyword selector, e.g. `initWithContentRect:styleMask:backing:defer:`). The signature comes from the runtime (`method_getTypeEncoding`). | Global: a call on a namespace function, e.g. the class definition of section 5. |
| `Apply args` | — | C function: call it with its signature. |
| `Get key` | Property getter: sends `key`. | Structure: the field named `key`. Global: a class, a C function, a constant or an enum, by name (section 4). Pointer: `at:` by index, with the pointee type. |
| `Set key v` | Property setter: sends `setKey:`. | Structure: sets the field. Pointer: writes through the pointer. |
| `Has key` | `respondsToSelector:` | Structure: has the field. Global: the name is defined. |
| `Delete key` | Fails (`#host:`). | Fails. |
| `New args` | On a class: `[[C alloc] init]`, with no arguments. Named initializers are plain sends: `(C call: 'alloc') initWithFrame: r`. | Structure type: a structure from its fields' values, flattened in order (`CGRect` from x, y, w, h). |
| `InstanceOf c` | `isKindOfClass:` | Structure: of that type. |

**The selector problem.** The kernel's `Alien>>doesNotUnderstand:` follows
psoup's JavaScript convention: a keyword selector names the method by its
*first keyword*. Objective-C needs the whole selector, and nothing can
recover it from the first keyword. Options:

- (a) **The DNU asks the host for its style** (`vm hostDescription`, or a new
  `vm hostSelectorStyle`) and passes the full selector to an Objective-C
  host. This changes `platform/Eurasia/InternalKernel.ns` only. JavaScript
  behaviour is unchanged.
- (b) No DNU convenience on the Mac: write `alien call: 'a:b:'
  withArguments: {...}` everywhere.

**Decided: (a).** With it, Objective-C reads naturally from Newspeak:
`window setTitle: 'Hopscotch'`, `NSApp run`.

As built, the kernel keeps the host's answer in one slot of the kernel
module, `hostNamesFully`: nil until `hostNamesMethodsFully` asks
(`vm hostGlobal includesKey: 'objc_msgSend'`, one logged host operation),
then a Boolean. Two things outside the kernel's method had to follow it:

- **The VMs' forwarding.** Both VMs forward an Alien's unknown messages
  themselves, without running `Alien>>doesNotUnderstand:`
  (`Vm::alien_send`, a lookup-cache shortcut that copied psoup's
  first-keyword rule). For a replay to agree, the shortcut must decide as
  the kernel does. So it now reads the kernel's slot and forwards by first
  keyword only when the slot says false. Until the kernel has asked, and on
  a host that names methods by whole selectors, the kernel's method runs.
  The change is the same in Eastasia and in Eurasia's `contract-v9`
  (`Vm::host_names_slot`). A kernel without the slot keeps the old
  shortcut.
- **Restore.** A restore into a new host kills every Alien *except* the
  undefined value and the global, so the cache can't be keyed on the global
  Alien dying. Instead `Vm::restored_into_new_host` sets `hostNamesFully`
  back to nil in every instance of the kernel module, and the new host is
  asked.

The kernel also gained `Alien>>isSameHostObject:` and
`Alien>>hasHostReference:` (question 5). `printString` sends `description`
on an Objective-C host, and `isKindOfDOMNode`/`isKindOfImage` answer false
there.

## 4. Marshalling

Driven by the Objective-C type encoding of each argument and result.

| Encoding | Newspeak to host | Host to Newspeak |
|---|---|---|
| `c i s l q C I S L Q` | Integer | Integer (but see "64-bit integers" below) |
| `f d` | Float or Integer | Float |
| `B`, and `c` where the runtime says BOOL | Boolean | Boolean |
| `@` | Alien → its object; String → a fresh `NSString`; `nil` → nil; undefined → refused (see 12) | `nil` → nil; an `NSString` → String (copied, UTF-8); anything else → Alien |
| `#` | Alien | Alien |
| `:` (SEL) | String | String |
| `{…}` structure | structure Alien | structure Alien (the host keeps a boxed copy) |
| `^…`, `*` pointers | pointer Alien, `nil` for NULL; undefined → refused (see 12) | pointer Alien, `nil` for NULL |
| `@?` block | closure → a block wrapping an expat | Alien |
| C function pointer | closure → a libffi closure wrapping an expat, typed by the parameter | Alien |
| `v` | — | `nil` |

- **Strings cross by value, as in JavaScript (decided).** Turning
  `NSString` into String is what keeps the common case free of ceremony.
  Each crossing copies, so identity, mutation seen through an
  `NSMutableString`, and `NSString`'s own methods are lost on a converted
  result. **The opt-out (built):** `global call: 'rawSend' withArguments:
  {receiver. selector. args...}` sends a message and answers any object
  result as an Alien, `NSString`s included. Results of the alloc family are
  never converted, so `(NSString call: 'alloc') initWithString: s` works.
  Attributed strings aren't `NSString`s and are always Aliens.
- **Structures are Aliens, not Arrays.** `HostValue` has no array. Making
  structures Aliens avoids a contract change, at the cost of one host
  operation per field read. CoreGraphics code mostly *builds* structures,
  which `New` with flattened fields does in one operation.
- **64-bit integers.** `HostValue::Number(f64)` carries integers exactly
  only up to 2^53, and the contract fails larger ones with `#outOfRange`.
  On the Mac, `NSNotFound` (2^63−1), large `NSUInteger` masks and pointer
  sizes exceed that. Options: (a) add `HostValue::Integer(i64)`, which is a
  change to the shared `eurasia-core` crate and the log format (version 4);
  Eurasia's web host would never produce it; (b) keep the 2^53 rule and let
  the Mac host answer such values as Floats. **Decided: (a), built.**
  `HostValue::Integer(i64)` carries an integer beyond 2^53 in magnitude;
  within 2^53 integers still cross as Numbers, so logs of ordinary values
  are unchanged. The log gained tag 7 and kept its version (3): old logs
  read as before, and a log with an Integer is refused by an older VM as
  an unknown host value. The VM sends a SmallInteger or LargeInteger
  beyond 2^53 that fits 64 bits as an Integer (it used to fail with
  `#outOfRange`; beyond 64 bits it still does). An Integer arriving
  becomes a SmallInteger or a LargeInteger, which counts one allocation,
  in both VMs alike. The web host refuses an Integer with `#host:`
  ("an integer beyond 2^53 cannot cross to JavaScript"), where the VM used
  to refuse it with `#outOfRange`. The Mac host answers `q`/`Q` results
  beyond 2^53 as Integers. An unsigned result above 2^63 still arrives as
  a rounded Float.

**Where C signatures come from.** For Objective-C methods, the runtime.
For C functions, constants, enums and structure layouts in Apple's
frameworks, the **BridgeSupport** files macOS still ships
(`/System/Library/Frameworks/*/Resources/BridgeSupport/*.bridgesupport`;
CoreGraphics' has 732 functions, e.g. `CGContextFillRect` as
`^{CGContext=}`, `{CGRect={CGPoint=dd}{CGSize=dd}}` → `v`). The host loads
a framework's file on first use of the framework. For anything else, there's
an explicit declaration in the same type-encoding language: `global call:
'function:library:signature:' withArguments: {...}` answers a function
Alien. Objective-C type encodings are then the one signature language for
both.

## 5. Callbacks: classes defined from Newspeak

An `NSView` subclass is made with namespace operations on the global:

```
cls := global call: 'subclassOf:named:' withArguments: {NSView. 'HopscotchView'}.
cls call: 'addMethod:implementation:' withArguments: {'drawRect:'. [:view :rect | ...]}.
cls call: 'addProtocol:' withArguments: {'NSTextInputClient'}.
cls call: 'register' withArguments: {}.
```

- The method's type encoding comes from the superclass's method of the same
  name or from the class's protocols. If neither has it, there is a third
  argument, `types:`.
- The `IMP` is a libffi closure of that signature. It marshals the
  arguments (`self` first, `_cmd` dropped) and calls the expat: through
  `HostCallbacks` when a host operation is running, and as an idle callback
  that starts a turn otherwise. That is the same path the web host's events
  take, so it's logged and replayed the same way.
- Methods are per class, not per instance, so there's one expat per method.
  The Newspeak side finds its own object for a view from the view: see
  "Identity" in section 9.
- On arm64 macOS, libffi's closures use `libffi-trampolines.dylib`'s static
  trampolines, so they need neither writable-executable memory nor the
  allow-jit entitlement. The SDK ships `libffi.tbd`.

## 6. Lifetimes

The web host never frees its table: every crossing adds an entry (`refs.push`
in `eurasia.mjs`). On the Mac that would leak every object that ever crossed,
because the host retains each one.

**Proposal:** the host retains an object when it hands out a reference, and
the VM tells the host which references died. It does so at **clearing
points**, because those are already deterministic and logged (design 3.2).
At a clearing point the VM collects the references no surviving Alien holds
and calls a new output-only method, `Host::released(&[u32])`. The default
ignores it. Recorders and replayers ignore it too, because the program never
observes it. The Mac host releases those objects and frees the table slots.

- Reference numbers are opaque to the program, so reusing a freed number is
  safe.
- The same mechanism lets the web host free its `refs` later. That isn't
  needed now.
- Expats are GC roots until released (`vm releaseExpat:`; since
  2026-12-03, `EURASIA_EXPAT_LIFETIME_DESIGN_2026-12-02.md`, section 7).
  A block is freed with its libffi closure once neither the VM nor
  Objective-C holds it, and its expat is then dropped, so its closure
  is collected without a release (since 2026-12-03; same section). A
  method's closure and a C callback's never are.
  Methods hold per-class expats, so this isn't a per-instance leak.
- Aliens die on restore (reference −1), as in the contract. That's already
  in Eastasia.

## 7. The run loop

`MacHost` owns the main thread and runs `NSApplication`'s loop. The VM runs
on the main thread between events, as on the web:

- `Host::blocks()` answers false, so the VM returns `Waiting` with its next
  timer. The host arms a `CFRunLoopTimer` and resumes the VM when it fires.
- AppKit calls a Newspeak method (an event, `drawRect:`): an idle callback,
  so a turn in the expat's owner, then drain, then back to AppKit.
- The compiler's thread is unaffected. Compiled code installs at safepoints
  on the main thread, as now.
- `eastasia-native` gains an app mode, e.g. `eastasia --app image.eus`, that
  runs under `MacHost`. The command line keeps its present host.
- A Mac app bundle, code signing and the allow-jit entitlement for
  distribution come later. Unsigned binaries run from the terminal have no
  hardened runtime, so none of that is needed for development.

## 8. Where the code goes

- New crate `crates/eastasia-mac`: `MacHost`, the reference table,
  type-encoding parser and marshaller, BridgeSupport loader, class
  definition, run loop.
  - Dependencies: libffi through the system library (`libffi-sys` with its
    `system` feature, linking the SDK's `libffi.tbd`). The few Objective-C
    runtime functions it needs (`objc_getClass`, `sel_registerName`,
    `class_getInstanceMethod`, `method_getTypeEncoding`,
    `objc_allocateClassPair`, `class_addMethod`, `class_addProtocol`,
    `objc_registerClassPair`, `objc_retain`/`objc_release`) are declared by
    hand rather than taking `objc2`.
  - An XML reader for BridgeSupport (`quick-xml`, or a small hand reader:
    the files are regular).
- `eastasia-core` gains only `Host::released` and the clearing-point
  bookkeeping. `HostValue::Integer` would come too, if 64-bit integers are
  (a).
- Newspeak: the Alien DNU change (section 3), plus a small Mac platform
  library (`platform/Mac/`, per the platform-namespace convention):
  `objc` (classes by name, the class definer), `C` (declared functions),
  conveniences for `CGRect` and friends.

## 9. Questions, decided 2026-12-02

All six as recommended below.

1. **Full selectors:** option (a) of section 3? (Recommended.)
2. **64-bit integers:** add `HostValue::Integer(i64)` to the shared contract
   crate (log v4), or keep the 2^53 rule on the Mac? (Recommend adding.)
3. **`NSString` to String by value:** yes, as JavaScript does? (Recommended.)
4. **Releasing references at clearing points** (`Host::released`).
   (Recommended.)
5. **Identity:** each crossing makes a new Alien, so `==` on two Aliens for
   the same view is false, as with JavaScript. Options: the host gives the
   same live object the same reference number and the kernel offers
   `Alien>>isSameHostObject:` (no allocation, no host operation); or the
   Newspeak side tags its views (an integer property). The first is cheap
   and also helps JavaScript.
6. **Logging volume:** a recording logs every drawing call's result (mostly
   void, so small events, but thousands per frame). Acceptable for now; a
   later fix is to batch a frame's drawing into one operation by having the
   scene tree's renderer run on the host side. That would be a design
   change to section 10.3, so not now.

## 10. Steps

### 10.1 Step 1 as built (2026-12-02)

- **`eastasia/crates/eastasia-mac`:** `ObjcHost` (`objc.rs`) is the table
  and the operations of section 3 on Objective-C objects and classes.
  `encoding.rs` is the type-encoding parser (structures, pointers, arrays,
  blocks and qualifiers already parse, for step 2), and `runtime.rs` the
  hand-declared runtime and libffi. `try.m` is compiled by `build.rs` with
  the system clang: `ffi_call` inside `@try`, so an Objective-C exception
  becomes a host exception (`#host: 'NSRangeException: ...'`) instead of
  unwinding through Rust. Every operation runs in its own autorelease pool.
  Ownership follows ARC's method families: alloc, new, copy and mutableCopy
  answer owned objects, and init consumes its receiver.
  `EASTASIA_FFI_TRACE=1` prints every operation on stderr. Twelve unit
  tests.
- **`eastasia-native`:** the command-line host makes an `ObjcHost` on first
  use, so every Eastasia run has Objective-C. Callbacks are not wired
  (step 3).
- **Kernel:** as in section 3 above.
- **Check:** `eastasia/scripts/ffi.sh` builds
  `newspeak/EastasiaObjectiveCProbeApp.ns`, runs it on Eastasia interpreted
  and compiled, records a run, and replays the recording
  on Eastasia and on Eurasia. Both match the log; Eurasia has no
  Objective-C, so its answers come from the log. 26 checks, including
  integers beyond 2^53 both ways and `NSNotFound`.
- **Negative control:** before the shortcut read the kernel's slot (it
  looked for the slot name among the declarations' raw entries, which are
  triples), the probe failed at `addObject:`, sent as `addObject`.
- **`HostValue::Integer`:** as in section 4. It is shared:
  `eurasia-core`'s `host.rs`, both VMs' `replay.rs` (still byte-identical)
  and `marshal_in`/`marshal_out`, and the web host.
- **JavaScript unchanged:** `newspeak/EurasiaJavaScriptAlienProbeApp.ns`
  runs on Eurasia's web host under Node (the last part of `ffi.sh`). It
  covers first-keyword forwarding before and after the kernel has asked,
  `new`, `isSameHostObject:` through `Object.is`, `printString`, and the
  refused Integer.
- **Not yet:** only scalars, objects, classes, selectors and C strings
  cross (no structures, pointers or C functions); nothing is released;
  there are no callbacks.

### 10.2 Step 2 as built (2026-12-02)

- **Kinds of host object.** The table now holds, besides Objective-C
  objects: pointers (one reference per address and pointee type),
  structure values (a copy the table owns; a new reference each time one
  crosses), structure types, and C functions (one reference per function
  and signature). No kernel change was needed: `at:`/`at:put:` are
  `Get`/`Set`, `callWithArguments:` is `Apply`, `newWithArguments:` is
  `New`, and the full-selector forwarding of step 1 gives
  `ptr cast: 'C'` and `global framework: 'CoreGraphics'`.
- **The global namespace** answers, by name: a class; else what a loaded
  framework's BridgeSupport declares: a C function, a constant (read from
  its symbol, with its type: `NSCocoaErrorDomain` arrives as a String,
  `kCGColorSpaceSRGB` as a pointer), an enum (a Number, or an Integer
  beyond 2^53), a string constant, or a structure type (`NSRect` and
  `CGRect` are the same one, by the tag `CGRect`); else undefined.
  CoreFoundation's and Foundation's declarations load on first need. Its
  functions (`Call`):
  - `framework: name` loads `/System/Library/Frameworks/<name>.framework`
    (or a `.framework` path), its BridgeSupport file, and the file's
    dylib of inline functions, if any.
  - `function: name library: pathOrNil signature: encoding` declares a C
    function; the signature is the type-encoding language, result first
    (`'dd'` is `double f(double)`).
  - `allocate: encoding count: n` answers a pointer to `n` zeroed values.
- **Structures** are made by `New` on a structure type from their fields'
  values, or from their scalars flattened in order (`CGRect` from x, y,
  width, height), or zeroed with no values. `Get`/`Set` take a field's
  name (from the declaration, so names need the type declared somewhere
  loaded) or index. A field that is a structure is read as a copy, so
  `(rect at: 'size') at: 'width' put: 3` changes the copy only: set the
  field back. A structure passes where one with its tag is expected, and
  as a pointer to the table's copy. `printString` (`description`) shows
  the fields.
- **Pointers.** `Get`/`Set` with an index read and write the element there,
  as in C, unchecked. A pointer to void (or to `?`) is refused until it is
  cast. A pointer parameter takes a pointer, an Objective-C object, a C
  function, a structure (its copy), nil for NULL, or a String where it
  points to chars or void. An object parameter takes a CoreFoundation
  pointer, toll-free.
- **Out parameters.** An object a callee writes through a `^@` parameter
  is autoreleased and would die with the operation's pool; the table
  takes it right after the call (`keep_out_objects`). Only the first
  element is taken.
- **Calls** go through one path (`invoke`) for sends and C functions:
  libffi structure types are built per encoding and kept for the host's
  life (`layout.rs`), layouts are C's arm64 rules, and a call is still
  inside `@try`.
- **Not yet:** variadic functions (refused: `NSLog`), unions, bitfields,
  arrays as values, blocks and function pointers from Newspeak (step 3),
  BridgeSupport's ownership attributes (`already_retained`), and freeing
  anything (step 4: allocated memory, retained objects, the C strings and
  NSStrings written into structures or memory).
- **BridgeSupport is wrong about `NSNotFound`:** it declares
  `value64='-1'`. The enum answers what the file says; `NSNotFound` from
  a method (step 1's check) is right.
- **Checks.** Ten unit tests more in `eastasia-mac` (23 in all), among
  them CoreGraphics drawing a red rectangle into a 4x4 bitmap context
  whose 64 bytes are read back. `EastasiaObjectiveCProbeApp.ns` has 17
  checks more (43 in all), the same bitmap among them; `ffi.sh` runs it
  interpreted and compiled, and the recording replays on Eastasia and on
  Eurasia. Writing the probe found two bugs: loading a framework skipped
  the default declarations (where `CGRect` is), and the out-parameter
  `NSError` was freed before it was read (a crash).

### 10.3 Step 3 as built (2026-12-02)

- **Classes from Newspeak**, as section 5 has it, with one difference: the
  class messages are plain sends (`cls addMethod: 'drawRect:'
  implementation: [:view :rect | ...]`), which the host takes for itself on
  a class Newspeak defined (`global subclassOf: NSView named: 'X'`); other
  messages go to the class. `addMethod:implementation:types:` gives the
  encoding where neither the superclass nor a protocol (`addProtocol:`)
  has the method; `register` registers. A method's IMP is a libffi
  closure (`eastasia_closure` in `try.m`) over a leaked description of its
  signature; its closure gets `self` (an Alien) and the arguments, marshalled
  as results are (an NSString as a String, a structure as a structure
  Alien), and its result is marshalled as an argument (an NSString made
  for it is autoreleased). `dealloc` is refused. A failure in the closure is
  printed on stderr and the method answers zero; nothing unwinds into
  Objective-C.
- **Re-entry.** A callback during a host operation may itself operate on the
  host (drawRect: calls CoreGraphics). So the host's state lives in a
  thread-local, borrowed only to prepare an operation and to finish it,
  never across the foreign call: `dispatch` answers a `Pending` call, made
  with nothing borrowed, and `finish` makes its result. The VM's callback
  interface for each running operation is on a stack, as in the web host;
  a callback gets a fresh host value (`set_nested_host`: the native host
  is now a `Copy` value whose state is the process's and the thread's).
  With no operation running, a method is an idle callback
  (`set_idle_handler`). `ObjcHost::operation`, which the unit tests use,
  keeps the host borrowed: a callback through it fails.
- **App mode:** `eastasia --app SNAPSHOT` and `eastasia --record LOG
  --app SNAPSHOT`. The host does not block; between turns
  `eastasia_mac::app::run_until` takes events from `NSApp`
  (`nextEventMatchingMask:untilDate:inMode:dequeue:`, then `sendEvent:`)
  until the VM's next timer, in slices of at most 10 ms, and an idle
  callback wakes it, after which the VM is resumed at once (as the
  browser's loader does). A run that returned goes on while a window is
  visible. `NSApp` is made before the program starts; the program sets
  its activation policy.
- **Check:** `newspeak/EastasiaWindowProbeApp.ns`, in `ffi.sh`: a window
  whose content view is a Newspeak class. The run loop calls `drawRect:`
  and (for a mouse event the program posts to `NSApp`) `mouseDown:`, both
  idle callbacks; `cacheDisplayInRect:toBitmapImageRep:` and the window's
  `sendEvent:` with a key event call `drawRect:` and `keyDown:` during a
  host operation. `drawRect:` fills through CoreGraphics, and the cached
  bitmap is read back: red where it filled, transparent elsewhere (the
  bitmap holds Display P3 values labelled as calibrated RGB, and is twice
  the view's size, so the red is checked with room). Timers drive the steps.
  It runs as an app interpreted and compiled, is recorded, and the
  recording replays headless on Eastasia and on Eurasia.
- **Not yet:** function pointers and blocks made from closures (step 5),
  class methods and instance variables defined from Newspeak, an
  exception raised into Objective-C when a closure fails, and a run loop
  source to wake the loop at once (it polls every 10 ms when no timer is
  near). Views have no Newspeak object of their own: a program keeps the
  map (`isSameHostObject:`).

### 10.4 Step 4 as built (2026-12-02)

- **Contract:** `Host::released(&[u32])`, an output with a default that
  ignores it (`eurasia-core`'s `host.rs`). A recording passes it on to the
  host and logs nothing; a replay never makes it (both `replay.rs`, still
  identical). Eurasia's VM does not report; nothing else in Eurasia
  changed.
- **Eastasia's VM** keeps the set of references it was given (as Aliens,
  undefined and the global aside) since its last report. At a clearing
  point whose collection is full, and only when the collector decided it
  (not in a replay), it scans the heap for Aliens and reports the
  references that no Alien holds (`Vm::report_released`). A minor
  collection does not know about old Aliens, so it reports nothing; a
  restore empties the set.
- **The Mac host** frees each released reference and gives its number out
  again. An object is released. A structure's copy is dropped, with what
  was written into it (C strings, NSStrings). Memory from
  `allocate:count:` is freed once no pointer into it (the pointer it
  answered, or a cast of it) is held, together with what was written into
  it and the objects out parameters answered through it (step 2 had
  interned those; they are now retained by the allocation). Functions
  and structure types stay, since there are only as many as the program
  names. A released reference used again fails as dead.
- **Not covered:** a pointer read out of memory (no allocation of ours
  owns what it points to), a structure's copy that C still points to, a
  closure's `self` and arguments (they are released like any other
  reference once no Alien holds them). `EASTASIA_FFI_KEEP=1` turns
  releasing off.
- **Checks:** a unit test (25 in all): a released object leaves a weak
  `NSHashTable` while one still held stays (the negative control); its
  number is given out again; memory outlives one of two pointers into
  it and goes with the second. In `EastasiaObjectiveCProbeApp.ns`, four
  objects are in a weak hash table, one held by an Alien; after
  `vm garbageCollect` one is left, and it is that one (46 checks in all).
  With `EASTASIA_FFI_KEEP=1` the check fails, 4 left.

### 10.5 Step 5 as built (2026-12-02)

- **Blocks:** `global block: closure signature: 'v@Q^B'` answers a block
  (an Alien) that runs the closure; the signature is result first, then
  the parameters after the block itself. It was a global block
  (`_NSConcreteGlobalBlock`), which lived as long as the host; since
  2026-12-03 it is a heap block (clang's layout, built as a stack block
  and copied by `_Block_copy`, with its signature and a dispose helper in
  the descriptor), freed with its libffi closure when the last holder
  lets go. Its invoke is a libffi closure, built as a
  method's is (`ObjcHost::closure`, shared by methods, blocks and
  callbacks). A closure passed where a block is wanted is refused, with
  the way to make one: method encodings say only `@?`, not the block's
  signature.
- **C callbacks:** `global callback: closure signature: 'i^v^v'` answers a
  C function (passed where a function pointer is wanted, and callable from
  Newspeak like any other).
- **Threads:** a method, block or callback called on a thread other than
  the VM's is refused (reported on stderr, zero answered). A completion
  handler AppKit calls on a background queue therefore does nothing yet.
- **Text input, menus, the pasteboard** needed nothing new: a view that
  adopts `NSTextInputClient` (`addProtocol:`) takes its methods' types from
  the protocol; a menu item's target is an object of a class defined in
  Newspeak, its action a selector by name; a pasteboard is plain sends.
- **Checks:** a unit test (26 in all): `enumerateObjectsUsingBlock:` with a
  block that stops it through its `BOOL *`, `sortedArrayUsingComparator:`
  with a block that answers, a closure refused where a block is wanted,
  and `qsort` with a callback that reads its arguments through the host.
  `EastasiaWindowProbeApp.ns` (12 checks): `keyDown:` hands the event to
  `interpretKeyEvents:`, and the input system calls the view's
  `insertText:replacementRange:`; a local event monitor (a block) sees the
  posted mouse event, from the run loop; a menu item's action and its
  key equivalent (command-d) reach a Newspeak target; a private pasteboard
  (`pasteboardWithUniqueName`, not the user's clipboard) keeps a String.
  It runs as an app, interpreted and compiled, and the recording replays
  on both VMs.
- **Not yet:** marked text (an input method's composition) is plumbed but
  not exercised; blocks from BridgeSupport's signatures, so that a closure
  could be passed as it is; calls from other threads.

### 10.6 Step 6 as built (2026-12-02)

Measured first, then changed. `eastasia/scripts/ffi-cost.sh` measures the
Mac host alone (`crates/eastasia-mac/examples/ffi_cost.rs`) and end to end
from Newspeak (`newspeak/EastasiaFFICostApp.ns`), in nanoseconds per call,
the best of five loops, on an Apple Silicon Mac. A Newspeak send costs
15 ns compiled for comparison.

| Call | Host alone, before | after | End to end, compiled, before | after | Interpreted, before | after |
|---|---|---|---|---|---|---|
| `array count` | 494 | 111 | 858 | 312 | 1124 | 420 |
| `number doubleValue` | 510 | 114 | 877 | 317 | 1141 | 414 |
| `array objectAtIndex: 0` (an NSString to a String) | 798 | 192 | 1275 | 499 | 1455 | 597 |
| `value rectValue` (a structure result) | 2108 | 372 | 2566 | 656 | 2834 | 745 |
| `cos` (a declared C function) | 402 | 55 | 657 | 303 | 919 | 562 |
| `NSStringFromRect` (a structure argument) | 3324 | 1470 | 3579 | 1696 | 3753 | 1836 |
| `global at: 'NSRect'` | 615 | 44 | 854 | 283 | 923 | 346 |

What changed, in order of what it bought:

- **Plans, cached.** A send's selector, its signature (parsed, its
  structures' layouts resolved), libffi's types and `cif` are worked out
  once per class and selector, and a function's once per function
  (`CallPlan`). Adding a method from Newspeak forgets the send plans.
- **Recycled pending calls.** A profile (Instruments' Time Profiler, via
  `xctrace`) showed a third of a send in `malloc` and `free`; a finished
  call's buffers are now reused by the next.
- **Global names, cached:** classes, functions, structure types, enums
  and string constants (not constants: their variables may change); a
  framework's loading forgets them. Whether a class's instances are
  NSStrings is asked once per class. The operation's key is borrowed, not
  copied.
- **The VMs' shortcut forwards whole selectors.** Once the kernel knows the
  host names methods by whole selectors, `Vm::alien_send` forwards the
  selector itself, as it forwards a first keyword to JavaScript, instead
  of leaving the send to `Alien>>doesNotUnderstand:` (a `Message`, the
  kernel's method, then `perform:withArguments:`). The edit is the same in
  Eastasia and in Eurasia's `contract-v9`: it changes what a send
  allocates, which replays across the two VMs must agree on.

**What is left** is mostly the VM's general path for a native that calls
the host (about 200 ns): the Array of arguments that
`perform:withArguments:` takes, the vectors that carry them to the host, a
copy of the selector as a Rust String, and a new Alien for an object
result. The VM's Arrays keep their elements in memory of their own
(`Body::Array(Vec)`), so each is a `malloc`; that is how the VM stores
objects, for the JavaScript host as much as this one, and not the FFI's
to change. `NSStringFromRect` is mostly Foundation formatting the string.

### 10.6.1 Bytes in bulk, as built (2026-12-10)

A pointer's `at:` and `at:put:` move one element a host operation, which
a megabyte of image or archive cannot afford. Bytes now cross whole, on
the contract's own mechanism (native 185 and `HostValue::Bytes`, which
Eurasia added for the web host): a ByteArray passed to the host crosses
as a copy of its bytes, and bytes the host answers arrive as a new
ByteArray. Both directions copy; nothing shares memory with the heap,
which moves. On the Mac:

- `pointer putBytes: aByteArray at: offset` copies the ByteArray into
  memory, and `pointer bytesFrom: offset count: n` answers a new
  ByteArray of what is there. The offset and the count are in bytes,
  whatever the pointee, a `void` pointer included. As in C, nothing
  checks that the memory reaches that far; a null pointer and a negative
  count are refused.
- Where an object is needed, a ByteArray arrives as a new `NSData` with
  a copy of its bytes (as a String arrives as an `NSString`), kept for
  the call.
- `anNSData asByteArray` (native 185, `HostOp::Bytes`) answers its
  bytes. Any other object, and a pointer, which does not know how many
  bytes it reaches, refuse.
- A ByteArray where a pointer parameter is expected is refused still: a
  temporary buffer for the call would silently lose what the callee
  wrote into it. Put the bytes in memory from `allocate:count:` and pass
  that.

The web host answers bytes only to `asByteArray`, since its typed arrays
are often live views; a native host may answer them for a call whose
answer is bytes by nature, as `bytesFrom:count:` is.

`scripts/bytes.sh` runs `EastasiaBulkBytesProbeApp.ns`, interpreted,
compiled and under collector stress: a megabyte into memory and back,
with the bytes on either side of it untouched; an `NSData` made from a
ByteArray and read back; Foundation's raw DEFLATE both ways
(`compressedDataUsingAlgorithm:error:`); zlib's `crc32`, declared with
`function:library:signature:`, reading the memory; and a file written
and read by the VM's `writeBytes:toFile:` and `readFile:` (natives 91
and 92, which work on Eastasia). A build whose `bytesFrom:count:`
copies one byte too few fails two of its checks.

### 10.7 The steps

1. **Objective-C calls, headless.** `MacHost` with the reference table,
   `Get`/`Set`/`Call`/`New`/`InstanceOf`/`Has` on Objective-C objects and
   classes, scalars, `NSString`↔String, and the Alien DNU change. Test: a
   Newspeak app that reads `NSProcessInfo processInfo processName`, builds
   an `NSMutableArray`, and so on. There are Rust unit tests on the
   marshaller. Replay of a recording on both VMs agrees.
2. **Structures, pointers, C functions.** Type encodings for `{…}` and `^`,
   the BridgeSupport loader, explicit declarations. Test: CoreGraphics into
   a bitmap context, with the pixels read back and compared.
3. **The run loop and classes from Newspeak.** App mode; an `NSWindow` with
   a Newspeak-defined `NSView`; `drawRect:` drawing through CoreGraphics;
   mouse and key events reaching Newspeak; timers. Record a session and
   replay it headless on both VMs.
4. **Lifetimes.** `Host::released` at clearing points, and a test that
   objects are released (a negative control: an object held by an Alien is
   not).
5. **Blocks, `NSTextInputClient`, menus, clipboard.** What the scene tree
   and Hopscotch need next.
6. **Speed:** cache the signature and marshalling plan per (class, selector)
   and per function. Measure the cost per call before going further.

## 11. The live host (2026-12-02; steps 1 to 4 built)

The next stage after the FFI: Eastasia as a Mac application that lives as
long as its user wants it, driven by AppKit's run loop as Eurasia is by the
browser's. Step 3's app mode (section 10.3) is a first cut: it takes events
itself (`nextEventMatchingMask:`, default mode only), in slices of 10 ms,
and resumes the VM between them. What it lacks:

- **The VM stops while AppKit runs a mode of its own.** Menu tracking, a
  live window resize and a modal panel run the run loop in other modes,
  and the loop of step 3 is not running then: timers do not fire and turns
  do not run.
- **It polls.** Between events it wakes every 10 ms.
- **Calls from other threads are refused** (section 10.5): a completion
  handler on a background queue does nothing.
- **No lifecycle:** no application menu, no Quit; the program ends when
  its run returned and no window is visible.
- **Save and restore of a running app** is untried on the Mac host.

### 11.1 The run loop

AppKit owns the loop: the host calls `[NSApp run]` and never takes events
itself. The VM runs from run-loop callbacks on the main thread:

- **A timer** (`CFRunLoopTimer`, in the common modes, so it fires during
  tracking and resize too) is set to the VM's next wakeup whenever a run
  or resume answers `Waiting(nanos)`, and resumes the VM when it fires.
- **A wake source** (`CFRunLoopSource`, common modes): an idle callback
  (a method, block or callback Newspeak defined, called from the run loop
  while the VM is idle) signals it, and it resumes the VM, so that what the
  turn queued runs, as the browser's loader resumes after an idle callback.
- **The end:** a run that exits (`vm exit:`) or fails stops the
  application (`[NSApp stop:]` then the process exits with its code). A
  run that returned goes on while one of its windows is visible: the
  program lives in its windows, menus and timers, as a page does.
- **Recording:** the same, with `record_run`, `record_resume` and
  `record_callback`; the log is written when the application terminates,
  and replays headless as now.

A turn runs inside a run-loop callback, so a long turn delays drawing and
events as it would in a browser; that is the program's to avoid.

**Step 1 as built (2026-12-02).** `eastasia_mac::app::run`
calls `[NSApp run]` with a `CFRunLoopTimer` and a `CFRunLoopSource` in
the common modes; `run_app` (eastasia-native) gives it a closure that
resumes the VM (recording or not) and says what to wait for
(`app::Next`). A timer or wake that fires while a VM entry is on the stack
(a run loop nested in a host operation) finds the closure taken, and is
deferred to when that entry returns: the VM is entered from one thread,
and never mid-turn (the Eastasia session's two constraints: code memory's
write protection is per thread, and an entry during a turn is untested
except through callbacks). Ending: `[NSApp stop:]` and an application
event, so that `run` returns. Found on the way:

- A popup menu's window stays visible after the menu closes, so "a
  visible window" means one that can be main (`canBecomeMainWindow`).
- An application that activates takes the user's keystrokes: a test run
  typed an `o` into the probe. The window probe now sets its activation
  policy to prohibited (2), and every check still passes.

Checked: the window probe passes on it, interpreted and compiled, and its
recording replays on both VMs. Its new last check opens the view's
context menu with a posted right click; AppKit tracks it, and a Newspeak
timer that fires meanwhile sees `NSEventTrackingRunLoopMode` and cancels
the menu. **Negative control:** with the timer in the default mode only,
the timer never fires during tracking and the application hangs (killed
after 6 s); `ffi.sh` now kills an application after 60 s, so a hang fails
the check. No polling: an application that waits 3 s for one timer made
457 context switches and retired 212 million instructions (most of them
starting up), against 1885 and 252 million with step 3's loop.

### 11.2 Other threads

A method, block or callback Newspeak defined may be called on another
thread (a completion handler on a background queue, a notification posted
there). It cannot enter the VM there. When its result is void, its call is
moved to the main thread: its arguments are copied as they are (objects
retained, structures copied, pointers as addresses), the call returns at
once, and on the main queue the arguments are marshalled and the closure
runs as an idle callback. One whose result is not void cannot wait for the
main thread without risking a deadlock, and is refused as now, with a
message that says so.

**Step 2 as built (2026-12-02).** In `imp_entry`, a call on
another thread is captured (`move_to_main`): `self` and object arguments
retained, C strings copied, every other argument copied as its bytes; it
is handed to the main queue (`dispatch_async_f`) and returns at once. On
the main thread it is queued and the wake source signalled; the run loop
runs the queued calls (`run_moved`), each an idle callback, when it next
resumes the VM, so never mid-turn and never from another thread. A call
with a result is refused, with a message that says why. Outside app mode
nothing runs the main queue, so a moved call never runs. A call that
arrived before the loop started waits for the first wake, which the loop
signals as it starts. Pointer arguments are moved as addresses: what they
point to may be gone when the call runs (a concurrent enumeration's stop
flag), as in C.

Checked in the window probe: a block an `NSOperationQueue` runs on a
background thread runs in Newspeak on the main thread
(`NSThread isMainThread` is true there), and a concurrent
`enumerateObjectsWithOptions:usingBlock:` calls its block once for each of
8 elements, some during the send on the main thread (callbacks within the
turn) and the others from worker threads (idle callbacks after it). The
recording replays on both VMs. **Negative control:** refusing calls from
other threads, as before, fails both checks (nil; 1 of 8).

### 11.3 Lifecycle

- **The application menu** is made by the host if the program has not set
  one by the time its run first waits: the application's name, About,
  Hide, Quit (command-Q). A program replaces it with `setMainMenu:`.
- **Quit** asks the program: `applicationShouldTerminate:` of the host's
  delegate sends a Newspeak `quitRequested` handler if the program set one
  (an idle callback, answering whether to quit), else quits. Quitting ends
  the run as `vm exit: 0` does.
- **The activation policy** is regular (a Dock icon, menus) unless the
  program sets another before its first window shows.

**Step 3 as built (2026-12-02).** It differs from the plan
above in two ways. There is no `quitRequested` handler: a program that
wants a say in quitting sets its own application delegate through the FFI
(`applicationShouldTerminate:`), which needs nothing of the host. And the
activation policy is set lazily.

- At its first wait, a program that has not set them gets the host's menu
  bar (an application menu: About, Hide, Hide Others, Show All, Quit with
  command-Q) and the host's delegate (`EastasiaApplicationDelegate`, made in
  Rust). Its `applicationShouldTerminate:` answers cancel and stops the
  loop (once the VM is idle, if a VM entry is on the stack), so the host
  ends the process: the run ends as `vm exit: 0` does, and a recording is
  written. AppKit's own Quit would `exit()` first, losing the log.
- **The activation policy.** A process not in a bundle starts prohibited
  (2): no Dock icon, and it cannot be activated, so no user could type into
  it. The host makes it regular (0) at the first wait, unless the program
  sent `setActivationPolicy:` itself (the host notes the send). Set before
  the program ran, a regular policy the program then made prohibited
  stopped posted mouse events from reaching the window probe's view.
- Checked by `newspeak/EastasiaQuitProbeApp.ns` in `ffi.sh`: the host's
  menu ends with Quit (command-Q, `terminate:`), a delegate is set, and a
  posted command-Q ends the run at once with status 0. Recorded, its log
  exists and replays on both VMs. **Negative controls:** without the
  host's delegate the delegate check fails and the recorded run writes no
  log (AppKit's `exit()`); without the host's menu, command-Q does nothing
  and the probe fails. A program that sets no policy runs regular (checked
  once by hand, since a regular application shows in the Dock and may take
  focus).

### 11.4 Save and restore

`saveImage:` already writes the image (`Host::save_image`). Restoring it
with `eastasia --app saved.eus` restores into a new host: every Alien is
dead, and the program's restore handler (`whenRestored:`) makes its
windows again. To check: a probe that opens a window, saves, and in the
restored run reopens it and finds its state.

**Step 4 as built (2026-12-02).** Nothing in the host had to
change: `saveImage:` reaches `Host::save_image`, which writes the file, and
`eastasia --app saved.eus` restores into a new host
(`Vm::restored_into_new_host`, then `continue_run`) and runs it under the
same run loop. Checked by `newspeak/EastasiaRestoreProbeApp.ns` in
`ffi.sh`: the first run opens a window whose view is a class it defines,
keeps state of its own, and saves itself from a timer; told `#saved` it
closes and exits. The second run, from the saved image, finds its old
window a dead Alien and its state intact, defines its class again (a new
process has none of the old one's classes), reopens the window, and the
run loop draws it. **Negative control:** restoring without
`restored_into_new_host` runs no restore action; the restored run prints
nothing and ends at once. A restored run cannot be recorded (a recording
starts from a snapshot), as before.

**The live host is built:** steps 1 to 4. What it does not do yet: a
program's own `applicationShouldTerminate:` answering yes still lets
AppKit `exit()` (a recording loses its tail); a moved call needs app mode;
a long turn delays drawing and events, as in a browser.

### 11.5 Steps

1. The run loop of 11.1, with the window probe passing under it, a probe
   timer that fires while a menu is tracked, and no polling (the process
   idle at 0% between events).
2. Other threads (11.2): a completion handler from a background queue
   reaches Newspeak.
3. Lifecycle (11.3): the application menu and Quit.
4. Save and restore (11.4).

## 12. Undefined is not nil (2026-12-02)

`global at:` answers the undefined Alien for a name it does not know: a
framework's constant whose BridgeSupport is not loaded is one
(`NSPasteboardTypeString` is undefined until `global framework: 'AppKit'`).
Passed on as an argument, undefined used to become nil (or NULL), which a
framework may not survive: `setString: 'x' forType: (global at:
'NSPasteboardTypeString')` reached `CFEqual(NULL)`, and CoreFoundation halted
the process (`brk`, SIGTRAP). That is no exception, so `@try` (section 3)
cannot catch it. Found by the Hopscotch fork's text field
(HOPSCOTCH_FOR_SCENES_DESIGN_2026-12-02.md, step 5).

Now an argument of an object, class, block or pointer type that is
undefined is refused, as one of a selector or C string already was: the
call raises `argument N of selector: undefined is passed where an object or
a pointer is needed: a name that is not defined? ...`, naming the frameworks
that need `framework:`. So does a library given to
`function:library:signature:` as undefined (nil still means none).
Newspeak's own nil crosses as null, not undefined, so only an undefined name
passed on is affected. The change is in `eastasia-mac`'s argument
marshalling alone (`objc.rs`, `UNDEFINED_ARGUMENT`); the VMs and recordings
are unchanged. The Eastasia session saw no conflict with its work.

`EastasiaObjectiveCProbeApp.ns` checks it (in `ffi.sh`): an undefined name
passed to `addObject:`, and one passed as a library, each raise that error.
Negative control: with the old marshalling, both checks fail. The first sees
`NSInvalidArgumentException: ... object cannot be nil` instead, the nil that
undefined used to become.

