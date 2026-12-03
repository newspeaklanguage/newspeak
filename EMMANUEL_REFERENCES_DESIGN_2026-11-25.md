# Emmanuel: footnotes, cross-references, citations (M8, issue #113)

Design for the presentation plan's M8
([EMMANUEL_PRESENTATION_PLAN_2026-11-19.md](EMMANUEL_PRESENTATION_PLAN_2026-11-19.md)),
building on the markup design of 2026-11-07
([SESSION_SUMMARY_2026-11-07_MARKUP_DESIGN.md](SESSION_SUMMARY_2026-11-07_MARKUP_DESIGN.md)),
which already fixed the citation vocabulary.

## The idea

Typography points the reader elsewhere: a superscript to the foot of the
page, a number to the bibliography, "see Figure 4" to another page. On a
screen that is the wrong move: the reader has to leave the text and find
the way back. Instead, **the referenced item is shown in place, on demand**,
and the conventional presentation is kept **for printing only**.

This is not a special mode. Decision D1 already separates the semantic
markup from its presentation, so the markup says only *what* is meant (a
note, a citation of an entry, a reference to a label), and the interactive
view and the print view present the same tree differently.

## Decisions (Gilad, 2026-11-25)

- **In place, by transclusion, not a popup.** It is how Ampleforth composes
  everything already (transcluded documents, amplets); the view knows how to
  render, collapse, and edit a transcluded piece. Editing a transcluded item
  in place edits its source, by Section 7's provenance rules (an entry from a
  bibliography document is a template literal), which a popup could not do
  without a mechanism of its own. It also works without hover (touch,
  keyboard, accessibility).
- **Click, not hover.** A click toggles the item open and closed. Hover is
  accidental and does not exist on touch screens.
- **Expanded mid-sentence**, at the marker, not after the line or paragraph.
- **A footnote's text is written inline**, where it is used, not as a
  separate labelled note.
- **A note can hold anything**, other notes included: it is nested markup.
  The print form of a note in a note may be awkward; so be it. In
  collaborative mode (Croquet) notes will also serve for others to comment
  on a document.
- **Several citations at once** take a Newspeak tuple of keys; each is
  transcluded in turn. Built 2026-12-02 (see below).
- **Bibliographies are separate, shareable documents** of entries, which
  documents cite into; `.bib` import makes such a document.
- **Order:** footnotes (self-contained, no registry), then
  cross-references, then citations with `.bib` import.

## The three pieces

| | Markup | Interactive view | Print view |
|---|---|---|---|
| Footnote | `[\note\]`...`[\endNote\]`, inline, where it is used | a numbered marker; a click opens its text in place, mid-sentence | numbered; the text at the foot of the page or at the end |
| Cross-reference | `[\ref: #fig2\]` to a block's `label:` | a figure or table opens in place; a section shows its number and heading, and a click goes there | "Figure 2", "Section 3.1" |
| Citation | `[\cite: #bracha07\]`, `cite:page:`, `citeAuthor:` | its label (`[3]`, or author and year); a click opens the entry, rendered, in place | the label, and `references`: the cited entries |

### 1. Footnotes

- **Markup.** `note` opens an inline block, closed by `endNote`, in a
  paragraph or a cell; its block is a `footnote` (the core's `note(s)` is a
  comment bracket's item). It holds anything: inline content (other notes
  included) and flow content (paragraphs, lists, quotes, displays), mixed
  freely. Its class is `inline`, so that in a cell's text or another note's
  it is an inline child; a class of `cell` would make the cell or note
  around it a mix of text and a block child, and rejected.
- **Comments.** In collaborative mode a note serves as a comment on the text
  it sits in; who wrote it and when can be fields of the note, added then.
- **Numbering.** The *n*th note of the document, in tree order; computed
  from the finished tree, so it needs no interpretation state.
- **Interactive view.** The note shows as its number, a superscript marker.
  A click opens its text right there, set off from the sentence around it
  (smaller, tinted); a click on the marker closes it. Whether a note is open
  is the view's state, not the document's.
- **Live editor.** An open note is edited like any inline content. A
  Footnote button inserts `note`...`endNote` at the caret, open, with the
  caret inside.
- **Print.** Markers as superscript numbers; the notes' texts collected as
  numbered notes. Chrome does not implement CSS page-bottom footnotes, so
  until the print view (M7) can place them, they are endnotes at the end of
  the document. A note in a note is numbered in tree order like any other
  and printed after its outer note; awkward, accepted.

### 2. Cross-references

- **Markup.** `ref:` with a label (a symbol) is an inline leaf; `label:`
  already exists on sections, figures, and tables. An unresolved label is an
  error leaf.
- **Numbering (D4).** Document-level: sections by position (1, 1.2, ...),
  figures and tables by their own counters, in tree order.
- **Decided (Gilad, 2026-11-25):** whether section headings *show* their
  numbers is the **stylesheet's** choice (a template picks it, as it picks the
  citation style); a ref to a section shows its number only when they do,
  otherwise its heading. **Figures and tables are always numbered**: their
  captions read "Figure 2. ..." / "Table 1. ...", and a ref shows "Figure 2".
- **Interactive view.** A reference to a figure or table opens a transclusion
  of the labelled block in place; one to a section shows its number and
  heading, and a click goes there (as `#label` links do now).
