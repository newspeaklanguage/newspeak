# Voice input on both hosts

Written 2026-12-20; built 2026-12-23. Section 0 says what was built; the rest is
the plan, kept for its reasons.

## 0. As built (2026-12-23)

- **`VoiceController`** is the interpreter, the same on every host: command and
  code mode, the phrase table, synonyms, status. It has no host code.
  `addCommand:action:` lets an application add commands, and
  `addCommand:namedAction:` commands that go on with a name. An action that answers
  a string has that shown as its outcome ("Click in an editor first").
- **The recognizer** is a class of each Hopscotch (`SpeechRecognizer`), not a host
  service (3.1): deployed web applications have Hopscotch but not `Host`, and
  would have lost their microphone button. The protocol is in
  `VoiceController`'s class comment. On the web it wraps `SpeechRecognition`.
  Natively it is `SFSpeechRecognizer`, always on the device, fed from an
  `AVCaptureSession` (no change to Eastasia); an utterance ends after 900 ms
  without a change. Without the speech permission, or on a Mac that cannot
  recognize on the device, it falls back to `NSSpeechRecognizer` (4a), which hears
  only the fixed phrases.
- **Commands** of any window are methods of the windows of both Hopscotches
  (`goBack`, `showPageHelp`, `expandPage`, `collapsePage`, ...) and act on the
  window that is current when they are spoken.
- **The IDE's commands** are `Browsing`'s `VoiceCommands`: workspaces, namespaces,
  repositories; go to *class*, go to method *name*, references (to *name*), next
  and previous method; select line, block, method; delete line; comment and format
  selection; run program, run tests, show tests. Names are matched by their sound:
  capitals, colons and blanks do not count.
- **Every code editor** (`CodeMirrorFragment`, and both `CodeEditorFragment`s)
  answers one selection protocol: `hasFocus`, `selectedRange`, `selectFrom:to:`,
  `isReadOnly`, with `replaceSelectionBeingAcceptedWith:` as before.
- **"Expand all"** opens the outermost closed toggles of any page; said again, it
  opens those within.
- **The button** toggles listening, is green while it listens, and shows beside it
  what was heard. Natively it appears only in an application bundle that has the
  speech usage text.
- **Left out:** "toggle console" of the old list; neither IDE has a console.
- **Tests:** `VoiceControllerTesting` (17), on Eurasia; natively the
  `--say=<phrase>` hook. No test listens.
- **Real speech:** the web and the native fixed phrases were tried by Gilad; the
  native free speech has not been.

## 1. What is wanted

The web IDE has a voice input system; the native IDE has none. The goal is the
same voice input on both hosts: the same commands, the same dictation into
code, the same microphone button. As with the other host services, the hosts
should differ only in what each must do differently, behind one protocol, so
that the IDE's code (and an image moved between Eurasia and Eastasia) does not
care which host it runs on.

Wispr Flow was considered as a recognizer. Its API is by invitation only, so it
is out (section 9).

## 2. What there is today

