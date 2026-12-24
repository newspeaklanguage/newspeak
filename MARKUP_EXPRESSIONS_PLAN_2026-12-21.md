# Markup expressions in Newspeak — plan (2026-12-21, all questions settled 2026-12-22; phase 1 done (7660e9c7))

Make Emmanuel's markup expressions, `[\ ... \]`, part of the Newspeak language. The Emmanuel interpreter is part of the runtime, and a compiled markup expression is a call to it. The Emmanuel spec does not change: its host interface already treats a markup literal as a value the host passes through, and a host as something that parses brackets and evaluates arguments. Compiled Newspeak is one more host. The Newspeak spec does change.

Nothing in this plan touches the widget-block proposal, which is on hold.

## 1. Semantics (agreed 2026-12-21)

1. **Value.** A markup expression evaluates to the `Tree` that the Emmanuel machine (`Emmanuel.ns` `Machine`) produces when it interprets the expression's nodes. It is the tree of the root block, the one at the bottom of the stack when interpretation ends. Its `state` is that root block (a `DocumentBlock`), and its items are the children. Blocks are values and know nothing of presenters. A presenters library shows them only through `presenterIn:on:`, which takes the presenters library as an argument. So the compiler and the runtime need no UI.
2. **Root.** The compiler starts the tree with an implicit-receiver send of `MarkupRoot`.
   - `Object` defines `MarkupRoot`, protected, so every class inherits it.
   - Any class may override it by the ordinary rules. A declaration in a module class also serves its nested classes, because implicit-receiver lookup is lexical.
   - A method may shadow it with a local, e.g. `| MarkupRoot = blocks DocumentRoot new. |`.
   - It answers a block state, the root to interpret with. Whatever block library that root belongs to (the standard one, or a template's subclass of it) determines the messages available.
   - The default is the standard library's `InlineRoot`. Someone who wants a full document overrides `MarkupRoot` to answer a `DocumentRoot`.
   - **Idiom.** Code that builds whole documents declares `MarkupRoot` once, answering a `DocumentRoot`, in a common superclass or in the enclosing module class, and not in each method. Help is the first such user: help needs paragraphs and lists, so its presenters' common superclass declares it. *(Native Hopscotch review)*
3. **Messages.** A statement in a bracket goes to the block on top of the interpreter's stack (block dispatch), exactly as in a document. Its selector is never looked up in Newspeak scope.
4. **Arguments.** Argument expressions are in the lexical scope of the markup expression: locals, slots, methods of the enclosing classes, and so on. Literal arguments (string, symbol, number) are constants. A computed argument is compiled as a closure in that scope. The machine evaluates it when it reaches the statement, left to right, through the host's `eval:hostState:`, just as the spec says.
   - A markup literal that is **directly** an argument of a bracket statement, as in `[\title: [\ ... \]\]`, stays a quoted literal (`MarkupLiteral`). The receiving block interprets it with a root of its own choosing, as now.
   - A markup expression **anywhere else** inside an argument, such as `[\title: (self heading: [\ ... \])\]`, is an ordinary Newspeak markup expression. It is evaluated with `MarkupRoot`.
5. **The root stays.** A tree keeps the root it was made with. A tree passed as an argument (for example a local holding an inline tree, given to `title:`) is taken as it is (phase 1 made the library accept a tree of inline content there; before, it took only a `TreeValue`). If it does not fit where it is used, that is a refusal.
6. **Markup errors stay in the tree** *(decided 2026-12-22; replaces "refusal = exception")*. As the Emmanuel spec says, a markup error never stops interpretation. A refused message, a message the top block does not understand, an attempt to pop the root, and stray text each leave an error leaf. Unclosed and rejected blocks are flagged. So the same markup gives the same tree in a document and in code, and rendering it shows the same red notes. Code can test for errors:
   - `Tree>>errors` answers the tree's errors in document order, including those of trees held in fields such as a title (the Emmanuel spec's errors and its library extension);
   - `Tree>>hasErrors` answers whether there are any.
