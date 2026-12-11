# Git as a host service

Draft, 2026-12-10. Part of moving native/web differences out of the IDE
(NATIVE_TEXT_EDITING_DESIGN_2026-12-03.md).

## Decided (Gilad, 2026-12-10)

- Git is a **host service** (`platform host git`), as zip is: each host
  implements one protocol its own way.
- The API must support what the IDE shows: **change and history per method**.
- Access tokens come from the **host's secrets** (`secretsFor: 'ns_vcs_pat_'`,
  the Keychain natively) and are passed with each network call, never stored
  in a repository's configuration.
- The changeset strategy protocol (`apply:withInput:`) moves to **Newspeak
  promises**.
- **Drafts everywhere**: every Accept is recorded in the drafts repository, on
  every host.
- Natively a repository can be **an existing checkout** the user points at;
  by default it lives in `newspeak-repositories/<name>`, beside
  `newspeak-ide-drafts`, in the directory the IDE starts in.

## What the IDE asks of git today

Inventory of 2026-12-10 (isomorphic-git and LightningFS, through JavaScript
aliens, in Repositories.ns, VCSIsomorphicGitBackendProvider.ns and
HopscotchWebIDE.ns; NativeHost's DraftsRepo over /usr/bin/git):

- **Repository state**: init, resolveRef (HEAD, refs/heads/b,
  refs/remotes/origin/b; a rejection means "absent"), writeRef, checkout
  (force).
- **Staging and commit**: add and remove (one path or several), statusMatrix
  (only "added / modified / removed against HEAD" is used), commit (message,
  author; an initial commit when HEAD is absent).
- **History**: log (all, or of one file; entries' oid, message, author name
  and timestamp, parents), log from a ref to a depth (ahead/behind), readBlob
  (a file at a commit), listFiles (at HEAD or a commit).
- **Remote**: clone (url, branch, single branch, depth), fetch, push (force),
  with a token, and on the web through the front door's `/_ns/git`.
- **Working tree**: write a file (making its directories), remove a file,
  is a directory empty, remove everything.

Everything above that (per-member history, a member's source at a commit,
changesets, ahead/behind, pull's fast-forward rule, the per-member and
per-class file layouts) is computed in Newspeak and stays there.

## The protocol

All in Newspeak values (Strings, Lists, Maps, Booleans, nil); every operation
answers a Newspeak promise (natively, often already settled), broken with a
legible reason.

    platform host git
      drafts                    the drafts repository
      repositoryNamed: name     a repository of the IDE's own (web: a browser
                                store; native: newspeak-repositories/name)
      repositoryAt: path        native: an existing checkout (web: none)

    Repository
      working tree
        readFile: path            String, or nil if absent
        writeFile: path contents: s       (makes the directories)
        removeFile: path
        filesUnder: dir           List of paths (working tree)
        isEmpty: dir              Boolean
        removeAll                 the whole working tree (the web's wipe)
      state
        isInitialized             Boolean
        init
        resolveRef: ref           sha, or nil if absent
        writeRef: ref to: sha
        checkout: ref             (force)
      staging and commit
        add: paths                (a List)
        remove: paths
        changesUnder: paths       List of {path. 'added' | 'modified' | 'removed'}
                                  against HEAD (all added when there is none)
        commit: message author: name email: email     sha
      history
        log                       List of entries, newest first
        logOf: path               the entries whose commit changed path
        logFrom: ref depth: n     the oids only
        readFile: path at: sha    String, or nil if absent
        filesAt: sha              List of paths
        (an entry: Map oid, message, author, email, timestamp, parents)
      remote
        clone: url branch: b depth: d token: t
        fetch: url branch: b token: t
        push: url branch: b force: f token: t

The token may be nil (public repositories, fetch without one). How the web
reaches a remote (the front door's `/_ns/git`) is the web host's business, so
`corsProxyUrl` leaves the IDE.

## Per host

- **Web (psoup Host.ns, GitService)**: isomorphic-git over LightningFS, the
  JavaScript moved out of Repositories and VCSIsomorphicGitBackendProvider.
  Stores keep their names (`newspeak-ide-drafts`, `newspeak-repo-<name>`), so
  existing drafts and clones carry over.
- **Native (NativeHost, GitService)**: /usr/bin/git, growing GitRepository.
  A token goes in for one command as an HTTP header
  (`-c http.extraHeader=Authorization: Basic …`), never into `.git/config`.
- **Croquet (HostForCroquet)**: each client's repositories are its own:
  delegate to the local host.

## Above the protocol

- **Drafts**: one host-neutral drafts class, from VCSIsomorphicGitBackendProvider's
  DraftsRepo and NativeHost's (the protocol Browsing and HopscotchWebIDE use:
  cachedHistoryOf:, historyOf:, memberSourceAt:in:, stageSubtreeReplacements:newFiles:,
  commit:, divergesFromHEAD:newFiles:, hasSubtree:, ...), over `host git drafts`.
  HopscotchWebIDE loses JSDraftsRecorder and its native/web branch.
- **Repositories**: Repository over `host git repositoryNamed:` (or
  `repositoryAt:`); its per-member history filter, member extraction,
  changesets, ahead/behind and pull stay as they are, on Newspeak values and
  promises.
- **Changeset strategies**: `apply:withInput:` answers a Newspeak promise
  (RepoCommitStrategy, AIInstallStrategy, ChangesetSubject).

## Steps

1. The protocol on both hosts (and Croquet's delegation), with a probe each,
   run with a negative control.
2. Drafts onto it; the IDE's history views unchanged on the web, and working
   natively as now.
3. Repositories onto it, and the changeset protocol onto Newspeak promises.
4. Repositories natively (their presenters on HopscotchForScenes).

## Step 2, as done (2026-12-10)

- **Drafts.ns**: a module of its own (`(Drafts usingPlatform: p) Repository on: p host git drafts`),
  so that the IDE and a probe both use it. HopscotchWebIDE's `drafts` is that, on every host;
  JSDraftsRecorder, NativeHost's DraftsRepo and `draftsRepository` (NativeHost, Host,
  HostForCroquet) are gone. The drafts repositories are where they were (cwd/newspeak-ide-drafts
  natively; LightningFS store newspeak-ide-drafts, /drafts on the web), so history carries over.
- Its history entries keep isomorphic-git's shape (oid; commit message, author timestamp) for
  the history views, until Repositories move over in step 3.
- Browsing's `promise:then:onError:` waits on a Newspeak promise as one; its JavaScript branch
  stays only until Repositories answer Newspeak promises (step 3).
- Host's `logOf:` passes isomorphic-git's `force`, so a file removed at HEAD still has its
  history, as `git log -- path` gives it natively.
- Checked by EastasiaDraftsProbeApp natively (`scripts/native-ide.sh drafts`, now packaging
  Drafts.ns) and the same steps on the web; both go red when contents are not compared.

## Step 3, as done (2026-12-10)

- **Repositories' Repository** is over `platform host git repositoryNamed:` (its store name less
  `newspeak-repo-`, so web repositories keep their LightningFS stores). Everything it answers is a
  Newspeak promise of Newspeak values; no JavaScript is left in Repositories.ns.
