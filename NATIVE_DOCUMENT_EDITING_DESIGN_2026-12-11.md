# Native document editing: design (2026-12-11, draft)

Editing an Emmanuel document in its view, natively, as AmpleforthEditor does
in the browser. Today AmpleforthScene shows the read-only view beside the raw
source in the code editor; edits go only through the raw source.

## 1. What the web editor is made of

AmpleforthEditor has two halves.

- **Session** (about 700 lines): the source, its tree and the edits. It applies
  an EmmanuelEdit edit (`apply:typed:`), reinterprets (incrementally when it
  can), and answers the caret after the edit. It also does the toolbar's
  structural edits: `align:from:to:`, `list:closer:from:to:`,
  `openSectionAt:`, `endSectionAt:`, and the raw-view sync
  (`pointAtSourceOffset:`, `sourceOffsetAt:`). It is host-neutral except for a
  `clock` used for timings.
- **EditorFragment** (about 1200 lines): the browser half. It is a
  contenteditable element. Each block's rendering is marked with its path
  (`data-steps`) and each child with its index (`data-item`).
  - `pointAt:offset:` maps a DOM position to an edit point, and `place:` maps
    back.
  - `keyFor:event:` turns `beforeinput` events into edit keys (type, enter,
    newline, backspace, delete, style).
  - The editor also handles clicks, drops, string fields inside amplets,
    notes, refs and cites.

An **edit point** is either inside a run (`edits in: steps at: item offset:
k`, with k counted in code points) or a gap between items (`edits gap: steps
at: item`).

## 2. Proposal

**Share the Session.** Move it into a module that both editors use (for
example EmmanuelEditSession.ns), with the clock passed in. AmpleforthEditor
keeps EditorFragment; AmpleforthScene gets its own native EditorFragment. No
behaviour changes on the web. (Asked of the Emmanuel session, whose code it
is.)

**Points in the scene.** The native presenters already know each block's
steps (`TreeSubject steps`) and each item's index (`addItems:to:look:`). The
Gatherer records, for each piece of a RichTextFragment, its origin `{steps.
item. firstCodePoint}`, or that the piece is decoration (a bullet, an error
note, a number) and has no point. A paragraph then maps both ways:

- a byte offset in its TextBlock → a point;
- a point → the paragraph and byte offset that show it.

TextLayout counts UTF-8 bytes and edit points count code points, so the
conversion is made per piece.

**The native EditorFragment.** It wraps the view. It keeps a selection of two
points, an anchor and a focus, and draws the caret and selection rectangles
over the paragraphs' scene nodes, using TextBlock's `caretRectAt:` and
`rectsFrom:to:`.

- **Mouse:** a press places the caret, a drag extends the selection, a double
  click selects a word, and a triple click selects a paragraph. All of it goes
  through the Dispatcher and `offsetAt:`.
- **Arrows:** inside a paragraph they use `offsetAbove:atX:` and
  `offsetBelow:atX:`; across paragraphs, the next or previous paragraph in
  document order. Shift extends the selection.
- **Keys and text input:** the Dispatcher's `focus:`, `text:` and `command:`
  (NSTextInputClient) feed the same edit keys as the web's `keyFor:`:
  - typing, Return (enter), Shift-Return (newline), Delete and forward
    delete;
  - Cmd-B, Cmd-I, Cmd-U, Cmd-Shift-X, Cmd-comma and Cmd-period (styles);
  - Cmd-V pastes plain text, and Cmd-X is a delete after a copy.
  - Marked text (input methods) is shown and committed as typing.
- **After an edit:** the Session reinterprets, the view is presented again and
  reconciled (TextBlock `reuseParagraphsOf:` keeps unchanged lines), and the
  caret is placed at the point the edit answered.

**The toolbar.** AmpleforthScene's `respondTo*` methods currently say "not yet
available natively". Most of them become Session calls over the selection:
alignment, lists, headings, sections, styles and size. Links, colours and
notes need input; they will use in-place fields (no modal dialogs).

