# Native text editing and the Emmanuel scene view: design (2026-12-03)

This covers items 2 and 3 of the order of work agreed on 2026-12-03 for
Gilad's NativeEditing note (docs-emmanuel/NativeEditing.zip):

- item 2: a text engine written in Newspeak, with a thin surface for each
  Hopscotch, that replaces CodeMirror on both the web and native;
- item 3: a read-only presentation of Emmanuel documents on the scene tree,
  for help and AI chat records on native.

Items 1 (convert Ampleforth/HTML documents, remove Ampleforth/HTML) and 4
(documents as instances, not singletons; MethodEditor; less chrome) belong
to the Emmanuel session. Item 5 (namespaces, DocumentHolder) is undecided.

Two surveys (2026-12-03) are the basis for what follows: of CodeMirror's use
in the IDE, and of Emmanuel's presentation and editing on the web.

## 1. Decisions already made

- **One editor, in Newspeak, for both platforms.** CodeMirror goes on the
  web as well as natively, so the editor cannot be a native widget or tied
  to the scene tree.
- **Newspeak measures and breaks lines.** The host measures runs of text in
  one style; Newspeak decides where lines break. This also fixes Emmanuel's
  odd line breaks on the web, once it presents through the engine. Complex
  scripts (bidi, Arabic shaping across runs) are weaker for now.
- **No HTML on native.** `HTMLFragment` may be missing there. Help and AI
  chat records become Emmanuel.
- **The raw view is edited by the same engine**, configured as plain text:
  a document whose content is one text run, with structure and styling off.
  No native text widget.

## 2. What the engine must replace

The client surface is `CodeMirrorFragment` (HopscotchForHTML5.ns:1454), built
by `codeMirror:` at about 41 sites. What clients actually use:

- **Text in and out:** `text:`, `textBeingAccepted`, `text:origin:` (a
  minimal edit tagged with its origin, for live-view sync and Croquet).
- **Responses:** `changeResponse:` (every keystroke), `acceptResponse:`
  (Cmd-Enter or the accept button), `cancelResponse:` (Escape or the cancel
  button), `evaluateResponse:` (Shift-Enter).
- **Edit state:** `isInEditState`, `isInEditState:`, `leaveEditState`,
  `updateEditState`, `useEditControls:`, `defaultCancelResponse`; the accept
  and cancel bar, shown on the first change.
- **Selection:** `selectedTextBeingAccepted`, `currentLineBeingAccepted`,
  `selectCurrentLineBeingAccepted`, `replaceSelectionBeingAcceptedWith:`.
- **Colorizing:** `resetStyles` and `style:from:to:`, re-run on every change
  by `colorizingBlockFor:` (Browsing.ns:9180). Styles come from
  `cssConverter`, a map from a token kind to a CSS string.
- **Messages:** `showMessage:`, the error bar under the editor.
- **Read-only:** `readOnly:`.
- **An embedded widget:** `replace:`, once (Make DoIt Button).
- **Raw access to the CodeMirror object (`editor`):**
  - `editor focus`, about 21 sites;
  - diff decorations: whole-line background tints and character spans,
    cleared by a text reset (Browsing.ns:8748, 1501);
  - Ampleforth's raw-view sync: point to offset, offset to point, the word
    at an offset, scroll into view with a margin, a transient highlight, and
    UTF-16 conversions (Ampleforth.ns:406-552, 722-811).

Nothing uses gutters, line numbers, folding, completion, modes or custom key
maps. Croquet (HopscotchForCroquet.ns) keeps a CodeMirror document as a
shadow; it is out of scope here and keeps CodeMirror until it is ported.

## 3. Structure

Three layers, each a module (names provisional):

### 3.1 TextLayout (platform-independent)

- **Styled text:** a String with style runs and inline objects (an object
  with an extent, standing for one character: an amplet, a widget, an
  image). A style is a value: typeface, size, weight, slant, colour,
  background, underline, strikethrough, baseline shift.
- **Measuring** is asked of a measurer, given by the surface: the width,
  ascent and descent of a run in one style. Results are cached by (style,
  text).
- **Line breaking** into lines for a width: break opportunities at spaces,
  after hyphens and dashes, between CJK characters, and anywhere in a word
  wider than the line. Explicit newlines break. No bidi.
- **Geometry:** the point of an offset (caret rectangle), the offset at a
  point (hit testing), the rectangles of a range (selection, decorations),
  the line of an offset, and the offset above or below keeping a goal x.
- **Offsets** are byte offsets in the String, always at a character's start,
  as in `FieldEditor`. They are the positions the Newspeak parser and the
  colorizer already give, so colorizing needs no conversion. The input
  method and the clients that count characters convert at the edge.
- **Incremental relayout:** a paragraph is relaid out only when its text or
  width changes; a long text is laid out per paragraph (between newlines),
  and only the paragraphs in view are drawn.

### 3.2 TextEditing (platform-independent)

`FieldEditor` (HopscotchForScenes.ns:212) generalized to many lines:

- the buffer, caret and anchor, marked text (input methods);
- the commands AppKit sends (`insertNewline:`, `deleteBackward:`,
  `moveUp:`, `moveWordLeft:`, `moveToEndOfDocument:`, ...modify-selection
  variants, `selectAll:`, `copy:`, `cut:`, `paste:`, `undo:`, `redo:`);
  the web surface maps keys to the same names;
- undo and redo, grouping typing;
- word movement and double- and triple-click selection;
- decorations: style ranges (colorizing), line backgrounds, span classes,
  transient highlights; all cleared by a text reset, as clients expect;
- inline widgets (`replace:`);
- configuration: single or multiple lines, wrapping or not, read-only.

`FieldEditor` becomes its single-line configuration.

### 3.3 Surfaces (one per Hopscotch)

- **Scenes (HopscotchForScenes):** what step 5 built: the scene dispatcher's
  text input, `NSTextInputClient`, CoreText measuring, shapes for the caret,
  selection and decorations.
