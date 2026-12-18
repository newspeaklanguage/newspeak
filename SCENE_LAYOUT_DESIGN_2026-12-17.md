# SceneLayout as a layout layer of its own: design

Draft, 2026-12-17. Asked by Gilad after a run of native layout bugs fixed one
at a time: "SceneLayout should be a robust layer independent of Hopscotch.
Hopscotch should not need to be involved in how its visuals are physically
laid out, any more than it was with HTML, or back in the day, with Squeak
morphs (which Brazil handled)."

This replaces the layout half of `HOPSCOTCH_FOR_SCENES_DESIGN_2026-12-02.md`
(section 2, "`SceneLayout.ns`, the layout engine"). The scene tree
(`EASTASIA_SCENE_TREE_DESIGN_2026-12-02.md`) is unchanged; the fork's upper
layer (presenters, subjects, the fragment factory, keyed reconciliation of
fragments) is unchanged but for the parts this design takes away from it.

## 1. The goal, as a contract

Hopscotch on the web never computed a frame. A fragment made a DOM element,
set CSS properties on it (`display: flex`, `flex-grow`, `overflow: auto`,
padding, fonts) and put it in its parent; the browser laid out, wrapped
text, scrolled, clipped and redrew, whenever and however the tree had
changed. Hopscotch on Squeak did the same through Brazil's morphs. The
native fork must have the same division of labour:

- **Hopscotch says what, never where.** A fragment makes a box, sets its
  declarative properties, and puts it in its parent box. It never reads or
  sets a frame, never measures, never asks for a layout, never places a
  child.
- **SceneLayout owns where.** Any change to the box tree or to a box's
  properties invalidates what it affects; the next layout (before the next
  drawing, or at once when a query needs it) lays out exactly that, in one
  pass, to the same result however the tree got there.
- **Queries are the only way back.** What an editor or a menu needs to know
  about geometry (where is this box in the view, where is offset 17 of this
  text, which offset is under this point) it asks SceneLayout, which lays
  out first if anything is pending, as the DOM does for
  `getBoundingClientRect`.

SceneLayout is tested and specified on its own (section 6), with no
Hopscotch loaded, as Brazil could have been and CSS is.

## 2. What is wrong now, and why patching cannot converge

The bugs found 2026-12-16/17 (`reference_kept_amplet_box_stolen`, commits
`f85b516b`, `dbc16877`, and the uncommitted toggle fix) and the one reported
after them (the raw view of a transcluded document leaves the live view's
text where the whole editor was; not traced) are all instances of five
structural faults. Each fix so far patched an instance.

1. **Sizes are measured without the width they will get.** A box is asked
   its preferred extent with no constraint (`preferredIn:`). Wrapping text
   has no answer to that, so `RichTextFragment` guesses (`width min: 480`),
   learns its real width in `layoutHook`, changes its `fixedHeight:`, and
   asks for another pass (`relayoutAfterPass:`). Whatever was measured from
   the guess is wrong until some later pass, if one comes: an inline editor
   keeps the extent it had when its paragraph was built; a document's
   `page: '400px'` has no way to reach its text (Example Zero wraps at
   470-510 points); a pane that is halved by a raw view does not halve its
   content. CSS's essential rule, that a containing block's width flows
   down before anything below it is sized, was not carried over.
2. **Text is not SceneLayout's.** A `Box` holds at most a one-line label.
   Every paragraph (`RichTextFragment`), every text field and code editor
   (`TextEditorView`) is laid out by Hopscotch, through `TextLayout`, inside
   `measureHook`/`layoutHook` blocks. So Hopscotch is a layout engine too,
   and the hardest part of layout (wrapping, inline objects) lives in the
   layer that was supposed to have none.
3. **Inline objects are not children.** An amplet, an editor or a button in
   a paragraph is measured once when the paragraph is built and placed by
   the paragraph as it draws. No general mechanism sees it: not
   relayout, not remeasure, not reconciliation, not damage. Each bug in it
   needed its own special case (`reflowInlines`, `placeInlinesIn:`).
4. **Layout is not a function of the tree.** Hooks change sizes in the
   middle of a pass; passes are re-run up to ten times (`runAfterLayout`);
   clients call `relayout` on some box (11 call sites in
   `HopscotchForScenes`, plus `relayoutAfterPass:`, `relayoutFrom:`,
   `afterLayout:`); a change that nobody follows with a relayout is not laid
   out at all. The result depends on order and on who remembered to ask.
5. **The tree's own invariants are not kept.** `Box>>add:` and
   `children:` set the new parent but leave the box in its old parent's
   children, so one box can be held by two parents (how a kept amplet's box
   was stolen into a throwaway tree); no box clips unless asked, so a
   background image spills onto what follows it.

