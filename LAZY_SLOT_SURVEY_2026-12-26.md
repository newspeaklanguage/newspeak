# Survey of the lazy slots

26 December 2026. For step 2 of portable images: which lazy slots can be recomputed at any time, and so could be marked transient, and which cannot.

## Result

There are **322** lazy slots in the sources that go into the web, Croquet and native images. **182** can be recomputed. **127** cannot: they hold state, or an object whose identity matters. Being immutable is no guide: 34 of the 66 state slots are immutable slots holding a map, list or other object that changes.

Only **14** need to change. So `lazy` keeps its present meaning.

**Decision (Gilad, 26 December 2026): use connections for now. A `transient` modifier is probably the right answer in the long term, but it would be disruptive now, and there will be more data later.** The 14 slots hold connections (`platform js connect: [:session | ...]`, step 1), whose value is made again on each new host. Each is a lazy slot named `...Here`, read through a method of the old name, so that their users did not change. The search for `connect:` in the sources finds all of them, for whoever adds the modifier.

| Kind | Slots | Can be recomputed? | What to do |
|---|---:|---|---|
| Host objects | 81 | Yes | No change needed: both VMs already clear a lazy slot that directly holds a host object. Marking them would only state it. |
| Host facts that are not host objects | 14 | Yes | **Done: connections.** The VM does not see that they came from the host, so they arrived stale. |
| Renewed by restore code | 9 | Not without its code | Leave. `forgetHostObjects`, `restoreWindows` or a mark on the page already renews them. |
| Pure caches | 54 | Yes | Leave. The value is as good on the new host as on the old. |
| Asks for an existing object | 33 | Yes | Leave. The initializer gets the same object from its owner. If the owner is replaced (step 3), look again. |
| State | 66 | **No** | Leave. Clearing loses it silently. |
| Identity | 61 | **No** | Leave. Others hold the first one, or it has state of its own. |
| Test fixtures | 4 | - | Leave. |
| **Total** | **322** | | |

## The 14 that changed

Two were done differently from the rest. The web's `textMeasurer` is held by text models, so it stays and the measurements inside it (`CanvasTextMeasurer.metrics`) are what is made again. `imageDirectories` remakes only its default: directories an application sets travel with the image.

| Slot | Why |
|---|---|
| `Evaluator.imageURLs` (Ampleforth.ns:686) | Blob URLs, which belong to the page that made them. |
| `Browsing.saveImageIcon` (Browsing.ns:71) | The platform's image: an element on the web (cleared today), a Newspeak object natively (not cleared). |
| `Documents.deployedPageLocation` (Documents.ns:76) | The address of the page as first opened. The exception to "at any time": on the same page a later read can differ, since viewers change the address bar. Clear it on arrival at a new host only. |
| `Documents.htmlPresenters` (Documents.ns:78) | Chosen by whether the platform's own presenters are the HTML ones. |
| `Hopscotch.mintLedgerOn` (HopscotchForCroquet.ns:78) | A debugging switch read from the page. |
| `Hopscotch.selectAllPublishes` (HopscotchForCroquet.ns:80) | Its initializer patches the page's CodeMirror and answers true. A new page needs the patch again. |
| `HopscotchForHTML5.onMac` (HopscotchForHTML5.ns:192) | A Boolean: whether the browser runs on a Mac. |
| `HopscotchForHTML5.textMeasurer` (HopscotchForHTML5.ns:197) | Keeps the widths of text as the old browser measured them. |
| `HopscotchForScenes.imageDirectories` (HopscotchForScenes.ns:50) | From the environment and the starting directory. It is public and mutable: nothing in the sources assigns it, but a program that did would lose its value. |
| `HopscotchForScenes.textMeasurer` (HopscotchForScenes.ns:62) | One class with a host, another without. |
| `ImageResource.bitmap` (HopscotchForScenes.ns:3512) | Names a file in the old machine's imageDirectories. |
| `VectorImage.bitmap` (HopscotchForScenes.ns:6754) | Decoded by the host from the icon's SVG; the answer depends on whether, and on which, host was there. |
| `SceneTreeCoreGraphics.bitmaps` (SceneTreeCoreGraphics.ns:17) | Sizes by file path, nil for a file that was missing on the old machine. |
| `SceneTreeCoreGraphics.timing` (SceneTreeCoreGraphics.ns:27) | From the environment variable NEWSPEAK_TIMING. |

## What a wrong mark costs

- **A mark that is missing** leaves things as they are today: a stale host fact arrives.
- **A mark that should not be there** loses data without any error. `hostGeneration` looks like a cache of 0, but a canvas compares its own number with it to tell whether its bitmap belongs to this process.

