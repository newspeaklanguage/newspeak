# psoup on the three sites: files for review

2026-12-12. Step 7 of PSOUP_RETIREMENT_PLAN_2026-12-11.md. DONE the same day (uncommitted in the site checkouts): B, B2 and C as listed, newspeaklanguage.org's three old root pages deleted (Gilad), A untouched; see the plan's step 7 status.
Every tracked file in the three site checkouts that is a psoup runtime file (`primordialsoup.*`, `croquetpsoup.*`,
`croquetide.*`, `*.vfuel`) or whose text refers to one. Paths are absolute. Groups:

- **A. Keep as is**: historic pages that load psoup themselves, and the psoup files beside them.
- **B. Remove**: psoup runtime files at a site's root or in `webIDE/`, which only the `?psoup` fallback loads, unless you
  mark one as needed (see D).
- **B2. Remove whole folders** (gbracha.github.io only): historic folders whose pages were converted on the blog itself.
- **C. Edit**: boot code carrying the `?psoup` fallback.
- **D. Review**: pages that link to psoup pages, or load the root `primordialsoup.js` themselves (they break if B is removed).
- **E. No change**: Eurasia pages that mention psoup only in comments.

## newspeaklanguage.github.io

### A. Keep as is (historic)

- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/ns101/ns101.html` — refers to: BraveNewWorldExplorerApp.vfuel
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/ns101/ns101/out/webIDE101.html` — refers to: BraveNewWorldExplorerApp.vfuel
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/AmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/BenchmarkRunner.js` — refers to: primordialsoup/meta/custom-post.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/BenchmarkRunner.sources.js` — refers to: github.com/rmacnak/primordialsoup, github.com/rmacnak/primordialsoup;, primordialsoup, primordialsoup/meta/custom-post.js …
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/BenchmarkRunner.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CounterApp.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetAmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetCounterApp.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetHopscotchDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetHopscotchFontDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetHopscotchGestureDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetHopscotchWebIDE.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/CroquetTodoMVCApp.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/HopscotchDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/HopscotchFontDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/HopscotchGestureDemo.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/HopscotchWebIDE.js` — refers to: .vfuel, primordialsoup.js\, primordialsoup/meta/croquet-post.js,, primordialsoup/meta/custom-post.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/HopscotchWebIDE.sources.js` — refers to: .vfuel, Ampleforth.vfuel, AmpleforthViewer.vfuel, Example:\n\nWebCompiler.vfuel …
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/Literate/literatePSoup.html` — refers to: primordialsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/Particles.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/Smalltalks22.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/Telescreen.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/TodoMVCApp.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/croquetpsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/croquetpsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/croquetpsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/plasmapsoup.html` — refers to: croquetpsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/plasmapsoup.js` — refers to: croquetpsoup.wasm
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/primordialsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/primordialsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/primordialsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/ukstug.html` — refers to: CroquetAmpleforthViewer.vfuel
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/samples/ukstug.js` — refers to: croquetpsoup.wasm

### B. Remove (the fallback's runtime files)

- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/AmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/CounterApp.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/CroquetAmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/croquetpsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/croquetpsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/croquetpsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/primordialsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/primordialsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/primordialsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/AmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/CroquetAmpleforthViewer.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/croquetpsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/croquetpsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/primordialsoup.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/primordialsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/primordialsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/HopscotchWebIDE.vfuel`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/croquetide.html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/croquetide.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/croquetpsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/croquetpsoup.wasm`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/primordialsoup .html`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/primordialsoup-setup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/primordialsoup.js`
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/public/assets/lib/primordialsoup.wasm`

### C. Edit (remove the ?psoup fallback)

- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/deploy-boot.js` — refers to: AmpleforthViewer.vfuel, primordialsoup.html, primordialsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/index.html` — refers to: /webIDE/public/assets/lib/primordialsoup-setup.js, /webIDE/public/assets/lib/primordialsoup.js, primordialsoup.js, primordialsoup.js.
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/sw.js` — refers to: /webIDE/public/assets/lib/primordialsoup-setup.js, /webIDE/public/assets/lib/primordialsoup.js, /webIDE/public/assets/lib/primordialsoup.wasm, HopscotchWebIDE.vfuel

### D. Review

- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/Demos.html` — refers to: https://github.com/rmacnak/primordialsoup, samples/primordialsoup.html?snapshot=BenchmarkRunner.vfuel, samples/primordialsoup.html?snapshot=CounterApp.vfuel, samples/primordialsoup.html?snapshot=Particles.vfuel …
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/LegacyDownloads.html` — refers to: http://localhost:8080/primordialsoup.html?snapshot=HopscotchWebIDE.vfuel
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/NewspeakPapers.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/Newspeak_Demos.html` — refers to: https://github.com/rmacnak/primordialsoup, https://newspeaklanguage.org/samples/primordialsoup.html?snapshot=BenchmarkRunner.vfuel, https://newspeaklanguage.org/samples/primordialsoup.html?snapshot=CounterApp.vfuel, https://newspeaklanguage.org/samples/primordialsoup.html?snapshot=Particles.vfuel …
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/Newspeak_Papers.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel, primordialsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/Newspeak_Talks.html` — refers to: primordialsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/The_Newspeak_Programming_Language.html` — refers to: primordialsoup.js
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/downloads.html` — refers to: http://localhost:8080/primordialsoup.html?snapshot=HopscotchWebIDE.vfuel

### E. No change (comments only)

- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/eurasia-ide.html` — refers to: newspeak/out/primordialsoup.html, primordialsoup/meta/custom-post.js,
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/eurasia-viewer.html` — refers to: primordialsoup.html?snapshot=AmpleforthViewer.vfuel&docName=...
- `/Users/gbracha/newspeak/dev/newspeaklanguage.github.io/webIDE/eurasia.html` — refers to: newspeak/out/primordialsoup.html, primordialsoup/meta/custom-post.js,

## gbracha.github.io

### A. Keep as is (historic)

- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation.vfuel`
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_1.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_10.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_14.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_15.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_2.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Presentation/Live22Presentation_slide_6.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/Live22Submission.vfuel`
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/primordialsoup.html`
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/primordialsoup.js`
- `/Users/gbracha/gbracha.github.io/Ampleforth-Live22/out/primordialsoup.wasm`
- `/Users/gbracha/gbracha.github.io/OderskyFestschrift23/Telescreen.vfuel`
- `/Users/gbracha/gbracha.github.io/OderskyFestschrift23/primordialsoup.html`
- `/Users/gbracha/gbracha.github.io/OderskyFestschrift23/primordialsoup.js`
- `/Users/gbracha/gbracha.github.io/OderskyFestschrift23/primordialsoup.wasm`
- `/Users/gbracha/gbracha.github.io/essays/On_Antisemitism.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/essays/On_Palestinian_Identity.html` — refers to: primordialsoup.js
- `/Users/gbracha/gbracha.github.io/illiterateProgramming/out/illiterateProgrammingPSoup.html` — refers to: primordialsoup.js

### B. Remove (the fallback's runtime files)

- `/Users/gbracha/gbracha.github.io/AmpleforthViewer.vfuel`
- `/Users/gbracha/gbracha.github.io/CroquetAmpleforthViewer.vfuel`
- `/Users/gbracha/gbracha.github.io/HopscotchWebIDE.vfuel`
- `/Users/gbracha/gbracha.github.io/croquetpsoup.html`
- `/Users/gbracha/gbracha.github.io/croquetpsoup.js`
- `/Users/gbracha/gbracha.github.io/croquetpsoup.wasm`
- `/Users/gbracha/gbracha.github.io/primordialsoup.html`
- `/Users/gbracha/gbracha.github.io/primordialsoup.js`
- `/Users/gbracha/gbracha.github.io/primordialsoup.wasm`

### B2. Remove whole folders (converted on the blog itself; Gilad, 2026-12-12)

Gilad: these have been converted on the blog itself (`WYWIWYG.html` and
`TheBraveNewWorldOfFullServiceComputing.html` at its root). Nothing on any of
the three sites links into these folders (checked 2026-12-12). Each goes entirely, with every
tracked file under it (1238 files in all, mostly two copies of CodeMirror):

- `/Users/gbracha/gbracha.github.io/WYWIWYG/`
- `/Users/gbracha/gbracha.github.io/TheBraveNewWorldOfFullServiceComputing/`
- `/Users/gbracha/gbracha.github.io/exemplarDemo/`

### C. Edit (remove the ?psoup fallback)

- `/Users/gbracha/gbracha.github.io/deploy-boot.js` — refers to: AmpleforthViewer.vfuel, primordialsoup.html, primordialsoup.js

### D. Review

- `/Users/gbracha/gbracha.github.io/DontSerfTheInternet.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel
- `/Users/gbracha/gbracha.github.io/MarkMyWords.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel
- `/Users/gbracha/gbracha.github.io/ReplacingREPLs.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel
- `/Users/gbracha/gbracha.github.io/Substrates_Blog.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel
- `/Users/gbracha/gbracha.github.io/dontSerfTheInternet.html` — refers to: https://blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html?snapshot=Live22Submission.vfuel

### E. No change (comments only)

- `/Users/gbracha/gbracha.github.io/eurasia-viewer.html` — refers to: primordialsoup.html?snapshot=AmpleforthViewer.vfuel&docName=...

## AmpleforthSite

### B. Remove (the fallback's runtime files)

- `/Users/gbracha/professional/web-site/AmpleforthSite/AmpleforthViewer.vfuel`
- `/Users/gbracha/professional/web-site/AmpleforthSite/CroquetAmpleforthViewer.vfuel`
- `/Users/gbracha/professional/web-site/AmpleforthSite/croquetpsoup.html`
- `/Users/gbracha/professional/web-site/AmpleforthSite/croquetpsoup.js`
- `/Users/gbracha/professional/web-site/AmpleforthSite/croquetpsoup.wasm`
- `/Users/gbracha/professional/web-site/AmpleforthSite/primordialsoup.html`
- `/Users/gbracha/professional/web-site/AmpleforthSite/primordialsoup.js`
- `/Users/gbracha/professional/web-site/AmpleforthSite/primordialsoup.wasm`

### C. Edit (remove the ?psoup fallback)

- `/Users/gbracha/professional/web-site/AmpleforthSite/deploy-boot.js` — refers to: AmpleforthViewer.vfuel, primordialsoup.html, primordialsoup.js
- `/Users/gbracha/professional/web-site/AmpleforthSite/deploy.Home/deploy-boot.js` — refers to: AmpleforthViewer.vfuel, primordialsoup.html, primordialsoup.js

### E. No change (comments only)

- `/Users/gbracha/professional/web-site/AmpleforthSite/eurasia-viewer.html` — refers to: primordialsoup.html?snapshot=AmpleforthViewer.vfuel&docName=...

## newspeak/tool: psoup deploy scripts superseded by `deploy-site.sh`

Untracked (deleting them cannot be undone from git; they would be copied to the scratchpad first):

- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-newspeak-org-webIDE.sh`
- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-gbracha-github-io.sh`
- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-ampleforth-runtime.sh`

