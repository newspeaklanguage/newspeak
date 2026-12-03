# Hopscotch for scenes: the native fork, design

Draft, 2026-12-02; steps 1 and 2 built (section 4). The fourth stage towards a native Hopscotch on Eastasia,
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
5. **Text input.** A single-line text field: caret, selection, keys and
   input methods through `NSTextInputClient`.
6. **An application.** One of the IDE's presenters, ported by changing its
   module, side by side with its browser version.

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

Not yet (step 3 and on): scrolling, the toolbar and navigation, resizing a
window (the layout is for its first extent), several windows (a subject
keeps one presenter), a popped-up menu tried by hand, hover and
drag gestures.
