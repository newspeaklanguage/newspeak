# Hopscotch for scenes: the native fork, design

Draft, 2026-12-02; steps 1 to 6 built (section 4). The fourth stage towards a native Hopscotch on Eastasia,
after the FFI, the live host and the scene tree
(`EASTASIA_FFI_DESIGN_2026-12-02.md`, `EASTASIA_SCENE_TREE_DESIGN_2026-12-02.md`).
Decided (Gilad, 2026-12-02): a fork of `HopscotchForHTML5`'s upper layer into
a new module, its leaf fragments rewritten over the scene tree; not a
shared core factored out of `HopscotchForHTML5`, not a revival of Brazil.

## 1. What carries over, and what the browser was doing

A survey of `HopscotchForHTML5.ns` (8402 lines, 95 classes) found:

- **Portable as it is:** `Subject`, `NavigationHistory` and
  `MultiPageNavigationHistory`, `SequencePlanning` (keyed reconciliation and
  the lazy window's arithmetic, already DOM-free), the request dispatchers,
  `Tiling`, `Tile`, `TilingSubject`, `HomeSubject`, `HistorySubject`, the
  module's `updateAllWindows:`/`updateAllGUIs` and the Croquet seams.
- **Portable but for a few methods:** `Fragment` (only `replaceVisual:with:`,
  `removeChild:fromVisual:` and `updateToolTip` touch the DOM; its
  reconciliation, `updateVisualsReusingFrom:`, is Newspeak), `Presenter`
  (its menus and HTML help texts), `FragmentFactory` (all constructors but
  `alert:`, `prompt:input:`, `schedule:`), `LeafFragment` (styles, gestures).
- **What the browser did, which the fork must do itself:**
  - **Layout.** All of it is CSS flexbox: a sequence is a flex container
    (`flex-direction`, `align-items`, `justify-content`, `overflow: auto`);
    a child's `expansibility`, `compressibility` and `size` are its
    `flex-grow`, `flex-shrink` and `flex-basis`. Newspeak computes no layout
    (but for an overlay's position, a tile area's height and the lazy
    list's window).
  - **Text.** Nothing is measured; the browser lays text out and wraps it.
  - **Events.** Each widget wires its own DOM handlers; there is no router.
  - **Scrolling,** by `overflow: auto` and `scrollTop`.
  - **The shell:** `document`, `history` and `location`, `document.title`,
    menus portaled to `body`.
- **Bound to HTML, left out for now:** CodeMirror, Ampleforth and HTML
  fragments, media, canvas, the `<input>` pickers (date, time, colour,
  range, file), `<select>`. Their native equivalents come later (code and
  document editing are Emmanuel's, `EASTASIA_DESIGN_2026-11-23.md`
  section 10.4).

## 2. The fork

- **`HopscotchForScenes.ns`** (the name is a proposal), the fork. Its public
  API is `HopscotchForHTML5`'s: the same fragment factory selectors, the same
  `Presenter`/`Subject` protocols, `updateGUI:`, so that an application's
  presenters port by changing the module they are built on. Classes copied
  keep their code and comments, changed where they touch the DOM; a class
  is copied when a step needs it, not before.
- **A visual is a box,** not a DOM element: a scene tree group with a frame,
  a style (padding, background, border, corner radius, font, colour) and
  flex parameters. `createVisual` answers a box;
  `updateVisualsFromSameKind:` patches one; `replaceVisual:with:` replaces a
  box in its parent box.
- **`SceneLayout.ns`,** the layout engine, a module of its own so that it is
  tested headless: boxes and a flexbox subset, the one Hopscotch uses
  (direction row or column; grow, shrink and basis; cross-axis alignment
  start, center, end or stretch; main-axis justification start, center or
  end; padding; clipping and a scroll offset for `overflow: auto`). Text is
  measured by the canvas (CoreText on the Mac). Layout runs after the
  visuals are made or updated, over the window's root box; it changes a
  node only where its frame changed, so the scene tree's damage tracking
  redraws only what moved.
- **Events** go through the scene tree's `Dispatcher`: a leaf fragment's
  gestures (`onClick:` and the rest) become handlers on its box's node.
- **The shell** is a native window: an `NSWindow` whose content is a
  `SceneView` showing the window's root box (a toolbar box and a content
  box), with `MultiPageNavigationHistory` (in memory, as the embedded
  window has it), its title the window's title, menus as `NSMenu` pop-ups.

## 3. Steps

1. **Layout and a first window.** `SceneLayout.ns` with headless checks of
   rows, columns, elasticity, alignment, padding and text. The fork's core:
   `Fragment`, `LeafFragment`, `Composer`, `SequenceComposer` with
   `RowComposer` and `ColumnComposer`, `HolderComposer`,
   `PaddedFrameComposer`, `BlankFragment`, `StaticLabelFragment`,
   `Presenter`, `Subject`, the factory's `row:`, `column:`, `label:`,
   `blank:`, `filler`, `padded:with:`, `holder:`; and a window showing a
   presenter, its pixels checked.
2. **Interaction and refresh.** Buttons, links, checkboxes, gestures;
   `updateGUI:` re-deriving presenters and reconciling their visuals (keyed
   sequences included), with what did not change left as it is; native
   pop-up menus.
3. **Scrolling and long lists.** Clipping boxes with a scroll offset and
   wheel events; `LazySequenceComposer` over `SequencePlanning`, measuring
   rows from their boxes.
4. **The shell.** Toolbar, back and forward, several windows, then tiling.
   In two parts:
   - **4a, the shell.** `HopscotchShell` and `HopscotchWindow`, with
     `NavigationHistory` and `MultiPageNavigationHistory`, which a window
     keeps in memory as the embedded window does.
     - `enterSubject:`, `enterPresenter:`, back and forward, the past and
       future menus, home, history and refresh. On a refresh,
       `refreshmentPresenter` and `registerNewPresenter:` reconcile with the
       presenter shown, as in HopscotchForHTML5.
     - `Subject presenter` keeps a presenter per window.
     - A toolbar presenter, with buttons labelled in text rather than
       images.
     - A window's title follows its presenter's, and a window that is
       resized lays out again.
     - A press in a window makes it the current one. For that, the
       Dispatcher can tell an observer of a press before it is delivered,
       as a capturing listener does.
   - **4b, tiling.** `Tiling`, `Tile`, `TilingSubject` and
     `TilingPresenter`, and windows embedded in a box (`WindowFragment`,
     `TiledHopscotchWindow`), with splitters drawn on the scene.
5. **Text input.** A single-line text field: caret, selection, keys and
   input methods through `NSTextInputClient`.
6. **An application.** One of the IDE's presenters, ported by changing its
   module, side by side with its browser version. Decided (Gilad,
   2026-12-02): TodoMVC, a whole app. The IDE's own presenters (MinitestUI,
   for one) pull in the IDE's browsing and CodeMirror editors, which wait
   for Emmanuel.

