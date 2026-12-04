# Removing Ampleforth/HTML from the IDE: plan (2026-12-03)

Item 1 (second half) of the NativeEditing order of work
(docs-emmanuel/NativeEditing.zip). The documents that matter are already
converted (docs-emmanuel); saved AI chats do not matter. Goal: one kind of
document, Emmanuel, called `Document`; no HTML document class, editor,
creation path, or menu item.

## What exists today

- `Document` (Documents.ns:87) is the HTML document, and also the base class
  of `EmmanuelDocument` (Ampleforth.ns:45), which inherits from it most of
  what amplets use: transclusion, class presenters, `evaluate:`, links,
  media, cloning, folder load. About a dozen of its members are HTML-only
  (DOM link templates, `jsDocument`, `classSource`, the live-view caches of
  `TwoViewEditorPresenter`).
- A document's class is made in one place,
  `Documents>>createDocumentSubclassNamed:body:superclass:`, nested in
  `DocumentHolder`; the superclass is a string, `'Document'` or
  `'EmmanuelDocument'`. A saved document's `.class` file is only a class
  body, so renaming the superclass touches no saved document.
- HTML-only machinery: `TwoViewEditorPresenter`/`Subject` (Documents.ns,
  ~1000 lines), the HTML branches of `DocumentPresenter`, the HTML folder
  writer (`createHTMLFolderWithAncestors:`, `processImages...FromDom:`), the
  HTML load path (`loadedDocumentFromDOM:`, `classOfHTMLDocument:`,
  `freshDocument*`), `WebSiteDeployer` (static pages from HTML; it finds no
  children in an Emmanuel document), Convert to Emmanuel.
- Outside the two modules, HTML documents are made by: AI chats
  (AI_IDE_Support), Telescreen (HTML slides), the standalone viewer's
  inline-page and missing-document paths (AmpleforthViewer), and the
  namespace menu's 'Add Document'. The AI's document tools (`add_amplet`,
  `list_amplets`, `get_document`, `set_document_contents`, ...) parse HTML.
- Hidden dependency: Emmanuel's Define It makes a `TwoViewEditorSubject`
  only to call `parseDefinition:`.

## Steps

Each step leaves the IDE working; gates on every .ns file; headless probes.

1. **One Document class.** Move the generic members of Documents.ns's
   `Document` into `EmmanuelDocument`, rename it `Document`, and delete the
   HTML `Document`. Where it lives: Ampleforth.ns (proposed), where the
   Emmanuel half already is; Documents.ns's `Document` becomes a slot naming
   it. `DocumentHolder` keeps `Document` (now the Emmanuel one) and
   `EmmanuelDocument` as an alias for now, so documents and amplets that
   name it still resolve. The Emmanuel modules become a required part of
   the IDE (no more "load the Emmanuel modules first").
2. **Creation and loading.** `createDocumentSubclassNamed:` defaults to
   `Document`; the load path reads `.ems` only (an `.html` folder fails with
   a message saying to convert it, or is converted on load: see questions);
   `freshDocument*` make Emmanuel documents. `parseDefinition:` moves off
   `TwoViewEditorSubject`.
3. **Menus.** The namespace menu's 'Add Document' makes an Emmanuel
   document from the default template; 'Add Emmanuel Document' and 'Add
   Emmanuel Paper' go (a paper is a template). 'Add Bibliography From
   BibTeX' stays. `DocumentPresenter` loses its HTML branches, Convert to
   Emmanuel, the heading menu; the raw-view button says Toggle Raw View.
4. **AI chats in Emmanuel.** A chat template (a document class body, as
   today) whose source is Emmanuel: turns are blocks or amplets appended to
   the source; the bubbles are the template's presentation of a turn, not
   `chatBubbleHtml:`. The AI's document tools work on Emmanuel source:
   `get_document`/`set_document_contents` on the source; the amplet tools on
   Emmanuel amplets (`ampletExpressions`). The system prompt describes
   Emmanuel.
5. **Delete** `TwoViewEditorPresenter`/`Subject`, the HTML folder writer and
   load path, and whatever of Telescreen, `WebSiteDeployer` and the viewer's
   HTML paths the answers below remove.

Not in scope: the `ampleforth:`/`ampleforth:mapping:` help texts
(`AmpleforthFragment`) are Hopscotch help, not documents; converting them is
step 6 of the native editing design. Namespaces and DocumentHolder (item 5)
are undecided.

## Decisions (Gilad, 2026-12-03)

- **Telescreen** (the Telescreen.ns application, self-described obsolete;
  not TelescreenTemplate, which is converted): remove Telescreen.ns and
  TelescreenApp.ns.
- **Deploy for Web** (`WebSiteDeployer`): rewrite it for Emmanuel: walk an
  Emmanuel document's links and transclusions, and write its static page
  from the Emmanuel tree.
- **Loading an old `.html` document folder:** refuse, with a message saying
  it is an HTML document and must be converted.