- **Web (HopscotchForHTML5):** measuring with a canvas's `measureText`;
  lines drawn as absolutely positioned spans in a div (so the text stays in
  the DOM, for the browser's find and for printing); our own caret and
  selection; input through a hidden textarea that keeps the focus, with
  `beforeinput` and composition events for input methods (the way Monaco
  does it). Keys map to the AppKit command names.

### 3.4 CodeEditorFragment (on both Hopscotches)

A fragment offering the `CodeMirrorFragment` protocol of section 2, over
TextEditing, with the accept/cancel bar, the message bar and the three keys.
`codeMirror:` answers one. Changes to clients:

- `editor focus` becomes `focus` on the fragment (about 21 sites, mostly
  Browsing).
- `style:from:to:` takes a style value; `cssConverter` becomes a map from
  token kind to style. (Alternatively a parser for the few CSS declarations
  used; I would rather change the one map.)
- Diff decorations use the decoration API.
- Ampleforth's raw-view sync uses the engine's geometry and character
  offsets; its UTF-16 conversions go.

During the change the web keeps `CodeMirrorFragment` beside the new fragment,
chosen by one switch, until parity is shown; then CodeMirror is removed.

## 4. The Emmanuel scene view (item 3)

`EmmanuelScenePresenters`, a sibling of `EmmanuelHTMLPresenters`. What it
must supply (from the survey):

- one public presenter class per block kind, each with an `onSubject:`
  factory, which the blocks name from `presenterIn: ps on: s` (as
  `^ps ParagraphPresenter onSubject: s`): AmpletPresenter,
  BibliographyPresenter, BlockPresenter, BulletListPresenter, CellPresenter,
  CitePresenter, CiteAuthorPresenter, CodeBlockPresenter, DocumentPresenter,
  EmphasisPresenter, EntryPresenter, FigurePresenter, HeaderRowPresenter,
  HorizontalLinePresenter, HtmlPresenter, InlineCodePresenter,
  InlineRootPresenter, ItemPresenter, LinkPresenter, NewlinePresenter,
  NotePresenter, NumberedListPresenter, ParagraphPresenter, QuotePresenter,
  RefPresenter, RowPresenter, SectionPresenter, StrikethroughPresenter,
  StrongPresenter, StyledPresenter, SubscriptPresenter,
  SuperscriptPresenter, TablePresenter, VerbatimPresenter. (Changed by the
  Emmanuel session, 2026-12-05, awaiting Gilad's review: the 34
  `xxxPresenterOn:` factory methods became virtual classes, and templates
  override the library's classes rather than `Document>>presenters`.) Also
  `errorFragment:`, `pageMaxWidth:`, `plainTextOf:`, `authorsLabelOf:`,
  and, on the module, `moduleClass` and `newPresenters:`;
- a `TreeSubject`, which the editor and viewer instantiate directly;
- an `AmpletRunner` (amplets, notes, targets, citations, transclusion,
  images, bibliographies). Most of it is not HTML. I propose moving it to a
  module both presenter sets share, rather than copying it.

How blocks map to scenes:

- **A paragraph (and a title, a list item, a cell, a quote's text)** is one
  TextLayout paragraph: its runs carry the inline styles (emphasis, strong,
  code, strikethrough, sub- and superscript), links and references as styled
  runs with an action, and inline amplets as inline objects.
- **Blocks** are SceneLayout boxes: sections (heading and column), lists
  (marker and body rows), quotes (indented), code displays and verbatim
  (monospaced, not wrapped, scrolling sideways), horizontal lines, figures.
- **Tables** need column widths shared across rows: SceneLayout has no grid
  yet, so a table measures its cells' preferred widths per column first.
- **Flow amplets** are Hopscotch fragments, placed as boxes.
- **`Html` blocks** cannot be shown natively: an error mark saying so.
- **Styles:** `Presentation`'s operations (`align:`, `size:`, `weight:` ...)
  map onto text styles and boxes. The CSS that leaks through the semantic
  layer (`Stylesheet lookOf:`, slide looks, page styles) needs structured
  looks; that is the Emmanuel session's side, and until it is done those
  looks are ignored natively.

### Step 5 as planned (2026-12-09, after Emmanuel shipped)

- **Inline blocks and the rest.** `contentClass` names a block's kind
  (eq:lib-states): `#inline` (styles, link, footnote, ref, cite, newline,
  inline amplets, a field's InlineRoot), `#para` (Paragraph), `#cell`, and
  `#flow` (containers and block-level leaves). An `#inline` block makes no
  fragment: its presenter adds what it shows to the rich text around it
  (`addTo:look:`, in a Look: emphasis italic, strong bold, code monospace,
  links blue and underlined, inline amplets as inline objects). Every other
  block is a column in which consecutive text and `#inline` children are
  gathered into rich-text paragraphs (broken at `newline`), and the other
  children are blocks: so a Paragraph is one paragraph, and a cell has its
  implicit paragraphs between its flow children.
- **A rich-text fragment in HopscotchForScenes** (`richText:`): a
  TextLayout Paragraph, laid out to the width it is given, its inline
  objects being fragments placed where `inlinesAt:` says, and a click on
  a run with an action running it. The scene counterpart of an HTML
  element's inline formatting; nothing of Emmanuel in it.
- **Looks.** The presentation operations map onto TextStyle (weight, slant,
  size steps, colour, typeface) and boxes (align, background). The CSS
  strings of `Stylesheet lookOf:` are ignored natively for now (section
  above).
- **AmpletRunner** is host-independent (no DOM in it). It should move out
  of EmmanuelHTMLPresenters into a module both libraries use, rather than
  be copied; that file is the Emmanuel session's.
- **Checks:** a native probe app renders a source through AmpleforthView
  with `presenters: EmmanuelScenePresenters` and writes a picture; then
  every document in `docs/` is rendered without error, with a negative
  control.

**As built (2026-12-09, uncommitted).** `EmmanuelScenePresenters.ns` (the
34 public presenter classes, Look, Gatherer, a Presentation over looks) and
HopscotchForScenes's `RichTextFragment` (`richText:`; its preferred width is
its text's, at most 480, then the width it is given). The probe
`EastasiaEmmanuelWindowProbeApp.ns` renders EmmanuelViewTesting's sample
(every block, plus a note, a ref, a link, a superscript) through
AmpleforthView on Eastasia: 24 checks of the text shown, a picture; given
`negative`, an empty document fails 23. Amplets run through EmmanuelBlocks's
shared `AmpletRunner` (moved there by the Emmanuel session): the library's
`AmpletRunner` subclasses it through a lazy `SharedAmpletRunner` slot and
shows failures as its `errorFragment:`; the probe's stand-in evaluator
covers a block amplet, an inline one, a failing one and a duplicate label.
The shared helpers (authorsLabelOf:, plainTextOf:, ...) delegate to
`blocks`. Given `corpus DIR OUT`, the probe shows every `.ems` in DIR in
one window, in turn, with the core blocks only (no document class: no
template blocks, amplets show their code). On the 255 top-level documents of
`docs/` (2026-12-09): 251 shown with no error, mean 436 ms, the slowest
BusChat2 at 4.5 s; 100 show unknown messages, all template blocks (siteNav,
pageTitle, fine, postDate, ...); 3 have HTML blocks; the other 4 do not
interpret, each computing an argument with its class's code ("a computed
argument, and no evaluator").

With classes (later the same day): `EmmanuelSceneDocuments.ns` is the
native counterpart of what Documents does for a document's view. A
document's class body becomes a subclass of its `Document` (a native
FragmentFactory with the methods document code sends: BlocksLibrary,
PresentersLibrary, stylesheet, Stylesheet, StyleSpec, ampleforthLink:,
navBar:, transclude:, webTransclusion:..., keptSubject:ifAbsent:, Root), each
nested in a top-level class of its own: installing a nested class installs
its outermost class, so one shared holder made every document reinstall all
those before it (corpus mean 1.9 s, growing; 0.31 s flat after). Its
`Evaluator` runs computed arguments and amplets in the document's scope; an
unknown unary message names another document or a class a document brought
(`classes/`), which the host's loaders supply. AmpleforthView gained
`treeOf:root:evaluator:`; the scene library's `Presentation` is public, made
by `new` (templates subclass it) and ignores `declare:value:` (CSS). Two
kernel gaps fixed in HopscotchForScenes: `html:` used String
`replaceAll:with:`, which Eurasia lacks, and a label of a non-string (a
number) broke text measuring. Corpus (255): 244 shown, mean 310 ms; 11 fail
whole, needing the IDE (`ide`, CounterUI's HopscotchForCroquet) or
HTML-specific presenter code (`editor`); 3 class bodies (Telescreen-era apps,
AnthropicChat) do not compile and fall back to an empty body; 47 shown
documents have failed amplets, nearly all IDE presenters (presenterForMethod:,
collapsedClass:, objectPresenter:, workspace:, transcludeEditor:) or
deliberate test failures.

Images (same day): SceneTree has a `Bitmap` value (its size in pixels and a
host handle) and a `Picture` node; the canvas protocol gains
`drawBitmap:in:`. SceneTreeCoreGraphics decodes a file with NSImage
(`bitmapFromFile:`, one bitmap per file, shared: a site's background is on
every page) and draws its CGImage upright in the flipped view.
HopscotchForScenes's `image:` takes a Bitmap (a `PictureFragment`: its size,
or a given width in proportion, narrowed to its box, never widened), and a
`PaddedFrameComposer` may have a backdrop. A native document's
`mediaFromFileNamed:type:width:` shows its images ('321px' is 321 points);
a document's `background:` is drawn behind it, unrepeated, at its top left.
Media files are found by the host's `mediaLoader` (the probe: the document's
images/, else the site's folder, where the blog's background is). The probe
checks a 321x573 picture laid out at its size (26 checks; negative fails
25); corpus unchanged at 244 shown, mean 323 ms.

The IDE's images (same day): an `ImageResource` draws from the first file
of its name in `imageDirectories` (`NEWSPEAK_IMAGES`, which
`scripts/native-ide.sh` sets to the newspeak checkout, then the current
directory); `image:`, `imageButton:action:size:`, `linkImage:action:`,
`dropDownMenu:` and the window's toolbar show them (`PictureButtonFragment`:
the image fit into a square, no frame, grey while pressed), glyphs only when
a file is not found; `(image: ...) height:` scales in proportion. The native
IDE's home page and class browser look as the web IDE's do. A picture
button's box is named by its glyph, which the checks' `pressLabel:` also
matches (☰, ⤓). A Bitmap's handle is its file's path: the decoded image is
kept per process and decoded again after a restore (the restore check drew
a dead CGImage until then). The native EntryPresenter prints editors and
notes as the HTML one does (Emmanuel semantics draft 0.3).

Memory (same day): every rendering a window had shown was kept. The
window's `NavigationHistory` kept an `ids` map, from each presenter visited to
its id, that `erase` did not clear (HopscotchForHTML5 keeps it on purpose,
for the browser's history; natively nothing but its EventHistory names
them): a census (instances by class, every 25 documents) showed each
document's whole tree kept. `erase` and `eraseEntry:` now drop them. A
closed window was kept too: SceneTreeCoreGraphics never forgot its view
(scene and dispatcher), and its resize observer's block was an expat the
host held; `close` now removes the observer, releases the block, and has the
host forget the view (`forgetView:`). Corpus with pictures: about 470 MB
flat, was past 2 GB; a new window for each document: 0.7 MB a window, was
30 MB. Within one window that keeps its history (the IDE's, unerased), every
presenter visited is still kept, as HopscotchForHTML5 keeps them.

Crash and speed (2026-12-09, evening): typing crashed the native IDE
(objc_msgSend in interpretKeyEvents:): a host call's arguments were not
roots while it ran, so a full collection in a callback released the event
array under AppKit. Eastasia fixed it in the VM (Vm.in_flight); until that is
committed, SceneTreeCoreGraphics `keep:` holds such objects (keyDown:'s
array, the pop-up menu). Reproduced by `--keys=` (real key events through
keyDown:; `~` is Return), the old code crashing within seconds. Speed:
GUI callbacks run in Eastasia's single-step mode (theirs to fix, put to
Gilad). Ours: a code editor restyled and showed itself after every
`style:from:to:`, so a colorizing pass cost a layout and drawing per token;
`applyStyles` now restyles at once and shows once, a turn later. And a
TextBlock takes over the unchanged, laid-out paragraphs of the one it
replaces (`reuseParagraphsOf:`), so an edit lays out its line, not the text.
Typing lines of code: 7 ms a key, about 12 ms at 56 lines (16 ms at 56
lines without the reuse). Still per keystroke and growing with the text:
redrawing all its nodes, a relayout of the window for a new line, the
colorizer's parse. `NEWSPEAK_TIMING=1` prints events and draws of 15 ms or
more; `--wheel=` and `--keys=` steps say how long they took.

Zip files (2026-12-09, Gilad's decision: the format in Newspeak, compression
from the host). `Zip.ns`: `Zip usingPlatform: p compression: c`; an `Archive`
read from a ByteArray (central directory, entries decompressed on demand and
checked against their CRC-32), an `ArchiveWriter` (stored, or deflated when
that is smaller), `crc32Of:`; no Zip64. `c` answers `inflate:size:` and
`deflate:` (raw DEFLATE); nil stores only. Natively, `NativeHost compression`
is Foundation's (NSData `de/compressedDataUsingAlgorithm:` with zlib, which is
raw DEFLATE); the bytes cross through temporary files written and read whole
by the VM (Eurasia `JS readBytesOfFile:` and `writeBytes:toFile:`, over
InternalKernel's new `readFileBytes:` and `writeBytes:toFile:`, natives 92 and
91), since the FFI has no bulk copy yet (asked of Eastasia, queued behind the
callback speed work; Gilad's word needed). `EastasiaZipProbeApp` (14 checks,
`negative` fails; `all DIR` reads every entry of every zip in DIR): all 269
archives of docs/, 956 files, 53.7 MB, read and checked in 0.9 s; what it
writes passes `unzip -t`. `EmmanuelSceneDocuments addArchive:mediaIn:` takes
in a saved document's zip (source, class body, images written out to be
drawn, classes/, documents/ recursively); a transcluded document whose
presenter fails is a red note, not the end of its transcluder. Corpus read
from docs/*.zip: 251 of 269 shown, mean 327 ms. Not yet: the web's
compression (JSZip stays there for now), and the native IDE's Documents
loading zips (Documents is the Emmanuel session's).

Choosing files (2026-12-09; Gilad: the system's Open dialog, as a sheet):
HopscotchForScenes `FileChooserFragment` keeps HopscotchForHTML5's protocol
(`FileChooserFragment new chooseSingleFile:ifCanceled:`, `chooseFileList:...`)
and shows NSOpenPanel attached to the current window as a sheet
(`beginSheetModalForWindow:completionHandler:`; with no window,
`beginWithCompletionHandler:`, which blocks nothing), its completion handler
an expat released when it has run. The files come as `ChosenFile`s: path,
name, bytes and string (read whole by the VM), and for code written for the
browser's File, `at: #name` and `text` (a promise). The web IDE's callers
(Browsing's Compile Files and Load Documents, AI_IDE_Support's pickFile)
still use File's arrayBuffer and JSZip, so they want host-neutral versions
(Zip, ChosenFile bytes) before they work natively. Probe:
`EastasiaFileChooserProbeApp` (6 checks: the sheet, no modal session, the
cancel block; `negative` leaves the sheet up and fails).

The Emmanuel session made Documents' loading host-neutral (uncommitted,
2026-12-09): one loader over the Zip protocol, JSZip unzipping into the same
protocol on the web. Natively verified: loadDocuments: with ChosenFiles loads
a stored zip with an image, a deflated one with three, one with four classes,
and one transcluding another; a damaged archive fails with the CRC error.
HopscotchForScenes's FragmentFactory gained `fileChooser` and
`multipleFileChooser`, which Browsing's Load Document(s) and Compile File(s)
call. `SKIP_VMS=1 scripts/native-ide.sh` builds the image without rebuilding
the VMs.

Images from bytes (2026-12-09): SceneTreeCoreGraphics `bitmapFromBytes:` (the
handle is the ByteArray, decoded per process, through a temporary file read
into an NSData, since the FFI has no bulk copy), HopscotchForScenes
`bitmapFor:` (a path or bytes) and `image:` taking bytes;
EmmanuelSceneDocuments keeps an archive's media as bytes (`addArchive:`, no
media folder). Probe: a picture from a file and one from bytes. The corpus
from docs/*.zip: 254 of 272, mean 279 ms, after `relayoutAfterPass:`: a
wrapped text whose height a pass settles asked for the whole tree to be laid
out again, once per text, so MasterBib (1500 entries, new tonight) took over
five minutes; one relayout per tree per pass, now 8 s.

Saving (2026-12-09): `NativeHost saveBytes:suggestedName:` (NSSavePanel as a
sheet; a promise of the path, broken with 'canceled'), for the Emmanuel
session's Documents saving through ArchiveWriter. Natively, a save of the
31.9 MB Dinner_November_29_2024 takes 0.9 s, documents of about 0.5 MB about
0.1 s. Found: an eager transclusion of a loaded document is not saved
natively (nothing rendered the document); a Telescreen deck's
loadContentsUsingFolder: gets nil and raises; no fetcher natively. Not yet:
video and audio, images from bytes (a zip's, in the IDE), URLs opened, links between documents followed (opener), the
looks of templates' stylesheets (the site's black page). Not yet: an
inline amplet sits on its own baseline, not the text's; notes opening in place, refs followed, links opened, page
widths, table columns measured (cells share a row equally), stylesheet CSS
looks; every document in `docs/` rendered; the IDE's Documents natively.

Read-only first. Editing on the scene view (WYSIWYG) is later: it is the
same paragraphs edited by TextEditing, with offsets mapped to EmmanuelEdit's
points, and it waits on item 4.

### Help

Help is `helpText` (37 methods; 31 through `ampleforth:mapping:`). It is
simple: bullet lists, line breaks, a little emphasis, and placeholders
(`<div class="hopscotchHelpButton">`) filled with live widgets from the
mapping. The plan:

- a presenter API `emmanuel: markup mapping: m` on both Hopscotches; the
  mapping's fragments become amplets the markup names;
- the web presents it with EmmanuelHTMLPresenters, native with the scene
  presenters; it is native Hopscotch's replacement for `AmpleforthFragment`;
- the 37 help texts are converted to Emmanuel.

### AI chat records

Chat documents are old HTML Ampleforth documents; their conversion is part
of item 1. Once they are Emmanuel, the scene view shows them. The bubbles
(`chatBubbleHtml:role:`) become an Emmanuel template's blocks or amplets;
to be settled with the Emmanuel session.

**Done 2026-12-17.** Chat documents are Emmanuel documents whose turns are
`chatTurn:role:` amplets. Each Hopscotch answers a turn's bubble as a
fragment, `chatBubble:role:`: HopscotchForHTML5's is the HTML of
`chatBubbleHtml:role:`, HopscotchForScenes's a framed paragraph in the same
colours. The chat's subjects and presenters (`AIChatSetupSubject`,
`AIChatSetupPresenter`, `ChatSubject`, `ChatPresenter`,
`ChatStatusPresenter`, `ChatInputPresenter`) moved out of both Hopscotches
into AI_IDE_Support, one copy for every host. They keep API keys in the
host's secrets and read time from the platform's clock. The native
Hopscotch gained `liveLabel:every:`. AI access was already native: AIAccess
works on Newspeak values, and NativeHost's fetcher uses NSURLSession. A chat
turn, inline and in a chat document, was checked against a local
OpenAI-compatible stand-in, natively and on the web.

## 5. Steps

Each with headless probes (Eastasia and Eurasia) and native-window probes,
with negative controls, as for the Hopscotch fork.

1. **TextLayout:** styled text, measuring, line breaking, geometry. Headless
   with RecordingCanvas metrics; natively, a wrapped paragraph drawn and
   compared.
2. **TextEditing on scenes:** many lines, every command, undo, word and line
   selection, input methods; `FieldEditor` replaced by it.
3. **CodeEditorFragment on scenes:** the protocol of section 2, colorizing
   with `NewspeakColorization`, decorations, the bars and keys; `codeMirror:`
   answers it. A method editor shown natively, colorized.
4. **The web surface,** behind the switch; the client changes of 3.4; the
   IDE run with it on the web, then CodeMirror removed. Ampleforth.ns
   changes are made with the Emmanuel session.
5. **EmmanuelScenePresenters,** read-only, with the shared AmpletRunner.
   Every document in docs-emmanuel presented without error; pictures
   compared with the browser's.
6. **Help in Emmanuel:** `emmanuel:mapping:` on both, the 37 help texts
   converted, help shown natively.

### 5.1 The native IDE track (added 2026-12-04)

Steps 1-6 take away the IDE's editor and HTML dependencies one at a time,
bottom up; none of them runs the IDE natively. This track does, top down:
HopscotchWebIDE started on HopscotchForScenes early, its startup path
(home page, then a workspace, then a class browser) deciding what is ported
next. It finds what steps 1-6 do not cover: the rest of Hopscotch's API that
the fork has not copied, the IDE's browser services, and the platform. It
runs beside steps 5 and 6; documents and help show placeholders until they
land.

- **N1. A native platform and an application.** `EastasiaIDEApp`, which
  starts HopscotchWebIDE in a native window on a platform made as
  WebRuntime makes the web's: `RuntimeWithMirrors` over the base `Runtime`
  (as the code editor's probes already do), with graphics, fonts, text and
  ducts, and `hopscotch` HopscotchForScenes with TextEditing (the Newspeak
  editor installed from the start). Packaged by a script beside
  `todomvc.sh`. Done when the IDE's module is instantiated natively, whatever
  it then fails on.
- **N2. The home page.** Port what the home page needs, as it is met:
  HopscotchForHTML5's fragments and presenter API not yet in the fork
  (copied as the fork's steps copied them, the floating headings and the
  sticky toolbar among them), images as the fork shows them. Done when the
  home page is shown and its links navigate.
- **N3. Host services.** The IDE's browser services given native
  counterparts behind the interfaces it already uses, by the platform (as
  host services are, HOST_SERVICES_DESIGN): secrets in the Keychain;
  settings and the backup kept in the image (no file store; see below);
  files (`fetch` of the IDE's own resources and documents: file reads); the
  clipboard (the pasteboard, as step 5 of the fork has it); saving the
  image to a file. Repositories (real git, in place of isomorphic-git) and
  AI access (the network) come later; until then they say they are not
  available natively, rather than failing.
- **N4. A workspace.** Evaluating in it natively: the compiler and mirrors in
  the image, as on Eurasia; the result and its errors shown.
- **N5. A class browser.** Classes, members, method editors, accepting a
  method (compiling and installing it natively), the diff views.
- **N6. Documents and help,** when steps 5 and 6 give their scene
  presenters; placeholders before.

Each milestone has a probe: headless (the window's dispatcher, as the fork's
probes) where the IDE runs without a host, and in a native window, with
negative controls.

**The IDE's state natively (decided by Gilad, 2026-12-04).** On the web it is
kept in three places: localStorage (settings, secrets, the crash-recovery
backup), IndexedDB (isomorphic-git's repositories and drafts) and, on
Eurasia, saved images in the browser's private file system. Natively:

- **Secrets go in the macOS Keychain**: the AI providers' API keys
  (`ns_ai_apikey_<Provider>`) and git access tokens (`ns_vcs_pat_`).
- **Repositories are real git repositories**, working trees on disk, not
  an emulation of them.
- **Everything else is in the image**: settings and the backup are objects
  in the running image, kept by saving it (snapshots, `Actors>>saveImage:`
  handing the image to the native host, which writes an `.eus` file that
  `eastasia` starts from). There is no separate settings store.
- **No fixed place.** A base image can be copied anywhere and started from
  there; nothing assumes an installation directory. Everything else goes
  where the user chooses: snapshots are saved to a file the user picks, and
  repositories are wherever the user puts them. The drafts repository (the
  git repository behind local undo, `newspeak-ide-drafts` on the web)
  defaults to the current working directory.

**The IDE's browser services (surveyed 2026-12-04).** What the IDE's
modules reach into the browser for, and the native counterpart:

| Service | In the browser | Used by | Natively |
|---|---|---|---|
| Key-value storage | `localStorage` | HopscotchWebIDE, Browsing, Repositories, AI_IDE_Support, AIAccess, DeploymentManager, HopscotchForHTML5 | secrets in the Keychain, the rest in the image (decided) |
| Network reads, AI calls | `fetch`, `XMLHttpRequest`, streamed responses | AIAccess, AI_IDE_Support, Documents, Repositories, Browsing; partly Host's `fetcher` | HTTP by the FFI (`NSURLSession`) |
| The local bus | `EventSource`, Host `busAvailable` | AI_IDE_Support | the same, streamed |
| Git | isomorphic-git over LightningFS (IndexedDB) | Repositories, VCSIsomorphicGitBackendProvider (drafts) | real git repositories (decided) |
| Files out | downloads (`Blob`), `showSaveFilePicker` | Browsing, Documents, WebFiles, DeploymentManager | a save panel, file writes |
| Files in | file inputs, `FileReader` | Browsing, Repositories, AI_IDE_Support | an open panel, file reads |
| Zip | `JSZip` | Documents, WebFiles, Browsing, DeploymentManager | a library by the FFI, or one in Newspeak |
| Clipboard | `navigator.clipboard`, copy and paste events | HopscotchForHTML5, WorkspaceManager | `NSPasteboard` (done, fork step 5) |
| Dialogs | `alert`, `confirm`, `prompt` | Browsing, Documents, Repositories, Ampleforth, HopscotchForHTML5 | none: see below |
| URLs and windows | `window.open`, `location`, URL parameters, `history` | Documents, DeploymentManager, AmpleforthEditor, HopscotchForHTML5 | `NSWorkspace open`; launch arguments for URL parameters |
| Timers, frames | `setTimeout`, `requestAnimationFrame` | HopscotchForHTML5 and several more | actors' `Timer`, the scene view's redraw (done) |
| Printing | `window.print` (a hidden iframe for documents) | AmpleforthEditor, EmmanuelHTMLPresenters | `NSPrintOperation`, with step 5 |
| Speech input | `webkitSpeechRecognition` | HopscotchForHTML5 (voice controller) | `SFSpeechRecognizer`, or left out at first |
| Collaboration | Croquet | HopscotchForCroquet, HostForCroquet, DeploymentManager, Documents | out of scope at first |
| Web deployment | pages built, zipped, downloaded | DeploymentManager, EurasiaDeployment | a directory written |

Besides services, JavaScript library objects reached through `platform
js`: `JSON`, `Date` and `performance`, `TextDecoder`, `URL` and
`URLSearchParams`, `diff_match_patch`. These are not per host: they want
Newspeak libraries both hosts share.

**No modal dialogs (Gilad, 2026-12-04).** `alert`, `confirm` and `prompt`
get no native modal counterpart (`NSAlert` would be the stopgap, not the
answer): the goal is to have no modal dialogs at all, on either host.
What replaces them is still to be designed; the likely shapes are messages
shown in place (as the code editor's message bar), confirmation replaced by
doing and offering undo, and prompts as fields in the presenter.

**Services, topic by topic (Gilad, 2026-12-04).** No one mechanism: each
service gets its own answer.

- **The backup goes** (`backup`, `lastSaved`, `lastBackupTime`,
  `lastSavedTime` in localStorage, Save Sources, the start-up screen that
  offers the backup, the saved sources or the current image). Snapshots
  keep the image and the drafts repository records every Accept, so it is
  not needed, on any host. psoup is going away, so it gets no replacement
  (start-up from the drafts repository) either.
- **Secrets are a Host service**, attenuated as Host's Fetcher is: each
  consumer gets only its own (AIAccess its providers' keys, Repositories
  its git tokens). Natively the Keychain; on the web, localStorage.
- **Settings are objects in the image**, kept by its snapshots: AI base
  URLs and models, the git author, the repository list. The editor switch
  goes with CodeMirror.
- So no storage service is needed. The other topics (network, files, URLs,
  printing, speech, dialogs, which are to be modeless) get their own
  answers as the native IDE reaches them.

Open for the track: whether the IDE's browser services move behind the
platform for both hosts (the web's implementations then being the web
platform's), which N3 suggests and the capability style prefers to a native
subclass of the IDE.

## 6. Open questions

- `style:from:to:`: a style value (change `cssConverter`) or a small CSS
  parser? I propose the style value.
- The web surface: positioned spans (proposed) or a canvas?
- Who converts the help texts: this session (proposed, step 6) or the
  Emmanuel session with item 1?
- Fonts: the code typeface on each platform (Menlo natively; the web's
  current CodeMirror font), and the prose typeface for Emmanuel natively.

## 7. As built

### Step 1: TextLayout (2026-12-03, uncommitted)

`TextLayout.ns` (`TextLayout usingPlatform:sceneTree:`), platform-independent:
it uses SceneTree's values (Point, Rect, Font, Color) and nodes, and any
measurer that answers `metricsOf:font:` (a canvas).

- **`TextStyle`**: font, colour, background, underline, strikethrough,
  baseline shift; immutable, with `with...` copiers. `font:bold:italic:size:`
  names a font by family, weight and slant as CoreText takes it (PostScript
  names: Helvetica-Bold, Times-Italic, Menlo-Regular ...).
- **`StyledText`**: a String and its runs, built by `add:style:` and
  `addInline:style:`; `Inline` objects are one U+FFFC character each.
  `next:`, `previous:`, `runeAt:` work on UTF-8.
- **`Paragraph`**: text without line breaks. `layoutWidth:` cuts it into
  units (a word and its spaces; a CJK character; an inline object; a break
  after a hyphen or dash) and fills lines greedily; spaces hang past the
  width; a unit wider than the line is cut after the characters that fit.
  Each line's pieces (one per style run) are measured as a whole. Lines are
  as high as their tallest piece ('Xg' of each font, raised or lowered by
  its shift; an inline object's height), plus `leading`; aligned left,
  center or right.
- **Geometry**: `caretRectAt:`, `offsetAt:`, `offsetInLine:atX:` (a wrapped
  line does not offer its end, which is the next line's start),
  `rectsFrom:to:`, `lineIndexOf:`, `xAt:in:`.
- **`TextBlock`**: text with line breaks, a Paragraph for each; the same
  geometry in the whole text's offsets, `offsetAbove:atX:` and
  `offsetBelow:atX:` across paragraphs, and a selection over a line break
  covering the line to the width.
- **Drawing**: `addNodesTo:at:` adds Text nodes (one per piece), and Shapes
  for backgrounds, underlines and strikethroughs; `inlinesAt:` answers where
  inline objects go, for the caller to place.

Not yet: incremental relayout (a block is laid out whole), justification,
tabs as anything but spaces, measuring cached in TextLayout (CoreText's
canvas caches), line spacing defaults (lines are set solid: Emmanuel prose
will want `leading`).

Probes, run by `eastasia/scripts/text.sh`:

- `EastasiaTextLayoutProbeApp.ns`, headless (RecordingCanvas metrics), 21
  checks, identical on Eastasia (interpreted and compiled) and Eurasia.
- `EastasiaTextLayoutWindowProbeApp.ns`, natively with CoreText, 6 checks;
  writes `target/scene/textlayout.png`.
- Negative controls (scratch copies): spaces counted in the fit, CJK not
  breaking, an offset at a wrapped line's end put on that line, the shift
  ignored, and no width natively; each turns its checks red. The first CJK
  check could not tell CJK breaking from cutting a long word, and was
  replaced by one that can.

### Step 2: TextEditing on scenes (2026-12-03, uncommitted)

`TextEditing.ns` (`TextEditing usingPlatform:textLayout:`), platform-independent:
a `TextEditor` holds the buffer, caret, anchor, marked text and undo history,
and lays its text out as a TextLayout `TextBlock` (made again when the text
or width changes). A surface gives it a style (or a styler), a measurer, a
width (nil: no wrapping), the clipboard (`copier`, `paster`) and what to do
on change, accept, cancel and show.

- **Commands**, by AppKit's names, each with its `...AndModifySelection:`
  form: moves by character, word (letters, digits, underscore, anything
  beyond ASCII), wrapped line, paragraph, document, and up and down keeping
  the x they began at; deletes by character, word and to the line's ends;
  `selectAll:`, `selectWord:`, `selectParagraph:`; `copy:`, `cut:`,
  `paste:` (CR LF as one break; breaks become spaces in a single line);
  `undo:`, `redo:`; `insertNewline:` (accepts in a single line),
  `insertTab:`, `cancelOperation:`.
- **Undo**: typing goes on in one edit, as do deletions backward or forward,
  until the caret is moved or pressed; text an input method chose is undone
  to what it replaced, not to what was composed.
- **The mouse**: `press:clicks:extending:` (two clicks a word, three a
  paragraph, shift extends) and `dragTo:` by the unit pressed.
- **Input methods**: `mark:selected:`, `unmark` (keeps the composed text, as
  typed), `answer:` in characters.

In HopscotchForScenes, `TextEditorView` replaces `FieldEditor`: a bordered
box holding the text's box, drawn from the editor's block (text nodes, then
selection rectangles under, caret and input-method underline over).
`TextEditorFragment` gains `multiline` (set before it is shown): several
lines are as wide as the box is given and wrapped to it; the height follows
the text. `codeMirror:` is still a single line until step 3.

Changes to the scene modules:

- SceneTree: `SceneEvent clicks`, and `Dispatcher mouse:at:modifiers:clicks:`
  (the old selector is one click); SceneTreeCoreGraphics passes AppKit's
  `clickCount`, and maps Shift-Command-Z to `redo:`.
- SceneLayout: `afterLayout:`, actions run when the layout pass under way
  is over. A wrapped text's height is known only once its width is, in the
  layout hook; the editor asks there for the window to be laid out again.
- HopscotchForScenes takes `textEditing:` (`usingPlatform:sceneTree:
  sceneLayout:textEditing:host:`); all fifteen callers and `scene.sh`,
  `todomvc.sh` are changed to give it.
- TextLayout: `Paragraph place` is public (a block of paragraphs of unequal
  widths called it; step 1's probe never made one).

Probes (in `text.sh`): `EastasiaTextEditingProbeApp` (13 checks, headless,
both VMs), `EastasiaHopscotchEditorProbeApp` (7, headless: wrapping to the
window, growing on Enter and moving what is under it, rewrapping when the
window narrows, two and three presses, up, undo),
`EastasiaHopscotchEditorWindowProbeApp` (6, natively through AppKit's input
system, writes `target/scene/editor.png`). `scene.sh` still passes, 197
checks, with the field's editing now TextEditorView's. Negative controls:
the goal x not kept, edits not coalesced, an input method's text undone to
what was composed, the width not taken from the layout, clicks not passed
(headless and from AppKit), and redo not mapped; each turns its checks red.

Not yet: tabbing between fields, page up and down (they move a line),
incremental relayout (the whole text is laid out again on each change, and
the window is laid out again when the text's height changes), drag and
drop, a blinking caret, scrolling an editor of fixed height by the wheel
while selecting.

### Step 3: CodeEditorFragment on scenes (2026-12-03, uncommitted)

`codeMirror:` in HopscotchForScenes now answers a `CodeEditorFragment`,
CodeMirrorFragment's protocol over a multi-line `TextEditorView`:

- **Edit state**: the first change enters it and shows a bar of ✓ and ✕
  over the editor (unless `useEditControls` is false); `leaveEditState`
  hides it and the message. Command-Return (`accept:`) and Escape
  (`cancelOperation:`) act only in the edit state; Shift-Return
  (`evaluate:`) in any. Enter breaks the line. `defaultAcceptResponse` and
  `defaultCancelResponse` as in HopscotchForHTML5.
- **Text**: `text:` (and reconciliation out of the edit state, when the
  text differs) is CodeMirror's setValue: caret at the start, styles and
  line backgrounds cleared. `text:origin:` replaces the differing range only
  (`TextEditor replaceFrom:to:with:`, not told as a change), keeping the
  caret outside it. `textBeingAccepted`.
- **Selection and lines**: `selectedTextBeingAccepted`,
  `currentLine(BeingAccepted)`, `currentLineNumber`, `currentColumnNumber`
  (from 0, in characters), `selectCurrentLineBeingAccepted`,
  `replaceSelectionBeingAcceptedWith:` (a change, as CodeMirror's was).
- **Colorizing**: `resetStyles`, `style:from:to:` (1-origin, inclusive byte
  indices). A style is a TextStyle, or a CSS string of the declarations
  Browsing's table uses (`color` by name or `#rrggbb`, `font-weight`,
  `font-style`, `font-family` serif / monospace / sans, `text-decoration`
  underline / line-through, `background(-color)`). Later ranges are over
  earlier ones. Each call lays the text out again when it is next shown
  (`TextEditor restyle`): no batching beyond that yet.
- **Decorations and messages**: `lineBackground:at:` (for diffs; drawn the
  editor's width under the text), `showMessage:`, `showFragment:`,
  `removeMessages`; `readOnly:`; `focus` (the fragment's and the view's, for
  the IDE's `editor focus`); `setWidth:height:`.
- Not yet: widgets in the text (`replace:`, `insert:atLine:andColumn:`),
  the CodeMirror object's own API (Ampleforth's raw-view sync, diff
  decorations by CodeMirror classes): those clients change in step 4.

Keys (SceneTreeCoreGraphics `commandForShortcut:`): Command-Return is
`accept:`, Shift-Return `evaluate:`. TextEditor carries them out with
`onAccept` and `onEvaluate` (a line break if there is none).

TodoMVC still runs unchanged, now in the code editor; its probes accept with
Command-Return, as CodeMirror on the web required (Enter breaks the line).

The code editor's probes colorize with the IDE's own NewspeakColorization,
as Browsing does (`resetStyles`, then `style:from:to:` with the CSS of
Browsing's `cssConversionTable`, copied verbatim into the probes). They are
packaged on the reflective platform, as Eurasia's IDE runs:
`RuntimeWithMirrors` over the base `Runtime`, with the compiler modules it
uses (`text.sh`'s `$REFLECTIVE`, as `eurasia/scripts/reflection-tests.sh`
has it), and CombinatorialParsing, NewspeakGrammar, NewspeakColorization,
GraphicsForHTML5 and TextModule (`$COLORIZING`); a `ColorizerPlatform` in
each probe adds `graphics` and `text` to the reflective platform, as
WebRuntime does. All of it starts natively on Eastasia (both VMs headless,
and in the window). An earlier draft said the colorizer could not run on
Eurasia for want of mirrors: wrong. Only the minimal `Runtime.ns` the probes
were packaged on lacks them. Negative control: the colorizer's ranges
dropped, and the colour check fails.

Probes (in `text.sh`): `EastasiaCodeEditorProbeApp` (18 checks, headless,
both VMs) and `EastasiaCodeEditorWindowProbeApp` (4, natively through
AppKit; writes `target/scene/code.png`, the method colorized as in the IDE:
pattern bold, arguments gray, comment blue, return blue, sends serif). `scene.sh`: 197 checks pass.
Negative controls: accept out of the edit state, setValue keeping styles,
text:origin: as a setValue, hexadecimal colours ignored, reconciliation
dropping what was typed, and Command-Return unmapped natively; each turns
its checks red.

### Step 4a: the web surface, behind a switch (2026-12-04, uncommitted)

HopscotchForHTML5 now has the Newspeak editor beside CodeMirror's:

- **The switch**: `useNewspeakEditing: aTextEditingModule` (a lazy module
  slot, `newspeakEditing`, nil until set). Until an application calls it,
  `codeMirror:` answers `CodeMirrorFragment`, as before; after it,
  `CodeEditorFragment`. Nothing in the IDE calls it yet.
- **`CodeEditorFragment`** (web): the protocol of the native one (step 3),
  its bar and message as DOM, over a `TextEditorSurface`.
- **`TextEditorSurface`**: TextEditing's editor in a page. Text measured by
  a `CanvasTextMeasurer` (a 2D context's `measureText`, the font's
  `fontBoundingBox` ascent and descent; a TextLayout font name such as
  `Helvetica-Bold` becomes CSS `bold 13px Helvetica, Arial, sans-serif`),
  drawn as absolutely placed spans (findable and printable), with divs for
  line backgrounds, the selection, the caret and the composed text's
  underline. Input through a textarea kept out of sight at the caret:
  `keydown` gives the commands, with the Mac's keys (Option words, Command
  lines and the document, Command-Enter, Shift-Enter, Escape, Command-Z and
  Shift-Command-Z, Command-A); `beforeinput` the text typed; composition
  events an input method's marked text; `copy`, `cut`, `paste` the real
  clipboard. Presses use the event's `detail` for two and three clicks. A
  `ResizeObserver` rewraps it when its width changes.

Shared code moved into TextEditing, so both Hopscotches use the same:
`CodeStyles` (the ranges, the CSS of Browsing's table made TextStyles, and
the styled text; a CSS style is resolved when the text is styled, as an
editor may be colorized before it is shown, which the web probe found), and
`TextEditor currentLine`, `currentLineNumber`, `currentColumnNumber`,
`selectCurrentLine`. TextLayout exposes `sceneTree`.

Two faults found by the browser, fixed on both surfaces:

- **Tabs.** TextLayout measured a tab as the font gives it (a few points),
  while the browser draws it to a tab stop: spans overlapped. A tab is now
  a piece of its own, reaching to the next tab stop (four spaces of the
  paragraph's font, CodeMirror's tab size), drawn as nothing; `xAt:in:`
  answers a piece's end by its width, so what is measured is what is drawn.
- **Cancel.** `defaultCancelResponse` restored the text without clearing
  the styles of what had been typed, which then fell on the wrong
  characters. It now goes through `setValue:`, as CodeMirror's did.

Probe: `CodeEditorWebProbeApp.ns` and `tool/code-editor-web-probe.sh` (with
`tool/code-editor-web-probe.mjs`): stages the sources as `build.sh` does,
in a temporary directory, compiles on `PrimordialSoup/WebRuntime`, serves a
uniquely named snapshot from `out/` (the :8080 server must run), drives it
in headless Chrome over CDP with DOM events, and removes the snapshot. 20
checks: the editor in place of CodeMirror, wrapping and rewrapping on
resize, colorizing from CSS, the bar, focus and the drawn caret, typing,
Enter, undo and redo, word and line keys, copy and paste (CR LF), an input
method's composition and its undo, double click and Shift-Enter,
Command-Enter, and Escape clearing the styles typed over. Negative control:
the build before the cancel fix fails the Escape check. psoup's WASM VM
only; Eurasia's web host is not yet tried.

### The rest of step 4

- **4b: the IDE, behind the switch.** Bring SceneTree, TextLayout and
  TextEditing into the IDE (HopscotchWebIDE's three registry sites, and
  Eurasia's build list), and call `useNewspeakEditing:` at startup when a
  setting asks for it (a localStorage key), so it can be tried in the IDE
  without a rebuild to go back. Client changes for parity: Browsing's
  `colorizingBlockFor:` gives a JSObject whose `css` is the style (the
  fragment reads it); the diff decorations (`SideBySideDiff`,
  `CompareToLiveDecorator`) move from CodeMirror's `addLineClass` and
  `markText` to `lineBackground:at:` and style ranges; Documents'
  `editor setSize:` becomes `setWidth:height:`; `editor focus` works
  already (the surface answers `focus`). Widgets in the text (`replace:`,
  Make DoIt Button) are still to do.
- **4c: Ampleforth's raw view** (with the Emmanuel session): its sync
  reaches into CodeMirror (`coordsChar`, `posFromIndex`, `findWordAt`,
  `scrollIntoView`, a transient mark, UTF-16 indices). The fragment gives
  the same in Newspeak: the offset at a point, a point's offset, the word
  at an offset, showing an offset with a margin, a transient highlight; in
  bytes, so the UTF-16 conversions go.
- **4d: CodeMirror removed** once the IDE has run on the Newspeak editor
  for a while: CodeMirrorFragment, the switch, CodeMirror's files and
  script tags. HopscotchForCroquet keeps CodeMirror's document as a shadow
  until it is ported.

### Step 4b: the IDE, behind a setting (2026-12-04, uncommitted)

- **The setting.** HopscotchWebIDE's initializer calls
  `installNewspeakEditingIfAsked:`: if this browser's localStorage has
  `ns_newspeak_editor` set to `'true'`, it calls `useNewspeakEditing:` with
  a TextEditing over TextLayout over SceneTree, and every `codeMirror:` in
  the IDE answers the Newspeak editor. To try it:
  `localStorage.setItem('ns_newspeak_editor', 'true')` and reload;
  `removeItem` and reload to go back. Without the key nothing changes.
- **The modules in the IDE builds.** SceneTree, TextLayout and TextEditing
  are in HopscotchWebIDE's three registry sites (manifest slots, both
  `at:put:` cascades, the Newspeak name list) and in EurasiaIDE's slot list
  and name lookup. A rebuild is needed to try it (new modules, and a change
  to the IDE's startup).
- **The clients unchanged.** Browsing, Documents and the others still reach
  into what they take to be CodeMirror's object, and the Newspeak editor's
  surface answers those calls: `focus`, `getValue`, `setValue:`, `refresh`,
  `setSize:height:`, and for the diffs `addLineClass:_:_:` and
  `markText:_:_:`, with CodeMirror's `{line. ch}` positions and CSS class
  names whose background colours it reads from the page's style sheets
  (Browsing injects them). A style given as Browsing's colorizer gives it,
  a JavaScript object whose `css` is the CSS, is unwrapped
  (`isKindOfJSAlien`). `captureHostState` keeps unaccepted typing across
  Eurasia's live snapshots; the measurer's canvas is a lazy slot, made
  again after a restore. So no client file is touched while the Emmanuel
  session has them open; they can move to the editor's own protocol when
  CodeMirror goes (4d).
- **Tried in the IDE** (psoup, a snapshot built from the tree in a
  temporary directory, headless Chrome, the setting on): it boots without
  errors and with no CodeMirror on the page; a workspace's evaluator is the
  Newspeak editor; typing `3 + 4` is colorized by the IDE's own colorizer
  (numbers gray, sends serif), Shift-Enter evaluates it and the IDE shows
  7; an evaluation's error is shown in its message; a class browser
  (Actors) renders. Method editing and accepting in a class browser were
  not driven (the probe could not open a member's editor); Gilad's own
  test in the IDE is the next check. Eurasia's IDE was not built.
- **Web probe**, 23 checks now: the diff calls tint a line and mark
  characters in the classes' colours, a Browsing-style object style is
  applied, and setValue: clears the tints. Negative control: without the
  unwrapping and the line tint, those checks fail.

Still to do in step 4: widgets in the text (`replace:`, Make DoIt Button);
4c, Ampleforth's raw view; 4d, CodeMirror removed and the clients moved to
the editor's own protocol.

### Keys, as CodeMirror's Mac key map had them (2026-12-04, uncommitted)

Gilad found Shift-Command-Return doing nothing in workspaces. CodeMirror
took it as accept in the edit state (with its bar) and evaluate otherwise;
the Newspeak editor took Command first and accept did nothing out of the
edit state. Both surfaces now follow CodeMirror's `macDefault` (with
`basic` and `emacsy`), by AppKit's command names:

| Keys | Command |
|---|---|
| Return / Shift / Command / Shift-Command | `insertNewline:` (keeping the line's indentation, as `newlineAndIndent`) / `evaluate:` / `accept:` / `acceptOrEvaluate:` |
| Escape | `cancelOperation:` |
| Tab, Shift-Tab | a tab, or over a selection `indentMore:`; `insertBacktab:` (indent less) |
| Command-A, Z, Shift-Z, Y | select all, undo, redo, redo |
| Command-D, [, ] | `deleteLine:`, `indentLess:`, `indentMore:` |
| Home, End (Command: the document) | the line's start and end |
| Command-arrows, Option-arrows | line ends and the document; words |
| Backspace / Delete with Option, Command, Control-Option | words; to the line's ends; the word after |
| Control-A, E, F, B, N, P, V, Shift-V | Emacs moves: the line's ends, characters, lines, pages |
| Control-D, H, K, T, O | delete forward, backward, `killLine:`, `transpose:`, `openLine:` |

On the web, Command is the Meta key on a Mac (Control elsewhere); before,
Control was taken as Command, so Control-A selected everything. Natively,
AppKit's key bindings give the Emacs keys; the scene view maps Return with
modifiers, Home and End, Control-O and the Command keys itself
(`commandForShortcut:`).

TextEditing gained `acceptOrEvaluate:` (with `canAccept`, which the code
editors set to their edit state and bar), `deleteLine:`, `indentMore:`,
`indentLess:`, `insertBacktab:`, `killLine:` /
`deleteToEndOfParagraph:`, `deleteToBeginningOfParagraph:`, `transpose:`,
`openLine:`, and `autoIndent`. Undo now puts the caret and selection back
as the command found them (it kept them as the command had moved them to
say what it replaced, so undoing a Backspace left a one-character
selection).

Indenting uses a tab, as Newspeak source does (CodeMirror's default was two
spaces); unindenting takes a tab or up to four spaces. Not mapped:
CodeMirror's find and replace (it had no search add-on; the browser's find
works on the spans), Command-U (undo selection), Option-F/B/D.

Checks: the web probe has nine more (Shift-Command-Enter both ways,
Control-A, indentation kept, Command-D, Command-] and [, Home, Control-T
and K, undo's caret), the native window probe three (Shift-Command-Return
out of the edit state, Home, Command-D). Negative controls: without the
Shift-Command rule, its check fails on each surface.

### N1: the native platform and the application (2026-12-04, uncommitted)

- **`platform/Eurasia/NativeRuntime.ns`**: Eurasia's runtime for its native
  host (Eastasia), as `WebRuntime` is for its web host, so it sits beside
  it (a module of another platform directory would be prefixed and kept
  from the natives table). Its `Platform over:` the reflective platform
  answers kernel, collections, mirrors, actors, js, fonts, graphics, text
  (psoup's, as WebRuntime's), `aiAccess`, and `hopscotch`: HopscotchForScenes
  over SceneTree, SceneLayout, TextEditing and SceneTreeCoreGraphics, made
  lazily, at first use, when it also loads CoreGraphics and CoreText and
  makes the application a regular one. Nothing touches the host at genesis.
  `host` is nil (N3); `vmName` Eastasia, `operatingSystem` macOS,
  `supportsLiveSnapshots` false for now.
- **The build.** EurasiaDeployment's Builder has a platform definition,
  `withMirrorsAndNativeHopscotch` (base, mirrors, NativeRuntime, the native
  Hopscotch's modules, BuildInfo), and EurasiaBuildList an application,
  `native-ide`: HopscotchWebIDE on it. Its entry is generated as the other
  applications' are, so there is no hand-written `EastasiaIDEApp`.
  `eastasia/scripts/native-ide.sh` builds it as Eurasia's `build.sh` does
  but into `eastasia/target/native-ide` (Eurasia's `target/build` is left
  alone), then runs it with `eastasia --app`; `build` only builds, `check`
  runs it for a while and reports.
- **Where it gets to.** Genesis builds the platform; HopscotchWebIDE's
  module is instantiated and its `main:args:` runs natively. Its first
  failure is its first line, `platform js localStorage`: N3's storage, kept
  in the image (decided). Next in `main:args:`: the page's `document` (its
  title), then `loadOrRestoreUsingPlatform:`.

### N2 and N3 under way (2026-12-04, uncommitted)

Following the native start-up, failure by failure (`native-ide.sh check`):

1. **The backup removed** (decided above): HopscotchWebIDE no longer writes
   `backup` or its time stamps on each Accept, has no `RestoreDialog`,
   `ensureLocalStorage:`, `loadOrRestoreUsingPlatform:` or `loadFrom:`;
   `main:args:` starts the IDE on the image it is in (`setupIDEUsing:`). The
   version counter starts at 0. Browsing's three backup hunks (Save Sources
   and its menu item; dropping a deleted class from the backup, twice) are
   still there; Browsing.ns holds the Emmanuel session's uncommitted work.
2. **The title**: `Hopscotch applicationTitle:`, on both Hopscotches (the
   page's title; natively the process's name). HopscotchWebIDE uses it in
   place of setting `document`'s title.
3. **Images**: HopscotchForScenes `images`, an `Images` answering each of
   WebRuntime's images as an `ImageResource` named by its file, not yet
   drawn. Drawing them, and packaging the PNGs into the image so that a
   base image can still be copied anywhere, is to come.
4. **What the IDE's modules take from Hopscotch when built**: `fragments`,
   `Window`, `ducts` (NativeRuntime gives Ducts), `aiAccess` (the
   platform's), `aiColors`, `Gradient` (kept, not drawn), the synchronized
   inbox, `chatBubbleHtml:role:`. Placeholders where nothing native exists
   yet: `HTMLFragment` shows its text without tags; `FileChooserFragment`
   and the AI chat's presenters (`NotYetNativePresenter` subclasses) say
   they are not native yet. (The chat presenters are native since
   2026-12-17, shared in AI_IDE_Support; see "AI chat records".)

5. **Browsing's backup pieces removed** (after the Emmanuel session
   committed, 2e0e2d7a): the toolbar's Save button (`saveAll`, with its help
   line and mapping) and `saveSources`; deleting a class no longer edits the
   backup. HopscotchWebIDE's version counter, which only stamped backups,
   is gone too.
6. **CSS through Hopscotch**: `Hopscotch installStyleRules:named:` (the web
   adds a `<style>` once by its name; natively nothing, as there is no CSS).
   Browsing's diff colours go through it (`diffSideBySideStyleRules`).
   Natively the diff tints wait for the diff code to use the editor's
   `lineBackground:at:` (step 4d).
7. **Windows**: the fork's `HopscotchWindow` has HopscotchForHTML5's factory,
   `into:openSubject:` (where it goes: its extent, or nil for the default),
   with `openSubject:` and `openSubject:extent:` on its own class side, so
   that the IDE's `IDEWindow` subclasses it unchanged. Class-side methods are
   not inherited in Newspeak, so `IDEWindow` keeps its own `openSubject:`; it
   now asks Hopscotch where a window goes (`Hopscotch windowContainer`: the
   page's body on the web, nil natively) instead of naming the page's body.
8. **Toolbar**: `imageButton:action:size:` natively a narrow button showing
   the image's glyph (`glyphFor:`), until images are drawn; `toolTip:` kept,
   not yet shown; `styleButtonSize`.

Where it gets to: the IDE module is built, its names set up, and its window
and toolbar made natively; the home page's presenter is being made. Next it
needs the presenters' help (`helpSection`).

Checked after this round: the scene suite (197), the text probes and the web
probe pass; the web IDE (psoup, built from the tree) boots without errors, its
diff styles installed through Hopscotch, with no restore screen, and
navigates. The Eurasia IDE was not rebuilt.

### The native home page (2026-12-04, uncommitted)

The native IDE now shows its home page: toolbar, the Navigation heading with
its help and menu buttons, the three links, "Did you know?" with its toggle,
and the build line ("on Eastasia"). `native-ide.sh check` writes a picture
of the window (`target/native-ide/home.png`) and reports no failure past the
logged ones (repository configurations and API keys: N3's secrets).

Ported to the fork on the way, each as HopscotchForHTML5 has it unless said:

- **Help**: every Presenter's `helpHolder`, `helpSection`, `helpButton`,
  `closeHelpButton`, `helpContents`, default `helpText`; help kept open
  across reconciliation. `ampleforth:mapping:` (help written as HTML) is a
  note, "This help is not native yet", until help moves to Emmanuel (steps 5
  and 6, decided).
- **Toggles**: `ToggleComposer` (a disclosure glyph, ▸ and ▾, beside its
  content; expanded state and both contents kept across reconciliation;
  `tag` as its key; `showsToggle`) and the `collapsed:expanded:` family,
  `expanded:collapsed:`, `taggedColumn:`, `taggedRow:`.
- **Factories**: `dropDownMenu:` (a ⋮ button popping the native menu up at
  itself), `imageButton:action:`, `elastic:`, `html:`, `image:` and
  `linkImage:action:` (glyphs), `homeButton`, `holder:tag:`, `deferred:`,
  `initially:deferred:`; `zebra:`, `floating:`, `floatScope:` and
  `wrappingRow:` give their content unchanged for now; `alert:` writes to
  the output (no modal dialogs).
- **Fragments**: `color:` (a background: a scene colour, psoup's Color, or
  a Gradient's top colour until gradients are drawn), `height:`,
  `smallFont`, `toolTip:` (kept, not shown).
- **Browsing**: the home page's tips are shown in turn (`randomBitOfWisdom`)
  instead of with JavaScript's `Math.random`, on both hosts;
  `buildVersionInLocalTime:` makes its JavaScript options inside its guard.
- **For tests**: `HopscotchWindow writePictureTo:`, and NativeRuntime's
  `--picture=<file>` hook, which writes the current window 15 seconds after
  Hopscotch is made (screencapture needs a permission we do not take).

Probe: `EastasiaHopscotchHelpProbeApp` (in `scene.sh`), 11 checks: help
empty, shown, kept across an update, closed; the default text; the note for
HTML help; a toggle collapsed, expanded by a press, kept expanded across an
update, collapsed again. Negative controls: without keeping help, and
without keeping a toggle's state, their checks fail.

Next on the track: the home page's links (Newspeak Source, Workspaces) and
N4, a workspace.

### N4: evaluating in a native workspace (2026-12-04, uncommitted)

Workspaces, from the home page, opens Workspace1 natively (its inspector,
the evaluation buttons, the code editor); `3+4`, typed, selected and
evaluated (`evaluate:`, Shift-Return), shows 7, colorized as on the web.
What it took:

- **Colorizing makes no host objects.** Browsing's `colorizingBlockFor:`
  passes the CSS string itself; HopscotchForHTML5's CodeMirrorFragment
  wraps a string into CodeMirror's options object (a JavaScript object is
  still accepted). Checked on the web: CodeMirror's marks carry the same
  CSS as before.
- **Text colours**: a label's or a link's `color:` may be psoup's Color (as
  the IDE gives it), converted by `sceneColorOf:` like backgrounds.
- **Focus after evaluating**: `ed editor focus`, as the rest of Browsing
  has it, rather than `ed visual focus` (a DOM element's).
- **For tests**: NativeRuntime's hooks `--click=`, `--type=`, `--command=`
  and `--expect=` (in order, 5 s apart); HopscotchWindow `typeText:`
  (focusing the first text-taking box of the content, not the toolbar's
  search field), `command:`, `showsLabel:`.

Check: `eastasia/scripts/native-ide.sh workspace` passes only if the window
shows 7; with `NEGATIVE=1` (no evaluation) it fails, as it must.

Still swallowed and logged at start-up: repository configs and API keys
(N3: secrets, git), the typechecker snapshot (`NotFound: 'InternalKernel'`),
and recording an Accept in drafts (no isomorphic-git natively; N3's git).

Next on the track: Newspeak Source and N5, a class browser.

### N5: a native class browser (2026-12-04, uncommitted)

Newspeak Source (the Root namespace) lists the classes natively; a module
(Ducts) opens as on the web, as its instance with its class presenter
(factory, comment, slots, nested classes, method categories); a nested
class (Duct) the same; a method (beWeak) expands to its source in the code
editor, colorized exactly as the web colorizes it (same ranges, same CSS,
compared with a web IDE build); edited, it enters its edit state (✓ ✕);
accepted (`accept:`, Command-Return), it is compiled, leaves the edit state
and is shown again as the IDE prints it. Nothing is written to disk: the
accepted method lives in the running image (git and image saving are N3).

What it took:

- **Labels of several lines**: the web's labels are `white-space: pre`, so
  a comment's line break is a line break; a scene Text drew one line and
  dropped it ("theprototype"). SceneTree's Text now draws its lines one under
  another and counts the lines after the first into its descent (with a
  `lineHeight`), so SceneLayout lays it out unchanged (`label metricsIn: m`).
  Note: Newspeak has no `\n` escape; `'\n'` is a backslash and an n. A line
  feed is `String fromRunes: {10. }`.
- **For tests**: `CLICKS` in native-ide.sh is read with the shell's quoting
  (`CLICKS="--click='Newspeak Source'"`).

Checks: `eastasia/scripts/native-ide.sh browse` passes only if the edit bar
appears and then goes on accepting; with `NEGATIVE=1` (no accept) it fails.
EastasiaSceneLayoutProbeApp checks a two-line label's height and drawing;
with the multi-line path switched off both checks fail.

Seen, not yet fixed: the ? buttons in Root's rows do not line up (they sit
after each comment rather than in a column); type errors and broken
dependents are not shown (`NotFound: 'InternalKernel'`, the typechecker).

Next on the track: N3's services (Keychain secrets, the git drafts repo,
saving the image), then N6 after steps 5 and 6.

### N3, first part: secrets (2026-12-04, uncommitted)

Secrets are a Host service, attenuated by prefix: `host secretsFor:
prefix` answers an object with `at:`, `at:put:` and `removeKey:` over the
secrets under that prefix only.

- **Web**: primordialsoup's `Host` (its class `Secrets`), over localStorage
  under `prefix , key`, the names used before, so stored keys carry over.
  `HostForCroquet` gives its local host's: secrets are a client's own,
  never shared through the session.
- **Native**: `platform/Eurasia/NativeHost.ns`, the native platform's
  `hostModule` (`NativeRuntime host`, as WebRuntime's). Its `Secrets` keep
  generic passwords in the login Keychain, service `Newspeak`, account
  `prefix , key` (Security's `SecItemCopyMatching`, `SecItemAdd`,
  `SecItemDelete` by the FFI, from Security's BridgeSupport). The other
  services say they are absent rather than fail: `fetcher` and `performer`
  nil, `fetchAvailable`, `gitAvailable`, `busAvailable` false,
  `whenReady:` at once.
- **Consumers**: AI_IDE_Support keeps the providers' API keys in
  `host secretsFor: 'ns_ai_apikey_'` (keyed by provider class name);
  HopscotchWebIDE's model discovery reads them there (`apiKeyFor:ide:platform:`);
  Repositories keeps git tokens in `secretsFor: 'ns_vcs_pat_'` (keyed by
  host). HopscotchForHTML5's own AIChatSetupSubject (chats in web
  applications, not the IDE) still uses localStorage directly.
- A prefix is concatenated, not a namespace: whoever hands out prefixes
  must not hand out one that is a prefix of another's.

Checks:
- `eastasia/scripts/native-ide.sh secrets`: EastasiaKeychainProbeApp, five
  checks (missing is nil, saved reads back with a non-ASCII character,
  saving again replaces, another prefix does not see it, removed is nil),
  under `ns_probe_`, cleared before and after. Negative control: with the
  prefix left out of the account, the attenuation check fails.
- End to end, natively: a dummy key put in the Keychain for
  AnthropicProvider makes the IDE's model discovery run at start-up (and
  report that there is no host fetcher); without it, discovery does not
  run.
- End to end, on the web (psoup IDE built from the tree, headless, model
  providers' hosts blocked): a key in localStorage makes discovery run;
  none, it does not.

Native start-up now logs only: repository configs and the
OpenAI-compatible base URL (settings: next), the typechecker snapshot, and
recording an Accept in drafts (git).

### N3, second part: settings (2026-12-04, uncommitted)

Decided (Gilad, 2026-12-04): settings are objects in the image, and on the
web are also written through to localStorage, so that a reload keeps them
while psoup is with us.

`host settingsFor: prefix`, beside `secretsFor:`: `at:`, `at:put:`,
`removeKey:` over strings by name.

- **Native** (`NativeHost`): a Map in the host, in the image only.
- **Web** (`Host`): pairs in the host (a tuple, `settingsStore`, replaced
  on each change: a lazy slot sees only the module's slots, none of which
  gives a collection class, and an eager slot cannot be added to a live
  module; `readyBlocks class` does not work, Newspeak objects do not answer
  `class`). A read the image does not have falls back to localStorage under
  `prefix , key` (the names used before) and is kept; a write goes to both,
  the image first. `HostForCroquet` gives its local host's.
- **Consumers**: Repositories `settingsFor: 'ns_vcs_'` (`repos`, `author`;
  its `repoConfigsKey`, `authorStorageKey` and `localStorage` slots are
  gone); AI_IDE_Support `settingsFor: 'ns_ai_'` (`baseurl_<class>`,
  `active_chat_doc`, `server_web_tools`); AIAccess the same (`models_...`,
  its model caches, renamed from `localStorageModelsKey` to
  `modelsSettingName`, and `web_fetch_proxy`); HopscotchWebIDE's model
  discovery reads base URLs there. Left in localStorage: the editor switch
  (`ns_newspeak_editor`, which goes with CodeMirror) and Host's own
  `ns_host_origin`.
- On the web the `ns_ai_` settings and the `ns_ai_apikey_` secrets share
  localStorage; everyone given `ns_ai_` settings already holds those keys.

Checks:
- `native-ide.sh secrets` now also checks NativeHost's settings (six
  more: missing nil, read back, another prefix blind, one store per
  prefix, settings are not secrets, removed nil).
- On the web (psoup IDE from the tree, headless, evaluating in a
  workspace): an author preset in localStorage is read
  (`ide repositories storedAuthorName` = 'Preset'); saving one writes
  localStorage too; changed in localStorage behind the IDE's back, the IDE
  still answers what the image holds ('Written'). The first build, whose
  store was made with `readyBlocks class`, failed every one of these and
  logged each failure.
- Typechecker suite: 340/340 with HopscotchWebIDE.ns appended (its three
  structural tests need it; without it they fail with NotFound, as before).

Native start-up now logs only the typechecker snapshot and recording an
Accept in drafts (git). Saving settings natively also needs JSON, still
JavaScript's (`JSON parse:`/`stringify:` in Repositories and AIAccess): a
shared Newspeak JSON is one of the libraries section 5.1 lists.

### N3, third part: the drafts repository in real git (2026-12-04, uncommitted)

Natively, every Accept is recorded in a real git repository, as on the web
in isomorphic-git's: a `Baseline:` (or `Resync from vfuel:`) commit for a
class the first time, then `Accept: <classes>` with the per-member list.

- **NativeHost** gives `gitRepositoryAt: dir`, a `GitRepository`: git
  (`/usr/bin/git`, run synchronously by NSTask) in that directory, and
  files read, written and removed under it, by relative paths that may
  not climb out of it. And `draftsRepository`: a `DraftsRepo` over one in
  `newspeak-ide-drafts` in the current working directory (decided: the
  drafts default to the working directory; a directory of its own there,
  so that a repository the user works in is never written to). The web's
  Host (and HostForCroquet) answer `draftsRepository` nil.
- **DraftsRepo** has the recording half of VCSIsomorphicGitBackendProvider's
  protocol (`divergesFromHEAD:newFiles:`, `hasSubtree:`,
  `stageSubtreeReplacements:newFiles:`, `commit:`), answering Newspeak
  promises and a diff as a Map of Lists of paths. Its working tree is kept
  equal to HEAD, so divergence is checked against the working tree (and
  `git status` for that prefix), with no git call per file. Diffs are read
  line by line: git's `-z` output does not survive the trip to a String.
  Not yet: the history half (`history`, `historyOf:`, `readBlobAt:in:`,
  `memberSourceAt:in:`, `snapshotAt:`); `isReadyForHistory` is false, so
  Browsing's history views wait.
- **The IDE's Accept hook** (`recordAcceptForBuilders:baselines:prefixes:`,
  `maybeCommitBaselineFor:files:`) is now one chain of Newspeak promises
  (`platform actors Promise when:fulfilled:`) over `draftsRecorder`: the
  host's drafts repository, or, on the web, `JSDraftsRecorder`, which
  adapts isomorphic-git's DraftsRepo (its JavaScript promises through a
  Resolver, its diff into a Map of Lists). `ide drafts` is still
  isomorphic-git's on the web, for the history views.
  `partitionDiffPaths:marker:into:` takes a List.

Checks:
- `eastasia/scripts/native-ide.sh drafts`: EastasiaDraftsProbeApp, eleven
  checks in a fresh temporary repository (a climbing path refused; diverges
  and no subtree at first; staged files added; committed with a SHA, no
  longer diverging; modified and added; removed; the log; a promise
  answered by a `when:fulfilled:` block is flattened). Negative control:
  with dropped files not removed, the removal check fails.
- Natively, end to end: `native-ide.sh browse` (accepting `beWeak`) leaves
  `Baseline: Ducts` and `Accept: Ducts` (`~ Duct method beWeak`) in
  `target/native-ide/newspeak-ide-drafts`. The checks run the IDE in
  target/native-ide; `native-ide.sh` (run) runs it in the caller's
  directory.
- On the web (psoup IDE from the tree, headless): accepting the same edit
  adds `Baseline: Ducts` and `Accept: Ducts` to isomorphic-git's drafts;
  without the Accept, nothing is added.
- Typechecker suite 340/340 (with HopscotchWebIDE.ns).

Native start-up now logs only the typechecker snapshot (`NotFound:
'InternalKernel'`).

### N3, fourth part: history from the drafts repository (2026-12-04, uncommitted)

A member's history (the ☰ button) works natively: its commits are listed
from real git, and an entry expands to that version's source, with Make
Live and Compare to live.

- **NativeHost DraftsRepo** answers what Browsing's history views read:
  `cachedHistoryOf:` (git log for the member's file, newest first, each
  entry a Map shaped as isomorphic-git's: `oid`, `commit message`,
  `commit author timestamp`), `cachedMemberSourceAt:in:` (git show; empty
  where the file was not there), `historyOf:` and `memberSourceAt:in:` (the
  same, as fulfilled promises), `isReadyForHistory` (true),
  `invalidateHistoryCache` (nothing is cached), `name` (#drafts). Git
  answers at once, so the cached accessors never miss and the views'
  asynchronous path (JavaScript promises) is not taken natively.
- **Browsing**: `MemberHistoryPresenter entriesIn:` takes a log as a List
  or a JavaScript array; `formatTimestamp:` falls back, without JavaScript's
  Date, to `utcTimestamp:` (YYYY-MM-DD HH:MM UTC, by civil_from_days);
  `CompareToLiveDecorator` shows a blank its presenter gives it
  (`onEntry:showing:`) instead of a hidden div.
- **HopscotchForScenes**: a HolderComposer's `content:` lays the window out
  again, as a toggle does (replacing a box only forgot its measurements:
  the history was drawn piled up at one spot); StaticLabelFragment
  `italic`; HopscotchWindow `pressLabel:near:` for tests (the ☰ in a
  method's row, not the toolbar's), as NativeRuntime's `--click=<label>@<other>`.

Checks:
- `native-ide.sh history`: accepts beWeak, opens its history, which must
  list `Baseline: Ducts`, and expands it (Make Live). With `NEGATIVE=1` (no
  Accept, no history) it fails.
- `native-ide.sh drafts`: six more checks (ready; a member's history,
  newest first; entries shaped as isomorphic-git's; source at a commit;
  empty where absent; no history for a file never touched).
- On the web (psoup IDE from the tree, headless): after an Accept, beWeak's
  history shows its entries (not stuck loading), and an entry expands
  (Make Live).

Not yet natively: Compare to live's diff marks (SideBySideDiff drives
CodeMirror's addLineClass/markText on the editor's JavaScript object),
and the permanent Repositories (isomorphic-git, with remotes).

### A crash, and the handler of last resort (2026-12-04, uncommitted)

The native IDE checks crashed Gilad's Mac (kernel panic: WindowServer
watchdog; 16 eastasia processes, six of them at 34-48 GB). Two causes:

- **native-ide.sh leaked every IDE it started**: `(cd "$OUT" && eastasia
  ... & pid=$!; ... kill $pid)` backgrounds a subshell, so the kill missed
  eastasia. Now `run_app` execs eastasia (so `$!` is the VM), kills it with
  a hard fallback and on interrupt, watches its resident memory and fails
  the run past `MAX_MB` (4096), and records the peak in run.txt.
- **A handler of last resort that fails re-entered itself without end**:
  its failure came back to `MessageLoop unhandledException:from:`, which
  called it again, each time on a deeper stack. The IDE's handler opens the
  debugger, which fails natively (`ActivationPresenter highlightSourceRange`
  makes a JavaScript Object for CodeMirror), so an IDE that hit any error in
  a timer callback ran away. Now a flag (`inHandlerOfLastResort`, cleared
  before each `finish:`, which abandons the turn without unwinding) makes a
  failure of the handler print itself and end the turn. Fixed in Eurasia's
  Actors (Eurasia and Eastasia) and in psoup's, which had the same code.

Checks: `native-ide.sh lastresort` (EastasiaFailingHandlerProbeApp: the
handler is entered once and the VM goes on; with Actors as committed it was
entered 20 times, the probe's bound, on Eastasia and Eurasia; a psoup twin
showed the same before and after). The native IDE with `--fail` (a
deliberate error in a timer callback) stays at 243 MB for two minutes; it
reached 1.2 GB within ten seconds before.

Still to do: the native debugger (Debugging.ns: CodeMirror source marking,
JavaScript objects).

### N3, fifth part: saving the image natively (2026-12-04, uncommitted)

Save Image (⤓ in the toolbar) works natively, and the saved image starts
again in a new process as it was saved: windows, presenters, histories,
workspaces with their results.

- The Eastasia VM already wrote a checkpoint to the file named by
  `saveImage:`. The host now decides where: `host imagePathFor: name`
  (Host, on the web: the name itself, as the page keeps images by name;
  NativeHost: `name.eus` in the current working directory, numbered so as
  not to replace an earlier one). Browsing's `saveImageReportingWith:`
  saves there and reports the path. NativeRuntime `supportsLiveSnapshots`
  is true; the toolbar's camera (an SVG image) falls back natively to the
  IDE's save image (⤓); `newImageName` without JavaScript's Date is
  "Newspeak IDE" (until DateTime, below).
- Restoring: the IDE's restore action (`restoreDisplay`) asks Hopscotch to
  `restoreWindows`. HopscotchForScenes now does: SceneTreeCoreGraphics
  `forgetHostObjects` (fonts, lines, metrics, the view class) and
  `prepareHost` (frameworks, a regular application: what NativeRuntime's
  makeHopscotch did once), then each top-level window `reopen`s (a new
  NSWindow and view on the same scene), then `afterRestore:` (NativeRuntime:
  its test hooks, again, in the new process). NativeHost loads Security's
  declarations again when the process changes (by its identifier).
  `captureHostState` natively only notes scroll positions: editors keep
  their state in Newspeak.
- Check: `native-ide.sh restore` evaluates 3+4, saves, starts a new process
  from the image, and requires the 7 and a picture taken from the new
  process's own view (the boxes are in the image whether or not a window
  shows them, so the 7 alone does not discriminate). Negative control:
  without `reopen`, no picture (the old view is dead) and it fails.
- native-ide.sh's `run_app` (since the crash) ended the script under
  `set -e` when `wait` answered the killed VM's status, so the IDE checks
  printed no verdicts: fixed (`|| true`); all of them were run again.

Not yet: choosing where an image goes (a save panel would be modal; a
field in place, as below, fits the no-modal-dialogs decision).

### Decided: a DateTime module (Gilad, 2026-12-04)

Newspeak provides its own DateTime module, wrapping what is platform
specific cleanly: written in Newspeak (instants, calendar fields,
zones as offsets, formatting) over a minimal per-platform provision (the
current instant; the local zone's offset and name at an instant):
JavaScript's Date on the web, NSDate and NSTimeZone natively. It replaces
the scattered uses of JavaScript's Date (history timestamps and the
stopgap `utcTimestamp:`, image names, the home page's build time).

As built (2026-12-04, uncommitted):

- **DateTime.ns** (`DateTime usingPlatform: platform`): `now`; `Instant
  milliseconds:` / `seconds:` (whole milliseconds even from a Float:
  Float>>rounded answers a Float on both kernels, so `rounded asInteger`),
  `utc`, `local`, `printString` (local: 2026-12-04 19:55 PST);
  `CivilTime` fields, `dateString`, `timeString`, `isoString` (Z or
  ±HH:MM), `printString`; `instantFromISO:` (Z, ±HH:MM, ±HHMM, no zone =
  UTC; T or space; nil if malformed); `clock` (public: the platform's, or
  nil). Calendar by Hinnant's civil-from-days and days-from-civil.
- **The provision is only a clock** (`platform clock`: `now`,
  `zoneOffsetAt:`, `zoneNameAt:`), a nested class of each runtime's
  Platform: WebClock (JavaScript's Date; the short zone name from
  toLocaleTimeString) in Eurasia's WebRuntime, psoup's WebRuntime and
  psoup's CroquetRuntime (Eurasia's CroquetRuntime inherits it);
  NativeClock (NSDate, NSTimeZone) in NativeRuntime. No new factory
  parameters: DateTime is not a platform member but an ordinary module the
  IDE instantiates (`ide dateTime`, HopscotchWebIDE; registered in Root as
  TextLayout is, and in EurasiaIDE). Under Croquet the clock is the
  client's own: fine for showing times, not for model code.
- **Moved onto it**: history timestamps (Browsing, AI_IDE_Support,
  Repositories `formatTimestamp:`/`formatHistoryTimestamp:`; Browsing's
  stopgap `utcTimestamp:` is gone), the home page's build time
  (`buildVersionInLocalTime:`, now also natively), the saved image's name
  (`newImageName`; NativeHost `imagePathFor:` turns `/` and `:` into `.`
  for the file name). Left on JavaScript's Date for now: AIAccess `nowMs`
  (phase timing; 0 natively) and DeploymentManager's build stamp
  (`toISOString`; web deployment only); HopscotchForHTML5's own uses.
- **Checks**: DateTimeTesting (9 tests, a fake clock answering Floats in
  PST; expected instants computed independently): all pass on psoup;
  without the January/February year correction 4 fail. On the psoup web
  IDE (headless): local zone PST, `now` matching JavaScript's clock;
  before the Float normalization `now` failed there (ArgumentError). The
  native IDE names its image 'Newspeak IDE 2026-12-04 21.11 PST.eus', shows
  history and the build time in local time; restore, history and secrets
  checks pass; typechecker suite 340/340.

### Modeless alert, confirm and prompt (proposal, 2026-12-04)

- Where: in place, in the presenter that asked, where the user is looking
  (as the code editor's message bar does); a notice at the top of the
  window only when the asker is not on screen (a background save, a
  timer). Not a top-level window of its own: it would take the focus and
  could be lost behind others.
- Alert: a message in place that stays until dismissed or superseded.
- Confirm and prompt hold up only their caller: they answer a promise
  (Newspeak's), and the caller goes on when it is settled; the event loop,
  and every other presenter, go on meanwhile. Browsing already has a
  modeless form of this (InteractionSubject confirm:/prompt: with accept
  and cancel blocks, 17 uses), which navigates to a page of its own; the
  proposal shows the question in place instead and answers a promise.
- Many confirms become do-then-undo (decided earlier).


### Documents not yet loaded, read from a folder (2026-12-10, uncommitted)

Gilad, 2026-12-10: until the network is native, NativeHost reads from a folder what a document would fetch from its server.

- **NativeHost `fetcher`** is a lazy `FolderFetcher`; it was nil. `fetchBytes: name` answers a Newspeak promise of the bytes of `<folder>/<name>`, the first folder of `directories` that holds it:
  - the folder named by the environment variable `NEWSPEAK_DOCUMENTS`; `scripts/native-ide.sh` sets it to `web/docs` beside the newspeak checkout;
  - then the current directory.
- **Names may have subfolders** (`dir/sub/Name.zip`, from Documents `loadFromServerNamed:` on server paths).
- **The fetcher reads only inside its folders, as the web's reads only from its origin.** An absolute path, a URL, or a name with `..` in it breaks the promise with "There is no network natively yet, so … cannot be fetched". A missing file breaks it with "No Name.zip in <folders>".
- **`fetchText:`** decodes the bytes as UTF-8. Every `headers:` variant ignores the headers. A POST (`fetchText:headers:body:`) always breaks.
- **`fetchAvailable` still answers false**: there is no network.
- **HopscotchForScenes `webTransclusionFragmentTranscluding:content:lazily:titled:`** answers a native `WebTransclusionFragment`. It is a HolderComposer that answers `isKindOfWebTransclusionFragment`, `transcludedDocName`, `lazyTransclusion` and `transclusionTitle`. Documents builds every transclusion through it. Without it, `transclude:` and `transcludeEditor:` failed natively, and a save's collector swallowed the failure, so A was saved without B.
- **Checked in the native IDE** (`fetch-test.py`, a scratch script):
  - `loadFromServerNamed: 'ExpressionProblem'` loads 14,096 characters from the folder;
  - A loaded and saved now holds `documents/B.zip`;
  - a missing name fails with the message above;
  - `..`, absolute and URL names are refused, and `A.zip` is read.
  - Negative control: with `NEWSPEAK_DOCUMENTS` pointed at an empty folder, the loads fail.
- **Not a gap, by design (the Emmanuel session, 2026-12-10):** `transclude:` needs its document in Root even to render, and loading a document loads its documents/ first. A document that isn't loaded is transcluded lazily with `transcludeFromServer:`, which the folder fetcher serves through `loadFromServerNamed:`. The web behaves the same.
- **Done the same day:** with Eastasia's bulk bytes committed (eastasia 8449a76, newspeak e9ea5257), neither path uses temporary files any more.
  - NativeHost Compression passes the ByteArray to `NSData dataWithData:` and answers the result's `asByteArray`.
  - SceneTreeCoreGraphics `imageFromBytes:` hands the ByteArray straight to `NSImage initWithData:`.
  - The zip probe and the Emmanuel probe pass, pictures from bytes included, and their negative controls fail.
  - The whole docs folder (272 archives, 54 MB) now reads in 662 ms; with temporary files, 269 archives took 924 ms.

### Documents shown natively in the IDE (2026-12-10, uncommitted)

Agreed with the Emmanuel session (Gilad: "coordinate with the Emmanuel session"). The host test is the platform's `operatingSystem`, as Gilad asked. It answers 'macOS' natively, 'web' on Eurasia in the browser, and 'emscripten' on psoup in the browser; Documents `isWebHost` accepts the last two.

- **Emmanuel's side.**
  - `Documents emmanuelModule` builds Ampleforth with `presenters: #EmmanuelScenePresenters` and `liveEditor: #AmpleforthScene` when not `isWebHost`.
  - Ampleforth's `EmmanuelEditorSubject createPresenter` asks `editors editorPresenterOn: self ifNone: [...]`.
  - DocumentPresenter's native toolbar has no formatting tools.
- **Ours: `AmpleforthScene`** is a new module with AmpleforthEditor's factory. It answers:
  - `blocks` and `presenters`;
  - `Session source:evaluator:`, with `tree`;
  - `viewOn:evaluator:`, the native view; `editorOn:evaluator:` answers the same;
  - `editorPresenterOn:ifNone:`, its `EditorPresenter`. That is the source in the native code editor beside `document viewerFragment`, top-aligned. Accept goes through `sourceFromRawView:from:`, and the presenter follows `contentsChanged`; older generations are retired, as in Ampleforth.
- **Ours: elsewhere.**
  - HopscotchWebIDE registers AmpleforthScene and EmmanuelScenePresenters.
  - HopscotchForScenes FragmentFactory has `mediaFromFileNamed:type:registry:[width:]`: an image comes from the media registry's bytes, w a CSS length in pixels.
- **Checked in the native IDE:**
  - About opens with its picture at 321 points;
  - a source change made through the document after it opened shows in both panes;
  - ExpressionProblem shows its live class presenter, and A shows B transcluded twice;
  - nothing raised.
  - Before either side was in, opening a document failed (`Box at:`).
- **Not yet:**
  - documents' backdrops;
  - centring pictures inside `align:`;
  - pale site-navigation links on white;
  - editing in the view itself (AmpleforthEditor's live editor).