- **Log entries are the git service's everywhere** (oid, author, email, timestamp, parents,
  message): Repositories' presenters, Browsing's history views and Drafts read them as they are.
- **Settings** (the repository list, the commit author) are JSON through the IDE's JSON module,
  in the same format as before, so existing ones restore.
- **The per-repository CORS-proxy setting is gone**: the host's git service picks its proxy (the
  web's front door, /_ns/git); old configs' corsProxyUrl is ignored.
- **The changeset protocol is on Newspeak promises** (`apply:withInput:` in RepoCommitStrategy and
  AIInstallStrategy; ChangesetSubject waits on it as one). Browsing's and Repositories'
  `promise:then:onError:` take only Newspeak promises.
- The debugging menu items (snapshot, round-trip diff) report in the transcript and the status
  banner instead of console.log and alert.
- Push needs an access token stored for the remote's host, as before; it was not exercised.

## Step 4, as done (2026-12-10)

- Repositories' views (list, repository page, commit dialog, settings, setup) were already
  host-neutral Hopscotch; with steps 1-3 they work natively unchanged.
- **Pointing at an existing checkout**: the git service answers `opensCheckouts` (natively true,
  in the browser false). Where it does, the New Repository form has an "Existing checkout" path;
  such a Repository (`checkoutPath`) is `host git repositoryAt:` that path, is never cloned over,
  and Delete-and-wipe leaves it on disk (the service refuses `removeAll` too). The path is
  persisted with the repository's config and shown on its page and settings.
