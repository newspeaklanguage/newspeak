# The scene tree, design

Draft, 2026-12-02; steps 1 to 4 built (section 7). The third stage towards a native Hopscotch, after the
FFI and the live host (`EASTASIA_FFI_DESIGN_2026-12-02.md`, sections 10
and 11). It realizes section 10.3 of `EASTASIA_DESIGN_2026-11-23.md`: a
retained scene tree in the manner of SVG, drawn by CoreGraphics and
CoreText through the FFI, in a window whose view is a Newspeak class.
Decided (Gilad, 2026-12-02): built on Eastasia first, not in the browser
on Eurasia; Eurasia is left alone.

## 1. What it is for

Hopscotch's fork (the next stage) will turn fragments into nodes of this
tree instead of DOM elements. So the tree must hold what a fragment shows
(boxes, borders, text, images), be cheap to change a little at a time, say
what is under a point, and say what it changed so that only that is
redrawn. Layout, hit testing, text editing and scrolling are Newspeak code
over it (Eastasia design, section 10.3); the renderer only draws.

## 2. Two modules

- **`SceneTree.ns`**, portable: the nodes, the geometry values (points,
  rectangles, affine transforms, paths, colours, fonts), rendering onto a
  canvas, hit testing, bounds, and `RecordingCanvas`, which records what it
  is asked to draw as text and measures text with fixed metrics. It uses
  nothing of any host.
- **`SceneTreeCoreGraphics.ns`**, the Mac's: `CGCanvas`, the canvas
  protocol over a `CGContext` (CoreText for text), and `SceneView`, a
  Newspeak-defined `NSView` subclass that draws a scene and takes events.

A browser canvas, should the IDE ever want one, would be a third module
against the same protocol.

## 3. The model

- **Coordinates** are points (not pixels), origin top left, y down, as in
  SVG and the DOM. The renderer maps them to the device (a flipped view;
  Retina is CoreGraphics' business).
- **Values**, immutable: `Point`, `Rect`, `Affine` (`a b c d tx ty`, as
  CoreGraphics and SVG have it), `Color` (sRGB, components 0 to 1, with
  alpha), `Font` (a family name and a size), `Path` (move, line, cubic
  curve, close; made from rectangles, rounded rectangles and ellipses).
  Numbers cross to the host as Floats.
- **Nodes**, mutable and retained:
  - `Group`: children in painting order, an optional transform, an
    optional clip rectangle.
  - `Shape`: a path, an optional fill colour, an optional stroke colour and
    width.
  - `Text`: a string, a font, a colour, and the point of its baseline's
    start.
  - (Later: `Image`.)

  Every node has a transform (nil for none), a visibility flag, a parent,
  and an optional name (for tests and tools).
- **Change** is tracked: a change to a node marks the scene changed, with
  the node's bounds before and after as damage (step 4). Until then any
  change redraws the whole view.

## 4. The canvas protocol

What a renderer implements, in the node's coordinates as the tree walks
down:

```
save            restore
concat: affine  clipRect: rect
fillPath: path color: color
strokePath: path color: color width: number
drawText: string font: font color: color at: point
metricsOf: string font: font          (* width, ascent, descent *)
```

`scene renderOn: canvas` walks the tree depth first: for each visible
node, save, concatenate its transform, clip, draw it, draw its children,
restore. A text's size comes from the canvas (`metricsOf:font:`), so the
same tree lays out alike in tests (fixed metrics) and on screen
(CoreText).

## 5. Hit testing and bounds

`scene nodeAt: point measuring: canvas` answers the topmost visible node
under a point (the last child first), the point carried into each node's
coordinates by the inverse of its transform, and refused by a group's
clip. A shape is hit inside its path's bounds (an ellipse exactly); a
text inside its measured box. `node boundsIn: canvas` is its box in its
parent's coordinates (a transformed box's bounds).

## 6. Steps

1. **The model and the recording canvas, headless.** `SceneTree.ns` and a
   probe (`EastasiaSceneTreeProbeApp.ns`) that builds scenes and checks
   what they record, their bounds and hit tests; on Eastasia and Eurasia
   alike, since it needs no host.