**Raw-view sync (#114).** Cmd-click goes both ways
(`sourceOffsetAtX:y:` / `showSourceOffset:`), and the view follows raw-view
edits as it does today.

**The Emmanuel session agreed (2026-12-11)** and asked this session to do
the move. Nothing of theirs is in flight on Session, EmmanuelEdit or
EmmanuelIncremental. Their notes:

- **The module's parameters.**
  - Session uses blocks, emmanuel, edits, presenters, hosts and parsing.
  - The presenters class is per host, so it is a parameter (AmpletRunner,
    and presentersLibrary's fallback).
  - The clock is passed in, or kept in a lazy slot.
- **Loading it.**
  - Register the new module wherever AmpleforthEditor is registered: the
    HopscotchWebIDE imports, the build manifests and the Eurasia app lists.
  - AmpleforthEditor's slot for it is lazy, so the editor still hot-loads.
  - Gilad still rebuilds afterwards, since a nested class moves out.
- **Keys.** The reference for what a key does is `edits key:markup:tree:caret:caret:`
  (the spec's Editing section). keyFor:event: is only the web's translation
  of input events into Key kinds. `keyEdit:from:to:` keeps what was typed,
  for the view's spaces, so it moves into Session.
- **Checks.** Their View, Library and FromHTML suites do not load
  AmpleforthEditor. So the web editor is checked headless: open a document
  with the deck probe, then make a typed edit and a style.

## 3. Steps

Each step comes with a headless probe (Eastasia and Eurasia, with a negative
control) and a check in a native window.

1. **Share the Session** (with the Emmanuel session); the web editor is
   unchanged and its tests pass.
2. **Point maps:** origins in the Gatherer and RichTextFragment. Checked
   headless: every run's offset maps to a point and back.
3. **Caret and selection:** clicks, drags, arrows, word and paragraph
   selection, drawn.
4. **Typing:** type, enter, newline, backspace, delete, paste, styles, input
   methods; reinterpret and place the caret. The timing per key is measured
   on a large document.
5. **The toolbar's edits:** structure, styles and alignment; then the
   in-place fields for links, colours and notes.
6. **The rest:** amplet string fields, refs, cites and notes, dropped media,
   and following links with Cmd-Shift-click.

## 4. Open

- Whether the native EditorFragment shares more than the Session with the
  web one, such as the key → edit-key table, which could move into the
  Session's module as well.
- The cost of re-presenting the whole document on every key. On the web it
  is fast enough; natively, measure in step 4 before optimizing.

## 5. As built

### Step 1: the shared Session (2026-12-11, uncommitted)

- **EmmanuelEditSession.ns (new)** holds AmpleforthEditor's Session, moved
  whole.
  - Its factory, `usingPlatform:emmanuel:blocks:presenters:edits:incremental:hosts:now:`,
    takes the editor's own module instances, so that a session's trees are
    that editor's trees. `now` is a block answering milliseconds: the
    browser passes `[ clock now ]` (performance, as before); natively it is
    the platform clock's `now`, or 0 when there is none.
  - It gains `markup` and `editForKey:from:to:` (`edits key:` in the
    document's markup). EditorFragment's `keyEdit:from:to:` calls it and still
    keeps what was typed itself.
- **AmpleforthEditor and AmpleforthScene** take `editSession: SessionClass`
  last in their factories, make `sessions`, and answer `Session` (Documents'
  `editors Session` and EmmanuelSyncTesting's `editor Session` are
  unchanged).
  - AmpleforthScene's own Session is gone. Its view of a session is
    `viewOf:`.
- **Callers:**
  - Ampleforth takes `editSession:` after `liveEditor:` and passes it on.
  - Documents passes `(at value: #EmmanuelEditSession)`.
  - HopscotchWebIDE has a manifest slot and Root entries for the module.
  - EmmanuelSyncTestingConfiguration and EmmanuelEditorProbeApp pass it too.
- **Needs a rebuild:** the factories changed and a manifest slot was added.
  Hot-loading is not enough.
- **Checked:**
  - Gates pass on all eight files.
  - The typechecker suite is at 339/342 (the known 3).
  - EmmanuelSyncTesting passes 43/43.
  - The web editor probe (`tool/emmanuel-editor-probe.py`) gives the same 41
    results before (on a HEAD worktree) and after. Its two failures, "two
    spaces are kept" and "a space before a space is kept", fail at HEAD
    too.
  - In the native IDE (native-ide.sh check, About loaded from the folder
    and navigated to from a workspace), About shows with its picture, and
    nothing raised.

### Step 2: places in the text and points of the source (2026-12-12, uncommitted)

- **EmmanuelScenePresenters:**
  - **Origin** (new) says where a piece of rich text comes from: the run that
    is item j of the block or field at a path (`'i3 f0'`), and, for each code
    point shown, its offset in the run, then the run's size. White space is
    collapsed, so one shown space may stand for several.
  - **The Gatherer's `addRun:look:steps:item:`** collapses a run over its code
    points and records its Origin. Text that is not a run's (marks, numbers,
    errors) and inline fragments have none. Each paragraph's fragment gets
    its origins.
  - **`addItem:index:steps:to:look:`** and **`addItems:steps:to:look:`** carry
    the path.
- **A bug fixed on the way.** A block inside a field (the strong in a
  section's heading, the emphasis in a title) had its block's path natively,
  not the field's. Now `fieldSteps:` gives `… f0 i1`, as the HTML presenters
  do. A ref to such a heading is still numbered and shown (window probe).
- **`pointIn:at:edits:`** maps a byte offset in a paragraph to an
  EmmanuelEdit Point. Inside a run it is `in: ss at: j offset: k`; at the
  run's edges, `gap: ss at: j` or `j+1`, as the browser editor answers; at a
  boundary between pieces, the run before wins.
- **`offsetIn:of:`** is its inverse. A gap between two blocks that has no
  run beside it has no place yet (step 3 will need one).
- **HopscotchForScenes RichTextFragment** keeps `origins` without looking
  into them, and answers `pieceStarts` (an inline fragment is one
  objectCharacter).
- **Probe: EastasiaEmmanuelPointsProbeApp (headless).** It runs a document
  with inline blocks in paragraphs and fields, collapsed white space and
  multi-byte characters, through Session, EmmanuelScenePresenters and a
  hostless HopscotchWindow. It passes on Eastasia (interpreted and compiled)
  and on Eurasia:
  - 219 places inside runs, none without a point;
  - 268 of 268 points map back to their place;
  - the source, at Session `sourceOffsetAt:`, holds the shown character at
    all 219 points, and all 49 gaps have offsets.
  - **Negative control** (`negative`: each origin moved to the next run): the
    source check fails.
  - The runner is scratchpad points-probe.sh, which takes the moved psoup
    modules from newspeak.
- **Regressions:**
  - The Emmanuel window probe passes 26/26.
  - The native corpus over web/docs: 272 documents, 255 shown. All 17 errors
    are what the IDE alone gives (`ide`, objectPresenter:) or archives
    without their .ems.
  - The typechecker suite is at 339/342.

### Step 3: caret and selection (2026-12-12, uncommitted)

- **HopscotchForScenes:**
  - **EditingSurfaceFragment** (`editingSurface:handler:`) is a HolderComposer.
    It shows its content with `marks` (a Group) in its box's overlay, and takes
    the focus on a press.
  - Its handler gets: `pressAt:clicks:extending:`, `dragTo:`, `command:`,
    `insertText:`, `markText:selected:`, `unmarkText`, `answer:`, `focused:`,
    and `laidOut` (after each layout pass, through `layout afterLayout:`).
  - `originOf:` gives a content fragment's place in the surface's
    coordinates. A newer generation reinstalls its marks and handlers on the
    old box.
  - **RichTextFragment `laidOutParagraph`** answers the TextLayout Paragraph,
    or nil before layout.
  - **HopscotchWindow `pressText:`** is a test hook: it presses at the first
    occurrence of a text in laid-out rich text. NativeRuntime's `--click=`
    tries a label first, then rich text.
- **AmpleforthScene:**
  - **LiveEditor**, the handler. Its places are `{paragraph index. byte
    offset}` over the paragraphs that show runs, in document order; `caret`
    and `anchor` are places.
  - **Presses:** one puts the caret, two select a word, three a paragraph.
    Shift extends the selection, and a drag extends it.
  - **Commands:** AppKit's moves, as TextEditing names them, each with
    `AndModifySelection:` to extend:
    - left and right, crossing paragraph ends;
    - word left and right;
    - line start and end;
    - paragraph start and end;
    - document start and end;
    - up and down, keeping a goal column across paragraphs;
    - `selectAll:`.
  - **Drawing:** the selection is translucent over the text, so the text shows
    through on any page. The caret takes its text's colour (white on the
    site's black pages), and is shown only while the surface has the focus.
  - **`caretPoint` and `anchorPoint`** map places to source points. At a
    boundary between pieces, a selection's start belongs to the piece after
    it, and its end and a collapsed caret to the piece before.
    EmmanuelScenePresenters gained `pointIn:at:edits:after:` for this.
    Without it, double-clicking "strong" selected `strong\]strong`.
  - **`editorOn:evaluator:`** answers the surface. The document page
    (EditorPresenter) shows `doc newLiveEditor` beside the raw source, where it
    showed the read-only view.
- **Probe: EastasiaEmmanuelCaretProbeApp (headless, through the scene's
  Dispatcher).** It passes on Eastasia (interpreted and compiled) and on
  Eurasia. Each check is against the source:
  - a press in a word puts the caret on the right character;
  - three moves right advance three source characters;
  - Shift-right twice selects "is";
  - a move left collapses the selection to its start;
  - a double press selects "strong";
  - a triple press selects the whole paragraph, multi-byte characters
    included;
  - right at a paragraph's end goes to the next paragraph's start;
  - down keeps the column;
  - the document's start and end;
  - the caret goes when the focus does.
  - **Negative control** (presses land a line low): 5 checks fail.
- **Native IDE:**
  - About opens in the live editor, and a press in "About this Site" puts the
    caret there.
  - Shift-word-right twice selects "About this", drawn translucent; the
    caret is white on the black page.
  - All native-ide.sh modes I ran (check, workspace, drafts, history, browse,
    restore, lastresort) pass, also with psoup absent.
- **Not yet:**
  - typing (step 4);
  - a plain click on a link in the editor still follows it (the browser
    editor needs Cmd-Shift-click);
  - a gap between blocks with no run beside it has no place;
  - the view does not scroll to keep the caret in sight;
  - a change of source makes a new editor, losing the caret.

### Step 4: typing (2026-12-12, uncommitted)

- **AmpleforthScene LiveEditor:**
  - `insertText:` is a `#type` key.
  - `command:` first tries `editCommand:`:
    - `insertNewline:` is `#enter`;
    - `insertLineBreak:`, and `evaluate:` (which is what Shift-Return arrives
      as), are `#newline`;
    - `deleteBackward:` is `#backspace` and `deleteForward:` is `#delete`;
    - the word, line and paragraph deletes extend the selection over their
      range, then `#delete`, as the browser's editor does;
    - `copy:` copies the shown text, `cut:` copies and deletes, `paste:` types
      the clipboard's text;
    - `bold:`, `italic:`, `underline:`, `strikethrough:`, `subscript:` and
      `superscript:` are `#style` keys (strong, emphasis, ...).
  - **`applyKey:`** makes the edit at the selection, through Session
    `editForKey:from:to:` and `apply:typed:`. The anchor's caret is the
    session's when it is at the same point (`caretFor:`, as on the web). The
    view is presented again (`surface content:`), and the caret goes to the
    point the edit answered (`placeCaretAt:`, retried after the next layout
    if no paragraph shows it yet). A refused edit changes nothing, and its
    reason is kept in `lastProblem`.
  - **Press placement** (`placeAt:`) now uses the horizontal distance too, so
    a press in a table cell lands in that cell, not the first one on its row.
  - **The document page** (`liveEditorOf:`) sends the editor's changes to
    the document (`sourceFromLiveView:from:`) and shows them in the raw view.
- **SceneTreeCoreGraphics** maps Command-B, I, U, Shift-X, comma and period
  to those six commands. AppKit gives none for them, and the code editor
  ignores them.
- **EmmanuelScenePresenters:**
  - The line after a line break begins with an empty piece (Gatherer
    `addGapAt:item:look:`) whose origin is the gap after the break. The
    caret has a place there after Shift-Return; before this, typing went in
    before the newline.
  - An Origin `isGap` maps only to its own gap in `offsetIn:of:`. Without
    that, step 2's round trip broke.
  - A newline at the end of a paragraph now shows an empty line natively.
- **Probe: EastasiaEmmanuelTypingProbeApp (headless, through the
  Dispatcher).** It passes on Eastasia (interpreted and compiled) and on
  Eurasia. Each check is on the source after the edit:
  - typing in a word, and deleting back;
  - Return splitting a paragraph, and typing in the new one;
  - typing over a selected word;
  - Command-I on a selection;
  - deleting a word back;
  - a line break, then typing after it;
  - cut, then paste in a table cell;
  - the change handler told of all 13 edits;
  - the incremental reparse equal to a whole parse.
  - **Negative control** (the caret moved one character after each edit): 4
    checks fail.
  - The probe's first key took 33 ms on Eastasia interpreted and 32 ms on
    Eurasia, on this small document, mostly in presenting it again.
    Compiled, it took 385 ms, which is compile time: that run waits for each
    method to compile (`EASTASIA_JIT_WAIT=1`). Steady-state compiled typing
    is not measured yet. The same held on Eastasia e807549, where all three
    probes pass.
- **Native IDE:**
  - In About, "really " typed before "this", then Command-B on "this": the
    raw view shows `About really [\strong\]this[\endStrong\] Site`.
  - The points and caret probes pass again, and so does the Emmanuel window
    probe.
  - native-ide.sh workspace and browse pass.
  - The typechecker suite is at 339/342.
- **Not yet:**
  - undo and redo;
  - input methods' marked text (`markText:selected:` is ignored; the
    committed text is typed);
  - transpose;
  - a style collapses the selection;
  - the whole document is presented again on each key (reconciling instead
    would be faster);
  - a click on a link follows it;
  - the view does not scroll to the caret.

### Step 5: the toolbar's edits (2026-12-12, uncommitted)

- **EmmanuelEditSession** makes the items an editor's commands put in:
  `ampletItem:label:`, `codeItem:code:`, `hostCode:`, `markupItem:text:`,
  `sendItem:argument:`, `textItem:` and `unaryItem:`, with `quoted:` and
  `isIdentifier:`. AmpleforthEditor's own versions delegate to them, and
  Ampleforth's `editors codeItem:…` is unchanged.
- **AmpleforthScene LiveEditor** has the web EditorFragment's command
  protocol, on its selection:
  - styling: `styleSelection:`, `styleSelection:value:`, `sizeSelection:`;
  - structure (each answers `{source. offset}` or nil): `sourceAligning:`,
    `sourceListing:closing:`, `sourceOpeningSection`, `sourceEndingSection`,
    `sourceWithPage:`;
  - insertion: `replaceSelectionWith:after:`, `insertNote`, `insertRef:`,
    `insertCite:`;
  - queries: `selectedText`, `selectedCode`, `selectWordAtCaret`,
    `nextAmpletLabel`, `labelledTargets`, `citableEntries`;
  - adopting a new source: `source:offset:`.
  - Each edit goes through `edit:typed:`; `applyKey:` is one of them.
- **The document page (EditorPresenter)** answers every toolbar and menu
  command through the LiveEditor (`editing:`), in place of "not yet
  available natively":
  - styles, colours and sizes;
  - alignment and lists;
  - sections, page, heading;
  - a link, its URL asked for in a field shown in place above the page;
  - a note; the Reference and Cite menus;
  - amplets, Make DoIt Button, Show It, Define It.
  - **A refusal is said in place** above the page (`say:`), not in an alert.
  - **A command that answers a new source** is adopted (`adopt:refusal:`): the
    document (`sourceFromLiveView:from:`), the raw view, and the editor, with
    the caret at the offset.
  - Still not native: following between the views, and hiding the raw view.
- **HopscotchForScenes `colorPicker:action:`** (ColorPickerFragment): a row of
  swatches in place (the initial colour, then eight), a press choosing one;
  `commitOnChange`. The document toolbar raised `colorPicker:action:` natively
  before this.
- **Probe: EastasiaEmmanuelCommandsProbeApp (headless).** It passes on Eastasia
  (interpreted and compiled) and on Eurasia:
  - a text colour, a size and its removal;
  - centring (`[\align: 'center'. paragraph\]`) and a list;
  - a new section, its heading selected;
  - a section ended, whose source still interprets;
  - the page set;
  - a link, a note, a ref, the labelled targets, an amplet;
  - the incremental reparse equal to a whole parse.
  - **Negative control** (presses a line low): it goes red.
- **Native IDE:** the toolbar shows, swatches included. B on "this" gives
  `About [\strong\]this[\endStrong\] Site` in the raw view. Centring with the
  caret in the heading says, above the page, "a heading cannot be aligned on
  its own".
- **Checks:**
  - The typechecker suite is at 339/342; EmmanuelSyncTesting passes 43/43.
  - The points, caret and typing probes pass.
  - The web editor probe could not run: `out/primordialsoup.html` now boots
    Eurasia's deck probe. The Emmanuel session was asked to check the web
    side.
- **Found: the toolbar does not wrap natively.** `wrappingRow:` is a plain
  row, so List, Link, the section buttons and the amplet buttons are past the
  window's right edge. Rows need to wrap in SceneLayout.

### Step 6, first part: links, the sync with the raw view, the caret in view (2026-12-12, uncommitted)

- **Links.** In an editor (an EditingSurfaceFragment around it), a
  RichTextFragment runs a piece's action, a link's, only on
  Command-Shift-click (`followsActionOn:`). A plain click falls through to
  the editor, which puts the caret in the link's text. Outside an editor, a
  click follows as before.
- **Presses carry their modifiers.** EditingSurfaceFragment's handler gets
  `pressAt:clicks:modifiers:` (AppKit's flags: Shift 131072, Command 1048576);
  Shift extends the selection.
- **Sync (#114), by Command-click both ways:**
  - **Live to raw:** the LiveEditor puts the caret, then tells `syncHandler`
    the source offset. The page puts the raw view's caret there
    (`showInRawView:`, code points converted to UTF-8 bytes) and gives it the
    focus.
  - **Raw to live:** TextEditorView sends `respondToCommandClick` to its
    fragment. CodeEditorFragment tells `jumpResponse`, and the page gives
    the LiveEditor the caret's source offset (`showSourceOffset:`).
  - Following, where every move syncs, is not native yet.
- **The caret kept in view.** After every move, edit and jump,
  `keepCaretInView` scrolls the boxes around the caret, innermost first, each
  as little as it must.
- **Probe: EastasiaEmmanuelSyncProbeApp (headless, a window lower than the
  document).** It passes on Eastasia (interpreted and compiled) and on
  Eurasia:
  - a press on a link puts the caret in it;
  - Command-Shift-press leaves the caret;
  - Command-press gives the sync the source offset of the character pressed;
  - `showSourceOffset:` puts the caret on the character;
  - a move to the end scrolls the window to the caret, and one to the start
    scrolls back.
  - **Negative control** (presses a line low): 2 checks fail.
- **Checks:**
  - The points, caret, typing and commands probes pass on all three VMs.
  - native-ide.sh workspace and browse pass, after the change to the code
    editor's presses.
  - In About, typing, then moveToEndOfDocument:, scrolls the window to the
    last line, the caret there.
  - The typechecker suite is at 339/342.
- **Not checked natively:** Command-click itself. The test hooks' `--click=`
  sends no modifiers; the probe covers it headless.
- **Step 6 still to do:**
  - notes, refs and cites opening in place;
  - string fields of blocks (a title's, a section's) edited in place;
  - dropped media;
  - undo and redo;
  - input methods' marked text;
  - following between the views.

### Step 6, second part: undo, string fields, notes in place (2026-12-12, uncommitted)

- **Undo and redo, in the shared Session.**
  - Every change of source records the source as it was and the caret's
    offset (`remember:at:typing:`). A run of typing is one step, broken by a
    move, a press or a command (`breakTyping`).
  - `undoFrom:` and `redoFrom:` restore a source, tell the `changeHandler`,
    and answer the caret's offset.
  - In the LiveEditor, `undo:` and `redo:` (Command-Z, Shift-Command-Z) call
    them. A command's new source (`source:offset:`) is remembered too.
  - The web editor has no undo; it could use these.
- **String fields** (a block's field holding a string, such as a subtitle,
  an author or a section's name) are edited in place, as the web does.
  - EmmanuelScenePresenters gives their text an Origin of its own
    (`addString:look:steps:field:`, Origin `field:chars:`, `isStringField`).
    It has no point of the source; `stringFieldIn:at:` and
    `offsetIn:ofField:steps:at:` map it.
  - In the LiveEditor, a key whose selection is in one string field
    (`stringFieldKey:`) makes the new string and applies a `#setString` edit
    at once: typing and the deletes do; Return and the styles do nothing.
  - String fields were 4 of the 23 paragraphs of the probe's sample that had
    no origin; now only bullets and numbers have none.
- **Notes open in place**, as the web's NotePresenter opens them.
  - A plain click on the number shows the note's text after it, on a pale
    yellow (Look `highlighted:`, a background), and closes it again. Its
    text is editable while it is open.
  - A piece `{string. style. action. true}` runs its action even in an
    editor, and takes the press so that the caret stays. A link's action,
    without the `true`, needs Command-Shift in an editor.
  - The native AmpletRunner has `refresh`, the way to show the view again:
    the LiveEditor's `reshow` keeps its caret. With none set, every window is
    shown again.
- **Found and fixed: a reconciled RichTextFragment kept showing its old
  text.** Its `updateVisualsFromSameKind:` answered its own new box, which
  the reconciling parent never put in its tree: the same trap as the image
  button's (2ad521dc). It now puts the new box in the old one's place. Any
  `updateGUI:` that changed a paragraph's text natively showed the old text
  until then.
- **Probes:**
  - **EastasiaEmmanuelNotesProbeApp** (headless, the live editor and a
    read-only view, each in its own window). It passes on Eastasia
    (interpreted and compiled) and on Eurasia: a press opens the note, the
    caret stays, typing in the note edits its source, a second press closes
    it, and in the read-only view the reconciled paragraph is in the
    window's boxes.
    - **Negative control** (presses a line low): it goes red.
    - **Against the old `updateVisualsFromSameKind:`** (a scratch copy of
      HopscotchForScenes): both read-only checks fail.
  - **The typing probe** gained undo and redo (a run of three keys undone
    as one, redo, two undos and two redos across the paste) and string
    fields (subtitle, section name).
  - The points and caret probes count 19 editable paragraphs, not 15.
- **Step 6 still to do:**
  - refs and cites opening in place (#113);
  - dropped media;
  - input methods' marked text;
  - following between the views.

### Step 6, third part: input methods, following (2026-12-12, uncommitted)

- **Input methods' marked text.**
  - The first `markText:selected:` remembers the source and the selection's
    offsets (`markBase`). Each composition restores them
    (`restoreMarkBase`) and types the composed text there, so it shows in
    the document, underlined.
  - `insertText:` while composing commits; `unmarkText` keeps what is shown.
    The composition is one undo step, as a run of typing is.
  - `answer:` tells the input system `hasMarkedText`, `markedRange`,
    `selectedRange` and `caretRect` (in the view's coordinates, for the
    candidate window).
- **Following between the views (#114).**
  - `toggleFollowing` turns it on and off.
  - **Live to raw:** the LiveEditor tells `caretHandler` the caret's source
    offset after every press, move and edit (`noteCaretMoved`). The page
    puts the raw view's caret there without the focus (`revealInRawView:`).
  - **Raw to live:** TextEditorView tells its fragment each time it shows
    (`respondToCaretShown`); CodeEditorFragment tells `caretResponse`, and the
    page puts the live view's caret there (LiveEditor `revealSourceOffset:`,
    without the focus).
  - A `syncing` flag keeps the two from echoing each other.
  - Only "Hiding the raw view" is still not native.
- **Probe:** EastasiaEmmanuelSyncProbeApp gained a composition (typed in, a
  second one replacing the first, committed, undone as one) and following on
  the live editor's side (a press and a move tell the source offset;
  `revealSourceOffset:` leaves the focus). It passes on Eastasia (interpreted
  and compiled) and on Eurasia, and its negative control fails 5 checks.
  - The raw view's side of following needs a document page, so it is checked
    only by reading the code.
- **Checks:**
  - The six native editing probes pass on all three VMs.
  - scene.sh's headless Hopscotch probes pass.
  - native-ide.sh workspace and browse pass.
  - The typechecker suite is at 339/342.
- **Step 6 still to do:**
  - refs and cites opening in place (#113);
  - dropped media;
  - hiding the raw view.

### Step 6, fourth part: refs and cites in place, hiding the raw view (2026-12-12, uncommitted)

- **RefPresenter** (native), as the HTML library's: a click on a ref (in an
  editor too, as a note's number) shows a figure or a table in place, in the
  middle of the sentence, and hides it again. On a section or an amplet it
  goes to it.
  - What it shows is the target's presenter (TreeSubject, transcluded, the
    view's transclusion runner for the ref). It is framed on a pale blue and
    added as an inline fragment, which the editor does not edit (it finds
    only the paragraphs of its own tree).
  - An unresolved ref is `?? label`, in error.
- **CitePresenter** (native): the citation's numbers in order (`[1, 3]`,
  `, p. 12`), or author and year when the stylesheet cites by author, and
  `?? key` for a key no entry has; a click shows the entries in place. With
  no bibliography, it shows its keys, as the web does.
- **Going to a target:** the AmpletRunner's `goTo:` calls `goToHandler`.
  - The LiveEditor's `goToPath:` puts the caret at the start of the first
    paragraph in the block, and keeps it in view.
  - A read-only view (`viewOf:`) scrolls to the block (EmmanuelScenePresenters
    `scrollToPath:within:`).
- **Hiding the raw view** (Toggle Raw View): the raw view is in a holder,
  emptied and filled again. No page command says "not yet available
  natively" any more.
- **Probe:** EastasiaEmmanuelNotesProbeApp's sample gains a ref to the table
  and a citation. The probe checks that the refs show the section's heading,
  "Table 1" and `[nobody]`; that a press on the section's ref puts the caret
  in its heading; and that one on the table's ref shows the table in place
  and a second hides it. It passes on Eastasia (interpreted and compiled)
  and on Eurasia, and its negative control goes red.
- **Native IDE:** Toggle Raw View in About leaves the live view the whole
  page.
- **Checks:**
  - The six native editing probes pass on all three VMs.
  - The Emmanuel window probe passes.
  - The typechecker suite is at 339/342.
- **Step 6 still to do:** dropped media (dragging from the Finder needs the
  scene view to be a drag destination, which is new FFI work).

### Step 6, last part: dropped media (2026-12-12, uncommitted)

- **SceneTree:** Dispatcher `drop:at:` sends a `drop` event (its files in
  `items`, each `{name. type. bytes}`) to the topmost node under the point,
  bubbling as presses do. SceneEvent has `items`.
- **SceneTreeCoreGraphics:** the scene view is an AppKit drag destination for
  file URLs:
  - `registerForDraggedTypes:` with `public.file-url`;
  - `draggingEntered:` and `draggingUpdated:` answer copy;
  - `performDragOperation:` reads each file (`droppedFilesOf:`: NSURL,
    NSData, `asByteArray`), types it by its extension (`mimeTypeOf:`), and
    gives the files to the Dispatcher at the drop's point.
- **HopscotchForScenes:** EditingSurfaceFragment gives a drop to its handler
  (`dropFiles:at:`), which answers whether it took it.
- **AmpleforthScene LiveEditor `dropFiles:at:`**, as the browser's
  `handleDrop:`: images, videos and audio go into the document's media
  (Session `addMedia:named:`), and each becomes an amplet
  (`mediaFromFileNamed:type:`, the next free labels) at the drop's place.
  Other files are left alone.
- **Probe:** EastasiaEmmanuelCommandsProbeApp drops a text file, which
  changes nothing, and an image, which becomes
  `[\amplet: [mediaFromFileNamed: 'pic.png' type: 'image/png'] label: #a2\]`
  where it was dropped. It passes on Eastasia (interpreted and compiled) and
  on Eurasia.
- **Native IDE:** it starts and runs (check, workspace) with the view as a
  drag destination.
- **Not checked:** a real drag from the Finder. Neither the test hooks nor
  the probes can make one, so the AppKit methods, their type encodings
  (`Q@:@`, `B@:@`) and reading the pasteboard are unexercised. That is for a
  person to try.
- **This completes the plan's six steps.**

### The Emmanuel manuals natively (2026-12-12, uncommitted)

- **Opening a document's viewer natively failed** with a DNU of
  `overlaying:on:` (Documents' DocumentViewerPresenter puts its controls
  beside the content's top-right corner). HopscotchForScenes had never copied
  HopscotchForHTML5's OverlayComposer. Its `overlaying:on:` is now a row of
  the base and the control, aligned to their tops.
  - Both manuals, Emmanuel_A_Users_E_Manual and
    Emmanuel_A_Reference_E_Manual, open in their viewers natively, with the
    controls beside the content and the live example editor shown.
- **Bullets of items of several lines** were centred on the item, not beside
  its first line. ListPresenter's rows now align to the top, the marker set
  down 6 points (the item's and its paragraph's top margins).
- **Checks:** both manuals in the native IDE; the points, caret and commands
  probes on all three VMs; the Emmanuel window probe; the typechecker suite
  at 339/342.

### Gilad's four issues, and edits' speed (2026-12-12)

- **Raw view hidden at first.** AmpleforthScene's EditorPresenter opens a
  page with its raw view closed (`rawShown`), as on the web. Showing a place
  in the raw view (Cmd-click) and turning following on open it first.
  Checked natively in About.
- **Background colour.** BlockPresenter `addTo:look:` dropped an inline
  `backgroundColor:` style; the look is now `highlighted:` with it. The
  commands probe checks it; its negative control (the old code) fails.
- **ColorPickerFragment `updateVisualsFromSameKind:`** was missing, so a
  refresh (the deck's Next) failed. It replaces the old box in its parent.
- **Refreshes keep their state.** Natively each refresh made a new view and a
  new live editor, losing a deck's slide and the editor's caret:
  - EditingSurfaceFragment, when reconciled with itself, tells its handler
    `refreshed`; LiveEditor reruns its amplets and reshows.
  - EditorPresenter keeps its surface (`heldSurface`) and takes over the old
    presenter's on reconciliation; `liveEditorOf:` rewires it.
  - ViewerPresenter adopts the old view's amplets (`adopt:`) and refreshes.
  - **Not checked:** that Next advances a deck natively. The test hook's
    press does not land on a button inline in a paragraph; a real click
    does.
- **Edits' speed.** Each key re-laid out every paragraph. Now:
  - LiveEditor reconciles the surface's content (HolderComposer
    `reconcileContent:`) rather than replacing it;
  - RichTextFragment, reconciled with one of the same text and styles and
    no inline fragments, takes over its box (`install:`, `shownState`,
    `sameTextAndStylesAs:`, `actionsOf:`) and draws only when its paragraph
    or width changed.
  - On a document of 166 paragraphs a key took about 830 ms interpreted (690
    of it layout) and 140–180 ms compiled; it now takes about 180 ms
    interpreted or on Eurasia (apply ~77, present ~65, layout ~34) and
    70–90 ms compiled. EastasiaEmmanuelTimingProbeApp measures it
    (LiveEditor `timings`).
- **Duplication to remove next:** the editor commands over a selection, the
  page's toolbar responders, refresh adoption and the ref/cite/note model
  logic are copied between the web and native hosts; they belong in shared
  modules, each host keeping only selection↔points, drawing and events.
- **Checks:** the six native editing probes on all three VMs; the gates on
  every changed file.

### Sharing what the two hosts had copied (2026-12-12, uncommitted)

The web and native editors had each grown copies of logic that does not depend
on the host. It now lives once; each host keeps only selection↔points,
drawing and events.

- **EmmanuelEditSession, Session:** the editor commands over points.
  - Menus: `citableEntries`, `labelledTargets`, `nextAmpletLabel`.
  - Sources from the toolbar's structural commands, as strings:
    `sourceAligning:from:to:`, `sourceListing:closing:from:to:`,
    `sourceOpeningSectionAt:`, `sourceEndingSectionAt:`, `sourceWithPage:`.
  - Insertion edits: `noteEditAt:`, `refEditTo:at:`, `citeEditOf:at:`,
    `mediaEditOf:at:` (each medium `{name. type}`), and `isMediaType:`.
  - AmpleforthEditor's EditorFragment (with a new `selectionPoints`) and
    AmpleforthScene's LiveEditor answer them through their selection.
- **EmmanuelEditSession, the module:** what a page's toolbar puts in, for both
  pages (Ampleforth's EmmanuelEditorPresenter, AmpleforthScene's
  EditorPresenter): `headingItems:`, `linkItemsTo:text:`, `doItButtonCode:`,
  `showItCode:`, `colorLiteral:`, and the refusals (`alignRefusal`,
  `listRefusal`, `openSectionRefusal`, `endSectionRefusal`). The pages keep
  their glue: how they ask for a URL, show a refusal, update the raw view.
- **EmmanuelBlocks:** what a ref or citation shows, as `authorsLabelOf:`
  already was.
  - Ref `textOf:` and `goesTo:`.
  - Cite `byNumber:` and `labelOf:unresolved:` (the parts; each host renders
    an unresolved key its own way).
  - CiteAuthor `labelOf:unresolved:`. Natively citeAuthor: now shows the
    authors, as on the web; it used to show the number.
  - The module's `dotted:`.
  - Both presenter libraries' RefPresenter and CitePresenter delegate to
    these. The HTML library's `yearOf:`, `headingTextOf:` and `textOfTree:`
    are gone, and so is Ampleforth's `stringLiteral:` (Session `quoted:`).
- **Already shared, left alone:** the amplet runner (cache, kept subjects,
  `adopt:`, `refresh`). Each host's refresh adoption is two calls into it.
- **Not shared:** the page presenters' bodies. They are on different Presenter
  hierarchies, and the remaining per-responder code is the glue above.

### Loose ends (2026-12-16, uncommitted)

- **Links** were already done in step 6's first part: a plain click puts the
  caret in a link's text; Command-Shift-click follows it.
- **A style keeps the selection.** LiveEditor `restyle:` (for `#style` and
  `#unstyle` keys over a selection): a style changes no character, so after
  the edit the anchor is put back as many places (`selectionSteps`) before
  the caret the edit answers, or after it, whichever selects the same text.
  The edit layer answers only a caret, so each host does this itself; the web
  editor too, since 2026-12-16 (below).
- **Transpose.** Control-T (`transpose:`) exchanges the characters before and
  after the caret (at a paragraph's end, the two before it), by typing them
  exchanged over the two; undo takes it back. Nothing at a paragraph's start
  or with a selection.
- **An empty block has a place.** A block or field with no children showed
  nothing, so the caret had nowhere to go: after Return at a paragraph's end,
  what was typed went into the old paragraph. In an editor's view (AmpletRunner
  `editing`, set by LiveEditor), an empty block or field now shows an empty
  paragraph whose one piece stands for its gap (Gatherer `addGapAt:item:look:`),
  as the browser's editor keeps a height for an empty block. A read-only view
  shows nothing there, as before.
- **A deck's Next works natively.** It never did: two bugs, both needed.
  - The native AmpletRunner's slot `refresh` (the block that shows the view
    again) hid the shared runner's `refresh` method, so LiveEditor
    `refreshed` and ViewerPresenter got the slot's value instead of running
    the amplets again. The slot is now `refreshAction`.
  - `viewOf:` began a rendering of the amplets runner but never ended it, so
    the runner's cache stayed empty: a refresh had nothing to run again, and
    every rendering (every key) ran every amplet afresh. It now makes the
    view's visual and ends the rendering (`endRender`), as the web editor
    does, so amplets keep their results between renderings.
  - The test hook was not at fault: its press lands on an inline button (the
    instrumented run showed the button handling both the press and the
    release).
- **Probes:**
  - Commands: the styled text stays selected after a text colour; and after
    a background colour is taken away.
  - Typing: Control-T exchanges two characters and undo takes it back; Return
    at a paragraph's end makes an empty paragraph where typing goes (this
    failed before the fix: the E went into the old paragraph).
  - Window probe: `corpus DIR OUT press LABEL` presses a button in each
    document and says whether the text shown changed.
  - The probe scripts in the scratchpad package with Eurasia's packager
    (`eurasia/scripts/packager.sh`), psoup being retired.
- **Native IDE:** PLF24 (presentations/PLF/PLF24 from the local server) opens
  at slide 1; `--click=Next` shows slide 2, "April Fools Day, 2004", with its
  picture.

### A style keeps the selection on the web too (2026-12-16, uncommitted)

- **AmpleforthEditor `restyle:`**, used by the style keys (Command-B, I, U,
  Shift-X, comma, period), `styleSelection:` and `styleSelection:value:`:
  it remembers the selection's text, applies the edit (`edit:range:`, which
  now answers true when it did), and `reselect:` selects the same text
  again. That is as many characters back from the caret, or else forward
  (the DOM Selection's `modify`), whichever selects that text; the caret
  alone if neither does.
- **Probe:** emmanuel-editor-probe.mjs gains "a style keeps the selection":
  Command-B over "world" leaves "world" selected, and a Command-I after it
  emphasises the same text. 30/32 pass; the two that fail are the space
  cases that failed before. With `reselect:` disabled, the new check fails
  (nothing selected) and 29/32 pass.
- **Checks:** the Sync suite 43/43; the typechecker at 339/342.

### Making a paragraph's whole text an amplet (2026-12-16, uncommitted)

- **The crash** (Gilad, building a button in a fresh document): Make It an
  Amplet over all of a paragraph's text left no rich text in that paragraph,
  only the amplet's fragment, so the view had one paragraph fewer. The caret
  and anchor still named the old one, and `drawMarks` (after `laidOut`)
  indexed past the paragraphs: "IndexedAt failed: outOfRange 1".
- **Fix:** LiveEditor `paragraphs`, when it finds the paragraphs again, keeps
  the caret and anchor within them (`placeWithin:`): past the last
  paragraph, its end; past a paragraph's end, that end; no caret when there
  are none.
- **Probe:** the commands probe opens a fresh document (a title and "Press
  me"), selects the paragraph, makes it an amplet of a button, and lays the
  view out. Before the fix it failed with exactly that error.
- **Test hook:** a ToggleComposer's disclosure box is named `disclosure`, so
  native-ide.sh's `--click=disclosure` opens the first one (the document
  page's toolbar).
