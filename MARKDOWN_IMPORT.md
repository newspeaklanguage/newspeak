# Markdown import into Emmanuel

The namespace **Add** menu includes **Add Document From Markdown**. Select a
Markdown text file to create a normal Emmanuel document in that namespace.
The document's name comes from the filename; an existing binding is preserved
and a numeric suffix is added when necessary. The document opens through the
usual Ampleforth raw and live views.

The reader uses the host's file chooser and text-reading service. The parser
and source generator are entirely Newspeak, with no JavaScript Markdown
library, browser DOM parser, network request, or external executable.

Import reports conversion notes when a Markdown feature needs a different
representation. Conversion and document construction complete before a new
binding is installed; read or conversion failures are reported through the
IDE's normal alert.

## Programmatic use

The standalone converter takes the platform and an Emmanuel module:

```newspeak
| emmanuel = Emmanuel usingPlatform: platform.
  converter = EmmanuelFromMarkdown usingPlatform: platform emmanuel: emmanuel.
  conversion = converter convert: markdown. |
conversion source
```

`convert:` returns a `Conversion` with immutable `source` and `losses` slots.
Each `Loss` has `kind` and `detail`; `Conversion>>report` counts losses by kind.
`sourceOf:` is a convenience for callers interested only in the source.

Ampleforth also provides:

```newspeak
ide documents emmanuel convertMarkdown: markdown
ide documents emmanuel documentNamed: #MyDocument fromMarkdown: markdown
```

The document-creation method returns an unbound document. The namespace UI
chooses a unique name and installs the returned document. Its
`documentNamed:fromMarkdownConversion:` variant reuses a conversion, retaining
the conversion's loss report without parsing twice.

## Supported constructs

The importer implements a practical CommonMark-oriented subset with selected
GitHub Flavored Markdown extensions. It does not claim complete CommonMark or
GFM conformance.

| Markdown | Emmanuel representation |
| --- | --- |
| Paragraphs, soft and hard line breaks | Paragraphs and `newline` |
| ATX and Setext headings | Initial H1 as the title; subsequent headings as nested sections |
| Emphasis and strong emphasis | `emphasis` and `strong`, including nested delimiter runs |
| Strikethrough | `strikethrough` |
| Inline code | `code` with literal, escaped content |
| Backtick/tilde fenced and indented code | `codeBlock:language:` with a string literal preserving content |
| Bullet and ordered lists | `list` and `numberedList`, with nested flow content in each item |
| Block quotations | `quoteWithAttribution:` with empty attribution |
| Thematic breaks | `hline` |
| Inline and reference links, angle autolinks | `link:` with quoted destinations |
| Pipe tables | Header/body rows and paragraph cells; alignment uses the standard `align:` style |
| Task-list items | Visible checked/unchecked symbols, with a conversion note |
| Backslash escapes and character references | Decoded text; common named and numeric entities are supported |

Reference definitions are collected before inline conversion, including
definitions in nested lists and quotations. Forward, collapsed, and shortcut
references work. Destinations and optional titles can continue on subsequent
lines. Reference labels collapse whitespace and compare ASCII letters without
case; Unicode text otherwise passes through unchanged.

Code with no language uses `text`, avoiding Emmanuel's default Newspeak
language for an unspecified code block. Only the first word of a fence's info
string is the language; additional attributes produce a conversion note.

CRLF and CR line endings are normalized to LF. A leading byte-order mark is
ignored and NUL is replaced with the Unicode replacement character. Tabs in
code content remain tabs; indentation uses four-column tab stops.

## Representation limits and conversion notes

- **Images** become links retaining their alt text and target. No image files
  are fetched or registered as document media.
- **Raw HTML** is kept as visible text. HTML tags do not create active HTML or
  executable amplets.
- **Task lists** retain checked state as text, without interactive checkboxes.
- **Footnotes** are kept as literal Markdown rather than interpreted as link
  definitions.
- **Ordered-list start values** other than 1 are reported; the standard
  numbered-list block starts at 1.
- **Heading levels** are represented by section nesting. Skipped levels and
  later H1 headings are normalized and reported. A heading inside a list or
  quotation becomes a strong paragraph and is reported.
- **Inline-code whitespace** can be collapsed by Emmanuel's standard inline
  code style. Cases requiring such whitespace are reported. Block code keeps
  its whitespace.
- **Link titles**, unrecognized named entities, extra table cells, and extra
  code-fence attributes produce notes when their representation changes.
- **Active URL schemes**, including `javascript:`, `vbscript:`, and `data:`,
  remain visible text instead of becoming clickable links.

Heading fragment identifiers are not synthesized. Relative links remain
relative; importing a single text file does not import the linked files.
Markdown extensions such as math, directives, and automatic linking of bare
URLs are not interpreted.

The translator canonicalizes the source; it is not a Markdown round-trip
editor. Its output uses Emmanuel's standard editable text and literal fields.
All text is escaped with `Emmanuel>>esc:`; argument strings double apostrophes.
Only translator-selected message names enter message brackets. Strings that
look like Emmanuel syntax remain data, including inside code blocks, URLs,
and headings.

## Integration and validation

`Ampleforth` accepts `fromMarkdown:` in its primary factory. `Documents`
supplies the class from Root. `HopscotchWebIDE` registers it in the manifest,
both Root initialization paths, and the bootstrap/update class list.

Rebuild the IDE image to install the new dependency and reconstruct the cached
Ampleforth module. Loading only individual methods into an already running
image does not initialize the new converter slot.

The regression suite checks emitted source, conversion reports, resulting
document-tree structure, and literal content. Every conversion is interpreted
with the real Emmanuel host and standard block library; a successful parse
alone is insufficient.

With a current sibling Eurasia checkout and its normal bootstrap installed,
run from the Newspeak repository root:

```sh
./tool/eurasia-tool.sh testrunner \
  EmmanuelFromMarkdownTestingConfiguration \
  Emmanuel.ns EmmanuelNewspeakHost.ns EmmanuelBlocks.ns \
  EmmanuelHTMLPresenters.ns AmpleforthView.ns \
  EmmanuelFromMarkdown.ns EmmanuelFromMarkdownTesting.ns \
  EmmanuelFromMarkdownTestingConfiguration.ns
```

The baseline is the [Emmanuel user manual](https://newspeaklanguage.org/Emmanuel_A_Users_E_Manual.html),
the [Emmanuel specification](https://newspeaklanguage.org/formal-semantics/emmanuel-semantics.pdf),
and the current standard block-library implementation. Markdown parsing
decisions refer to [CommonMark 0.31.2](https://spec.commonmark.org/0.31.2/) and
the [GFM specification](https://github.github.com/gfm/).