- **Print.** The generated text: "Figure 2", "Section 3.1".

- **Built (2026-11-26, uncommitted at first):** `ref:` is an inline leaf
  (spec eq:lib-ref); numbering and resolution are eq:lib-numbering and
  eq:lib-resolve (SpecTec `$targetsOf`, `$resolutionsOf`; regressions
  lib-ref, lib-ref-refused, lib-table-caption, lib-numbering, lib-refs,
  lib-refs-first-label). Tables gained `caption:` (state table(c, l)). A
  stylesheet numbers sections when `numbersSections` is set
  (`withNumberedSections`; the paper's does). Numbers before headings and
  captions are CSS (`data-number`, `::before`), so they are not text the
  editor maps. A transclusion is wrapped as an amplet (`data-amplet`), so
  the view's ownership rules leave it alone, with an amplets runner of its
  own. The live view has a Reference menu of the labelled blocks; labels
  are set in the raw view for now. Duplicate labels: the first is meant,
  and nothing reports the rest yet.

### 3. Citations and bibliographies

- **Entries** (the 11-07 vocabulary): `article:` (with `venue:` and
  `venueKind:`), `book:`, `thesis:` (with `degree:`), and `unpublished:`, each
  closed by `endEntry`, keyed by a label; they live in **bibliography
  documents**, ordinary Emmanuel documents of entries.
- **A document names its bibliographies**, as a document-level message, and
  they are embedded in its saved zip as its other dependencies are.
- **`cite:`** with a key is an inline leaf; `cite:page:` adds a page;
  `citeAuthor:` gives the author for use in a sentence. An unknown key is an
  error leaf. Several at once, `cite: {#a. #b}`, take a tuple of keys and
  show (and open) each in turn.
- **Interactive view.** The citation shows its label; a click opens the
  entry, rendered (with its links), in place. Editing it there edits the
  bibliography document.
- **Print.** The label, and `references`: the cited entries, in the order
  the citation style gives.
- **Style.** Numeric or author-year is the stylesheet's (protected
  presentation): a template chooses it.
- **`.bib` import** makes a bibliography document from a BibTeX file.

- **Built (2026-12-02, uncommitted at first).** Specified in the method
  form of Section 6 (eq:lib-entries, eq:lib-cite, eq:lib-citations; SpecTec
  `$citationsOf`, `$referencesOf`; regressions lib-entry,
  lib-entry-refusals, lib-cite, lib-cite-not-in-link, lib-citations).
  - Entries: `article:`, `book:`, `thesis:`, `unpublished:` at a
    document's top level, closed by `endEntry`. Fields are set once, but
    `author:`. Title, venue, publisher, school, and authors are inline
    content; venue kind, degree, year, volume, number, pages, and URL are
    data, checked.
  - `bibliography: 'Name'` is a top-level leaf naming a document in the
    image; the evaluator finds its tree (`bibliographyNamed:`), and a save
    embeds it, as code-referenced documents are.
  - Resolution: the document's own entries first, then each bibliography's;
    numbered by first citation. The stylesheet's `citesByAuthor`
    (`withAuthorYearCitations`) switches to author-year labels, (Bracha
    2007), and alphabetical references.
  - View: a citation is `[3]` or `[3, p. 12]`; a click opens the entry in
    place. `citeAuthor:` is "Bracha and Ahe [1]". Unresolved keys are
    "[?? key]". The bibliography leaf shows only in the editor. Printed, the
    references follow the notes at the end.
  - Editor: a Cite menu of the citable entries. Namespace Add menu: "Add
    Bibliography From BibTeX" (EmmanuelFromBibTeX; tested on the 71-entry
    research/emmanuel/emmanuel_papers_bibliography.bib).
  - `cite: {#a. #b}` (built later the same day): the spec gains a tuple
    value (`TUPV`, Section 4.1's carrier); `cite:` takes a key or a tuple of
    one or more keys, with no page (eq:lib-cite); a tuple cites each key in
    order at the citation's one path (eq:lib-citations). Rows
    lib-cite-tuple, lib-citations-tuple. Shown `[1, 3]` (numbers sorted) or
    `(Ungar 1987; Bracha and Ahe 2007)` (written order); a key that does not
    resolve is a red `?? key` inside the label; a click transcludes every
    resolved entry, one after the other.
  - Deferred: editing an entry in place through a citation (the
    transclusion is read-only, as a ref's is).

## What it needs underneath

- **A resolution pass.** Section 6 deferred references because they need
  registries. After interpretation, a pure function over the finished tree
  (and, for citations, the bibliography documents in the image) gives the
  numbering of notes, sections, figures, and tables, resolves labels and
  keys, and reports what does not resolve. It is specified as a new part of
  Section 6.
- **The print view (M7).** The conventional presentation belongs to it.
  Until it exists, the view's print stylesheet (`@media print`) gives the
  conventional form: markers as numbers, notes at the end.
- **Editing.** Nothing new in Section 7 for footnotes: a note is an inline
  block. An entry opened in place is a literal of another source, edited by
  the existing template provenance.

## Open questions

- The interactive marker of a note: its number (as in print), or a neutral
  sign? The number, so that the two presentations agree.
- Where an entry's rendering comes from: the bibliography document's own
  blocks, styled by the citing document's stylesheet.