2. **CoreGraphics and CoreText.** `SceneTreeCoreGraphics.ns`; a window
   whose view draws a scene; the view rendered into a bitmap and its
   pixels checked (fills, strokes, transforms, clips, text).
3. **Events.** Mouse events hit-tested to nodes, handlers on nodes; keys
   to a focused node.
4. **Damage and speed.** Redraw only what changed; measure a frame of a
   scene the size of an IDE window.

## 7. As built (2026-12-02)

**Step 1.** `SceneTree.ns`: `Point`, `Rect`, `Affine` (`then:`,
`inverse`, `applyTo:`, and identity, translation, scale and rotation on its
class side), `Color`, `Font`, `Path` (`rect:`, `roundedRect:radius:`,
`ellipseIn:`, made of move, line, curve and close elements), `TextMetrics`,
the nodes `Node`, `Group`, `Shape` and `Text`, and `RecordingCanvas`.
Numbers print rounded to hundredths, and without decimals when whole (a
quarter turn's cosine, 6e-17, prints as 0). `EastasiaSceneTreeProbeApp.ns`
checks, with no host, what a scene draws (every canvas request, in order),
its bounds, hit tests (through a transform, outside an ellipse, outside a
clip, on text, on nothing), transforms (composition, inverse, rotation,
rotated bounds), a rounded rectangle, and that an invisible node is
neither drawn nor hit. It prints the same on Eastasia, interpreted and
compiled, and on Eurasia.

**Step 2.** `SceneTreeCoreGraphics.ns` (`usingPlatform:sceneTree:`):
`CGCanvas` on a `CGContext`: `CGContextSaveGState`, `ConcatCTM`,
`ClipToRect`, `FillRect` for rectangles and a traced path otherwise,
`StrokePath`; colours by `CGColorCreateSRGB`; text as a `CTLine` of an
`NSAttributedString` with CoreText's font and colour attributes, drawn
under a flipped text matrix (`CGContextSetTextMatrix` with d = -1) and
measured by `CTLineGetTypographicBounds`. Colours, lines and attributed
strings made for a drawing are released with `CFRelease`; fonts are kept,
one for each family and size (a restore would kill them: to do). `SceneView`
is one Newspeak-defined, flipped `NSView` class (`EastasiaSceneView`)
whose `drawRect:` renders the scene of the view it is sent to, found by
`isSameHostObject:` in the module's list of views.
`EastasiaSceneTreeWindowProbeApp.ns` renders a scene into a view's cached
bitmap and checks pixels inside and outside a filled box, a stroked ring,
and a group's clip, and that text is inked where its box is and nowhere to
its right; CoreText measures "Hi" in Helvetica 40 as 37.77 wide, ascent
30.80, descent 9.20. **Negative control:** without the flipped text matrix
the glyphs fall outside their box and the text check fails (0 inked
pixels).

`eastasia/scripts/scene.sh` runs both probes (the window one as an
application, interpreted and compiled) and replays a recording of the
window probe on both VMs.

**Step 3.** In `SceneTree.ns`: a node takes handlers by kind
(`on: 'mouseDown' do: [:event | ...]`; mouseDown, mouseDragged, mouseUp,
keyDown) and answers `localPointOf:` (a point in the view's coordinates in
its own, through its ancestors' transforms). `SceneEvent` carries its kind,
target (the node hit, or focused), the node handling it, its point in the
scene's coordinates and in the handler's (`local`), characters and
modifiers. `Dispatcher scene:measurer:` hit-tests a mouse down, captures
the mouse for that target until the up (drags and the up go to it wherever
they are), sends a key to its `focus`, and bubbles either from the target
to the first ancestor with a handler of the kind; it answers the node that
handled the event, or nil (a click on nothing, a key with no focus). In
`SceneTreeCoreGraphics.ns`, each view has a dispatcher (`dispatcherOf:`);
the view class takes the first click and first-responder status, turns
`mouseDown:`, `mouseDragged:`, `mouseUp:` (their window points converted
to the flipped view's) and `keyDown:` (its characters) into the
dispatcher's events, and after one that reached a node marks itself for
display (`setNeedsDisplay:`; damage is step 4).

Checked headless in `EastasiaSceneTreeProbeApp.ns` (capture, bubbling
through a scaled and translated group with its local point, a click on
nothing, a key with and without focus; on both VMs), and with AppKit in
`EastasiaSceneTreeEventsProbeApp.ns`: mouse events posted to the
application as a user's would come, and a key sent to the window, reach
the nodes they should, with their points in the handlers' coordinates,
and the view is drawn again after them. **Negative control:** without
`setNeedsDisplay:` after an event the view is not drawn again (0 renders)
and the check fails. The renders are counted by `CountingNode`, a class of the probe whose
superclass is SceneTree's `Node`, held in a slot (`SceneNode`): a
superclass clause is one unary send, optionally prefixed by `outer`,
`self` or `super`, then a factory message, so another module's class is
named through a slot. The packager used to refuse such a class ("is not a
class of the module"); it now leaves it to its accessor at run time (fixed
2026-12-02, `EurasiaPackagerSuperclassProbeApp.ns`).

Not yet: keys through the input system (`interpretKeyEvents:`, so input
methods work), mouse moves and enters and exits, scrolling, and a focus
that follows clicks.

**Step 4.** Damage and speed.

- **Damage.** A node's state is private, and its setters (`transform:`,
  `visible:`, a shape's `path:`, `fill:`, `stroke:`, `strokeWidth:`, a
  text's `string:`, `font:`, `origin:`, `color:`, a group's `clip:`, `add:`,
  `remove:`) go through `changing:`, which reports to the tree's root where
  the node drew before and draws after (`viewBounds`: its bounds through its
  ancestors' clips and transforms, in the view's coordinates) to the root's
  `onDamage`, measuring text with the root's `measurer`. A tree with no
  `onDamage` reports nothing and pays nothing. A node keeps its bounds, and
  a text its metrics, until a change (`forgetBounds` clears them up to the
  root). Change a group's children with `add:`/`remove:`, not through
  `children`.
- **Drawing within a rectangle.** `renderOn:within:` skips a node whose
  bounds miss the dirty rectangle, with everything it holds (`Rect
  intersects:`), carrying the rectangle into each group's coordinates. A
  node with empty bounds is therefore never drawn within a rectangle: a
  node that draws must say where.
- **On the Mac.** `viewShowing:frame:` gives the scene the view's
  `onDamage` (`setNeedsDisplayInRect:`) and a measurer; `drawRect:` renders
  within AppKit's dirty rectangle. Events no longer mark the whole view: a
  handler that changes the scene damages what it changed.
- **Speed.** Making a CoreText line (an attributed string, its attributes
  and colour, then the line) was most of a text's cost; lines are now kept
  (`cachedLineFor:font:color:`, by string, font and colour, released and
  begun again past 2000), and the flipped text matrix is set once a canvas.

`EastasiaSceneTreeSpeedProbeApp.ns`, a scene the size of an IDE window
(1200 by 800: a toolbar of 12 buttons, a sidebar of 40 rows, an editor of 50
lines of 6 runs; 352 texts, about 100 shapes), measured interpreted:

| Frame | Before keeping lines | After | Texts drawn |
|---|---|---|---|
| Whole frame | 27.25 ms | 13.31 ms | 352 |
| After one text changed | 0.70 ms | 0.73 ms | 1 |
| After one line moved | 0.94 ms | 0.63 ms | 6 |

Compiled (the default threshold) is the same. A whole frame now fits in
60 Hz (16.7 ms); scrolling and resizing are whole frames. **Negative
control:** without culling a partial frame draws all 352 texts and takes
9.4 ms, and both partial checks fail. The checks on damage itself are
headless in `EastasiaSceneTreeProbeApp.ns`: a fill reports its box before
and after, a moved group where it was and is, a text that grows its old and
new boxes, hiding what was shown, removing and adding where the node draws,
nothing before the tree has a measurer, and drawing within a dirty
rectangle skips what misses it.

What a whole frame still costs, per text, is mostly the cache's key (the
string, the font and the colour printed and joined, in Newspeak) and two
host calls; keeping the key, and CoreGraphics colours, in the nodes is the
next saving. Kept lines and fonts are host objects: a restore would kill
them (to do, with fonts).