7. **Exceptions are only the host's.** An exception raised while evaluating an argument, or by the method that implements a command, is raised by the evaluation of the markup expression. It is the original exception, not a wrapper. One exception to this comes from the Emmanuel spec: when a construct a template adds fails, its message is refused, so the error stays in the tree.
8. **Amplets** *(Native Hopscotch review)*. In `[\amplet: [helpButton]\]` the argument is a Newspeak block, so `amplet:` receives a real closure in the expression's scope. Rendering calls that closure itself, with no evaluator, and calls it again on **every** rendering. A Hopscotch fragment can be shown in only one place, so an amplet's result is never reused across renderings. Caching a constant tree (§7, follow-ons) may cache the tree, which holds the closure, but never what an amplet answers. A plain value, `[\amplet: helpButton\]`, is refused. This is what the Emmanuel spec says of the Newspeak host (the argument is "a closure that has not run"), but `EmmanuelBlocks` `isHostValue:` is looser: it accepts any object that is not nil, a string, an integer, a literal or a tree. Phase 1 tightens it to closures, for documents too, after checking the document corpus for amplets that pass a plain value.
9. **Blocks that need a document** *(Native Hopscotch review)*. Some blocks look things up through a document: transclusion (`transclusionRunnerFor:`), references to other documents, bibliographies, and images (a document's media through the evaluator). A transcluded document's brackets would also need the Newspeak parser, through `EmmanuelNewspeakHost`. A markup expression has no document, and a deployed app may have no parser at all.
   - Each such block must check that what it needs exists, and refuse cleanly if not: the message is refused, which leaves an error leaf in the tree (§1.6).
   - When the lookup happens only at rendering, the presenter shows a note instead, as for a failed amplet.
   - It must never fail deep inside.
   - Audit list for phase 1: every block or presenter path that reaches the evaluator, the document's media or loader, or the host parser.

## 2. Syntax

- Two new tokens, `[\` and `\]`, with no whitespace allowed between their two characters.
  - `\` is a binary-operator character (`NewspeakGrammar.ns:66`). Still, `[\` at the start of a block and `\` directly before `]` are both syntax errors in current Newspeak, so no valid program changes meaning.
  - One exception, found 2026-12-22: `[#\]`, a block answering the symbol `#\`, is valid today. So `\]` may be a token only inside a markup expression. No tracked `.ns` file has `[\` or `\]` in code (416 files scanned).
  - This has to be **verified** by parsing every tracked `.ns` file (and the docs corpus's `.ns` files) before and after.
- The scanner becomes modal:
  - in code, `[\` opens markup;
  - in markup, `[\` opens a bracket (code), and `\]` closes the innermost open level;
  - markup text is raw and whitespace matters.
- The text rules are the ones in Emmanuel spec §2, the core lexer in `Emmanuel.ns`: the one-space trim after an opener and before a closer, comments, and whatever escape there is for a literal `[\`. They are copied, not reinvented.
- A bracket holds a period-separated sequence of statements. Each is a receiverless unary or keyword message, or a comment. Arguments are keyword-message arguments, i.e. binary expressions.
- Emmanuel spec draft 0.6 (2026-12-23): in bracket code a double-quoted string is read whole, as a single-quoted one is. Done in phase 2, in `Emmanuel.ns` and in Newspeak's own parsers. None of the 789 `.ems` documents has a double quote in code.
- `markupExpression` becomes a new alternative of `literal` (primary), so it may appear wherever a literal may.

## 3. Runtime

### 3.1 In Emmanuel's core (`Emmanuel.ns`)

- **`CompiledHost`**: a host for compiled code.
  - `eval: expr hostState: chi`: a constant answers itself, and a closure is run with `value`. If it raises, the answer is `Raised`. χ is threaded unchanged.
  - `isComputed:`: true exactly for closures.
  - `parse:`: never called. The compiler has already parsed the brackets.

  This is the Newspeak counterpart of `EmmanuelNewspeakHost>>Host`, without the evaluator or the `Closure code:` text.
- **`DocumentBlock>>interpretMarkup: description`**:
  1. builds core nodes (`FinalNode`, `BlockNode`, `SendStatement`, a compiled-host expression type, and `MarkupLiteral` for quoted nested literals) from the compiler's description;
  2. runs `Machine host: CompiledHost` with the receiver as the root;
  3. answers the root's `Tree`, or, on `Raised`, signals the exception it carries (§1.7). Markup errors are in the tree and signal nothing.

  It goes on `DocumentBlock`, so every root works, including those of a template's library.
- **`Tree>>errors`** and **`Tree>>hasErrors`** (§1.6).

### 3.2 Description format

The compiler emits ordinary tuples, strings, symbols, numbers and closures, so that **no backend changes**. The format mirrors the core's resolved nodes:

```
markup    = { #markup. sourceSpan. items }
item      = { #text. string. span }
          | { #bracket. span. statements }
statement = { #send. selector. args. span }
          | { #comment. span }
arg       = { #const. value }
          | { #computed. closure }
          | { #literal. markup }          "quoted nested literal (rule 4)"
```

Spans are offsets in the method's source, so error leaves and the debugger can point at them.

The alternative considered was to emit the source text and re-parse it at run time. That would guarantee identical lexing, but the runtime would then need the Newspeak parser to parse brackets. It is rejected; agreement between the two is ensured by tests instead (§7).

### 3.3 The kernel hook

`Object>>MarkupRoot` lives in `platform/Eurasia/InternalKernel.ns` and `platform/JS/InternalKernel.ns`.

The kernel cannot import Emmanuel. So the runtime (`Runtime.ns` and its JS counterpart) installs a provider when the platform is built, and `Object>>MarkupRoot` calls it. The provider must be **lazy**: Emmanuel and EmmanuelBlocks are instantiated on the first markup expression, not at every boot.

There are only two kernels, Eurasia and JS. Eastasia runs the Eurasia kernel, so phase 1 just has to confirm that it needs nothing of its own.

Which images include Emmanuel.ns and EmmanuelBlocks.ns has to be decided per build list (EurasiaBuild/EurasiaBuildList, NS2JS packaging, native). Cost: two large modules in every image that uses markup expressions. The packager includes them only when some method contains a markup expression (decided 2026-12-22).

### 3.4 One Emmanuel per image *(Native Hopscotch review)*

**Not built this way (2026-12-23); see phase 4 in §7.** A tree is shown by presenters made for its own library instead, so the image need not have a single instance pair. The original proposal follows.

Trees are built by the `Emmanuel` and `EmmanuelBlocks` instances that the `MarkupRoot` provider creates. Presenters are instantiated with their own `emmanuel:` and `blocks:`. If those are different module instances, a tree from one is rendered by presenters of the other. Class-identity and `isKindOf…` checks (`isInlineBlock:` and the like) would then fail without warning. So:

- The provider owns the single instance pair. `Documents`, the presenter libraries that Hopscotch holds, and the IDE all get their `emmanuel`/`blocks` from it rather than instantiating their own.
- A template library is a subclass made from that same `blocks` instance (`Document>>blocks`), so its trees remain compatible.
- **Hot-load.** Updating Emmanuel.ns or EmmanuelBlocks.ns updates the live instances in place, as usual, so identity is kept. Trees built before the change keep their old states, which are values. They render correctly as long as the presenters still understand those states. A schema change to a block class falls under the usual rule: new slots must be lazy.
- **Phase 1 check:** a tree made by a markup expression in one module is rendered by the IDE's presenters, and the `isKindOf…` dispatch picks the right presenters.

### 3.5 Rendering a tree without a session *(Native Hopscotch review; the motivating use)*

Today the presenters' subjects assume a session:
- an `AmpletRunner` with an evaluator (`staticHtmlOf:evaluator:`, for instance);
- source positions, for notes and link targets.

A markup value needs a **read-only presenter entry point that takes only a `Tree`**:
- no evaluator, no source, no edit button;
- amplet closures run directly on every rendering (§1.8);
- notes and targets resolved without source positions; any that require them are left out;
- document-dependent blocks show notes (§1.9).

The entry point lives in both presenter libraries (`EmmanuelHTMLPresenters`, `EmmanuelScenePresenters`; this session's work). Hopscotch's `ampleforthFragment: tree` (Native Hopscotch's work) is a small hook that calls it through the presenters class Hopscotch already holds.

## 4. Compilation

- **AST:** `MarkupNode`, made of text items and bracket items. A bracket holds statement nodes (selector plus argument expressions) and comments. These go in `NewspeakASTs.ns`.
- **Front end** (`NewspeakCompilation.ns`): lower `MarkupNode` to
  `MarkupRoot interpretMarkup: <description tuple>`,
  where `MarkupRoot` is resolved like any implicit-receiver send. Bracket selectors are **not** resolved. Computed arguments become closure nodes compiled in the current scope. Directly quoted nested literals become `#literal` descriptions.
  - Both backends (V5 bytecode for Eurasia/Eastasia and NS2JS) then see only existing node kinds.
  - To verify: that both backends go through a shared point where this lowering can happen once. If not, lower in the parser's AST builder instead.
- **Debugger:** stepping into a markup expression steps into `interpretMarkup:`; closures for computed arguments step as ordinary blocks.

## 5. Tools

Every component that parses or walks Newspeak:

| Component | Work |
|---|---|
| `NewspeakGrammar.ns` | reference grammar: tokens, modal text, bracket statements |
| `NewspeakParsing.ns` | AST construction |
| `NewspeakPredictiveParsing.ns` | the fast LL(3) parser used by the compiler: same language |
| `CombinatorialParsing.ns`, `platform/Eurasia/CombParseCheck.ns` | combinatorial parser and its agreement check |
| `platform/Eurasia/NewspeakParser.ns` | tool-image parser (check its role) |
| `NewspeakPrettyPrinter.ns` | print markup text **verbatim**; print bracket code verbatim at first |
| round-trip check, comment attachment | new node kinds; comments inside brackets |
| `NewspeakColorization.ns` + editor modes (web CodeMirror, native) | colour markup text, brackets and code |
| `NewspeakTypechecker.ns` | a markup expression has type `Tree`; `MarkupRoot` has type `LibraryBlock` (phase 5, §7) |
| `NewspeakLazySlotMigration.ns` | visitor case |
| Mirrors / IDE | method source spans; nothing else expected |

## 6. Specs

- **Newspeak.**
  - The language spec gets a new section on markup expressions: syntax, `MarkupRoot`, quoting versus evaluation of bracket arguments, and errors in the tree versus exceptions. Gilad is writing it (§5.1, "Markup Literals", drafted 2026-12-22; the grammar is to be added separately).
  - The formal semantics needs the matching additions: `formal-semantics/front-end-semantics.tex` and `newspeak-semantics.tex`.
- **Emmanuel.** No change. At most a remark in the host section that compiled Newspeak is a host whose `eval` runs closures and whose χ is constant.

## 7. Phases and tests

1. **Runtime without syntax.**
   - Implement `CompiledHost`, `interpretMarkup:`, `Tree>>errors`/`hasErrors`, and `Object>>MarkupRoot` with the lazy provider, on Eurasia and JS.
   - Tests use hand-written descriptions: inline and document roots, refused and misunderstood messages (error leaves, and interpretation goes on), exceptions from arguments and from command methods, unclosed and rejected trees, computed arguments seeing locals, and a tree passed as an argument.
   - All Emmanuel suites must stay unchanged.
   **Done 2026-12-22 (7660e9c7).** `EmmanuelMarkupTesting` (24 tests) passes on Eurasia, and all Emmanuel suites are unchanged. Notes:
   - The provider is a new module, `EmmanuelRuntime`: `install` gives the kernel the closure that makes the root (`markupRootMaker:`), and Emmanuel and its blocks are made on first use. No platform installs it yet: that comes with packaging, in phase 3, once the packager can tell whether code uses markup.
   - Document-dependent blocks (§1.9): no block reaches the document while it is interpreted. While rendering, `AmpletRunner` already does without an evaluator: a bibliography is nil and an image is its name. An amplet answers its code, which for a real closure is wrong; phase 4 fixes that.
   - `amplet:` takes closures only. The corpus (293 zips, about 1,680 amplets) has none that passes anything else.
   - On JS, 22 of the 24 tests pass (`scratch/js-markup-tests`). The other two are older gaps of that platform: its strings are UTF-16, but the core decodes UTF-8 bytes, so non-ASCII text comes out wrong; and its mirrors' `perform:` finds public methods only. The first must be fixed before markup expressions are usable on JS.
   - Still to check: a tree made this way rendered by the IDE's presenters (§3.4). It needs the wiring of phase 4.
2. **Syntax.**
   - Update the grammar, the parsers, the AST, the pretty printer, round-trip and the colorizer.
   - Parse the whole corpus before and after: no existing file may change.
   - Parser tests, including cases where the parsers must agree.
   **Done 2026-12-23 (06975164).** `NewspeakMarkupParsingTesting` (15 tests) compares the trees of both parsers, positions included, on written and random sources, and compares them with Emmanuel's parser. Notes:
   - Nodes: `MarkupAST` (items, and the delimiters' positions), `MarkupTextAST`, `MarkupBracketAST` (its statements are `MessageAST`s and `MarkupCommentAST`s).
   - Corpus: the 416 tracked `.ns` files and the 481 distinct ones in `docs` and `out` parse and print as before, except for `"` written as a character, `"""`, which is now an unclosed string. Five sources used it (`JavascriptGeneration`, `RegexMatcher`, `VCSSmalltalkSourceMirrors`, `NewspeakGrammar`, `JavascriptGenerationForSqueak`) and now say `'"'`.
   - Every double-quoted literal is a `StringAST` with `isDoubleQuoted`; no parser makes a `CharacterAST`. So the typechecker gives `"x"` the type String.
   - `self`, `super` and `outer` are not statements of a bracket, since they are not messages.
   - The printer copies a markup expression from the source, white space and all.
   - The compiler refuses markup expressions ("Markup expressions cannot be compiled yet") until phase 3. The typechecker checks their arguments, but gives the expression no type.
   - `Emmanuel.ns` reads double-quoted strings as draft 0.6 of its spec says; the conformance tests are regenerated (118 core, 198 library).
3. **Compilation.** *(Done 2026-12-23, uncommitted.)*
   - Lowering in the front end; V5 and NS2JS.
   - **Equivalence suite.** For every case in the Emmanuel conformance and library suites (113 + 198), the case's source as a markup expression under the case's root must give the same tree as the Emmanuel interpreter does today. This is what keeps the Newspeak lexing identical to Emmanuel §2.

   As built:
   - The lowering is `markupNode:` of the shared `Rewriter` in `NewspeakCompilation.ns`, so both backends get it. Strings, symbols and numbers are `#const`; a markup expression directly an argument is `#literal`; everything else, blocks included, is a `#computed` closure. Spans are offsets from the start of the method's source.
   - `EmmanuelMarkupCompilationTesting` (15 tests, on Eurasia and as JavaScript) and `EmmanuelMarkupEquivalenceTesting` (3 tests over the regressions of both suites). Arguments and comments before a message are left out of the trees compared, and spans are compared for ASCII sources only. Sources that end in a backslash or a left bracket are skipped, since either would join with the closing delimiter.
   - One accepted difference: a markup expression alone in a bracket, `[\[\\\\]\]`, is a syntax error in Newspeak. `EmmanuelNewspeakHost` takes it for a message named after its placeholder.
   - Packaging: `EurasiaDeployment` (command line and IDE) and the JS `ProgramBuilder` add Emmanuel, EmmanuelBlocks and EmmanuelRuntime, and install the runtime before the application starts, only when packaged code has a markup expression. The IDE and the viewer always install it, since code accepted in them may use markup.
   - An image made from a live one (`Mirrors>>genesisImageOf:replacing:keepingSources:`) leaves out the live kernel's `markupRootMaker`, which would otherwise carry the whole IDE into it.
   - On JavaScript, Emmanuel's core reads and writes UTF-16 strings. Its mirrors' `perform:with:ifFail:` runs a method of any access, as Eurasia's does (2026-12-23), so a block's non-public command is found.
4. **Rendering a tree** (§3.5). *(Done 2026-12-23, uncommitted.)*
   - The read-only `Tree` entry point in both presenter libraries.
   - Amplet closures run per rendering.
   - Notes for document-dependent blocks.
   - The single-instance wiring (§3.4).
   - Native Hopscotch then adds `ampleforthFragment: tree`.
   - Test: a help page built from a markup expression on both hosts, with an amplet that answers a fresh fragment each time.

   As built:
   - `ampleforthFragment: tree` in the `FragmentFactory` of both Hopscotches, over `viewOf: tree` (a read-only `TreeView`) in both presenter libraries.
   - **Instead of the single instance of §3.4:** every block answers its library (`LibraryBlock>>library`), and Hopscotch makes the presenters for the library of the tree's root. So a tree is never shown by presenters of another instance, and Documents, Ampleforth and the editors keep making their own. `library` also lets code choose another root: `^super MarkupRoot library DocumentRoot new`.
   - An amplet that is a block runs on every rendering, with no evaluator. Its new result takes over the old one's state, by label, or by position if it has none.
   - On a refresh, if the new tree differs from the old one only in its blocks, the view stays in place and only the amplets run again. Otherwise it is rendered anew, keeping open notes and labelled amplets' state.
   - Citations and refs that cannot be resolved without a document show as `[?? Knuth]` and `?? nowhere`. Images and refs that show their target in place were not tried.
   - Tests: `MarkupViewProbeApp` on web (`tool/markup-view-probe.py`) and native (the build `native-markupview`), and three tests in `EmmanuelViewTesting`.
   - A text field loses its focus on a refresh on the web, in markup or out of it: that is how Hopscotch's text field works.
   - **Limitation:** markup written directly in an amplet of a *document*, `[\amplet: [ampleforthFragment: [\x\]]\]`, fails with "expected literal", because `EmmanuelNewspeakHost` blanks quoted literals out of the code it evaluates. In a method of the document's class it works. The first follow-on below would fix it.
5. **Tools.** Typechecker, lazy-slot migration, comment attachment, debugger checks, editor colouring on web and native. **Done 2026-12-23, not committed.**
   As built:
   - Typechecker: the expression has the type of the send it is compiled to, `MarkupRoot interpretMarkup:`, so a class's or method's own `MarkupRoot` counts. For Object's it is `<Emmanuel Tree>`. `MarkupRoot` is annotated `LibraryBlock`, not `DocumentBlock` as first planned, so that `super MarkupRoot library` types. An overriding `MarkupRoot` with no annotation gives a type error at each markup expression that uses it.
   - Debugger (Eurasia, Eastasia): the code that makes the description has source position -1, and stepping does not stop in it. The whole expression is highlighted while `MarkupRoot` and `interpretMarkup:` are sent; "into closure" stops in its arguments. On JavaScript this is not done: stepping still counts that code's instructions.
   - Lazy-slot migration: what looks like a write to a slot in a string or in markup text is no longer renamed.
   - Comment attachment and colouring needed no change after phase 2. Colouring was checked in a method's editor in the web IDE and in the native one.
   - Found, not from this work: the typechecker reports `DocumentRoot class is not defined on type EmmanuelBlocks` for the first use of `b DocumentRoot` in a run, also with HEAD's typechecker. Cause not looked for.
6. **Specs.** The Newspeak spec section and the formal front end.
7. **Follow-ons (not in this plan; each needs its own decision).**
   - `EmmanuelNewspeakHost` could parse brackets with the new grammar instead of placeholders.
   - A document's markup could become a method of its module class, rendered without an evaluator.
   - Constant trees could be cached per call site. This never covers amplet results (§1.8).
   - The document-session `AmpletRunner`, which keys results by code *text*, would need a key for real closures. That matters only if documents themselves move to compiled markup.
   - The held widget-block proposal and Native Hopscotch's HelpDocument prototype are both superseded by §3.5, subject to Gilad.

## 7a. The help system, converted (2026-12-23)

Phase 6's formal semantics is done elsewhere (Gilad, in another chat). What this work did next is use markup expressions for all of the IDE's and Hopscotch's help:

- Every `helpText` is `ampleforthFragment: [\ ... \]` naming the presenter's own buttons in amplets. No help uses `ampleforth:mapping:` now. That message stays as public API: the Telescreen templates in docs use it (and `uriForIconNamed:`).
- `ProgrammingPresenter`, the toolbars, the history presenters and the two AI presenters override `MarkupRoot` with `^super MarkupRoot library DocumentRoot new`. `Presenter` does not, so other presenters keep the inline default.
- Parts that vary are methods: ones answering a tree (`buttonsHelp`, `tilingHelp`, `tilingKeysHelp`), overridden by the embedded and tiled windows' toolbars, or ones answering a fragment or `nothing` (`exemplarHelp`, `configurationHelp`, `saveImageHelp`, `specificHelp`).
- Native Hopscotch gained what the help names: a help button and help section in the toolbar (capped at 60% of the window, as on the web), its named buttons, help in the history page, `shortcutModifierName`.
- `EmmanuelScenePresenters`: a string answered by an amplet has the look of the text around it, and a document shown by `ampleforthFragment:` has no margins of its own, both as on the web.
- Cost: Hopscotch itself now contains markup, so every deployed Hopscotch application includes Emmanuel: the counter image went from 614,171 to 757,575 bytes (326 KB gzipped). Gilad accepted this 2026-12-23.

## 8. Questions, all settled 2026-12-22

1. *(Settled: `Object>>MarkupRoot` is **protected**. Implicit-receiver sends reach it, and it stays out of every object's public protocol.)*
2. *(Settled 2026-12-22 by the Newspeak spec draft: the default root is `EmmanuelBlocks InlineRoot`.)*
3. *(Settled by the Newspeak spec draft: a literal that is directly an argument is passed uninterpreted; one anywhere else is evaluated, §1.4.)*
4. *(Settled 2026-12-22: there is no `MarkupRefusal`; markup errors stay in the tree, §1.6.)*
5. *(Settled by §1.6: `errors` covers the whole tree, and `isFlagged`/`flaggedTrees` are dropped.)*
6. *(Settled: Emmanuel is included only in images whose code uses markup, decided by the packager, §3.3.)*
7. *(Settled: `amplet:` in a markup expression takes blocks only; a plain value is refused, which leaves an error leaf, §1.8.)*