Counted in `HopscotchForScenes.ns`: 8 `measureHook:`/`layoutHook:`
blocks, 8 uses of `relayoutAfterPass:`, `relayoutFrom:` or `afterLayout:`,
11 explicit `relayout`s, and fixed sizes set from measurements (as opposed
to fixed by design, a checkbox's 14 points) in `RichTextFragment`,
`TextEditorView`, `PictureFragment`, `LazySequenceComposer` and
`CodeEditorFragment`; 16 classes touch layout in all. Each is a place where
Hopscotch does layout, and each is where the next bug will be.

## 3. The layout model

### 3.1 The protocol: constraints down, sizes up, the parent places

The model of CSS's block and flex layout and of Flutter's box protocol, the
two systems that compose arbitrarily deep without second passes:

```
layout(b, c) -> s        c = {minW. maxW. minH. maxH}   (maxW, maxH may be infinite)
                         s = {w. h. baseline}: s satisfies c, minW <= w <= maxW, minH <= h <= maxH;
                         baseline is the distance from the top to the box's first baseline
                         (nil for a box with no text), as CSS's and TeX's boxes have one
place(b, child, o)       the parent sets the child's origin o, in its own coordinates,
                         after layout(child, c') has answered the child's size
```

Rules every box kind obeys:

- **(L1) Determinism.** `layout(b, c)` depends only on `c`, `b`'s
  properties and its subtree. It never reads its own frame or an ancestor's.
- **(L2) One call per pass per constraint.** A parent may ask a child's
  size under more than one constraint while deciding (a row's intrinsic
  widths, below); each answer is cached by `(b, c)` until `b` is
  invalidated. A child is laid out with the constraint it is placed under.
- **(L3) Sizes satisfy constraints.** If content does not fit, the box is
  still its constrained size and its content overflows, which its
  `overflow` property decides (3.4).
- **(L4) Placement is the parent's.** A box never sets its own origin.
- **(L5) Intrinsic sizes for the cases that need them.** `minIntrinsicWidth(b)`
  and `maxIntrinsicWidth(b)` (the narrowest it can be without overflowing
  its unbreakable content; its width with no wrapping at all), and
  `heightForWidth(b, w)`. Rows, shrink-wrapped boxes and tables use them,
  as CSS's min-content and max-content; they are cached as layout is.
- **(L6) Baselines are part of a size.** A box that holds text reports its
  baseline; a `TextFlow` places an inline child on the line's baseline by
  the child's own baseline (CSS's `vertical-align: baseline`), and a row can
  align its children's baselines (`align-items: baseline`). Section 9 says
  why this is in the protocol from the start.

### 3.2 Box kinds

What Hopscotch uses, and no more. Each is a set of rules on top of 3.1,
stated as the CSS it stands for, so that the web version is the
specification of what the native one shows.

| Kind | CSS it stands for | Lays out its children |
|---|---|---|
| `Flex` (row, column) | `display: flex` with `flex-direction`, `flex-wrap`, `justify-content`, `align-items`/`align-self`, `flex-grow`/`-shrink`/`-basis` | main axis: basis or intrinsic size, grown or shrunk by weight within the main constraint; cross axis: stretched or aligned within the cross constraint |
| `Stack` | children `position: absolute; inset: 0` over one another | every child with the box's own constraint, at the origin |
| `TextFlow` | a block of inline content: styled runs, `text-align`, `line-height`, inline-blocks | breaks lines at the width constraint (`maxW`); each inline child laid out with `{0. maxW. 0. ∞}` and placed on its line's baseline |
| `Label` | a single line of text, `white-space: nowrap` | none |
| `Image` | `<img>` with `object-fit: contain` and an aspect ratio | none; its size from the constraint and the ratio |
| `Viewport` | a lazy list: `overflow: auto` over rows made on demand | the rows its scroll offset shows, from a row provider (3.5) |
| `Custom` | a canvas element | none; draws into its frame (a caret layer, a colour swatch) |

Properties every kind has, as CSS has them on every element: padding,
margin, border (width, colour, radius), background (colour, image with a
fit), `width`/`height` (fixed), `min-`/`max-width`/`-height`, aspect ratio,
`overflow` (visible, clip, scroll), and an `underlay` and `overlay` group
(drawn under and over what the box holds, in its coordinates, for marks:
selection, caret). `page: '400px'` is `max-width: 400` on the document's
box, and nothing else.

### 3.3 Text belongs to SceneLayout

`TextFlow` takes `TextLayout`'s `StyledText` and `Paragraph`, which move
under SceneLayout (as a module it uses, or folded into it: open question
7.1). Hopscotch hands a `TextFlow` its runs, styles and inline child boxes
and nothing else. Line breaking happens in `layout(flow, c)`, at `c maxW`,
once; the height follows; there is no `wrapWidth`, `layoutWidth:` or
`fixedHeight:` from outside. A run's action (a link, a note's marker) is a
property of the run that SceneLayout reports with the hit
(`hit: p` answers the box, and for a `TextFlow` the character offset and the
run), so the character-versus-caret distinction fixed in `dbc16877` is
SceneLayout's, once.