So the verdicts that matter are those on the slots to be marked. The others change nothing if they are wrong, as long as unmarked slots are left alone.

## Checking it

The verdicts come from reading each initializer, a search for assignments and changes to contents, and for the doubtful ones the class of the object made. The 14 were then tested (26 December 2026):

- **Saved and reopened with different host facts.** The web IDE reopened as if on Linux, at another address: `onMac`, `deployedPageLocation` and the measurements followed. The native IDE restarted with other environment variables: `imageDirectories`, `timing`, `bitmaps` and an image's `bitmap` followed. In a control build whose connections never renew, all of them stayed as they were.
- **Remade at every use.** With connections that never keep their value, both IDEs start and show a workspace, and Deploy for Web writes a document's page.
- **Not run:** the two Croquet slots (`mintLedgerOn`, `selectAllPublishes`), in a session.

The unmarked slots' verdicts have not been tested, and nothing depends on them now.

## What this survey does not cover

Lazy slots are only part of what can go stale. A host object in an **ordinary** slot, or inside a collection, is not cleared by the VM and is not listed here. Known ones:

- `Fragment.visualX` in both Hopscotches, which `restoreWindows` handles by making the visual again.
- `GitService.stores` and `GitRepository.fs` in Host.ns, which hold the page's LightningFS. By reading, the git services of a web IDE image reopened in a new page would use dead ones. Not tried. `PortableHost` avoids it.

The way to find them all is to look in saved IDE images for every object that refers to a host object, rather than to read the sources.

## Scope

- Sources as in the working tree today, including uncommitted changes. Line numbers will drift.
- Left out: the 109 lazy slots of `platform/JS`, since JavaScript deployments have no images, and those of probes and tests that are in no IDE.
- The earlier inventory (`docs/portable-images/lazy.tsv`, 20 December) sorted slots by name and owner, and left 51 for further review. This one replaces its families with a verdict for each slot.

## Every slot

*mut* marks a mutable slot (`::=`).

### Host objects (81)

| File | Class | Slots, with line |
|---|---|---|
| AIAccess.ns | AIAccess | `global` 47, `JSPromise` 48 |
| Ampleforth.ns | Ampleforth | `JSObject` 49, `JSString` 50 |
| AmpleforthEditor.ns | AmpleforthEditor | `clock` 67, `console` 68, `domDocument` 69, `JSObject` 70 |
| Browsing.ns | Browsing | `JSObject` 62, `windowContainer` 72 |
| Documents.ns | Documents | `URL` 85 |
| EmmanuelHTMLPresenters.ns | EmmanuelHTMLPresenters | `domDocument` 42 |
| GraphicsForHTML5.ns | GraphicsForHTML5 | `document` 16 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `body` 180, `document` 181, `DOMParser` 182, `history` 188, `JSObject` 189, `JSString` 190, `window` 202 |
| HopscotchForHTML5.ns | CanvasTextMeasurer | `context` 642 |
| HopscotchForScenes.ns | HopscotchForScenes | `controlTarget` *mut* 42, `menuTarget` *mut* 53, `pasteboard` *mut* 54, `popover` *mut* 56, `printing` *mut* 58 |
| Host.ns | Host | `global` 26 |
| SceneTreeCoreGraphics.ns | SceneTreeCoreGraphics | `repostBlock` *mut* 24, `runLoopObserver` *mut* 25, `toolTipPanel` *mut* 28 |
| VCSIsomorphicGitBackendProvider.ns | VCSIsomorphicGitBackendProvider | `gitFacade` 64, `gitHttpFacade` 65, `JSON` 66, `JSSet` 67, `LightningFSClass` 68, `Promise` 73, `TextDecoder` 74 |
| WebFiles.ns | WebFiles | `document` 20, `JSArray` 21, `JSArrayBuffer` 22, `JSMap` 23, `JSObject` 24, `JSUint8Array` 25, `JSZip` 26 |
| platform/Eurasia/NativeHost.ns | NativeHost | `global` 27 |
| platform/Eurasia/Runtime.ns | JS | `hostMark` *mut* 69 |
| platform/Eurasia/WebRuntime.ns | Images | `accept16px` 27, `addImage` 28, `ampleforthDocument` 29, `backImage` 30, `brainImage` 31, `cameraImage` 32, `cancel16px` 33, `classImage` 34, `classPresenterImage` 35, `classUnknownImage` 36, `clearImage` 37, `collapseImage` 38, `disclosureClosedImage` 39, `disclosureOpenImage` 40, `downloadImage` 41, `dropDownImage` 42, `editIcon` 43, `expandImage` 44, `findImage` 45, `forwardImage` 46, `helpImage` 47, `historyImage` 48, `homeImage` 49, `itemReferencesImage` 50, `mikeImage` 51, `newImage` 52, `peekingeye1610` 53, `privateAccessImage` 54, `protectedAccessImage` 55, `publicAccessImage` 56, `refreshImage` 57, `saveImage` 58, `sectionImage` 59, `splitSideBySideImage` 60, `splitStackedImage` 61 |