## 4. As built (2026-12-02, uncommitted)

**Step 1.**

- `SceneLayout.ns` (`usingPlatform:sceneTree:`): `Box`, a scene tree group
  (`node`) with a frame, padding, background, border, corner radius,
  clipping and a scroll offset, and flex parameters (`grow`, `shrink`,
  `basis`, `fixedWidth`, `fixedHeight`, `alignItems`, `alignSelf`,
  `justify`); a box holds a text (`text:font:color:`) or boxes in a row, a
  column or a stack. `preferredExtentIn:` measures bottom up;
  `layoutIn:measuring:` places top down: main-axis sizes from basis or
  preferred size, grown by grow or shrunk by shrink times size, placed by
  justification, sized and placed across by alignment. A node is written
  only where its frame, its background, its clip or its text changed, so
  laying out what did not change reports no damage.
  `EastasiaSceneLayoutProbeApp.ns`: 14 checks, on both VMs.
- `HopscotchForScenes.ns` (`usingPlatform:sceneTree:sceneLayout:host:`), the
  fork: `Fragment` (its reconciliation as in HopscotchForHTML5;
  `replaceVisual:with:` replaces a box in its parent box), `LeafFragment`,
  `BlankFragment`, `StaticLabelFragment`, `Composer`, `SequenceComposer`
  with `RowComposer` and `ColumnComposer` (each child's `expansibility`,
  `compressibility` and `size` are its box's grow, shrink and basis, as
  flexbox's were; reconciled positionally), `HolderComposer`,
  `PaddedFrameComposer`, `Presenter` (on `FragmentWithFactories`,
  `FragmentFactory mixinApply: Fragment`, as in HopscotchForHTML5),
  `Subject` (one window's presenter, remade after `updateGUI:` by
  `uiGeneration`), the factory's `row:`, `column:`, `label:`, `blank:`,
  `filler`, `holder:`, `padded:with:`, `nothing`, `textDisplay:` and the
  blanks, `updateAllWindows:`, and `HopscotchWindow openSubject:extent:`: a
  root box holding a content box; with a host, a native window whose
  content is a `SceneView` of the root box, laid out with CoreText's
  metrics; without one, laid out with a recording canvas.
- `EastasiaHopscotchProbeApp.ns`, headless on both VMs: an application's
  subject and presenter, of classes defined on the fork's `Subject` and
  `Presenter` held in slots (the packager's fix of the same day), checked
  frame by frame, then `updateAllWindows:`: the presenter made again and
  reconciled, the label's box reused with the new text.
  `EastasiaHopscotchWindowProbeApp.ns`: the same presenter in a native
  window, checked for ink by region, and the change drawn.
  `eastasia/scripts/scene.sh` runs all three.

**Step 2.**

- **Gestures.** `LeafFragment`'s click is a `mouseDown` then a `mouseUp`
  within the box, as handlers on its box's node, which the scene tree's
  `Dispatcher` reaches (it captures the mouse from the press, so a release
  outside still arrives, and is no click). `onClick:` takes a block of the
  event. `pressedIn:` and `releasedIn:` let a subclass show the press.
- **Widgets.** `ButtonFragment` (a rounded, bordered box, darker while
  pressed, `enabled`), `HyperlinkFragment` (blue text), `CheckboxFragment`
  (a square, blue when checked, and its text; a click anywhere on either
  flips it and runs the action with the new value); the factory's
  `button:action:`, `link:action:`, `checkbox:value:action:`. A change of
  fill is shown at once by `Box restyle`, without laying out again.
- **Refresh.** A reused widget box is rebound to the new fragment's action
  (HopscotchForHTML5 rebinds `onclick`), so an action closing over what its
  presenter computed sees the new presenter's values. An update that
  changes nothing damages nothing.
- **Keyed reconciliation.** `SequenceComposer` reconciles by key when every
  definition, old and new, has a distinct one (a presenter's key is its
  subject), else positionally. By key, each definition is reconciled with
  the old one of its key through `updateVisualsFrom:` (which keeps the box
  if they are of a kind), a new one gets a new box, an old one gone is
  disposed of, and `Box children:` puts the boxes in the new order.
  Reordering boxes is cheap, so `SequencePlanning`'s least moves are not
  copied.
- **Menus.** `Presenter openMenu:` and `openMenuWithLabelsAndActions:`; a
  menu is HopscotchForHTML5's items (`{label. action}` and `#separator`).
  `nativeMenuFor:` makes an `NSMenu` whose items all target one
  `EastasiaHopscotchMenuTarget`, which runs the item's action by its tag;
  `openMenu:forShell:inVisual:` pops it up under the box
  (`Box viewOrigin`). Its `menuAction:` answers nil: the method is void,
  and Eastasia's FFI refuses to answer the host an object that cannot
  cross, even from a void callback.
- `EastasiaHopscotchInteractionProbeApp.ns`, headless on both VMs (16
  checks): a counter's presenter, clicked through a `Dispatcher`: pressed
  look, click, release outside, rebinding, link, checkbox, no damage from
  an update that changes nothing, a keyed column reordered, shrunk and
  grown. Negative controls: positional reconciliation fails the three
  keyed checks; not rebinding fails the rebinding check (the button's
  action sets the count its presenter showed, plus one).
  `EastasiaHopscotchInteractionWindowProbeApp.ns`, in a native window,
  interpreted and compiled (6 checks): posted mouse events on the button
  and the checkbox, checked in pixels; a native menu's items and
  separator, and its item performed as AppKit performs a chosen one.
  Negative control: without `restyle` the press is not drawn. The menu is
  not popped up in the probe, since AppKit's tracking holds the run until
  dismissed by hand.
- Found by the probe: `reconcileKeyed:` sent `isMyKind:`, which is not
  public, to another fragment.

**Step 3.**

- **Wheel events** (SceneTree, SceneTreeCoreGraphics). `Dispatcher
  wheelX:y:at:modifiers:` sends a `scrollWheel` event, with `deltaX` and
  `deltaY` as AppKit's scrolling deltas, to the topmost node under the
  point. A handler that sends the event `pass` lets it bubble on. SceneView
  forwards `scrollWheel:` (a mouse wheel's lines are 10 points). A `Group`
  may have a `hitArea`, where it is hit when no child is: a box is hit
  anywhere in its frame, as an element is, so that a wheel over empty space
  reaches the box that holds it.
- **Boxes that scroll** (SceneLayout). `scrolls` is `overflow: auto`. The
  box knows its content extent. When that is larger than its frame, the box
  clips, and a wheel moves its scroll offset within the content and lays it
  out again. A box at its end, or whose content fits, passes the wheel to
  the next box out that scrolls; a box that can use part of a wheel uses it.
- **In the fork.** Every sequence, and every fragment in one, scrolls, as
  HopscotchForHTML5 gives them `overflow: auto`. The window's content is a
  scrolling column whose presenter is at least the window's height, and
  taller if it needs to be (the page scrolled).
- **Lazy columns.** `LazySequenceComposer` and `LazyColumnComposer`, and
  the factory's `lazyColumnOfSize:elementAt:`, `lazyColumnOf:elementAt:`
  and their `rowHeight:` forms, ported from HopscotchForHTML5 with
  `SequencePlanning windowFor:...` (only that method copied).
  `Fragment mayDerealize` is copied too.
  - The IntersectionObserver is replaced by two box hooks:
    - `measureHook` runs when the box is measured; it measures a row height
      from the first realized row's box and sizes the spacers;
    - `layoutHook` runs when the box is given its frame, after its
      ancestors' frames and offsets are set; it asks `Box visibleSpanFor:`
      where it is seen and moves the window there.
  - Since scrolling lays the scrolled box out again, every scroll moves
    the window. Rows that stay keep their boxes, and rows that may not be
    derealized are pinned and come back in their boxes. No fragment scopes
    (Croquet) yet.
- **Speed.** A layout pass measures each box's preferred extent once
  (`placeIn:`/`preferredIn:`, memoized per pass). Adding, removing or
  reordering children, changing a text, or changing a fixed size forgets
  the memo up the ancestors, since a lazy column changes its spacers and
  rows in the middle of a pass. The Mac canvas caches text metrics as it
  caches lines.
  - A layout that changes nothing went from 5.3 to 1.6 ms (interpreted,
    10000-row lazy column, 300 by 200 window).
  - A wheel of one row, made, sent, laid out and drawn, takes 8.7 ms; the
    drawing alone takes 1.35 ms.
- `EastasiaHopscotchScrollProbeApp.ns`, headless on both VMs (18 checks).
  - It checks boxes that scroll: clipping, clamping, passing, partial use,
    and a wheel over empty space.
  - It checks a lazy column of 10000 rows: only rows near the view are
    made; the content is as tall as all of them; the window follows a
    wheel; rows keep their boxes; a pinned row comes back in its box;
    `updateAllWindows:` remakes the rows shown, in their boxes.
  - Negative controls: without the layout hook, without `pass`, without a
    hit area, and without forgetting the memo on a fixed size, the checks
    go red.
- `EastasiaHopscotchScrollWindowProbeApp.ns`, in a native window,
  interpreted and compiled. Its wheels are CGEvents
  (`CGEventCreateScrollWheelEvent2`, in points), placed at the window's
  point, made into NSEvents and given to the window with `sendEvent:`;
  AppKit routes them to the SceneView. A wheel event made from a CGEvent
  has no window, so its location is read as the window's. Its checks are
  the content's offset, row 100 at the top, the pixels there, and timed
  wheels.
- Found by the probes: a group was hit only where something was drawn, so
  a wheel over empty space went to the root; and the per-pass memo went
  stale when a lazy column resized its spacers mid-pass.

**Step 4a.**

- **The shell.** `HopscotchShell`, with `NavigationHistory` and
  `MultiPageNavigationHistory` (HopscotchForHTML5's; Map and List
  operations written as loops where it used `detect:ifNone:` and `keys`).
  - It has `enterSubject:`, `enterPresenter:`, `goBack`, `goForward`,
    `selectPastIndex:`, `selectFutureIndex:`, `goHome` (`HomeSubject`),
    `showHistory` (`HistorySubject`, a transient presenter that lists the
    pages with links and forget buttons), `refresh` (a new subject on the
    same model), `eraseHistory` and `updateDisplay`.
  - Its visual is a root column: a toolbar box and a content box. The
    content box scrolls, and the presenter shown is laid out at least as
    tall as it.
- **Refresh by registration, as in HopscotchForHTML5.** `updateDisplay`
  shows `currentPresenter refreshmentPresenter`. Registering that presenter
  with the navigator reconciles it with the equal presenter already
  visited, which keeps its boxes. Back and forward do the same, so a page
  comes back as it was left. A presenter's `scrollPosition` is saved
  before the next presenter is made, since `refreshmentPresenter` copies
  it. HopscotchForHTML5 saved it only as the old presenter was replaced,
  after the copy.
- **Presenter and Subject.**
  - `Presenter` gains `=` that asks for compatible windows,
    `creatingWindow`, `isNested`, `isTransient`, `refreshmentPresenter`,
    `refreshmentPresenterOfMyClass`, `presenterForAnotherWindow`,
    `registerNewPresenter:`, `minimalMetapresenter` and `scrollPosition`.
  - `Subject presenter` keeps a presenter per window (`presenterSlotWindow`
    and `otherWindowPresenters`), and gains `freshPresenter` and
    `refreshmentSubject`.
  - The factory gains `enterSubject:` and `enterPresenter:`.
  - `Fragment replaceVisual:with:` does nothing when the two are the same
    box. Before, a presenter reconciled in place replaced its box with
    itself and damaged it.
- **The toolbar** (a `ToolbarPresenter` nested in the shell): ▾ ◀ ▶ ▾,
  a filler, History, ⌂ and ↻. The ▾ buttons pop up the past and future as
  native menus. Glyphs stand where HopscotchForHTML5 shows images, so that
  the toolbar fits a 300-point window; in words it overflowed and scrolled,
  and Refresh was out of sight.
- **`HopscotchWindow`.**
  - Its native window is titled as its presenter.
  - It lays out again when resized: an `NSViewFrameDidChangeNotification`
    observer, a block.
  - A press anywhere in it makes it the current window, through the
    Dispatcher's new `beforePress` (seen before a press is delivered, as a
    capturing listener is).
  - Without a host it has a Dispatcher of its own (`dispatcher`).
  - `close` takes it out of the windows.
- `EastasiaHopscotchShellProbeApp.ns`, headless on both VMs (17 checks).
  - It checks the toolbar, a link, back (the page in its boxes), forward,
    and back again (the page scrolled where it was left).
  - It checks history (listing, transient, its links), home and refresh.
  - With two windows on one subject, it checks that each has its own
    presenter and boxes, and its own presenter of a subject the page keeps
    and nests; that `updateAllWindows:` updates both; that a press makes a
    window current; and that a closed window is gone.
  - Negative controls: one presenter per subject rather than per window
    fails the nested-presenter check; no `beforePress` fails the press
    check; no save of the scroll position before an update breaks the
    scroll probe's update.
- `EastasiaHopscotchShellWindowProbeApp.ns`, native, interpreted and
  compiled (9 checks).
  - The title follows a posted click on a link, and one on back.
  - After `setContentSize:` the window lays out for its new extent, and
    the toolbar's last button and a right-aligned label are drawn at the
    new right edge.
  - A second native window opens, and a posted press in either window
    makes it current.
  - Negative control: without the resize observer, three checks fail. Ink
    is counted only where pixels are opaque, since an undrawn view is
    transparent, not dark.
- The earlier native probes now measure from the content box's origin,
  under the toolbar.

**Step 4b.**

- **Embedded windows.** `EmbeddedHopscotchWindow` is a shell whose root box
  is in a box of another window's page, which lays it out. When what it
  shows changes, it lays itself out again within the frame it was given
  (`root relayout`). `moveInto:` moves its root box into another box.
  `exit` (now on every shell) takes a window out of the windows.
- **Tiling.** `Tile`, `Tiling` (split, close, close all but),
  `TilingSubject`, `TilingPresenter` and `TiledHopscotchWindow`, as in
  HopscotchForHTML5. Fragments: `SplitFragment` (a row or column of two
  equal boxes, `flex: 1 1 0`, with a one-point grey line between),
  `TiledWindowFragment` (a box holding its tile's window, made when the
  tile is first shown and moved there afterwards; the tile, not the
  fragment, owns the window), and `TileAreaFragment`.
  - The tile area is no taller than the content without being told to: a
    tile's window wants only its toolbar's height, since its content box's
    basis is 0.
  - The tiling keeps the windows, so a tile's window keeps its history and
    its scroll position as tiles are split and closed. The page's Back
    shows it undivided, in its boxes; Forward shows the same tiles again.
- **The toolbar.** Both toolbars have split buttons (◫ side by side,
  ⊟ stacked), and a tile's toolbar adds close (✕). The page's buttons
  divide the page, or split its focused tile; a tile's split or close that
  tile. Toolbar buttons are `narrow` (4 points beside the glyph), and
  history is ☰, so that a tile's toolbar fits a tile.
- **Focus.** A press makes the innermost window under it current
  (`shellUnder:`, found from the pressed node up to a window's root box),
  and a tile's window then makes its tile the focused one. This stands in
  for HopscotchForHTML5's capturing listeners.
- **Menus from a tile** pop up in the native window that shows the tile
  (`topWindowOf:`).
- **Found and fixed on the way.**
  - The recording canvas measured a string's UTF-8 bytes as characters, so
    glyphs (three bytes each) were three times too wide headless. It now
    skips continuation bytes.
  - The kernel's `Fraction` has no `//` (`NumberFloorDivide failed:
    wrongKind`). A split shares a height in halves, so a lazy column in a
    stacked tile hit it in `SequencePlanning windowFor:`. The lazy column
    now gives that method Floats; the kernel is not changed.
- `EastasiaHopscotchTilingProbeApp.ns`, headless on both VMs (12 checks).
  - Splitting: two tiles, each a window with its own presenter and boxes,
    sharing the width with the line between.
  - Navigation: a link in a tile, and the tile's own back.
  - A wheel over a tile scrolls it only; a press focuses a tile.
  - A tile's stacked split, and closing it: the tile split from keeps its
    window and scroll position.
  - The page's back (undivided, in its boxes) and forward (the same tile
    windows), and `updateAllWindows:` reaching every tile.
  - Negative controls: making the outer window current fails the focus
    check; a fragment that ends its tile's window fails three checks.
- `EastasiaHopscotchTilingWindowProbeApp.ns`, native, interpreted and
  compiled (4 checks). A posted click splits the window: both tiles are
  drawn, with the line between. A wheel (a CGEvent) over the right tile
  scrolls it only. Its ✕ closes it: the left tile takes the width, and the
  line is gone. Negative control: an unfilled line fails.

**Step 5.**

- **Text input in the scene tree.**
  - The Dispatcher keeps the focus (`focus:` sends the old node a blur and
    the new one a focus), and a press outside the focused node takes the
    focus away, as a click outside an input does.
  - It sends the focused node text (`text:`), editing commands named as
    the input system names them (`command:`, such as deleteBackward:,
    moveLeft:, insertNewline: and copy:) and an input method's marked text
    (`markText:selected:`, `unmarkText`).
  - It asks the focused node an input method's questions (`ask:` for
    selectedRange, markedRange, hasMarkedText and caretRect); the handler
    answers by setting the event's answer.
  - `wantsText` tells whether the focused node takes text, and each event
    knows its dispatcher.
- **The scene view** (SceneTreeCoreGraphics) is an `NSTextInputClient`.
  - While the focused node takes text, a key goes through
    `interpretKeyEvents:`. The input system's `insertText:`,
    `doCommandBySelector:` and marked text go to the dispatcher, and its
    questions are answered by the focused node; `firstRectForCharacter-
    Range:` converts the caret's rectangle to the screen.
  - Command-key shortcuts (copy:, cut:, paste:, selectAll:, undo:), which
    the input system leaves to menus, become commands.
  - Ranges are in characters: UTF-16 units only within the Basic
    Multilingual Plane.
- **Boxes** (SceneLayout) gain an `underlay`, a group drawn under their
  text, and an `overlay`, drawn over everything they hold.
- **The text field** (the fork). `TextEditorFragment`, `TextFieldFragment`
  and `SearchFieldFragment` keep HopscotchForHTML5's protocol (`text:`,
  `acceptResponse:`, `changeResponse:`, `cancelResponse:`,
  `textBeingAccepted`, `defaultAcceptResponse`), and the factory has
  `textField:onAccept:`. A `FieldEditor` does what the input element did.
  - A bordered box, blue while focused, holds a line box. The line is as
    tall as the font's lines whatever the text, since CoreText measures an
    empty string as nothing. The selection is drawn under the text; the
    caret and an input method's underline over it.
  - It edits by character: a String's elements are its UTF-8 bytes, so
    offsets stay at characters' starts. It has insertion, deletion,
    movement and selection by keys and by the mouse, select all, copy, cut
    and paste (line breaks become spaces), Enter to accept and Escape to
    cancel, in every field. It scrolls sideways to keep the caret in view.
  - Typing that was not accepted is kept when the fragment is made again
    with the same text; such a field has pending changes, and a lazy
    column will not derealize it.
- **The clipboard** is the module's `copyToClipboard:` and `clipboardText`:
  an `NSPasteboard` (`pasteboard`, the general one unless set, as the
  probes set a private one), or, without a host, a String of the module's
  own. The pasteboard type is written out as `public.utf8-plain-text`:
  `global at: 'NSPasteboardTypeString'` answers undefined unless AppKit's
  constants are loaded.
- **Found on the way** (for Eastasia's FFI): the process stopped with a
  trap when `setString:forType:` was sent with `global at:
  'NSPasteboardTypeString'`. That name is undefined until AppKit's
  BridgeSupport is loaded (`global framework: 'AppKit'`, by design), and
  the FFI passed the undefined Alien as nil, so AppKit called
  `CFEqual(NULL)` and CoreFoundation halted (`brk`). It was not an
  Objective-C exception, and not a matter of callbacks: the same call made
  directly traps too. The fix, an error at the call for an undefined
  argument, is made in Eastasia's FFI (EASTASIA_FFI_DESIGN_2026-12-02.md
  section 12).
- `EastasiaHopscotchTextProbeApp.ns`, headless on both VMs (19 checks).
  - Focus and blur; typing; typing kept through an update; Enter and
    Escape; selection and deletion.
  - A two-byte character, with its ranges in characters; marked text and
    its replacement; copy, cut and paste.
  - The mouse placing the caret and selecting; scrolling to the caret;
    the focus moving between fields and away.
  - Negative controls: ranges in bytes, an update that resets the text,
    and no blur on a press outside each make checks fail.
- `EastasiaHopscotchTextWindowProbeApp.ns`, native, interpreted and
  compiled (8 checks).
  - A posted click focuses the field, and the caret is drawn.
  - Real key events sent to the window give insertText: and
    deleteBackward: through `interpretKeyEvents:`, and Return accepts.
  - Command-A selects all, drawn as a selection, and Command-C copies to a
    private pasteboard.
  - The view is sent what an input method sends: marked text,
    `hasMarkedText`, `markedRange`, `firstRectForCharacterRange:` and
    `insertText:`.
  - Negative control: keys that do not go through the input system fail
    four checks.

**Step 6.**

- **TodoMVC (`TodoMVC.ns`) runs on the fork unchanged.** It takes
  `p collections` and `p hopscotch core Presenter`/`Subject`. Porting it is
  giving it a platform whose `hopscotch` is HopscotchForScenes (a
  `ScenesPlatform` of two slots, in the app).
- **What the fork needed for it:**
  - `core` (the module itself, as HopscotchForHTML5's is);
  - `RadioButtonFragment` and `radioButton:value:group:action:`: a round
    checkbox that a click chooses and does not unchoose, with the
    application re-rendering the group; a `Holder` value is not supported;
  - `codeMirror:`, which here answers a one-line `TextEditorFragment` with
    the editor's protocol (TodoMVC uses it as a line editor); real code
    editing is Emmanuel's.
- **`EastasiaTodoMVCApp.ns`**, run by `eastasia/scripts/todomvc.sh`, is the
  application, to use by hand and set beside the browser version (TodoMVC
  in the IDE).
- `EastasiaTodoMVCProbeApp.ns`, headless on both VMs (8 checks).
  - Two todos typed and entered, the input emptied each time.
  - A todo completed by its checkbox; the three filters.
  - A todo edited in place (its button, then the editor, Enter).
  - Clear Completed.
  - Negative control: an editor whose `text:` does not reach the field
    leaves the input unemptied, and fails three checks.
- `EastasiaTodoMVCWindowProbeApp.ns`, native, interpreted and compiled
  (3 checks): todos typed with key events through the input system, a
  posted click on a checkbox (drawn checked) and on a filter. It writes
  `eastasia/target/scene/todomvc.png`, a picture of the window.
- **Seen in the picture:**
  - the toolbar's glyph buttons are not all of one height, since the fonts
    that supply the glyphs have different metrics;
  - TodoMVC's footer row puts its count against the first filter, as it
    has no gap there.

Not yet:
- multi-line text and code editing (Emmanuel's, EASTASIA_DESIGN
  section 10.4), and with it the IDE's own presenters;
- `Holder` values (ducts) for checkboxes and radio buttons;
- toolbar buttons of one height;
- undo;
- a blinking caret;
- word movement and double-click selection;
- tabbing between fields;
- the keyboard's tiling commands;
- dragging the line between tiles;
- `WindowFragment`;
- help;
- removing a closed native window from the windows;
- showing whether back and forward are possible;
- hover and drag gestures, scroll bars, lazy rows of varying heights;
- making a wheel cheaper;
- a popped-up menu tried by hand.