- **`VoiceController.ns`** (marked WIP, largely written by ChatGPT). It makes the
  browser's `webkitSpeechRecognition` itself (`speechRecognizer`, continuous,
  interim results, en-US) and reads that object's JavaScript events: results,
  alternatives, `isFinal`, errors, end. The final text is interpreted in one of
  two modes. In **command mode** a phrase ("back", "go home", "collapse all", "run
  tests", "switch to code mode", ...) becomes a call on its *editor*. In **code
  mode** the words are inserted at the caret (`insertTextAtCaret:`). It reports
  interim and final text and its status through blocks (`onInterimTranscript`,
  `onFinalTranscript`, `onStatusChanged`).
- **HopscotchForHTML5** makes one controller (lazy `voiceController`). Its
  editor is the `currentHopscotchWindow` *at the time it is made*, not the
  window current when a command is spoken. The toolbar's microphone button
  (`voiceControlButton`, `mikeImage`) starts it.
- **The editor protocol is mostly unimplemented**, on the web too. Of the 25
  messages `VoiceController` sends its editor (its `DummyEditor` lists them),
  a Hopscotch window answers three: `goHome`, `refresh` and `showHistory`.
  "Back" sends `back`, but the window's method is `goBack`. The rest
  (`collapseAll`, `goToMethodNamed:`, `insertTextAtCaret:`, `runTests`,
  `commentSelection`, ...) are not understood.
- **Native:** no controller and no button. `HopscotchForScenes` has the
  microphone image (`mikeImage`, glyph ♪) but nothing uses it.

So the web's voice input works only as far as recognition and a few commands.
Making the hosts agree is also the occasion to make it work.

## 3. Design

Three pieces. Only the first differs between hosts.

### 3.1 A speech recognizer, a host service

`platform host speechRecognizer` answers a recognizer, or nil where the host has
none. Every host answers the same protocol:

```
start                          begin listening (asking for permission first, if needed)
stop                           stop listening
isListening ^<Boolean>
onInterim: [:text | ...]       a partial result, as words come in
onFinal: [:text | ...]         a finished phrase
onError: [:message | ...]      a failure, said in words (no permission, no microphone, network)
onEnd: [ ... ]                 listening stopped, whether asked to or not
language: 'en-US'
```

Text is a Newspeak String. No host object crosses the protocol: the
JavaScript events and the macOS results stay inside the host.

- **Web (`Host.ns`):** wraps `webkitSpeechRecognition` (or `SpeechRecognition`
  where the browser has it) exactly as `VoiceController` does now. The browser
  asks for microphone permission. Chrome's recognizer sends the audio to
  Google; Safari's uses Apple's on-device recognition.
- **Native (`NativeHost.ns`):** macOS's Speech framework.
  `SFSpeechRecognizer` (locale from `language:`), an
  `SFSpeechAudioBufferRecognitionRequest` with partial results, and an
  `AVAudioEngine` whose input node feeds the request. Where the device
  supports it, set `requiresOnDeviceRecognition`, so no audio leaves the
  machine. The recognition task's result handler is called on a background
  queue; Eastasia already moves such void callbacks to the main thread
  (FFI design section 11.2, `move_to_main`), so `onInterim:`/`onFinal:` run as
  ordinary Newspeak. The audio is the exception (section 4).

A host without a recognizer answers nil, and the microphone button is not shown.
This is the same test the IDE uses for `supportsLiveSnapshots`.

### 3.2 VoiceController: the interpreter only

`VoiceController` keeps its two modes and its phrase table, and loses its
browser code:

- Its factory takes a recognizer: `VoiceController recognizer: r commands: c
  transcript: t`. It hooks `onInterim:` and `onFinal:` instead of reading
  JavaScript events.
- `handleResultEvent:`, `handleErrorEvent:` and `handleEndEvent:` (the JavaScript
  event decoding) go; their logic moves into the web recognizer.
- The phrase table is unchanged, but its targets are the commands of 3.3, and
  every one of them is implemented on both hosts.

It stays a module of its own: Hopscotch is given the class
(`voiceControlClass:`), as now. Natively it is added to the native platform's
modules (`EurasiaDeployment nativeHopscotchModules`, `NativeRuntime`), as the
web's already has it.

### 3.3 Voice commands: one protocol, in both Hopscotches

A `VoiceCommands` object answers each spoken command by acting on the window
that is current when the command is spoken (`currentHopscotchWindow`), not on
the one current when the controller was made. Both Hopscotches give one
(`hopscotch voiceCommands`), and implement every command on their own
windows' existing methods:

| Command | Acts as |
|---|---|
| back / forward | `goBack` / `goForward` |
| home | `goHome` |
| refresh | `refresh` |
| history | `showHistory` |
| help | the current presenter's help toggle |
| expand / collapse (all) | the current presenter's expand and collapse buttons |
| split / split stacked / close tile / close others | `split:`, `closeTile`, `closeOtherTiles` |
| insert text (code mode) | the focused editor's insertion, as a paste does |
| next / previous method, go to method *name* | later: these need the class presenter's cooperation |
| run tests, comment selection, format selection | later, with the same |

The first group exists on both hosts today under other names, so this is
mostly wiring. The commands marked "later" stay in the phrase table but are
answered "not yet" until they have an implementation on both hosts. None is
host-only.

### 3.4 The button

Both toolbars show the microphone button when `platform host speechRecognizer`
is not nil: the web as now, natively with the image both already have. A
click starts or stops listening. While listening, the button shows it (a
tint), and the interim text is shown in a small transient label under the
toolbar, on both hosts, instead of only in the transcript.

## 4. The native part that is Eastasia's

Two things cannot be done from Newspeak alone. Both are the Eastasia session's
to build.

1. **Feeding the microphone to the recognizer.** The input node's tap block is
   called on an audio thread, about every 20–100 ms, with an
   `AVAudioPCMBuffer` that AVAudioEngine may reuse after the block returns.
   Moving that call to the main thread (as Eastasia moves other void
   callbacks) would hand Newspeak a buffer that may already hold newer audio,
   and would put the VM in the audio path. The proposal is a small native piece
   in `eastasia-mac` that never enters the VM. It installs the tap and appends
   each buffer to the request on the audio thread. The host exposes it as one
   operation, e.g. `startAudioInto: request` / `stopAudio`. Newspeak makes the
   recognizer, request and task, and receives the text.
2. **An app bundle.** macOS lets a process use the microphone and speech
   recognition only if its Info.plist says why (`NSMicrophoneUsageDescription`,
   `NSSpeechRecognitionUsageDescription`). Tested 2026-12-20: an Info.plist
   embedded in a bare executable (a `__TEXT,__info_plist` section) is not
   enough. Dictation worked neither in a bare test app without one nor in the
   same app with one. It did work in the same program as a real `.app` bundle
   (Contents/MacOS, Contents/Info.plist, ad-hoc signed) opened with `open`.
   So the native IDE has to run as an app bundle launched by macOS: Eastasia's
   build makes `Newspeak.app` (or similar) around the `eastasia` binary, and
   `native-ide.sh` opens it. The bundle also gives the IDE a bundle identifier,
   a Dock name and icon, and a place for the permission strings.

If Eastasia's FFI could pass a buffer safely across threads, item 1 would not
be needed. As the FFI stands, it should not try.

### 4a. A simpler native route (2026-12-23, built)

Microphone permission first (2026-12-23): in the first real try, the recognizer was started while
macOS was still asking for the microphone. It connected once permission was given, but no command was
ever reported. `SpeechRecognizer` now asks through `AVCaptureDevice`, makes the recognizer only when
allowed, and reports a refusal through `failed:`. Turning the old version off and
on again after permission was given made real speech work, which confirms the cause.

AppKit's `NSSpeechRecognizer` listens for a given list of phrases and sends its
delegate the one it heard (`speechRecognizer:didRecognizeCommand:`), on the
main actor. It exists on macOS 26: the header is not marked deprecated, and one
can be made here. It has not been made to listen. It needs no audio thread, so
no Eastasia work (item 1 above); the app bundle (item 2) is done.

- Native command mode is `NSSpeechRecognizer`, given the phrase table's fixed
  phrases.
- Native code mode is macOS Dictation, which already works in the editors.
- What it cannot do: phrases with a free part ("go to method *name*",
  "references to *name*"), unless the names are put in its list. These wait for
  `SFSpeechRecognizer`, which reports here that it can work on the device.

The recognizer protocol of 3.1 gains `phrases:`, the phrases to expect, which a
recognizer of free speech (the web's) ignores. A phrase heard natively comes as
`onFinal:`; there are no interim results.

## 5. Native Dictation

macOS's own Dictation types into a view that takes text input as the system
expects. Checked 2026-12-20:

- The native editor's view implements `NSTextInputClient`. Text inserted as
  Dictation inserts it (an attributed string through
  `insertText:replacementRange:`) lands in a workspace editor as typed text does.
- The native app had no Edit menu, which is where macOS keeps Start Dictation.
  It now makes one (`HopscotchForScenes ensureEditMenuTries:`): Cut, Copy, Paste,
  Select All, without key equivalents, so the keys stay the view's own (Command-X
  begins the tiling keys), then Start Dictation… and Emoji & Symbols.
- Dictation still did not start in the native IDE: the microphone key
  sometimes beeped. Test apps (section 4, item 2) showed why: Dictation needs a
  real app bundle.
- The Eastasia session then made the IDE run as `Newspeak.app`
  (`scripts/bundle.sh`, `native-ide.sh` starting it with `open`; uncommitted in
  eastasia as of 2026-12-20). **Dictation works in it** (Gilad, 2026-12-20):
  code mode by voice is there natively, through macOS. Dictation apps such as
  Wispr Flow should work too (section 9).

## 6. Privacy

- The web's recognizer may send audio off the machine (Chrome sends it to
  Google). That is the browser's choice, not ours.
