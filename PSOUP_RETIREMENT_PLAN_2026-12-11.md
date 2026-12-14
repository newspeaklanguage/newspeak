# Retiring primordialsoup (psoup)

2026-12-11. **DONE 2026-12-13:** steps 1-9 are committed (newspeak, eurasia,
eastasia, the three sites); §6 lists what is left. Originally a draft awaiting
Gilad's approval.
Revised the same day after Gilad's correction: the public sites moved to Eurasia
on 2026-12-09 (§2.5); every other claim was rechecked against the trees.

Gilad decided on 2026-12-11 that psoup is retired completely: Newspeak runs
only on Eurasia (web, and Node for command-line tools) and Eastasia (native).
The trigger was a failed IDE commit ("The primitive: pragma is illegal on the
V5/JS compilation path") that came from the commit view compiling the psoup
command-line apps.

**Done means:** no build, test, gate or deploy needs psoup (the binary, its
vfuels, or the `primordialsoup` checkout); no tracked `.ns` file carries a psoup
primitive pragma; the CLAUDE.md gates and memory notes name the Eurasia tools.

## 1. What was checked (2026-12-11)

These checks ran on Eurasia images built fresh from today's sources with
`eurasia/scripts/tool-image.py`, under Node (`web/run-node.mjs`, wasm build):

| Gate | psoup | Eurasia | Negative control |
|---|---|---|---|
| parse-validate (`NewspeakParser`) | valid | valid | a broken file reports `expected literal` on both |
| pretty-print (`NewspeakPrettyPrintApp`) | — | byte-identical output on 19 of 19 files (a sample of 1 in 25 tracked `.ns` files, plus NewspeakTypechecker, HopscotchWebIDE, Browsing) | a non-canonical file is reformatted, the same way on both |
| round-trip-check | — | OK on CounterApp, NewspeakTypechecker | the broken file reports `FAIL: initial parse failed` |
| run-tests `NewspeakTypecheckerTestingConfiguration` | 339/342 | 339/342, the same three failures (`testIDEInstallPathCallsTypecheckerHooks`, `testIDENamespaceChangesReachTypechecker`, `testIDETypecheckerWiringLogsFailures`) | — |

Two findings shape the plan:

- **Stale images fail.** The tool images in `eurasia/target/build/` dated from
  2026-11-22. With them the typechecker suite died with `eurasia: stack
  exhausted` (100,000 frames, a recursion through `applyForeignSignature:with:`).
  A freshly built image passes. So the gate scripts must rebuild an image
  whenever any of its sources is newer than the image, the way `tool-image.py`
  already rebuilds `EurasiaPackager.vfuel`.
- **Exit status is not the verdict**, on Eurasia as on psoup: the parser exits
  0 on a parse error. The wrappers keep judging by output, as
  `round-trip-check.sh` already does for `FAIL:`.

A pure-Newspeak timing note: one typechecker run takes ~6 s on Eurasia (JIT
on), ~750 MB RSS peak.

## 2. Inventory

### 2.1 The root dependency: Eurasia is bootstrapped by psoup

Every Eurasia image starts with psoup. `EurasiaPackager.vfuel` is compiled by
psoup's `WebCompiler.vfuel` from the **top-level** `newspeak/EurasiaPackager.ns`
plus psoup's platform, and then run on psoup to make genesis images:

- `eurasia/scripts/`: `genesis.sh`, `first-light-from-source.sh`,
  `kernel-tests.sh`, `reflection-tests.sh`, `replay-tests.sh`, `web-tests.sh`,
  `benchmarks.sh` (all run `EurasiaPackager.vfuel` on psoup, mostly
  `--entry-in-kernel`); `tool-image.py` (the same, for one tool); `build.sh`
  and `ide.sh` (via `tool-image.py`, to make `EurasiaBuild`'s own image).
- `eastasia/scripts/`: 13 scripts (`native-ide.sh`, `ffi.sh`, `awfy.sh`,
  `bytes.sh`, `callbacks.sh`, `classchange.sh`, `expat.sh`, `ffi-cost.sh`,
  `inflight.sh`, `reclassify.sh`, …) do the same. Eastasia has its own session.
- `kernel-tests.sh` also runs psoup's kernel, weak, access-modifier, actor and
  mirror suites **on psoup** (`EurasiaKernelTestReference.vfuel`) and compares
  outcomes with Eurasia's.

**Replacement:** the design's stage 0
(EURASIA_BUILD_AND_DEPLOY_DESIGN_2026-11-21.md §3.3, decided 2026-11-21): a
pinned Eurasia VM plus a packager image, checked in under `eurasia/stage0/`.
The packager in `newspeak/platform/Eurasia/EurasiaPackager.ns` already has the
command-line `main:args:` with `--entry-in-kernel`, so a Eurasia image of it
replaces `EurasiaPackager.vfuel` in every script above, argument for argument.
`EurasiaBuild`'s image is made the same way. The kernel suites' psoup outcomes
are recorded once, before psoup goes, as a checked-in expected-outcomes file.

### 2.2 Library sources that live only in the primordialsoup repo

`EurasiaBuild` resolves a module to `newspeak/X.ns`, else
`primordialsoup/newspeak/X.ns`, and the platform paths in `tool-image.py` and
the eurasia scripts name primordialsoup files directly. Today's build lists
(`eurasia/target/build/*.modules.txt`) and scripts load these from the
primordialsoup checkout. None has a primitive pragma; they are plain Newspeak.

- Every image: `Kernel.ns`, `platform/PrimordialSoup/Collections.ns`.
- Every image with a compiler (11 of 15): `NewspeakASTs.ns`,
  `NewspeakPredictiveParsing.ns`, `NewspeakCompilation.ns`,
  `NewspeakBytecodeCompilation.ns`, `IntermediatesForPrimordialSoup.ns`,
  `MetadataParsing.ns`. (newspeak has its own copies of `NewspeakASTs`,
  `NewspeakCompilation` and `MetadataParsing`; they differ only in category
  `'Root'`/`'Newspeak'` and one comment typo, but the builds read psoup's.)
- IDE and viewer images: `Host.ns`, `JSON.ns`.
- `benchmarks`: `BenchmarkRunner.ns`, `DeltaBlue.ns`, `Richards.ns`,
  `Splay.ns`, `ParserCombinators.ns`, `SlotRead/SlotWrite.ns`,
  `NLRLoop/NLRImmediate.ns`, `MethodFibonacci`, `ClosureFibonacci`,
  `ClosureDefFibonacci.ns`.
- Kernel and mirror suites (eurasia scripts): `KernelTests`,
  `KernelWeakTests`, `AccessModifierTesting`, `ActorsTesting`, `TestActor`,
  `MirrorTesting`, `MirrorTestingModel`, `MirrorBuilderTesting`,
  `ActivationMirrorTesting`, `JSTesting`, `Minitest` (newspeak has its own
  `Minitest`, 211 lines different, which the tool images already use).
- Fork sources: `platform/PrimordialSoup/{InternalKernel,Actors,Mirrors}.ns`,
  read by `eurasia/scripts/fork-kernel.sh` (`kernel/fork-*.py`) to regenerate
  the Eurasia forks. After retirement the forks in `newspeak/platform/Eurasia/`
  are the sources; the fork scripts go.
- Page helpers: `primordialsoup/meta/custom-post.js` (`safeDownloadBlob`) and
  `meta/croquet-post.js`, copied in by `eurasia/scripts/ide.sh`,
  `site-runtime.sh` and the Croquet page, and mirrored by
  `newspeak/tool/mirror-croquet-glue.py`.

**Replacement:** move them into `newspeak` (Newspeak sources) and `eurasia/web`
(the JS helpers), keeping file and class names, so that no class changes and
images come out byte-identical. Renaming (`IntermediatesForPrimordialSoup`,
`PrimordialSoupCollections`, `platform/PrimordialSoup/`) is a separate,
optional, later step (§3 step 9).

### 2.3 psoup command-line apps in newspeak (primitive pragmas)

Top-level files with `(* :literalmessage: primitive: 130/128 *)` for file I/O:
`NewspeakParser.ns`, `NewspeakTestRunner.ns`, `NewspeakPrettyPrintApp.ns`,
`NewspeakRoundTripCheckApp.ns`, `NewspeakAttachmentDiffApp.ns`,
`NewspeakLazySlotMigrationApp.ns`, `ClassSourceProbeApp.ns`,
`tool/BodyPrintProbe.ns`, and the top-level `EurasiaPackager.ns` (built only for
psoup; the IDE and `EurasiaBuild` use `platform/Eurasia/EurasiaPackager.ns`).

The first five already have Eurasia forks in `platform/Eurasia/`, without
pragmas (`eurasia/kernel/fork-apps.py`); `natives.tsv` maps their
`readFileAsBytes:`/`writeBytes:toFileNamed:` by class name.

**Replacement:** delete the five top-level apps and the top-level
`EurasiaPackager.ns`; fork `NewspeakLazySlotMigrationApp`,
`ClassSourceProbeApp` and `BodyPrintProbe` the same way (two natives lines
each), or delete them if no longer wanted (§5 Q3).

Other pragma sites, and what happens to them:

- `platform/PrimordialSoup/WebRuntime.ns`, `CroquetRuntime.ns`
  (`primitive: 99`, `operatingSystem`): psoup's web runtimes. Deleted with the
  psoup IDE (step 7).
- `DeploymentManager.ns:336` — a pragma inside a **string** (the `#Psoup`
  base's generated platform suffix). Goes with the `#Psoup` base (step 7).
- `Newspeak2JSDualEmissionTesting.ns:54`,
  `Newspeak2V5BytecodeCompilationTesting.ns:64`,
  `NewspeakPrettyPrinterTesting.ns:875` — pragmas inside **test-source
  strings**, testing that compilers reject/print them. Not psoup dependencies;
  they stay (§5 Q4).
- `platform/Eurasia/Mirrors.ns:2272`, `:2337` (`:pragma: primitive: 181/145`,
  in the Simulator's `doPrimitive:receiver:arguments:` and
  `newClosureIn:initialBCI:numArgs:numCopied:`): **psoup leftovers in Eurasia's
  own code.** `kernel/fork-mirrors.py` rewrote only the `:literalmessage:`
  form. Eurasia ignores pragmas (natives are bound by class and selector);
  `newClosureIn:…` is bound in `natives.tsv`, `doPrimitive:` is bound to
  nothing. They become plain comments (step 5); whether the Simulator's
  `doPrimitive:` needs a native (`runNative:receiver:arguments:`) is a question
  for the Eurasia work, not this plan.
- `EurasiaPackager.ns:517` (both copies) and `EurasiaDeployment.ns:571`: code
  that *detects* psoup pragmas, so a build skips modules that carry them (the
  build log's "absent (psoup primitives, no Eurasia fork)"). It can go once no
  module carries one (step 8).
- `platform/Eurasia/InternalKernel.ns` (`primitive:` in generated code) is
  Eurasia's own; out of scope.
- `squeak/`, `IntermediatesForSqueak.ns`: Squeak, out of scope.

### 2.4 newspeak `tool/` scripts

| Script | Needs from psoup | Replacement |
|---|---|---|
| `parse-validate.sh`, `pretty-print.sh`, `round-trip-check.sh`, `run-tests.sh`, `attachment-diff.sh` | binary + the app's vfuel | same interface, run the Eurasia image under Node; rebuild the image when stale |
| `migrate-lazy-slots.sh`, `build-migration-app.sh` | binary, WebCompiler, the migration vfuel | Eurasia fork of the app (or retire) |
| `build.sh` | builds the psoup VM, all vfuels, `out/primordialsoup.*`, `croquetpsoup.*` | deleted; Eurasia's `scripts/build.sh` (and `ide.sh`, `site-runtime.sh`) build everything |
| `build-bugged-test-vfuel.sh`, `build-croquet-test-vfuel.sh`, `code-editor-web-probe.sh` | WebCompiler, psoup pages | port to Eurasia images or delete with their probes |
| `emmanuel-corpus.py`, `emmanuel-liveness-probe.py`, `emmanuel-*-probe.py`, `emmanuel-slide-survey.py` | build a vfuel with WebCompiler, load `primordialsoup.html?snapshot=` | build the probe app with `EurasiaBuild` (or `tool-image.py`), load Eurasia's page |
| `fix-classbody-syntax.py` | `CombParseCheck.vfuel` on psoup | `CombParseCheck` as a Eurasia tool image |
| `mirror-croquet-glue.py` | `primordialsoup/meta/croquet-post.js` | one copy, in eurasia/web |
| `deploy-all-vfuels-as-website.sh`, `deploy-webide-vfuel-as-pwa.sh`, `deploy-ampleforth-site.sh`, untracked `deploy-newspeak-org-webIDE.sh`, `deploy-gbracha-github-io.sh`, `deploy-ampleforth-runtime.sh` | psoup runtime files from `out/` | already superseded: the sites are deployed with `deploy-site.sh` (Eurasia; psoup only with `PSOUP_RUNTIME`). Delete them; drop `PSOUP_RUNTIME` from `deploy-site.sh` |
| `newspeak_env.sh`, `newspeak_util.sh` | `PRIMORDIALSOUP`, `EMSDK` | `EURASIA` instead |

### 2.5 The IDE and deployed sites

**The sites already run on Eurasia.** All three standing targets made Eurasia
the default on 2026-12-09 (newspeaklanguage.github.io 6e8e6c6, gbracha.github.io
aed3b06, bracha.org/AmpleforthSite 7bacc31): `deploy-boot.js` has
`DEFAULT_RUNTIME = 'eurasia'`, and `webIDE/index.html` sends the IDE to
`webIDE/eurasia.html?jit`. What is left of psoup there is a fallback:

- `?psoup` in `deploy-boot.js` (`bootPsoup`) and in `webIDE/index.html`;
- psoup's files still in the site trees: `*.vfuel`, `primordialsoup.*`,
  `croquetpsoup.*`, `primordialsoup-setup.js`.

The Eurasia runtime the sites serve is built by `eurasia/scripts/site-runtime.sh`
through `EurasiaBuild`, so it is built with psoup's help today (§2.1, §2.2):
the sites do not run psoup, but publishing them still needs it.

In newspeak:

- `tool/deploy-site.sh` deploys the Eurasia runtime and adds psoup's only with
  `PSOUP_RUNTIME`; its comments and its warning still say psoup is the default
  (stale since 2026-12-09).
- The old psoup deploy scripts (`deploy-newspeak-org-webIDE.sh`,
  `deploy-gbracha-github-io.sh`, `deploy-ampleforth-runtime.sh`, untracked;
  `deploy-ampleforth-site.sh`, `deploy-webide-vfuel-as-pwa.sh`,
  `deploy-all-vfuels-as-website.sh`, tracked) are superseded by `deploy-site.sh`.
- `DeploymentManager.ns`: the psoup deploy configurations are created only
  when the IDE itself runs on psoup (`deploysToPsoup`); on Eurasia the IDE
  offers JS and Eurasia only. What remains is the `#Psoup` code path
  (VictoryFuel snapshotting, the psoup runtime templates, the slot initializer
  `base ::= #Psoup`).
- `Browsing.ns:39`, `:7009` and `DeploymentManager.ns:50–54` branch on
  `vmName startsWith: 'Primordial Soup'`; `JSTestingConfiguration.ns` on
  `'emscripten'`. `victoryFuel` itself is the platform's serializer API, which
  Eurasia's platforms provide too; it is not a psoup dependency.
- `primordialsoup.html` appears in comments (`AsyncBridgeProbeApp`, `Browsing`,
  `VCSIsomorphicGitBackendProvider`) and in one user-visible message,
  `AmpleforthViewer.ns:50` (no docName given). No document in `docs/` links it.
- psoup web runtimes `platform/PrimordialSoup/{WebRuntime,CroquetRuntime}.ns`.

### 2.6 The primordialsoup repository itself

After steps 1–8 nothing reads it. It stays on GitHub as history; locally it can
be archived. Its uncommitted `newspeak/Host.ns` change (and untracked
`JavascriptGeneration.ns`, `MetadataTesting.ns`) must be reconciled into
newspeak's copies first (step 1).

## 3. Steps

Each step leaves every build, gate and deploy working; psoup stays usable
until step 8. Each ends with its own check and waits for Gilad's OK before
committing.

1. **Home the library sources.** (Recipe refined 2026-12-11 after checking
   every duplicate.)
   - *Only in psoup's repo* → newspeak, same relative path, byte for byte:
     `Kernel`, `platform/PrimordialSoup/Collections`,
     `NewspeakPredictiveParsing`, `NewspeakBytecodeCompilation`,
     `IntermediatesForPrimordialSoup`, `Host`, `JSON`, `JSONTesting`, and the
     benchmarks (`BenchmarkRunner`, `DeltaBlue`, `Richards`, `Splay`,
     `ParserCombinators`, `SlotRead`, `SlotWrite`, `NLRLoop`, `NLRImmediate`,
     `MethodFibonacci`, `ClosureFibonacci`, `ClosureDefFibonacci`).
   - *Duplicates that differ only in category* (`'Root'`/`'Newspeak'`), or not
     at all: `NewspeakASTs`, `NewspeakCompilation`, `MetadataParsing` (also a
     comment typo), `KernelTests`, `MirrorTesting`, `JSTesting`,
     `KernelWeakTests`, `ActorsTesting`, `TestActor`: the builds use
     newspeak's.
   - *Duplicates that really differ*: `Minitest`, `AccessModifierTesting`,
     `ActivationMirrorTesting`, `MirrorBuilderTesting`, `MirrorTestingModel`
     (psoup's take `minitest:`, newspeak's `testFramework:`; tests differ).
     Only the eurasia kernel/replay test scripts use psoup's; they move to
     `eurasia/kernel/tests/` as Eurasia's kernel-test sources. Converging them
     with newspeak's is later work.
   - `primordialsoup/meta/custom-post.js` → `eurasia/web/custom-post.js`;
     `croquet-post.js` → `newspeak/tool/croquet-glue-js/croquet-post.js`,
     beside the generator that reads it (`tool/mirror-croquet-glue.py`).
   - Point `EurasiaDeployment` (`psoupModule:` → `newspeakModule:`; in the IDE
     both answer the same), `EurasiaBuildList` (benchmarks), `tool-image.py`
     and the eurasia scripts at the new copies. `EurasiaBuild` keeps its psoup
     fallback until step 8. Eastasia's scripts: the Eastasia session's, told
     the new paths.
   - **Ownership moves with the files.** `Host.ns` and `JSON.ns` are being
     developed in psoup's repo right now (Host: 5 commits since 2026-12-03,
     the last, b0ae5b9, today; JSON: 037f51b, 2026-12-10). From the commit of
     this step on, they are edited in newspeak only. Re-copy and compare just
     before committing, and tell the sessions that edit them.
   - Gilad's review of `Host.ns` (decision 5): the file has nothing
     psoup-specific (no primitives, no VM tests); it is the web host services
     module, and its December changes are committed in psoup's repo. The
     untracked `JavascriptGeneration.ns` and `MetadataTesting.ns` there are old
     copies (2025-09, 2021-06) of files newspeak has newer versions of:
     nothing to bring over.
   *Check:* images built before and after the step (ide, viewer, croquet-ide,
   native-ide, parser, prettyprinter, roundtrip, attachmentdiff, testrunner,
   counter, benchmarks), with one BuildInfo, are byte-identical, or differ only
   by the category strings of the three newspeak duplicates; kernel,
   reflection and web suites pass; `.ns` gates on every new file.

   **Step 1 status (2026-12-11): done; committed** newspeak 34529fe4, eurasia e35891e.
   - The build is deterministic: the baseline built twice gives byte-identical
     images (all 11).
   - After the step, no module of any build comes from the primordialsoup
     checkout (`*.modules.txt`). benchmarks and counter are byte-identical; the
     nine images with a compiler differ. A control build with only
     `NewspeakASTs`, `NewspeakCompilation` and `MetadataParsing` swapped back to
     psoup's copies makes parser, prettyprinter, roundtrip, attachmentdiff and
     testrunner byte-identical again; in ide, viewer, croquet-ide and
     native-ide the only remaining difference is the six
     `psoupModule:`→`newspeakModule:` lines of `EurasiaDeployment.ns`, whose
     source those images carry.
   - `kernel-tests.sh` (620 tests, every difference from psoup expected),
     `reflection-tests.sh`, `web-tests.sh`, `replay-tests.sh`: pass.
   - The 20 copied files: parse-validate 20/20 (a broken file fails),
     already canonical (pretty-print changes nothing), round-trip OK.
     `mirror-croquet-glue.py --check`: up to date.
   - Not yet done: the Eastasia scripts (the Eastasia session's; they keep
     working, the psoup paths still exist); telling the sessions that edit
     `Host.ns`/`JSON.ns`; re-copying both just before the commit.

2. **Record the kernel suites' psoup outcomes.** Run `kernel-tests.sh` one
   last time with psoup; check in its reference outcomes as a file; make
   `kernel-tests.sh` compare against the file.
   *Check:* the script still passes; a deliberately altered expectation makes
   it fail (negative control).

   **Step 2 status (2026-12-12): done; committed** eurasia 1b6d6d3, plan eae6114e. psoup's outcomes are
   `eurasia/kernel/tests/psoup-outcomes.txt` (620 tests: 594 success, 9
   failure, 17 error; identical in four runs, primordialsoup b0ae5b9). The
   script no longer builds or runs `EurasiaKernelTestReference` (it still
   builds `EurasiaPackager.vfuel` on psoup until step 3). It passes; with one
   recorded outcome flipped it fails, naming that test (negative control).
   `docs/EXPECTED_DIFFERENCES.md` says where the reference comes from.
   `newspeak/EurasiaKernelTestReference.ns` is now used by nothing: delete
   it in step 5.

3. **Stage 0: Eurasia builds Eurasia.** Make a Eurasia image of
   `platform/Eurasia/EurasiaPackager.ns` (its `main:args:`) and of
   `EurasiaBuild`; check them in with the pinned VM under `eurasia/stage0/`
   (design §3.3). Switch every `EurasiaPackager.vfuel` use (genesis,
   first-light, kernel/reflection/replay/web tests, benchmarks,
   `tool-image.py`, `build.sh`, `ide.sh`) to the stage-0 packager under Node.
   Add a script that refreshes stage 0 from a build (explicit, not automatic).
   *Check:* each script's output images equal the psoup-built ones (genesis
   images byte for byte, or same census where timestamps differ); all suites
   pass. Then hand the same switch to the Eastasia session for its 13 scripts.

   **Step 3 status (2026-12-12): done; committed** eurasia a80f5f4, plan
   e95423b6; Eastasia's scripts use the packager since eastasia 4898c95.
   - `eurasia/stage0/`: the wasm VM, `eurasia.mjs`, `run-node.mjs` and
     `packager.eus` (the packager with the compiler), with a README of
     provenance and hashes. Portable: genesis on wasm under Node gives the
     same base image as the native VM.
   - The packager the scripts run is the current one, built by stage 0 and
     cached in `target/packager/` (`tool-image.py`); `scripts/packager.sh
     ARGS` is the drop-in for `primordialsoup EurasiaPackager.vfuel ARGS`.
     `scripts/refresh-stage0.sh` replaces stage 0 only if the new pair
     rebuilds its own packager byte for byte.
   - Equivalence: the Eurasia-run packager, over its own sources, writes a
     genesis image byte-identical to psoup's; so does it for the kernel
     tests' `--entry-in-kernel` packaging. Stage 0 was seeded by psoup and
     then refreshed once (the generated entry's comment changed), passing
     the fixpoint check.
   - Every eurasia script that packaged on psoup (genesis, first-light,
     kernel/reflection/web/replay tests, benchmarks, `tool-image.py`, hence
     `build.sh`, `ide.sh`, `site-runtime.sh`) uses it; `benchmarks.sh` lost
     its `PSOUP=1` comparison. With `PRIMORDIALSOUP=/nonexistent` all of
     them pass; the old `genesis.sh` fails that way (negative control).
   - All 11 applications of the build list, built from one frozen snapshot
     of newspeak (934c06a0, `git archive`) with EurasiaBuild's image made by
     psoup and then by stage 0: byte-identical, every one. (Builds from the
     live tree differ in the IDE family only because other sessions commit
     to it meanwhile.)
   - Left for step 8: `build.sh`/`ide.sh`/`site-runtime.sh` still hand
     `EurasiaBuild` a primordialsoup directory (its unused fallback), and
     `fork-kernel.sh`/`generate-ide-entry.py` still name it.

4. **Gate scripts on Eurasia.** `parse-validate.sh`, `pretty-print.sh`,
   `round-trip-check.sh`, `run-tests.sh`, `attachment-diff.sh` keep their
   interface and output but run Eurasia images under Node. Images are built by
   `EurasiaBuild` (the build list already names `parser`, `prettyprinter`,
   `roundtrip`, `attachmentdiff`, `testrunner`) into a cache in `eurasia/target`
   and rebuilt when any source in the image's `modules.txt` is newer.
   *Check:* the §1 comparisons again, with negative controls, across the full
   tracked `.ns` set for pretty-print; typechecker suite 339/342.
   Update both CLAUDE.md files (§4) in the same step.

   **Step 4 status (2026-12-12): done; committed** dbad21b3.
   - `tool/eurasia-tool.sh NAME ARGS` runs parser, prettyprinter, roundtrip,
     attachmentdiff or testrunner (the `platform/Eurasia/` forks) on
     eurasia's **native** VM (typechecker suite 4.7 s, vs 5.4 s under Node;
     same output). Images come from the tree the script is in (worktrees
     check their own sources), live in `eurasia/target/ns-tools/<tree>/`,
     and are rebuilt when any input or the VM is newer:
     `tool-image.py --stale` compares nanosecond times (sh's `-nt` compares
     whole seconds and missed an edit made in the build's second), an image
     is dated by its build's start, and is moved into place whole.
   - `parse-validate.sh`, `pretty-print.sh`, `round-trip-check.sh`,
     `run-tests.sh`, `attachment-diff.sh`: same interface and output, no
     psoup. `pretty-print.sh` now refuses to write output that is not
     Newspeak source, so an unparsable file is no longer overwritten by the
     error text.
   - Checked: pretty-print output byte-identical to psoup's on all 411
     tracked `.ns` files; parse-validate, round-trip and pretty-print each go
     red on a broken file (the file left intact); run-tests 339/342 with
     psoup's three failures; attachment-diff identical to psoup's on three
     files since HEAD~40, and reports a deliberately moved comment; images
     rebuild on a source or VM change and not otherwise.
   - Both CLAUDE.md files (local, untracked) and the gate memory notes name
     the Eurasia tools. `webide-ai-access` gets the scripts when master is
     mirrored there.

5. **The remaining command-line apps.** Fork `NewspeakLazySlotMigrationApp`,
   `ClassSourceProbeApp`, `tool/BodyPrintProbe`, `CombParseCheck` for Eurasia
   (or delete per §5 Q3); switch `migrate-lazy-slots.sh`,
   `build-migration-app.sh`, `fix-classbody-syntax.py`; delete the top-level
   psoup apps (§2.3) and top-level `EurasiaPackager.ns`.
   *Check:* `git grep -E ':literalmessage: primitive:'` finds only test strings
   (§2.3); the migration tool's 40-test spec passes on Eurasia; the IDE commit
   view (Repositories.ns) no longer meets those files at all.

   **Step 5 status (2026-12-12): done; committed** newspeak d91c2dec, eurasia d1c570b.
   - Ported to `platform/Eurasia/` (file pragmas → the natives comment; rows
     in `eurasia/kernel/natives.tsv`, `EurasiaNatives.ns` regenerated):
     `NewspeakLazySlotMigrationApp`, `ClassSourceProbeApp`, `BodyPrintProbe`
     (was `tool/`), `CombParseCheck` (was untracked; now tracked). Run with
     `tool/eurasia-tool.sh lazyslots|classsource|bodyprint|combparse`;
     `migrate-lazy-slots.sh` and `fix-classbody-syntax.py` use them,
     `build-migration-app.sh` is gone. Output identical to the psoup vfuels
     (lazyslots: report and migrated file, on a file it migrates;
     classsource; combparse on a valid and a broken file); bodyprint, which
     had no vfuel, prints a body.
   - Deleted: the top-level psoup apps (`NewspeakParser`,
     `NewspeakTestRunner`, `NewspeakPrettyPrintApp`,
     `NewspeakRoundTripCheckApp`, `NewspeakAttachmentDiffApp`, the ported
     four), top-level `EurasiaPackager.ns`, `EurasiaKernelTestReference.ns`;
     `tool/build.sh` steps 4a-4e (their vfuels); `eurasia/kernel/fork-apps.py`
     and its check in `scripts/check.sh` (the forks are the sources now).
   - Pragmas (Gilad: kill them): the pragma tests are gone
     (`Newspeak2JSDualEmissionTesting` 23 → 21 tests,
     `Newspeak2V5BytecodeCompilationTesting` 6 → 5, run with their modules
     as extra arguments); `NewspeakPrettyPrinterTesting`'s metadata test
     uses `(* :note: kept *)` (124/124); `platform/Eurasia/Mirrors.ns`'s two
     inert `:pragma: primitive:` comments are plain comments. Left, as
     planned: `DeploymentManager.ns` and `platform/PrimordialSoup/` (step 7),
     the packagers' pragma detection (step 8). The JS compiler's
     `rejectPragmas:` option stays (a guard, not a pragma).
   - All 38 test configurations through `run-tests.sh`, psoup's runner vs
     Eurasia's: 35 print identical output (many fail identically for want of
     modules the script does not pass); two V5 configurations differ only in
     which missing module is named first. **JSTestingConfiguration differs:**
     it asks `platform operatingSystem`, which Eurasia's command-line
     platform (base `Runtime`) does not implement (only `WebRuntime` 'web'
     and `NativeRuntime` 'macOS' do); on psoup it answered the host and the
     configuration skipped itself (0/0). **Decided (Gilad, 2026-12-12):**
     the platform should support it, ideally by asking the host through an
     FFI, which Eurasia's command-line platform does not have yet; until
     then it answers 'Unix'. Done in `platform/Eurasia/Runtime.ns` and
     `RuntimeWithMirrors.ns` (as `supportsLiveSnapshots` is, a method in
     each); `WebRuntime` and `NativeRuntime` keep 'web' and 'macOS'.
     JSTestingConfiguration's output is psoup's again (0/0).

6. **Probes and corpus tools.** Port the emmanuel probes,
   `code-editor-web-probe.sh`, `build-*-test-vfuel.sh` to Eurasia images and
   pages, or delete the ones no longer used (Gilad's call per tool).

   **Step 6 inventory (2026-12-12).** Tracked tools that still build psoup
   vfuels or load `primordialsoup.html` (all through Gilad's :8080 server):
   - *Emmanuel probe family*, sharing `emmanuel-corpus.py`'s `build()` (psoup
     WebCompiler into `out/*.vfuel`) and headless-Chrome helpers:
     `emmanuel-deck-probe` (last changed 12-08), `emmanuel-amplet-state-probe`
     (12-08), `emmanuel-editor-probe` (11-18), `emmanuel-corpus` (the
     HTML→Emmanuel corpus conversion, done with the Ampleforth/HTML removal),
     `emmanuel-liveness-probe` (11-23, keystroke timing),
     `emmanuel-slide-survey` (12-08, Telescreen decks; Telescreen is tabled).
     Their `.mjs` drivers talk only to `window` hooks the probe apps set, so
     a port changes how the app is built (EurasiaBuild, as an ad-hoc
     `deckprobe` was on 12-10) and which page loads it (eurasia's own server,
     not :8080).
   - `code-editor-web-probe.sh` (+`.mjs`, 12-04): native text editing step 4
     in a browser.
   - Croquet on psoup: `croquet-probes/` (47 of 50 files; last changed
     11-18, before Croquet moved to Eurasia), `build-croquet-test-vfuel.sh`,
     `build-bugged-test-vfuel.sh` (its negative control).
   - `configure-http-server/serve-newspeak.sh` (2024): prints psoup URLs.
   - Comments only (fixed in the step-8 sweep): `cors-proxy.py`,
     `configure-http-server/server3.py`, `croquet-glue-js/header.js`,
     `fix-classbody-syntax.py`'s docstring.

   **Decided (Gilad, 2026-12-12):** port all six Emmanuel probes and
   `code-editor-web-probe`; update `serve-newspeak.sh`'s URLs; leave the
   Croquet probes and their two build scripts as they are, to be ported
   later. They stop working when step 8 moves the primordialsoup checkout
   aside; step 8 must say so rather than fix them.

   **Step 6 status (2026-12-12): done; committed** b937c955.
   - `tool/eurasia_probe.py`: `build(names, newspeak=)` (eurasia's
     `scripts/build.sh`), `variant_tree()` (a tree of links with some
     files replaced), `serve()` (stages `ide.html`, the VM, the libraries,
     the icons and the probe images in a temporary directory and serves it
     with eurasia's `serve-web.py` on a free port: no :8080), `page()`, and
     `run NAME COMMAND...` on the command line.
   - `EurasiaBuildList>>probesFor:` names `deckprobe`, `editorprobe`,
     `corpus`, `codeeditorprobe`; `EurasiaBuild` builds them only when named.
   - Ported: all six Emmanuel probes and `code-editor-web-probe.sh`.
     Results on Eurasia: deck probe PASS both ways on a 4-slide deck made
     from TelescreenTemplate.zip (the 1-slide template fails, the negative
     control); amplet-state 9/9 PASS; editor probe 29 ok and 2 FAIL ("two
     spaces are kept", "a space before a space is kept"), **the same
     results line for line on psoup** (rebuilt in the scratchpad and served
     on a port of its own): pre-existing; slide survey measures every slide
     and reports an overfilled one (control); liveness runs every scenario
     for two variants; corpus converts a 4-document sample cleanly;
     code-editor probe 32 ok.
   - Two pre-existing bugs fixed on the way: the deck, amplet-state and
     liveness drivers handed `deckLoad` a JSZip object, though it takes the
     document's bytes since 7e4bce0e (2026-12-10), so they failed on psoup
     too; `code-editor-web-probe.sh`'s cleanup removed Chrome's profile
     before Chrome had stopped, and its failure became the script's status.
   - Not ours, found: `docs/presentations/wgld-2025/WGLD_April_2025.zip`'s
     stored class still uses the JSZip folder API (`folder forEach:`), so it
     does not load since 7e4bce0e (Telescreen decks outside the template
     are unpatched; Telescreen is tabled).
   - **Intermittent:** twice in some ten probe runs a check got no result
     (amplet-state once; liveness once, `deckLoad is not defined` after
     `deck-probe-ready`); reruns passed. The cause is not known; a stale
     page target in a reused Chrome profile was ruled out. Whether psoup's
     setup flaked too was not measured.
   - `configure-http-server/serve-newspeak.sh` names the Eurasia pages.

7. **The IDE and the sites.** The sites already default to Eurasia
   (2026-12-09); this step removes the fallback. Remove `#Psoup` from
   `DeploymentManager` (configurations, VictoryFuel snapshotting, string
   templates, the `base ::= #Psoup` initializer) and the `'Primordial Soup'`
   branches in `Browsing`; remove `platform/PrimordialSoup/{WebRuntime,
   CroquetRuntime}.ns`; fix `AmpleforthViewer.ns:50`'s message and the
   comments. Remove `bootPsoup`/`?psoup` from `deploy-boot.js` and
   `PSOUP_RUNTIME` from `deploy-site.sh` (and its stale comments). Delete the
   superseded psoup deploy scripts (§2.4). Then, Gilad's call, redeploy the
   three sites without psoup's files and without `?psoup` in
   `webIDE/index.html` (Gilad pushes).
   *Check:* `EurasiaBuild` builds every application of the build list; Deploy
   for Web from the IDE; the three sites load in a headless probe, and
   `?psoup` no longer boots psoup (negative control), before and after the
   push.

   **Step 7 findings (2026-12-12), before any change.** psoup in the IDE is
   wider than the plan said:
   - `HopscotchWebIDE.ns`: import slots for psoup's runtimes and kernel
     (`PrimordialSoupRuntime`, `...RuntimeWithMirrors`, `...WebRuntime`,
     `...InternalKernel`, `...Collections`, `...Actors`, `...Mirrors`,
     `...Aliens`) and `WebCompiler`; `psoup*DeploymentRuntime`; Root's
     `PrimordialSoup` platform namespace; the bootstrap namespace
     `PrimordialSoupRepository` ("classes shipped from primordialsoup/
     newspeak") with `primordialSoupBootstrapClassNames`.
   - `DeploymentManager.ns`: the `#Psoup` base and its UI, Zircon (psoup
     only), the psoup runtime templates (with the last pragma),
     `PSoupPackager`, the VictoryFuel `Snapshotter`/`Serializer`,
     `Preloader`, `deployApp:` (NSO), `deploysToPsoup`.
   - `Browsing.ns` / `NewspeakBrowsing.ns`: the "as NSO" and "as VictoryFuel"
     deploy items, `bytesForVictoryFuel*`, loading an app from `.nso`, the
     `Deserializer` slot.
   - **A consequence of step 1:** the modules it moved into newspeak
     (Kernel, Host, JSON, the compiler front end, the benchmarks...) are in
     the IDE's `PrimordialSoupRepository` namespace, not in `Newspeak`, the
     newspeak repository's. The commit view lists a HEAD class that the
     repository's namespace lacks as removed, so an IDE commit of newspeak
     would show them as removed. Fixed by listing them in
     `newspeakBootstrapClassNames`; bootstrap seeding skips namespaces that
     already exist, so a saved image keeps the old lists until rebuilt or
     reseeded.

   **Decided (Gilad, 2026-12-12):** remove psoup from the IDE, but see
   whether NSO (deploying and loading an app as a serialized Newspeak
   object) can be kept: it uses VictoryFuel's Serializer/Deserializer, which
   on Eurasia's platforms are `Unavailable`. The site files are listed for
   review in `PSOUP_SITE_FILES_2026-12-12.md`.

   **Decided (Gilad, 2026-12-12), sites:** gbracha.github.io's `WYWIWYG/`,
   `TheBraveNewWorldOfFullServiceComputing/` and `exemplarDemo/` were
   converted on the blog itself and go whole (group B2 of the list; nothing
   on the three sites links into them). The other historic pages (group A)
   are kept for now and reviewed later.

   **Decided (Gilad, 2026-12-12), the rest of the site half:** group B goes
   (the fallback's runtime files). newspeaklanguage.org's three old
   Ampleforth-HTML pages that load the root primordialsoup.js
   (The_Newspeak_Programming_Language.html, Newspeak_Talks.html,
   Newspeak_Papers.html; no page links to them) are deleted with it. The
   three untracked psoup deploy scripts are copied to
   newspeak/psoup-retired-tool-scripts/ (untracked) and deleted from tool/;
   the tracked ones go. newspeak_util.sh's psoup deploy functions and the
   tracked scripts that only deploy psoup builds go too.

   **Status, site half (2026-12-12): done; committed** ecb4b8b8 (newspeak;
   mirrored to webide-ai-access 6bbb79bc) and in the three site checkouts,
   which Gilad pushed.
   - newspeak: `deploy-boot.js` boots Eurasia only (`?psoup` and
     `data-ampleforth-runtime` ignored); `deploy-site.sh` has no
     `PSOUP_RUNTIME`; deleted: `tool/deploy-ampleforth-site.sh`,
     `deploy-webide-vfuel-as-pwa.sh`, `deploy-all-vfuels-as-website.sh`,
     `updateApp.sh` (Electron on psoup) and `newspeak_util.sh`'s psoup deploy
     functions; the three untracked psoup deploy scripts are in
     `psoup-retired-tool-scripts/` (untracked). `Documents>>pageURL` still
     carries `?psoup` along (inert); Documents.ns has another session's
     uncommitted edits, so it waits.
   - Sites, each redeployed with `deploy-site.sh` (runtime from today's
     master): group B removed on all three; newspeaklanguage.org's three old
     pages deleted, `webIDE/index.html` a plain redirect to
     `webIDE/eurasia.html?jit`, `webIDE/sw.js` without psoup's files
     (pwaVersion 934); gbracha.github.io's B2 folders removed (their untracked
     `oprimordialsoup.*` copied to the scratchpad); AmpleforthSite's
     `deploy.Home/deploy-boot.js` is the new one. Group A untouched.
   *Checked* (each site served locally on its own port, headless Chrome):
   before, `index.html?psoup` booted psoup on all three and
   `webIDE/index.html?psoup` booted psoup's IDE (the negative control);
   after, all of them, with and without `?psoup`, boot Eurasia (eurasia.mjs,
   eurasia_web.wasm, base.eus fetched; no primordialsoup file), the webIDE
   redirects to `eurasia.html?jit` and boots, gbracha.github.io's
   `WYWIWYG.html` runs on Eurasia, and a kept historic page
   (`samples/primordialsoup.html?snapshot=CounterApp.vfuel`) still runs on
   psoup. `webIDE/sw.js`'s pre-cache list names only files that exist.
   Found: AmpleforthSite's `deploy.Home/` (an unpacked bundle) has no
   runtime beside its pages, so they cannot start; it was as broken before
   (its old deploy-boot.js fetched a missing primordialsoup.html).

   **Status, IDE part (2026-12-12): done; committed** 42e75dc1. NSO cannot simply
   stay: psoup's serializer (PrimordialFuel) is built on psoup primitives
   and its object layout, and Eurasia has no serializer of live objects
   (its `victoryFuel` is a stand-in answering nil). Eurasia's mirror natives
   (`slotOf:at:`, `classOf:`, `allocate:`, `reclassify:as:`, the closure
   accessors) cover what a port would need: a follow-up. NSO is kept, gated
   on the platform having a serializer instead of on psoup:
   `DeploymentManager>>deploysAsNSO`, `nsoSerializer`, `nsoDeserializer`
   (Browsing's NSO deploy item and Load App use them), so it returns when
   Eurasia gets one. Everything else went:
   - `HopscotchWebIDE.ns`: psoup's runtime and kernel slots, `WebCompiler`,
     `psoup*DeploymentRuntime`, the `PrimordialSoupRepository` bootstrap
     namespace; step 1's modules (Kernel, Host, JSON,
     NewspeakPredictiveParsing, IntermediatesForPrimordialSoup) joined
     `newspeakBootstrapClassNames`. Root's `PrimordialSoup` namespace stays
     with Collections only, which Eurasia borrows and Deploy for Web
     packages from it (renamed in step 9).
   - `DeploymentManager.ns`: the `#Psoup` base and its buttons, Zircon, the
     psoup runtime templates (the last pragma), `PSoupPackager`,
     `RecordingManifest`/`PlatformRecordingManifest`, `Snapshotter`,
     `Preloader`, the PSoup configurations, `deploysToPsoup`; a new
     configuration's base is `#Eurasia`.
   - `Browsing.ns`: the VictoryFuel deploy items and `bytesForVictoryFuel*`.
   - `platform/PrimordialSoup/{WebRuntime,CroquetRuntime}.ns` deleted.
   - `AmpleforthViewer.ns`'s missing-document message names
     `eurasia-viewer.html?docName=`; `JSTestingConfiguration` runs JSTesting
     where `operatingSystem` is `'web'`, not `'emscripten'`.
   - `NewspeakBrowsing.ns` is the Squeak IDE's (Smalltalk globals,
     `newspeak/VictoryFuel.ns`), not psoup's: left alone.
   *Checked:* gates on all six files; typechecker 339/342 as before; the
   IDE and the Croquet IDE build with nothing absent or unresolved; the
   built IDE boots headless with no errors; Root has no
   `PrimordialSoupRepository` (the pre-change image, the control, has it),
   `PrimordialSoup` holds Collections only, `Newspeak` holds the step-1
   modules; the deploy menu offers no psoup or NSO item; Deploy to Eurasia
   from the new IDE builds VCSLib (VCSLib_eurasia_app.zip, 3.4 MB; only the
   headless save fails, for want of a user gesture). JSTesting now runs in
   the IDE on Eurasia: 6 of 6 pass. `testRawPushRejectsNonBilingualReceiver`,
   which asserted psoup's bridge (an error from `rawPush:` for a plain
   Newspeak object) where Eurasia passes any object to JS by reference by
   design, was deleted (Gilad, 2026-12-12); the pre-change image runs none. An image saved
   before this keeps its `PrimordialSoupRepository` namespace (seeding is
   idempotent).


8. **Cut the cord.** Delete `tool/build.sh`'s psoup half (or the script),
   `PRIMORDIALSOUP`/`EMSDK` from `newspeak_env.sh`, the `PRIMORDIALSOUP`
   variable from every eurasia/eastasia script, the fork scripts, the
   packagers' psoup-pragma detection, and the `out/primordialsoup.*` staging. *Check:* move the primordialsoup checkout
   aside (rename it), then run every build, gate, suite and the deploy dry-run;
   all pass. Only then archive the checkout (Gilad's call).

   **Step 8 status (2026-12-12): done; committed** newspeak 42e75dc1,
   eurasia 3ddf5a6, eastasia de9c345.
   - newspeak: `tool/build.sh` deleted (all of it was psoup: the VM, the
     vfuels, `out/`'s psoup staging); `newspeak_env.sh` exports only
     `NEWSPEAK`; the Croquet reflector scripts no longer fall back to emsdk's
     node. `EurasiaBuild` takes `<newspeak> <eurasia> <BuildInfo.ns> <out>
     [<name> ...]` (no primordialsoup argument; `Files` has no
     `psoupModule:`/`primordialsoupFile:`), and so does the IDE's
     `DeploymentManager>>EurasiaSources`. The psoup-pragma detection is gone
     from `EurasiaDeployment` (`carriesPrimitivePragma:`, `carriesPrimitives:`,
     the `absent` list; `absentModules` now names only missing modules of
     other platforms) and from `platform/Eurasia/EurasiaPackager.ns`
     (`withoutPrimitives:`, `moduleNameOf:`): the V5 compiler rejects
     pragmas itself. `BuildInfo.ns`'s comment names eurasia's build.sh.
   - eurasia: `scripts/build.sh`, `site-runtime.sh`, `ide.sh` read no
     `PRIMORDIALSOUP`. `ide.sh` copies `croquet.min.js` from the Croquet
     fork's build (`$CROQUET`, default `../croquet`) instead of
     `newspeak/out/`, and stages web/libs and newspeak's icons into `out/`
     itself (tool/build.sh used to). Deleted: `scripts/fork-kernel.sh`,
     `kernel/fork-{kernel,actors,mirrors}.py`, `scripts/generate-ide-entry.py`
     (unused since the build moved to EurasiaBuild). LICENSE, README,
     BUILDING.md and natives.tsv's comments say what the forks were;
     BUILDING.md needs two checkouts and describes stage 0.
   - eastasia (main): `scripts/native-ide.sh` passes EurasiaBuild's new
     arguments. **The eastasia-compiler worktree's copy still passes the old
     ones and breaks once this lands, until it merges main.**
   *Checked*, with the primordialsoup checkout unreadable (a macOS sandbox
   profile denying reads under it, rather than renaming a checkout other
   sessions and the :8080 server may use; negative control: the old
   build.sh's line and a plain `cat` fail under it): gates on the five .ns
   files; typechecker 339/342 as before; every application of the build
   list built from a copy of the tree before and after, with one fixed
   BuildInfo: 9 images byte-identical, and the 5 that package the edited
   modules (ide, viewer, croquet-ide, croquet-viewer, native-ide) differ
   only by the removed methods and a slot index (`eurasia --methods`);
   `ide.sh` (its out/ staging into a scratch tree), `deploy-site.sh` into a
   scratch site with a webIDE/ (site-runtime.sh --with-ide), kernel tests
   (every difference from psoup expected), the natives-table test, and
   eastasia's `native-ide.sh build`: all pass.
   *Not done here (since done, ecb4b8b8):* step 7's site half (`PSOUP_RUNTIME` and the stale psoup
   comments in `deploy-site.sh`, which still warns; the superseded psoup
   deploy scripts and `newspeak_util.sh`'s deploy functions; `?psoup` in
   `deploy-boot.js`). As decided, `croquet-probes/`,
   `build-croquet-test-vfuel.sh` and `build-bugged-test-vfuel.sh` no longer
   work. `EurasiaIDE.ns` (generate-ide-entry.py's output) is now unused (deleted
   2026-12-13).
   Renaming and archiving the checkout: Gilad's call.

9. **Optional renames**, after everything works: `IntermediatesForPrimordialSoup`,
   `PrimordialSoupCollections`, `platform/PrimordialSoup/Collections.ns`,
   psoup wording in comments. Separate commits; images change only by names.
   **Also (Gilad, 2026-12-12):** every psoup-derived file in newspeak states
   psoup's license and copyright in its class comment ("Copyright 2008, the
   Newspeak project authors", Apache License 2.0). The files are the ones
   LICENSE's "Material from Primordial Soup" section lists (d9143b62). For
   the Croquet glue (`tool/croquet-glue-js/croquet-post.js`), a JS file, the
   notice is a header comment. The notice goes inside the class header's
   `(`, not before the class (CLAUDE.md), and the files pass the gates.
   **Decided (Gilad, 2026-12-12):** `IntermediatesForPrimordialSoup` becomes
   `Intermediates` (Eurasia and JS both use it; `IntermediatesForSqueak`
   keeps its name). `platform/PrimordialSoup/Collections.ns` becomes a
   top-level `Collections.ns`, a plain newspeak module like `Kernel.ns`, and
   `platform/PrimordialSoup/` goes. Comments: reword only what is now false
   (says something runs on or is built by psoup, names a deleted script);
   historical mentions stay. Notices committed: 57ec1656.

   **Step 9 status (2026-12-12): done; committed** newspeak 57ec1656 (notices),
   988fe99c; eurasia a8a3313; eastasia 3f6016a.
   - `IntermediatesForPrimordialSoup.ns` is `Intermediates.ns` (class
     `Intermediates`); `platform/PrimordialSoup/Collections.ns` is the
     top-level `Collections.ns` (category 'Root'); `platform/PrimordialSoup/`
     is gone. The packager names a module's slot after its path, so every
     entry's `PrimordialSoupCollections` slot is `Collections` (about 80
     probe and app entries, eurasia's `tool-image.py`).
   - `EurasiaDeployment`: Collections is a newspeak module of the platform
     definitions; the manifest answers `manifest Collections` through
     `borrowed` as before, and no longer has a `PrimordialSoup` platform.
   - The IDE: `HopscotchWebIDE` loses `PrimordialSoupCollections`, Root's
     `PrimordialSoup` namespace and its bootstrap platform; Root holds
     `Collections` and `Intermediates` (as before, under the new name), in
     the `Newspeak` namespace. `Repositories`' platform names are Eurasia
     and JS.
   - Scripts: eurasia's genesis, kernel, reflection, replay, web and
     benchmark scripts and `tool-image.py`, and eastasia main's 13 scripts,
     name `Collections.ns` and `Intermediates.ns`. **eastasia-compiler's
     copies do not, until it merges main.**
   - Comments now false, fixed: AmpleforthViewer's URI, AsyncBridgeProbeApp's
     and EmmanuelCorpusApp's psoup build recipes, Browsing's and
     VCSIsomorphicGitBackendProvider's "loaded via primordialsoup.html",
     EurasiaPackager's "runs on psoup", EurasiaDeployment's citations of the
     deleted generate-ide-entry.py. eurasia's docs/EXPECTED_DIFFERENCES.md
     no longer expects the JS test step 7 deleted (web-tests failed on it).
   - Left: the Croquet test-vfuel scripts (psoup, as decided); eastasia's LICENSE, which
     copies eurasia's old text naming the fork scripts (eastasia's call).
   *Checked:* gates on all 97 .ns files touched (the printer only reflowed
   lines the shorter names let fit); all 14 build-list applications built
   from the tree before and after: the method lists agree once the old
   names are mapped to the new, but for the edited methods (EurasiaDeployment,
   Repositories, HopscotchWebIDE, whose slot indices shift by the removed
   slot) and the entries' manifests, which no longer answer a PrimordialSoup
   platform; the module lists agree. The new IDE boots headless with no
   exceptions: Root lists Collections, Eurasia, Intermediates, JS, Newspeak,
   and Newspeak holds Collections and Intermediates (negative control: the
   IDE built from the old tree lists PrimordialSoup and
   IntermediatesForPrimordialSoup). Typechecker 339/342; V5 compilation 5/5,
   JS dual emission 21/21, V5 simulation 6/6 (given their modules); eurasia's
   genesis, kernel (every difference from psoup expected), reflection,
   replay and web tests and a benchmark; eastasia's native-ide.sh build.

## 4. Documentation

- CLAUDE.md at both worktree roots (`dev/web/newspeak`, `dev/web/webide-ai-access`):
  the gate commands keep their names; the "Requires … vfuel in
  `$PRIMORDIALSOUP/out/snapshots/`" line becomes the Eurasia requirements (built
  `eurasia` wasm + Node; images built on demand). Step 4.
- Memory notes to update: `reference_test_runner`, `feedback_ns_edit_gates`,
  `reference_build_system`, `reference_deploy_scripts`,
  `reference_eurasia_command_line_tools`, `reference_comb_parse_harness`,
  `reference_headless_browser_probe_harness`, `reference_psoup_*`,
  `feedback_js_platform_must_match_psoup`,
  `reference_primordialsoup_bootstrap_compiler`; mark psoup-only ones
  historical.
- `eurasia/BUILDING.md` and the design doc's §3.3 ("While psoup exists it
  remains the fallback for making a stage 0 from nothing") — after step 8 the
  only way to a stage 0 is the previous stage 0.

## 5. Decisions (Gilad, 2026-12-11)

1. **Stage 0 in git:** yes, `eurasia/stage0/` as the design decided.
2. **No bootstrap from nothing:** accepted. Once psoup is gone a lost stage 0
   cannot be rebuilt from source; stage 0's history in git is the backup.
3. **Low-use apps:** port them to Eurasia (`NewspeakLazySlotMigrationApp`,
   `ClassSourceProbeApp`, `tool/BodyPrintProbe`, `CombParseCheck`).
4. **Pragmas in test strings:** kill them too. The tests in
   `Newspeak2JSDualEmissionTesting`, `Newspeak2V5BytecodeCompilationTesting`
   and `NewspeakPrettyPrinterTesting` that use `:literalmessage: primitive:`
   samples go or change (step 5), and so does the compilers' rejection code
   if nothing else needs it.
5. **psoup's uncommitted `Host.ns` change:** to be reviewed together before
   step 1 copies `Host.ns`; the untracked `JavascriptGeneration.ns` and
   `MetadataTesting.ns` likewise.
6. **`#Javascript` deployment** stays.
7. **Sites:** remove the `?psoup` fallback (`deploy-boot.js`,
   `webIDE/index.html`) and the psoup runtime it needs, **but keep the parts
   that really use psoup because they are historic and will not be updated**
   (e.g. Live22, IlliterateProgramming; there may be others). Step 7 first
   inventories which pages load psoup directly, keeps them and the psoup files
   they load, and removes only the fallback.
   Candidates found 2026-12-11 (pages that load psoup themselves; confirm
   with Gilad in step 7). gbracha.github.io: `Ampleforth-Live22/out/` (blog
   posts link `Live22Submission.vfuel` there), `illiterateProgramming/`,
   `OderskyFestschrift23/`, `WYWIWYG/`, `exemplarDemo/`,
   `TheBraveNewWorldOfFullServiceComputing/`, `essays/` (some load a
   `primordialsoup.js` beside them that is not there: possibly already
   broken). newspeaklanguage.org: `samples/` (Demos.html links
   `samples/primordialsoup.html?snapshot=CounterApp|Particles|BenchmarkRunner.vfuel`),
   `samples/Literate/`, `ns101/`, `The_Newspeak_Programming_Language.html`,
   `LegacyDownloads.html`/`downloads.html` (localhost links). Each site's root
   `primordialsoup.*`, `croquetpsoup.*` and `*.vfuel` belong to the fallback,
   unless a historic page above turns out to load them.

## 6. What is left (2026-12-13)

1. **NSO on Eurasia:** `NSO_ON_EURASIA_DESIGN_2026-12-12.md` (a Newspeak
   port of PrimordialFuel, format NSO1) waits on Gilad's answers to its §10.
   Until then the IDE's NSO deploy items are hidden on Eurasia.
2. **eastasia-compiler's scripts** still name `IntermediatesForPrimordialSoup`
   and `platform/PrimordialSoup/Collections.ns`; they are fixed when that
   worktree merges eastasia main.
3. **Gilad's call:** eastasia's LICENSE (eurasia's old text naming the fork
   scripts); renaming or archiving the primordialsoup checkout.
4. **Broken, as decided:** `croquet-probes/`, `build-croquet-test-vfuel.sh`,
   `build-bugged-test-vfuel.sh`.
5. **Review later:** the historic psoup pages kept on the sites (group A of
   `PSOUP_SITE_FILES_2026-12-12.md`, e.g. Live22, illiterateProgramming).