Editing (`TextEditing`) stays a client: it owns the text, the caret and the
undo history, and asks a `TextFlow` the geometry questions in 3.6.

### 3.4 Overflow and clipping

`overflow: visible` (the default, as in CSS) lets content paint outside;
`clip` clips to the padding box; `scroll` clips and scrolls, as `scrolls`
does now. A background image is drawn within the box's border box, never
at its natural size beyond it (the Example Zero spill).

### 3.5 Lazy lists

The `Viewport` box takes a provider: a count, an estimated row extent, and a
block that makes the box for row `i`. From its constraint and scroll offset
it decides which rows show, asks the provider for those not yet made, keeps
measured extents to correct its estimate, and lays them out; the spacers,
`visibleSpanFor:` and the `measureHook`/`layoutHook` pair in
`LazySequenceComposer` go away. `SequencePlanning`'s window arithmetic,
already DOM-free and tested, moves under it. (On the web, Hopscotch computes
the window itself from `getBoundingClientRect`; this is the one place the
native fork does better by moving logic down.)

### 3.6 Queries

The only geometry that leaves SceneLayout, each answered after any pending
layout is done:

- `frameOf: b in: v` (a box's rectangle in the coordinates of `v`, the view
  by default), `visibleRectOf: b`, `scrollIntoView: r of: b`;
- `hit: p` (the topmost box under a point, with the offset and run for text);
- on a `TextFlow`: `caretRectAt: k`, `rectsFrom: a to: b`, `offsetAt: p`
  (nearest boundary, for carets) and `characterAt: p` (under the point, for
  clicks), `lineOf: k`, `offsetInLine:atX:`, `lines`.

`AmpleforthScene` uses exactly these today through
`laidOutParagraph` and `surface originOf:` (about 30 sites); they become
calls on the flow box, and `laidOutParagraph` is no longer exposed.

### 3.7 Zoom (added 2026-12-18, for slides)