- Natively, prefer on-device recognition. If the device lacks it, say so the
  first time, rather than silently sending audio to Apple.
- No recording is kept on either host.

## 7. Testing

- **The interpreter, headless, on both VMs:** a stand-in recognizer that
  replays phrases (`onFinal:` with "go home", "switch to code mode", "x
  colon equals three", ...) against a `VoiceCommands` that records the calls.
  It needs no microphone, so it runs in the native suite and in a web probe.
  Negative control: an unknown phrase changes nothing, and is reported.
- **The commands, in the IDE:** a test hook (`--say=<phrase>`, as `--keys=`)
  sends a phrase through the real `VoiceCommands`, and the window's picture or
  `--expect` checks the result: back, home, split, close tile.
- **The recognizers:** by hand. A headless browser has no microphone, and a
  test cannot answer macOS's permission prompt. A probe can still check that
  `start` without permission reports an error through `onError:` instead of
  failing.

## 8. Steps

1. Check native Dictation in the editor (section 5). Done: it works once the IDE runs as an app bundle (section 4).
2. `VoiceCommands` in both Hopscotches; the phrase table aimed at it; the
   stand-in recognizer tests. This already fixes the web's broken commands.
3. The recognizer protocol, with the web recognizer in `Host.ns`;
   `VoiceController` made host-neutral; the web button behind
   `speechRecognizer`.
4. Eastasia: the audio piece and the app bundle (section 4), in the Eastasia
   session. The bundle alone already brings Dictation.
5. The native recognizer in `NativeHost.ns`; `VoiceController` in the native
   modules; the native button.
6. `--say=` and the IDE checks; the gates; the typechecker baseline.

Steps 2 and 3 help the web on their own, and none of the native steps change
the web.

## 9. Not planned

- **Wispr Flow's API:** by invitation only, for approved organizations, so not
  something to build on. Its desktop app is a different matter: it types
  dictated text into the focused field, as Dictation does. If Dictation works
  in the native editor (step 1), Wispr Flow should too, for code. It would not
  do commands.
- **A cloud recognizer of our own** (sending recorded clips to a
  speech-to-text API). Possible later as a third recognizer behind the same
  protocol. Not needed while both hosts have a built-in one.

## 10. Questions for Gilad

1. Is `VoiceController` worth keeping as it is, apart from its browser code? It
   is marked as a ChatGPT-written WIP. Its phrase table could instead be
   rewritten around `VoiceCommands`.
2. Should the "later" commands of 3.3 (method navigation, run tests, comment
   and format selection) be in the first version, or only the window commands?
3. Natively, is on-device recognition required, or is Apple's server
   recognition acceptable where the device lacks it?
4. Should the microphone button show on a host where the recognizer exists but
   permission was refused? On the web it shows today whatever the browser
   allows.