Tracked:

- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-ampleforth-site.sh`
- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-webide-vfuel-as-pwa.sh`
- `/Users/gbracha/newspeak/dev/web/newspeak/tool/deploy-all-vfuels-as-website.sh`

## Notes

- gbracha.github.io: `illiterateProgramming/out/illiterateProgrammingPSoup.html`
  and both `essays/` pages load a `primordialsoup.js` relative to themselves that is not in their folder: they may already be
  broken. They stay as they are for now; the other A pages are to be reviewed later (Gilad, 2026-12-12).
- newspeaklanguage.org: `The_Newspeak_Programming_Language.html`, `Newspeak_Talks.html`, `Newspeak_Papers.html` are old
  Ampleforth-HTML documents that load the ROOT `primordialsoup.js`; removing B's root files breaks them if anything still
  links to them. `Demos.html`/`Newspeak_Demos.html` link `samples/primordialsoup.html?snapshot=…` (kept in A);
  `LegacyDownloads.html`/`downloads.html` link `http://localhost:8080/primordialsoup.html` (instructions for a local build).
- The blog posts in D link the Live22 paper at `blog.bracha.org/Ampleforth-Live22/out/primordialsoup.html` (kept in A).
- `webIDE/public/assets/lib/primordialsoup .html` has a space in its name.
