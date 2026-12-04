# Session summary, 2026-11-24 to 2026-11-30: Eurasia on the web sites; time travel

## 1. Eurasia deployed beside psoup (done, live)

Plan: `EURASIA_WEB_PUBLISHING_DESIGN_2026-11-23.md`. Section 5.1's interim
period is in force:
- psoup is still the default;
- `?eurasia` opts a page into Eurasia (`?psoup` forces psoup);
- the deciding line is `DEFAULT_RUNTIME` in `deploy-boot.js`.

**Steps 1–4 of the plan are done.** Committed:

| Repository | Commit | What |
|---|---|---|
| newspeak | `518cdd17` | Steps 1–4: `deploy-boot.js`; the viewer reads `data-ampleforth-doc`; live URLs (`Presenter>>pageURL`, `SinglePageNavigationHistory` page locations); `tool/deploy-site.sh` |
| newspeak | `bdedbef0` | Deployed pages keep saved images; the viewer restores its display after a restore |
| newspeak | `3ca9c5c4` | Restore fixes: dead CodeMirror editors, empty amplets, "Loading …" stuck |
| newspeak | `d38e8b2a` | `deploy-site.sh` handles `webIDE/`: `webIDE/eurasia.html`, and bumps `pwaVersion` |
| newspeak | `7bef8dfd` | `EurasiaCallbackSafepointProbe.ns` |
| eurasia | `7f86d34` | `web/libs`, `scripts/site-runtime.sh`, `BUILDING.md` |
| eurasia | `ce60f5a` | A deploy never copies or removes a README |
| eurasia | `905c3d9` | Save Image inside a callback (pending checkpoint no longer keeps a safepoint due); panic hook; `web/images.mjs` |
| eurasia | `762c883` | `site-runtime.sh --with-ide` |
| eurasia | `f2dd5c4` | Compiled SmallInteger fast path sets the frame's ip; `web-tests.sh` runs the safepoint probe |

**The three sites are published and pushed.** The user pushes them; their
HTTPS remotes need the user's credentials.

| Site | Head |
|---|---|
| bracha.org (`gbracha/site`, main) | `3d468de` |
| blog (`gbracha.github.io`, master) | `1614b5e` |
| newspeaklanguage.org (master) | `49cd3ce`: webIDE opt-in, `pwaVersion` 917, `dropDownImage.png` case fixed |

Republish a site with `tool/deploy-site.sh TARGET [BUNDLE]`. Review the
result, then commit in the site's checkout.

**Still open:**
- Room101's "Open in new tab" links point at `primordialsoup.html`.
- The psoup viewer runtime on the sites needs rebuilding and publishing
  (`PSOUP_RUNTIME=out/`).
- The swap itself: `DEFAULT_RUNTIME = 'eurasia'` and the webIDE default.
  Not started; the user decides when.

## 2. Speed in the browser

Eurasia compiled in Chrome is about **2.1×** psoup's wasm build: the
geometric mean of the seven benchmarks the RESULTS summary uses. Over all
eleven it is 2.65×.
- The figures come from `EURASIA_COMPILER_DESIGN_2026-11-19.md` section 18.
- They were added to `dev/ns-next-bench/RESULTS_2026-11-24.md` as a new
  section. That edit is **not committed**: the parent directory's git
  repository has unrelated staged files.

## 3. Time-travelling debugger (design draft, nothing built)

`EURASIA_TIME_TRAVEL_DESIGN_2026-11-30.md`, **untracked**.

**What it decides:**
- A VM cannot rewind itself. A controller outside it restores a checkpoint
  into another VM and replays from there: replay control is a tool outside
  the VM, not a kernel operation.
- Three tiers:
  1. scrub a recording and go live at an event;
  2. breakpoints in the past, and reverse-continue;
  3. a separate IDE with async remote mirrors.

**The design assumes eurasia's `contract-v9` branch.** That is worktree
`dev/web/eurasia-contract`, one commit `d32f3cc`, not merged. Under it:
- objects carry no sequence numbers, so the debugger must never ask a
  replaying target for an identity hash;
- objects are named by birth tick or by canonical node index;
- a moment = (log position, logical allocation count), defined by the
  contract on both VMs;
- weak clearing is logged, so objects the debugger holds can't cause
  divergence;
- log format 3 refuses older recordings.

**Next step (asked, not yet answered):** merge `contract-v9` into eurasia's
`main`.
- Expect a small conflict in `crates/eurasia-core/src/interpreter.rs` with
  `905c3d9` and `f2dd5c4`.
- Then rerun `scripts/replay-tests.sh`, `scripts/web-tests.sh` and
  `eastasia/scripts/agree.sh`.
- Tier 1 starts with a native `eurasia --replay LOG --to POSITION --live`.

## 4. Uncommitted from this session

- `newspeak/EURASIA_TIME_TRAVEL_DESIGN_2026-11-30.md` (new).
- This summary (new).
- `dev/ns-next-bench/RESULTS_2026-11-24.md` (the browser section).

The rest of newspeak's dirty tree belongs to other sessions; leave it out
of commits.
