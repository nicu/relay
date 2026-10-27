# Updates

Builds are published as releases of a public repository, **`nicu/relay-releases`** (`RELEASES_REPO` in `src/shared/updates.ts`). It holds no source code, only a README, issue templates, releases and issues. This repository (`nicu/relay`) stays private. The app checks that repository's latest release; people report bugs and ideas in its Issues.

```
 npm run publish ──► draft release on nicu/relay-releases ──(you publish it)──► releases/latest
                                                                                      │
 Relay (features/updates.ts) ──GET api.github.com/repos/…/releases/latest─────────────┘
        │  newer than app.getVersion()?
        ▼
 store app.update ──► Settings › General › Updates, app / Help menu, a toast
```

## In the app

- **Feature**: `src/main/features/updates.ts` (`registerUpdates`). Store `app.update` (`UpdateStatus`): `state` (`idle`, `checking`, `current`, `available`, `downloading`, `ready`, `error`), the running `version`, the `latest` release found, the `method`, download `progress`, the downloaded `file`, `checkedAt`, `error`.
- **When it checks**: packaged builds only, while preference `autoUpdate` is on (Settings › General › Updates › Check for updates automatically, on by default): 30 s after launch, then every 6 hours, and when the preference is turned on. Any build checks on `updates.check`. The GitHub API is unauthenticated (60 requests an hour per address, far more than this needs). A 404 means nothing is published yet, so the build counts as current. Drafts and prereleases are never "latest".
- **Telling the user**: a release found by a timer shows a toast ("Relay 1.2.0 is available · Download") once per version (setting `updates.announced`); a manual check always answers, "is available" or "is the latest version". The macOS app menu's first item after About, and Help's on Windows and Linux, follows the state: Check for Updates…, Download Relay 1.2.0…, Show Relay 1.2.0 in Finder or Restart to Update.
- **Nothing downloads until asked** (`updates.download`). How depends on `method`:
  - `download` (macOS): the release's `Relay-darwin-<arch>-<version>.zip` streams to Downloads (a `.download` file renamed when whole), then shows in Finder. The user quits Relay and replaces the app. The builds are signed ad-hoc, and Squirrel.Mac only installs an update signed by the same Developer ID as the app running, so it can't be used yet. The file is written by the app, not a browser, so it has no quarantine flag and opens without a Gatekeeper prompt.
  - `install` (Windows, packaged): Electron's `autoUpdater` (Squirrel.Windows) through `update.electronjs.org/<repo>/<platform>-<arch>/<version>`, Electron's free update service for public GitHub repositories. It downloads, then `updates.install` restarts into the new version.
  - `page` (Linux, or a release without a build for this CPU): the release page opens in the browser.
- **Other commands**: `updates.check`, `updates.install` (Show in Finder / restart), `updates.openReleaseNotes` (the running version's release page; Help menu, Settings › About › Release notes), `app.reportIssue` (the releases repository's new-issue page; Help menu, Settings › About › Report an issue, ⌘K).

## Releasing

1. Bump `version` in `package.json` (the tag is `v<version>`; the app compares numbers, so `1.10.0` > `1.9.0`).
2. `GITHUB_TOKEN=… npm run publish` on each platform you ship (`make`, then upload). A fine-grained token with **Contents: read and write** on `nicu/relay-releases` is enough. Each platform's run adds its files to the same draft.
3. Write the notes on the draft and publish it. Only then do apps see it.

Users of macOS on Apple silicon need the `darwin-arm64` zip; an Intel build (`--arch=x64`) gets its own zip, matched by `process.arch`.

## The releases repository

`docs/releases-repo/` is its content: the README people see and the issue templates (bug report, idea; blank issues off). Copy it into the new repository once, and again when it changes. A GitHub release needs a tag on a commit, so the repository needs that one commit with the README. The "Source code" archives GitHub adds to each release are of that repository, so they hold only the README.

## Later

- A Developer ID (Apple Developer Program) would let macOS install in place: sign and notarize in `forge.config.mts` (`osxSign`, `osxNotarize`), drop the ad-hoc `postPackage` hook, and give macOS the `install` method too.