- **TwoViewEditor.ns / TwoViewEditorApp.ns:** delete.
- **The converter stays usable**, for reconverting from ../docs while the
  converted documents are reviewed. It already is: the pipeline that wrote
  docs-emmanuel (tool/emmanuel-corpus-zips.py, emmanuel-corpus.py,
  EmmanuelCorpusApp) converts the HTML text with EmmanuelFromHTML and
  copies class bodies and media in Python, without the IDE's Document
  class. So the in-IDE conversion goes (Convert to Emmanuel,
  `Ampleforth>>convert:`, EmmanuelDeckProbeApp's deckConvert); the IDE
  refuses `.html`.

Where the merged class lives: Documents.ns's `Document` (the model, the
loader and the presenters stay in Documents.ns); the Emmanuel half moves in
from Ampleforth.ns, which keeps the editor (`EmmanuelEditorPresenter`), the
`Evaluator` and the converters, and which the document reaches through
`Documents>>emmanuel`.

The Deploy for Web rewrite is its own step (6), after the removal; until it
is done, Deploy for Web stays as it is and is the one thing still reading
HTML.

## As built (2026-12-03, uncommitted)

Steps 1-6 are done (step 6, Deploy for Web for Emmanuel, on 2026-12-04).

- **Documents.ns** (3805 → ~2400 lines): `Document` is the one document
  class: the old base's generic members, and the Emmanuel members moved in
  from Ampleforth.ns's `EmmanuelDocument` (reaching the editing modules
  through `Documents>>emmanuel`, now required). `classSource` answers the
  plain class body. New: `addDefinitionFromSource:` (Define It),
  `ampletSpans` and `ampletMarkupFor:` (the AI's amplet tools),
  `documentNamed:source:classBody:`, `freshDocumentNamed:source:`.
  `loadDocument:` reads `.ems` only and refuses an `.html` folder with a
  message. Gone: the HTML creation and load paths, the HTML folder writer,
  `TwoViewEditorPresenter`/`Subject`, the HTML branches of
  `DocumentPresenter` (heading menu, Convert to Emmanuel, Pretty Print
  Selection, Toggle Raw HTML), the viewer's HTML rendering, the amplet id
  counter.
- **Ampleforth.ns**: `EmmanuelDocument` and the conversion (`convert:`) are
  gone; `editors` and `Evaluator` are public; no `fromHTML:` parameter.
- **DocumentHolder.ns**: `EmmanuelDocument` is an alias for `Document`.
- **Browsing.ns**: the namespace menu has Add Document (an Emmanuel document
  of the default template) and no Emmanuel items.
- **AI_IDE_Support.ns**: a chat is a document whose source is Emmanuel
  (`chatSourceForName:`) and whose class body carries its provider and model
  as methods (`chatClassBodyForProvider:model:`); turns and changesets are
  amplets inserted before the chat's machinery (`insertInChat:into:`). The
  bubbles are still `chatTurn:role:` amplets answering an HTMLFragment (the
  native text session will make them template blocks). The document tools
  work on Emmanuel source; the amplet tools take an index from
  list_amplets. The system prompt describes Emmanuel.
- **AmpleforthViewer.ns**: no inline-HTML page path; the missing-document
  notice is an Emmanuel document.
- **Deleted**: Telescreen.ns, TelescreenApp.ns, TwoViewEditor.ns,
  TwoViewEditorApp.ns (and their tool/build.sh lines).
- **EmmanuelDeckProbeApp.ns**: deckConvert gone; deckEval and deckEvalOn
  added for probes.

Probed headless (out/claude-probe/harness-2026-11-30/nohtml.mjs,
nohtml2.mjs): an .ems document loads; a fresh document is Emmanuel and
saves .ems and .class; its zip loads back; an HTML folder is refused with
the message; the viewer renders; a chat is made, turns with quotes and
`]\]` in them append and render as bubbles, its model picker and input
editor render (with a key set); add/list/set/delete amplet and
create_document work, and an out-of-range index is reported.

Needs a rebuild and a fresh image: every document class is re-parented.

### Step 6: Deploy for Web (2026-12-04, uncommitted)

The walk, the bundling and the static forms of amplets did not depend on
HTML; only a page's crawlable prose did (`staticProseFor:`, which parsed the
contents as HTML). Now:

- **The prose is the document's rendering**: its view (`editors
  viewOn:evaluator:`), with an `Ampleforth>>StaticEvaluator` whose amplets
  answer their static form (`staticFormOfAmplet:...`: a link to a document,
  the inlined prose of an eagerly transcluded one, a link for a lazily
  transcluded one, a nav bar's links, a class's or method's source) and
  whose images are the files the bundle holds beside the page (the
  document's own media only; any other image name is a URL as it is, as in
  the live view). The view's outerHTML is the prose, with the
  `HTMLFragment` bodies unwrapped.
- **Media amplets** (`mediaFromFileNamed:type:`) have a static form: an
  img, video or audio element on the bundled file. (The HTML deployer
  emitted nothing for them, only for literal img tags.)
- **The page** carries the view's stylesheet (`emmanuel-view-style`).
- **Children not loaded** are fetched where the root's links look
  (`root serverPathOf:`), so a site in a server folder (emmanuel/) deploys.

Probed (deploy.mjs, deploy-img.mjs): NewspeakHome deploys its five nav-bar
pages; Room101 deploys 84 pages (every post, found through its lazy
transclusions) and 27 images, the posts' img elements pointing at them; no
fetch failures. Not probed: booting a deployed page in a browser from the
bundle (the viewer's server load of an .ems zip is unchanged).

Left as it is: a converted post's image is wrapped in a link to
`./images/<file>` (the HTML-era layout), which the bundle does not hold at
that path; the link (not the image) is dead on the deployed page, as it is
in the live view.