### Host facts that are not host objects (14)

| File | Class | Slots, with line |
|---|---|---|
| Ampleforth.ns | Evaluator | `imageURLs` 686 |
| Browsing.ns | Browsing | `saveImageIcon` 71 |
| Documents.ns | Documents | `deployedPageLocation` 76, `htmlPresenters` 78 |
| HopscotchForCroquet.ns | Hopscotch | `mintLedgerOn` 78, `selectAllPublishes` 80 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `onMac` 192, `textMeasurer` 197 |
| HopscotchForScenes.ns | HopscotchForScenes | `imageDirectories` *mut* 50, `textMeasurer` 62 |
| HopscotchForScenes.ns | ImageResource | `bitmap` 3512 |
| HopscotchForScenes.ns | VectorImage | `bitmap` 6754 |
| SceneTreeCoreGraphics.ns | SceneTreeCoreGraphics | `bitmaps` *mut* 17, `timing` 27 |

### Renewed by restore code (9)

| File | Class | Slots, with line |
|---|---|---|
| EmmanuelHTMLPresenters.ns | EmmanuelHTMLPresenters | `delegatedEvents` 41 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `floatingHeadings` 185 |
| HopscotchForScenes.ns | HopscotchForScenes | `hostViews` *mut* 49 |
| SceneTreeCoreGraphics.ns | SceneTreeCoreGraphics | `decoded` *mut* 18, `drawingNow` *mut* 19, `fonts` 20, `lateDamage` *mut* 22, `lines` *mut* 23, `textMetrics` *mut* 26 |

### Pure caches (54)

| File | Class | Slots, with line |
|---|---|---|
| Ampleforth.ns | Ampleforth | `htmlConverter` 48 |
| Browsing.ns | Browsing | `prettyCompilationUnitCache` 63 |
| CombinatorialParsing.ns | ForwardingWrappingParser | `trueWrappingParser` 434 |
| Emmanuel.ns | Emmanuel | `areStringsUTF16` 32 |
| EmmanuelBlocks.ns | EmmanuelBlocks | `constructCache` 68 |
| EmmanuelBlocks.ns | Stylesheet | `closers` 2058, `flowOpeners` 2061, `inlineOpeners` 2064 |
| GraphicsForHTML5.ns | GraphicsForHTML5 | `icons` 17 |
| HopscotchForCroquet.ns | Menu | `scope` 1536 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `aiColors` 179, `fontConfig` 186, `sequencePlanning` 193 |
| HopscotchForScenes.ns | HopscotchForScenes | `aiColors` 38 |
| HopscotchForScenes.ns | Images | `accept16px` 3521, `addImage` 3522, `ampleforthDocument` 3523, `backImage` 3524, `brainImage` 3525, `cameraImage` 3526, `cancel16px` 3528, `classImage` 3529, `classPresenterImage` 3530, `classUnknownImage` 3531, `clearImage` 3532, `collapseImage` 3534, `disclosureClosedImage` 3535, `disclosureOpenImage` 3536, `downloadImage` 3537, `dropDownImage` 3538, `editIcon` 3539, `expandImage` 3540, `findImage` 3541, `forwardImage` 3542, `helpImage` 3543, `historyImage` 3544, `homeImage` 3545, `itemReferencesImage` 3546, `mikeImage` 3547, `newImage` 3548, `peekingeye1610` 3549, `privateAccessImage` 3550, `protectedAccessImage` 3551, `publicAccessImage` 3552, `refreshImage` 3553, `saveImage` 3554, `sectionImage` 3555, `splitSideBySideImage` 3556, `splitStackedImage` 3558 |
| SceneLayout.ns | SceneLayout | `unbounded` 15 |
| VCSCore.ns | AbstractRepositoryVersion | `withAncestors` 149 |
| VCSSourceMirrors.ns | VCSSourceMirrors | `compilationUnitCache` 36, `methodDeclCache` 38 |
| Zip.ns | Zip | `crcTable` 13 |