A slide on the web is a canvas 1080 CSS pixels wide (at least 675 high),
zoomed to the width it has, never above 1 (`zoom` on the slide element), so
that its text, images and layout shrink together. Natively a box may be
**zoomed**: given a natural width `w` (`zoomWidth: w`), it lays its content
out as a stack whose width is exactly `w`, and draws it scaled by
`s = min(1, maxWidth / w)` of the constraint it is given (1 when there is no
bound); it takes `s` times its content's size in its parent. Heights in its
constraint are divided by `s` on the way down. It has no padding of its own
(a zoomed box wraps the box that has the slide's padding and background), so
that everything it holds is scaled alike.

The scale lives where the scroll offset already does: in the transform of
the box's inner group, which maps its children's coordinates to its own.
Children keep their frames in unscaled coordinates; drawing, hit-testing
and damage go through the scene tree's transforms and need nothing new.

What does not go through transforms today is `viewOrigin`, which adds
frames and scroll offsets, and the clients that add a rectangle to it (an
input method's caret rectangle, scrolling a caret or a block into view, a
menu's anchor, Ampleforth's marks and its point-to-place arithmetic in the
surface's coordinates). Two queries replace that arithmetic:

- `transformTo: ancestor` (an `Affine` from the box's coordinates to the
  ancestor's; to the view with nil), of which `viewOrigin` is the image of
  the origin;
- `rect: r in: ancestor` (a rectangle in the box's coordinates as it is in
  the ancestor's: scaled and moved; zoom never rotates, so it stays a
  rectangle).

The checks (6.1) compare a zoomed box's child with the box's size divided by
its scale. A scrolling box inside a zoomed one scrolls in its own
(unscaled) units; scrolling into view converts the distance with the scale.

## 4. Invalidation and timing

- **Every mutation invalidates.** Adding, removing or reordering children,
  and setting any property that can change a size, marks the box as needing
  layout and its ancestors as needing it too, up to the first ancestor
  whose size cannot change with it (a relayout boundary: a box with a fixed
  width and height, a scroll viewport's content, the window's root). A
  property that changes only how a box draws (a colour) damages it without
  invalidating layout.
- **Layout runs once per turn, before drawing.** The window's scene asks
  SceneLayout to settle before it draws; SceneLayout lays out the dirty
  boundaries from the top down. A query (3.6) settles first. Nobody else
  ever asks.
- **Idempotent.** Laying out a settled tree again changes no frame. This is
  checked (6.1), not assumed.
- **The tree is a tree.** Adding a box that has a parent removes it from
  that parent first (as the DOM's `appendChild` moves a node). A box with
  no parent has no frame, and a query on it says so rather than answering
  stale numbers.
- **Damage stays as it is:** a node is written only where its frame or
  appearance changed, so drawing remains incremental.

## 5. What Hopscotch keeps, and what it gives up

Hopscotch keeps what it had on the web: which fragment is which across a
refresh (`updateVisualsReusingFrom:`, keyed sequences), and the mapping from
a fragment to a box kind and its properties.

It gives up:

- every `measureHook:`, `layoutHook:`, `fixedWidth:`/`fixedHeight:`
  computed from a measurement, `relayout`, `relayoutAfterPass:`,
  `relayoutFrom:`, `afterLayout:`, `preferredIn:`, `placeIn:`, frame read
  (section 2's count);
- `RichTextFragment`'s paragraph building, wrapping and inline placement
  (it becomes: make a `TextFlow`, give it runs and inline boxes);
- `TextEditorView`'s line boxes (it becomes a `TextFlow` with a caret
  overlay, its editor asking 3.6's questions);
- `LazySequenceComposer`'s window and spacers (it becomes a `Viewport` with
  a provider);
- `PictureFragment`'s aspect hook (an `Image` box);
- the reconciliation patches that only kept the box tree consistent
  (`keepOwnChildren:`): with 4's tree invariant, `updateVisualsFromSameKind:`
  only updates a box's properties and its children list from its fragment's
  children, as on the web it updates an element's attributes and children.

And one ordering rule, from the stolen-box bug: a fragment's box is made when
the fragment is first shown, after reconciliation has decided it is new, not
eagerly by whoever builds a rendering (`AmpleforthScene viewOf:` today).

`HopscotchForScenes` should end with no use of `frame`, and the checks in 6.3
should be able to say so.

## 6. Checking it

### 6.1 Invariants, checked after every settle in tests (and on demand in the IDE)

- every box in a shown tree has a frame, and its node is in its parent's
  node;
- every box has one parent, and is among that parent's children;
- a child's frame lies within its parent's content box, unless the parent's
  overflow is visible and the child is declared to overflow, or the parent
  scrolls;
- settling a settled tree changes no frame (idempotence);
- laying out a tree from scratch gives the same frames as reaching the same
  tree by any sequence of mutations (path independence);
- every inline child of a `TextFlow` lies on a line of it.

### 6.2 SceneLayout alone

A probe application (`EastasiaSceneLayoutProbeApp` grows) with: each box
kind's rules from 3.2, compared against the browser laying out the same tree
as HTML and CSS (a small generator writes both; the browser's frames are
recorded once as the expected values); randomised trees and random mutation
sequences checked against 6.1; text flows with inline children that change
size; viewports scrolled to random offsets.

### 6.3 Hopscotch on top

The corpus: the user manual, its transcluded documents, the IDE's own
pages. Headless, open each, then apply random sequences of the interactions
that broke today: notes, citations, references, toggles, raw view on and off,
window resizes, typing. After each, 6.1 holds and nothing raises. A
regression of any bug in section 2 is a failing check, not a picture someone
has to look at. And a grep: no layout selector of section 5 in
`HopscotchForScenes.ns`.

## 7. Open questions

1. **Does `TextLayout` fold into SceneLayout, or stay a module it uses?**
   Decided (Gilad, 2026-12-17): it stays a module of its own, which also
   suits mathematical layout later (section 9); only SceneLayout makes
   `Paragraph`s for boxes.
2. **How much CSS.** Proposal: exactly 3.2's properties; percentages, grid,
   floats, `position: absolute` beyond `Stack` only when a presenter needs
   them. Margins are new (Hopscotch pads today); worth having because
   documents' block spacing is margins on the web.
3. **Settling when there is no drawing** (headless tests, a hidden window):
   the query rule (3.6) covers it; tests call `settle` explicitly.
4. **The Box API.** Keep the class name and the property selectors that do
   not change meaning (`direction`, `grow`, `padLeft`, ...); remove the
   layout entry points from the public protocol so a client cannot call
   them. Hot-loading: SceneLayout's classes are re-parented or reshaped, so
   this lands with a rebuild and a fresh image (CLAUDE.md, "Rebuilds").
5. **Performance.** Today a layout that changes nothing takes 1.6 ms
   interpreted. With relayout boundaries and the `(box, constraint)` cache,
   a keystroke should lay out one paragraph and its ancestors' positions
   only. To be measured before and after (step 1 records the baseline).

## 8. Steps

Each step lands with its checks green and the native IDE usable; nothing
waits for the end to be testable.

1. **The checks first, against today's code.** 6.1's invariants as a
   checker over a box tree; 6.3's corpus driver (headless, from the native
   IDE's test hooks or a probe app). Record what fails now: that list is
   the measure for the steps that follow, and the bug list that today
   exists only as screenshots. Record layout timings.
2. **The tree invariant and automatic invalidation** in SceneLayout (4):
   one parent per box; every mutation marks dirty; the scene settles before
   drawing. Hopscotch's `relayout` calls become no-ops, then are removed.
3. **The constraint protocol** (3.1) for `Flex`, `Stack`, `Label`, `Image`;
   `min`/`max` sizes, margins, overflow and background fitting (3.4).
   `fixedWidth:`/`fixedHeight:` stay as properties, never as measurement
   results.
4. **`TextFlow`**, with inline children and 3.6's text queries;
   `RichTextFragment` and `TextEditorView` become clients of it;
   `AmpleforthScene` moves to the queries. The largest step.
5. **`Viewport`** for lazy lists (3.5).
6. **Remove the hooks** from SceneLayout's public protocol; 6.3's grep
   passes; `HopscotchForScenes` keeps no layout code.

**Step 1, first results (2026-12-17, today's code with the uncommitted
`placeInlinesIn:` toggle fix).** Built: `SceneLayout violationsIn:inlines:`
(kinds `unlaid`, `parent`, `outside`, `spill`, `unsettled`; inline boxes
are given by their host, since they are not children),
`HopscotchShell layoutViolations`, and the native IDE's `--checkLayout`
step, which also times a relayout of the window. Three scenarios on the
user manual (outer note and citation; Example Zero's toggle, its note, the
toggle again; the toggle and the raw view), checked after every step:

- The manual as loaded: 7 violations. One inline (the nested editor inside
  "Live: An E_mmanual") lies outside its host paragraph; six boxes spill,
  all of them the two transcluded editors with backgrounds (Example Zero,
  `i12`, and `i22`) and their background pictures, drawn at their natural
  size beyond their boxes.
- Opening Example Zero's toggle: Example Zero's editor (`i12`) is then
  outside its host paragraph, and the manual's content column spills
  because of it, from then on (10 violations), through the note, the
  toggle closed again, and the raw view. The paragraph never gives the
  editor the room it now needs.
- In one run the first check after the toggle found 29 `unsettled` boxes
  (the toggle's subtree not where a layout puts it); in the next run, the
  same steps found none. The result depends on timing: deferred passes
  (`relayoutAfterPass:`, `afterLayout:`) had or had not run by then. That is
  fault 4 of section 2, measured.
- The raw view report (text under "Sections" starting left of the live
  view): that text is the manual's own, below the editor; Example Zero's
  background picture, unclipped, hangs down under it (`spill`), so it looks
  like part of the live view. Fault 5, not a width.
- A full relayout of the manual takes 38-85 ms (Eastasia, JIT): the
  baseline for section 7.5.

**Step 2, done (2026-12-17, committed with step 1 as `8e1d19e7`).** In SceneLayout: a box has one
parent (`add:`, `children:` and `replace:with:` take a box from its old
parent first, `detach`/`forget:`); every property is a setter that
invalidates (layout properties) or redraws (fill, border, radius); every
mutation goes through `invalidate`, which marks the outermost box dirty
and tells its owner once (`whenInvalid`); `settle` lays the tree out while
it is dirty (ten rounds at most), and does nothing within a pass; `frame`
is a query and settles first. The settle point on the Mac is a main run
loop observer (`kCFRunLoopBeforeWaiting`, order 0, ahead of Core
Animation's commit), added by `SceneTreeCoreGraphics beforeDisplay:`: it
runs after every turn's events and timers, before AppKit draws. Tried
first and dropped: `NSView>>layout` and `viewWillDraw`, which AppKit never
sent to this view (no Auto Layout; layer-backed). Headless windows settle
on a zero-delay timer. In `HopscotchForScenes`: all 11 explicit
`relayout`s are gone; the hook-driven texts (`TextEditorView show`,
`relayoutFrom:`, `relayoutAfterPass:`) say `invalidate` instead, until step
4 takes their text away; `laidOutParagraph` settles first, as a query.

Checked: the Hopscotch probes (headless and in windows), the native
editing probes on all three VMs, the Emmanuel suites and the typechecker
baseline pass; the scenarios of step 1 find no `unsettled` box in any
check (the timing-dependent result is gone), and the same `outside` and
`spill` violations as before, which are steps 3 and 4's. Clicks got
faster (a citation 227 to 118 ms); the relayout timed by `--checkLayout`
went from 38-85 to 7-9 ms, but that figure no longer includes the extra
passes the old `afterLayout:` chains ran inside it, so it is not a like
for like comparison.

**Step 3, done (2026-12-17, committed as `71095d4c`).** In SceneLayout: `Constraints`
(a minimum and a maximum width and height, nil for no bound) go down,
sizes come up (`Box sizeWithin:measuring:`), cached for each constraints
until the box is invalidated (L2), and a parent places each child at a
size it measured it at (L4). One routine per kind (`arrange:measuring:`:
`arrangeLine:`, `arrangeWrapped:`, `arrangeStack:`) both measures a box
and places its children, so a box is placed as it was measured (L1). A
column knows its width before its children's heights; a row measures its
children with no bound across and takes its height last, from them at
their final widths. A wrapping row's height follows from its width in one
pass (its `wrapHeight` second pass is gone). New properties: `minWidth:`,
`maxWidth:`, `minHeight:`, `maxHeight:`, the four margins; `fixedWidth:`
and `fixedHeight:` are CSS's width and height (a fixed size across is not
stretched), all giving way to the parent's constraints (L3). New kinds of
content: a *sizer* (a leaf's own measure, given its constraints: a text
laid out to a width) and an *image* (`image:size:`, its aspect kept, never
wider than it is). A background image (`backgroundImage:`) is clipped to
its box (3.4). `baseline` answers a box's first baseline (L6), not yet
used. Layout is incremental (section 4): a box nothing invalidated, given
a frame of the size it had, is only moved; `relayout` (the checks) still
lays out everything. Scrolling no longer lays out what it scrolls: only
what follows scrolling (`followsScroll:`, a lazy list, until step 5's
Viewport) and the boxes between. In `HopscotchForScenes`: a rich text, a
text field's lines and a picture are measured by a sizer or as an image,
not by hooks that set `fixedWidth:`/`fixedHeight:` and ask for another
pass; a document's backdrop is a background image.

Checked: the Hopscotch probes (headless and in windows, the layout and
wrap probes unchanged), the native editing probes on all three VMs, the
Emmanuel suites and the typechecker baseline pass. The scenarios of step
1: 4 violations as loaded (was 7) and 7 after the toggle (was 10); every
`spill` of a background picture is gone, and with it the raw view report
(the picture no longer hangs under the text below the editor). What is
left is one fault: an editor inline in a paragraph (Example Zero, and the
editor in "Live: An E_mmanual") is measured with no width and does not
fit its line, which is step 4's (a `TextFlow` lays out its inline
children at its width). Timings: clicks as before (70 to 115 ms); ten
wheel events 26 to 37 ms (were about 490 at the start of this step,
when each event laid out everything it scrolled); a forced relayout of the
whole manual (2381 boxes, every size from the cache) 48 to 61 ms, against
step 2's 7 to 23: the protocol does more arithmetic per box, and the
rich texts' hooks still place their inlines on every pass. Measured and
fixed on the way: sizers called again at placement (a re-rendered rich
text laid itself out twice more each time, 375 ms a relayout). A forced
relayout now runs only for the checks.

**Step 4, done (2026-12-17, committed as `10f744b8`).** In SceneLayout, a text flow
(`Box flow:inlines:widest:`): it holds a TextLayout paragraph, and its
inline objects are boxes, its children (so the tree invariant, settling,
invalidation and the checks cover them). Laying it out to a width
measures each inline box at that width first and gives the paragraph its
size (TextLayout's `Inline` width and height may now change), then
breaks the lines, places the inline boxes where the lines put them, and
draws the text (again only when the lines changed); with no bound on its
width it is as wide as its widest line, at most `widest`, and otherwise
as its widest line within the width (`Paragraph contentWidth`, CSS's
fit-content). `flowParagraph` is the query: the paragraph laid out to
the box's width, once the tree has settled. `RichTextFragment` is now a
client: it makes the paragraph of its pieces and hands it over, with its
fragments' boxes; its sizer, its layout hook, its placing of inlines,
its drawing, and the reflow when an inline changed size are gone, as is
the separate list of inlines the checks were given. `laidOutParagraph`
answers `flowParagraph`, so `AmpleforthScene` (and the probes) already
ask their geometry through a query that settles first; its call sites
are unchanged, as is `surface originOf:` (a box's `viewOrigin`, which
settles too). Not changed: `TextEditorView`, whose text is a TextBlock
the editor owns and draws, with its caret and selection, stays a sizer
(3.2's Custom kind), measured at its width as a text flow is.

Checked: the Hopscotch probes (headless and in windows), TextLayout's
probe, the native editing probes on all three VMs, the Emmanuel suites
and the typechecker baseline pass. The scenarios of step 1: no violation
in any check, as loaded, with Example Zero's toggle open (its toolbar now
wraps onto three lines within the window, where it ran past it), with its
note, closed again, and with its raw view. The manual below "Live: An
E_mmanual" moved up 13 points: that editor, now measured at its line's
width, is the height it should be (the scenario's click points moved with
it). Timings as after step 3: clicks 82 to 119 ms, ten wheel events 27 to
37 ms, a forced relayout 48 to 68 ms.

**Step 5, done (2026-12-17, committed as `aac74cf8`).** In SceneLayout, a lazy list
(`Box viewport:rows:`, 3.5): n rows along the box's direction, a
provider block that answers the boxes of rows first to last, and the
rows it starts with (`showRows:from:to:`). Measuring it lays out the rows
it holds, each at its own length and stretched across, after as much
room as the rows before them take at the row extent and before as much
as the rows after them take, so it is as long as all its rows; the row
extent is the first made row's, measured at the list's width (or
declared, `viewportRowExtent:`). Placing it decides where it is seen
(`visibleSpanFor:`, from its ancestors' frames, clips and scroll
offsets), works out the rows to hold (SequencePlanning's arithmetic,
with `viewportOverscan` before and after), and asks the provider when
they change. It follows scrolling by itself. In `HopscotchForScenes`,
`LazySequenceComposer` is the provider: it keeps, makes, pins and
retires row fragments as before (`rowBoxesFrom:to:`); its spacer boxes,
its measure and layout hooks, `visibleSpanFor:` calls and its copy of
SequencePlanning are gone.

Checked: the Hopscotch probes (the lazy column of 10000 rows headless and
in a window, scrolled to row 100 and 3810, its pinned rows kept and taken
back), the native editing probes on all three VMs, the Emmanuel suites
and the typechecker baseline pass; the scenarios of step 1 find no
violation. A wheel of one row in the 10000-row column, laid out and
drawn, takes about 5 ms; the manual's timings are as after step 4.

**Step 6, done (2026-12-17, committed as `df0cffeb`).** SceneLayout's public
protocol has no hooks: `measureHook` and `layoutHook` are gone,
`afterLayout:` is internal, `visibleSpanFor:` and `followsScroll` are
private, and `keepOwnChildren:` is gone (with one parent per box,
`children:` already takes a box from wherever it was). What remains for
those who must know when a box was laid out is an observer,
`whenLaidOut:` (CSS's ResizeObserver): told the frame once the pass is
over, it takes no part in the layout. The document editor's surface uses
it to draw its caret and selection, and the text field's lines to draw
their text at their width. In `HopscotchForScenes`, `relayoutAll`,
`relayoutWindow` and the module's `relayoutAfterPass:` are gone (the
setters they followed already invalidate), as are the `relayout`s after
a scroll in `AmpleforthScene` and `EmmanuelScenePresenters` (a scroll
invalidates; `relayout` is now only the checks' full pass). 6.3's grep
(no `measureHook`, `layoutHook`, `relayout`, `afterLayout:`,
`preferredIn:`, `preferredExtentIn:`, `placeIn:`, `keepOwnChildren`,
`visibleSpanFor:` or `layoutWidth:` outside comments) finds nothing. The
`fixedWidth:`/`fixedHeight:` left are declared sizes (a 14-point
checkbox, a divider line, a 160-point text field, `setWidth:height:`),
none a measurement; the one `layoutIn:` is the window giving its root
box the window's size.

Where the plan was not followed to the letter, on purpose:
`TextEditorView` stays a sizer box over the TextBlock its editor owns
and draws, rather than a text flow (3.2's Custom kind; it is measured at
its width, as a flow is). `frame` is still read in `HopscotchForScenes`
(a caret kept in view, a menu placed under its button), and
`laidOutParagraph` is still how the editor reaches a text's geometry:
both are now queries that settle the tree first, which is what 3.6 asks
of them; renaming them to 3.6's names is cosmetic.

Checked: the Hopscotch probes (headless and in windows), the native
editing probes on all three VMs, the Emmanuel suites and the typechecker
baseline pass; the scenarios of step 1 find no violation in any check.
Timings are as after step 5.

Left open after the six steps: a forced
relayout of the manual takes about 50 ms (step 2's took 7), which only
the checks pay; baselines (L6) are reported but nothing aligns by them
yet; 6.3's randomized corpus driver is three fixed scenarios so far.

**After the steps (2026-12-17, committed as `4b4a4629`).** Two reports from using it.
A first-opened toggle showed its text as a dark smudge for a frame: a
probe found AppKit drawing while the tree was dirty after each toggle
click (the run loop observer is not always the last thing before a
draw), so new boxes without frames were drawn on top of one another.
`SceneTreeCoreGraphics` now runs its before-display actions (the settle)
also as `drawRect:` begins; a settled tree makes that nothing. And
`page:` is honoured natively: `EmmanuelScenePresenters pageMaxWidth:`
answers the CSS width as the web's does, `pagePoints:` turns it into
points (px and pt, in, cm, mm, em; a percentage is left to the window),
and a document's padded frame takes it as `maxWidth:`, centred
(`centeredAcross:`, CSS's `margin: 0 auto`). For that, a stretched box
now keeps its own maximum across (CSS stretches an auto size, which
`max-width` still bounds), in rows, columns, wrapped rows, lazy lists and
stacks. Checks as before, no violation; Example Zero's live view is 400
points wide and centred beside its raw view.

**Then (2026-12-17, uncommitted).** With the smudge gone, a first-opened
toggle (a transcluded document's toolbar, a class) showed only part of
what it held until it was closed and opened again. Stale paint, not
stale layout: AppKit draws a window right after an event, and after a
timer, before the run loop's observer settles the scene, so the settle
that `drawRect:` begins with laid the toggle's new boxes out during the
draw; AppKit does not draw again what is damaged while it draws, so only
the rectangle fixed beforehand was painted. A probe counted it: the first
open reported 384 damages during a draw, a reopen about 30. Now
`SceneTreeCoreGraphics` settles after every event its view dispatches
(`timed:do:`), and damage reported while a view draws is kept and
reported again once the draw is over (`repostLateDamage`, a block the
main run loop runs next, `CFRunLoopPerformBlock`, and is woken for).
Checks as before.

**Zoom (2026-12-18, uncommitted at writing).** Section 3.7, for slides. In
SceneLayout: `zoomWidth:` makes a box zoomed (`arrangeZoomed:measuring:`,
its scale `zoom`, kept in the inner group's transform with the scroll
offset, `innerTransform`); `transformTo:` and `rect:in:` answer geometry
through frames, scroll offsets and zooms, and `viewOrigin` is now
`transformTo: nil` of the origin; the checks compare a zoomed box's
children with its size divided by its scale. In HopscotchForScenes: a
`ZoomComposer` (`zoomed:width:`), a `minHeight` on `PaddedFrameComposer`,
and the editing surface's `rect:of:` and `pointIn:at:` beside `originOf:`;
the text editor's caret rectangle for input methods and a menu's anchor go
through `rect:in:`. EmmanuelScenePresenters' `DocumentPresenter` shows a
slide as the HTML library does: 1080 wide, at least 675 high, padded 12 by
20, zoomed to fit. AmpleforthScene's marks, its nearest place to a point,
its moves up and down a line, its caret rectangle for input methods and
keeping the caret in view all map through the surface's transforms instead
of adding an origin, so editing a scaled slide places the caret where it is
clicked. Checked natively: a slide beside the raw view, drawn at about
three quarters, a click at the end of a word and typing there.

Steps 2 and 3 can be one change if the checks of step 1 show it is easier
that way; step 4 depends on 3, step 5 on 2.

## 9. Looking ahead: mathematics

Gilad, 2026-12-17: at some point text layout may become more ambitious, to
allow mathematical equations; keeping text as a module of its own fits
that. What a math layout (TeX's, or MathML Core's, which follows it) asks of
this design, so that nothing here has to be undone for it:

- **Boxes have baselines, not just extents** (L6). Every TeX box is a
  width, a height above the baseline and a depth below it; fractions,
  scripts and radicals are placed by baselines and by the math axis. The
  protocol carries a baseline from the start, so a formula is an inline
  child of a `TextFlow` like any other, set on the line's baseline.
- **Box kinds are an extension point, with no hooks.** A formula's layout
  (a fraction's bar on the axis, scripts shifted by the font's parameters,
  a delimiter stretched to what it encloses) is a box kind with its own
  `layout(b, c)`, written in a math module, as SceneLayout's own kinds are.
  The difference from today's hooks: a kind computes its size from its
  constraint and its children's sizes, purely (L1); it never changes the
  tree or asks for another pass. Stretchy delimiters fit this: the kind
  lays out its content first, then picks the delimiter's size.
- **Line breaking takes items, not only strings.** `TextFlow`'s input should
  be TeX's model, items of three sorts: boxes (a run of shaped glyphs, an
  inline child), glue (stretchable space) and penalties (where a line may
  break, and at what cost). A formula then offers its own break points
  (after a relation or a binary operator, as TeX allows), and a better
  breaker (Knuth-Plass, whole-paragraph) can replace the greedy one without
  changing any client. The `Text` module owns this: shaping, metrics, items
  and breaking; SceneLayout asks it for lines.
- **Glyph-level fonts.** Math needs what the `Text` module does not yet
  expose: glyph identifiers and per-glyph metrics (bounds, italic
  correction, kerning), the OpenType `MATH` table (constants such as the
  axis height, script shifts, rule thickness; glyph variants and
  assemblies for stretchy delimiters), and drawing glyphs by identifier at
  given positions (a scene tree glyph-run node, beside today's string
  `Text` node). CoreText reads the `MATH` table (`CTFontCopyTable`); the web
  needs a font that has one (STIX Two, Latin Modern Math) and a way to read
  it. Worth confirming early that Eurasia's canvas measurer can do the
  equivalent, or math stays native-only.
- **Inherited style is separate from constraints.** Math changes style as
  it descends (display, text, script and scriptscript sizes; cramped
  styles under a fraction bar). That is CSS inheritance, resolved before
  layout into each box's computed style, not a layout constraint. Keeping
  style resolution apart from layout now (computed style per box, set by
  the client or inherited) means math adds style rules, not a second
  channel through `layout`.
- **Positions in text are paths, not offsets.** A caret in a formula is in
  a numerator, a subscript, a root's index. 3.6's text queries answer flat
  offsets; for math, `hit: p` should answer the chain of boxes it passed
  through, each with its local position (an offset in a run, an index among
  children), and a caret query takes such a path. Defining `hit:` that way
  now costs nothing for plain text (a chain of one).
- **Alignment across lines** (aligned equations at `=`, equation numbers at
  the margin) is a table whose columns align on a point: a `Grid` kind, the
  one CSS feature section 7.2 leaves out, should leave room for alignment
  on a column's baseline or on a character.

The module boundaries this suggests: `Text` (shaping, glyphs, fonts and
their math tables, items, line breaking), SceneLayout (boxes, the protocol,
`TextFlow` as the box that uses `Text`), and a future `MathLayout` (formula
box kinds, on SceneLayout's extension point and `Text`'s glyphs), with
Hopscotch and Emmanuel above all three.