### Asks for an existing object (33)

| File | Class | Slots, with line |
|---|---|---|
| AIAccess.ns | AIAccess | `settings` 49 |
| AI_IDE_Support.ns | AI_IDE_Support | `apiKeys` 190, `ApplyStrategy` 191, `ChangesetPresenter` 193, `ChangesetSubject` 194, `GrokProvider` 195, `repositories` 205, `settings` 206, `StaleChangesetPresenter` 207, `StaleChangesetSubject` 208 |
| DeploymentManager.ns | DeploymentManager | `CroquetRuntime` 64, `eurasiaPlatform` 65, `WebRuntime` 66 |
| Documents.ns | Documents | `ClassDeclarationBuilder` 75 |
| EmmanuelBlocks.ns | EmmanuelBlocks | `Message` 86, `MessageNotUnderstood` 87 |
| EmmanuelHTMLPresenters.ns | EmmanuelHTMLPresenters | `SharedAmpletRunner` 43 |
| EmmanuelScenePresenters.ns | EmmanuelScenePresenters | `SharedAmpletRunner` 19 |
| HopscotchForScenes.ns | HopscotchForScenes | `aiAccess` 37 |
| HopscotchWebIDE.ns | HopscotchWebIDE | `NewspeakPromise` 168 |
| HostForCroquet.ns | HostForCroquet | `git` 17, `hopscotch` 18, `Promise` 21, `zip` 22 |
| Repositories.ns | Repositories | `accessTokens` 62, `Promise` 63, `Resolver` 64, `settings` 65, `Timer` 69 |
| VCSCore.ns | VCSCore | `Differencer` 74, `importedSourceMirrors` 75 |
| WorkspaceHolder.ns | WorkspaceHolder | `Root` 9 |
| Zip.ns | Zip | `Promise` 14 |

### State (66)

| File | Class | Slots, with line |
|---|---|---|
| AIAccess.ns | Session | `lastCostUsd` *mut* 2836, `totalCostUsd` *mut* 2837 |
| AI_IDE_Support.ns | AI_IDE_Support | `busInboxSubscribed` *mut* 192, `inboundHopByChat` 199, `peerSendsThisTurn` 200, `pendingPeerMessages` 201 |
| AI_IDE_Support.ns | AIChatSetupSubject | `modelRefreshAttempted` 431 |
| Browsing.ns | Browsing | `wisdomIndex` *mut* 73 |
| Browsing.ns | DefinitionListPresenter | `state` *mut* 1529 |
| Browsing.ns | MemberHistoryPresenter | `state` *mut* 4354 |
| Browsing.ns | MemberHistoryPresenterState | `entries` 4708 |
| Browsing.ns | ProgrammingPresenter | `regionChat` *mut* 7579 |
| Documents.ns | Documents | `loadedModules` 83, `serverLoadsInFlight` 84 |
| Documents.ns | Document | `ampletKeepers` 238, `contentsChanged` 239, `namespace` 240 |
| HopscotchForCroquet.ns | Hopscotch | `coordinatedFetchers` 74, `coordinatedFetchInline` 75, `coordinatedFetchPending` 76, `coordinatedFetchSubscribed` 77 |
| HopscotchForCroquet.ns | Fragment | `croquetSubscribed` *mut* 1174 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `dropTargetCount` *mut* 183, `dropTargets` 184, `newspeakEditing` *mut* 191, `synchronizedInboxHandlers` 195, `synchronizedInboxSeen` 196, `voiceController` 199 |
| HopscotchForHTML5.ns | NoticesPresenter | `asked` 3514, `shown` 3515 |
| HopscotchForHTML5.ns | ToolbarPresenter | `voiceHolder` 3996 |
| HopscotchForHTML5.ns | LeafFragment | `properties` 4868 |
| HopscotchForHTML5.ns | MultiPageNavigationHistory | `history` 5284 |
| HopscotchForHTML5.ns | SinglePageNavigationHistory | `pageLocations` 6697 |
| HopscotchForScenes.ns | HopscotchForScenes | `afterRestoreAction` *mut* 36, `colorAction` *mut* 39, `colorPicker` *mut* 40, `controlAction` *mut* 41, `ducts` *mut* 43, `hostUsers` 45, `menusOpened` *mut* 52, `printDestination` *mut* 57, `synchronizedInboxHandlers` 60, `synchronizedInboxSeen` 61, `urlsOpened` *mut* 67, `voiceController` 68 |
| HopscotchForScenes.ns | NoticesPresenter | `asked` 2386, `shown` 2387 |
| HopscotchForScenes.ns | ToolbarPresenter | `voiceHolder` 2492 |
| HopscotchForScenes.ns | MultiPageNavigationHistory | `history` 3925 |
| Host.ns | Host | `settingsStore` *mut* 28 |
| Minitest.ns | Tester | `active` *mut* 601 |
| NewspeakTypechecker.ns | NewspeakTypechecker | `affectedDependents` *mut* 164, `errorsByDeclaration` *mut* 165, `generation` *mut* 166, `lastNotedChanges` *mut* 167, `subclassIndex` *mut* 174 |
| Repositories.ns | RepositoryPresenter | `commitChangesetSubjects` *mut* 2999 |
| SceneLayout.ns | SceneLayout | `afterLayoutActions` *mut* 11, `floatsApplying` *mut* 12, `forcing` *mut* 13, `layoutDepth` *mut* 14 |
| SceneTree.ns | SceneTree | `pointerWanted` *mut* 11 |
| SceneTreeCoreGraphics.ns | SceneTreeCoreGraphics | `beforeDisplayActions` 16, `hostGeneration` *mut* 21 |
| platform/Eurasia/NativeHost.ns | NativeHost | `settingsStore` 28 |

### Identity (61)

| File | Class | Slots, with line |
|---|---|---|
| Browsing.ns | ClassSubject | `classMethodsSubject` 1062, `factorySubject` 1065, `lazySlotsSubject` 1066, `methodsSubject` 1069, `nestedClassesSubject` 1072, `objectSubject` 1075 |
| Browsing.ns | DefinitionListPresenter | `contentList` 1528 |
| Browsing.ns | LazySlotSubject | `typeStatus` 3543 |
| Browsing.ns | MethodSubject | `typeStatus` 5871 |
| Browsing.ns | ObjectSubject | `classSubject` 7404 |
| Documents.ns | Documents | `emmanuel` 77 |
| EmmanuelBlocks.ns | EmmanuelBlocks | `coreStylesheet` 69, `defaultStylesheet` 70, `slideStylesheet` 88 |
| HopscotchForHTML5.ns | HopscotchForHTML5 | `FragmentWithFactories` 187, `speechRecognizer` 194, `treePresenters` *mut* 198 |
| HopscotchForHTML5.ns | LiveLabelFragment | `ticker` 5127 |
| HopscotchForScenes.ns | HopscotchForScenes | `FragmentWithFactories` 44, `hostViewPlacer` 46, `images` 51, `speechRecognizer` 59, `treePresenters` *mut* 66 |
| HopscotchWebIDE.ns | HopscotchWebIDE | `dateTime` 166, `drafts` 167, `prettyPrinter` 169, `typechecker` 170 |
| Host.ns | Host | `fetcher` 24, `git` 25, `performer` 27, `zip` 29 |
| HostForCroquet.ns | HostForCroquet | `fetcher` 16, `localHost` 19, `performer` 20 |
| MinitestUI.ns | TestResultPresenter | `methodPresenter` 699 |
| MinitestUI.ns | TestResultSubject | `methodSubject` 770 |
| Repositories.ns | Repositories | `sourceMirrors` 66 |
| Repositories.ns | Repository | `git` 2077 |
| VCSCore.ns | AbstractRepository | `command` 322 |
| VCSCore.ns | AbstractCommand | `launcher` 325 |
| VCSLib.ns | VCS | `core` 60, `diffing` 61, `sourceMirrors` 64 |
| WorkspaceManager.ns | AllWorkspacesPresenter | `contentList` 34 |
| platform/Eurasia/CroquetRuntime.ns | Platform | `hopscotch` 22, `hopscotchForCroquet` 28, `host` 30, `js` 33 |
| platform/Eurasia/Mirrors.ns | MixinBuilder | `lazySlots` 1764, `methods` 1765, `nestedClasses` 1766, `slots` 1767 |
| platform/Eurasia/NativeHost.ns | NativeHost | `fetcher` 25, `git` 26, `zip` 29 |
| platform/Eurasia/NativeRuntime.ns | Platform | `aiAccess` 44, `hopscotch` 46, `host` 47 |
| platform/Eurasia/WebRuntime.ns | Platform | `aiAccess` 90, `hopscotch` 92, `host` 98 |

### Test fixtures (4)

| File | Class | Slots, with line |
|---|---|---|
| MirrorTesting.ns | P | `late` 541 |
| MirrorTestingModel.ns | Klass | `lazyPrivateSlot` 16, `lazyProtectedSlot` *mut* 17, `lazyPublicSlot` 18 |
