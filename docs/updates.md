# Updates

Builds are published as releases of this repository, **`nicu/relay`** (`RELEASES_REPO` in `src/shared/updates.ts`), which is public: its source, README, issue templates (`.github/ISSUE_TEMPLATE/`), releases, issues and the docs site. The app checks its latest release; people report bugs and ideas in its Issues. Up to 1.1.0 they were in `nicu/relay-releases` ([Moved here](#moved-here)).

GitHub alone doesn't vouch for a build: every release carries a manifest of its files signed with the owner's release key, and the app installs nothing that the key didn't sign ([Signing](#signing)).

```
 npm run publish ──► make ──► release-<platform>-<arch>.json + .sig ──► draft release ──(you publish it)──► releases/latest
                                                                                                                │
 Relay (features/updates.ts) ──GET api.github.com/repos/…/releases/latest───────────────────────────────────────┘
        │  newer than app.getVersion()?
        ▼
 store app.update ──► Settings › General › Updates, app / Help menu, a toast
        │  updates.download
        ▼
 manifest + signature checked against RELEASE_PUBLIC_KEYS ──► each file's size and SHA-256 ──► install
```

## In the app

- **Feature**: `src/main/features/updates.ts` (`registerUpdates`). Store `app.update` (`UpdateStatus`): `state` (`idle`, `checking`, `current`, `available`, `downloading`, `ready`, `error`), the running `version`, the `latest` release found, the `method`, download `progress`, the downloaded `file`, `checkedAt`, `error`, and `unsigned` (this build holds no release key).
- **When it checks**: packaged builds only, while preference `autoUpdate` is on (Settings › General › Updates › Check for updates automatically, on by default): 30 s after launch, then every 6 hours, and when the preference is turned on. Any build checks on `updates.check`. The GitHub API is unauthenticated (60 requests an hour per address, far more than this needs). A 404 means nothing is published yet, so the build counts as current. Drafts and prereleases are never "latest".
- **Telling the user**: a release found by a timer shows a toast ("Relay 1.2.0 is available · Download") once per version (setting `updates.announced`); a manual check always answers, "is available" or "is the latest version". The macOS app menu's first item after About, and Help's on Windows and Linux, follows the state: Check for Updates…, Download Relay 1.2.0…, Show Relay 1.2.0 in Finder or Restart to Update. The Version row's status says why a release was refused ("The update isn't signed by Relay's release key. It wasn't installed."), and "· unsigned build" while the build holds no key.
- **Nothing downloads until asked** (`updates.download`). First the release's signed manifest for this platform is checked (below); then, by `method`:
  - `download` (macOS): the release's `Relay-darwin-<arch>-<version>.zip` streams to a fresh `<name>.partial` in Downloads (one left from before is removed, never resumed or trusted), is refused the moment it passes the manifest's size, and must end at exactly that size and SHA-256. It then gets the `com.apple.quarantine` flag a browser would set (`updates/quarantine.ts`, `/usr/bin/xattr` through `runProcess`, no shell), is renamed and shows in Finder. The user quits Relay and replaces the app; Gatekeeper checks it on first launch, as for any download (the ad-hoc signature means macOS asks once, or sends the user to System Settings › Privacy & Security › Open Anyway). The builds are signed ad-hoc, and Squirrel.Mac only installs an update signed by the same Developer ID as the app running, so it can't be used yet.
  - `install` (Windows, packaged): the release's `RELEASES` and the `.nupkg` it names download into a fresh folder under userData (`updates/feed-*`, the old one removed first), each checked against the manifest (and `RELEASES`' sizes against it), then Squirrel.Windows is pointed at that folder (`autoUpdater.setFeedURL({ url: <folder> })`: Squirrel takes a local path as its feed) and `checkForUpdates()` installs from there alone. `updates.install` restarts into the new version (Restart to Update).
  - `page` (Linux, or a release without a build for this CPU): the release page opens in the browser.
- **Downloads** (`updates/download.ts`): only `https` on `github.com`, `objects.githubusercontent.com` or `release-assets.githubusercontent.com`, default port, no user name; every redirect is checked against the same list before it's followed (`net.request` with `redirect: 'manual'`). Asset names are used through `path.basename` and must be plain file names.
- **Other commands**: `updates.check`, `updates.install` (Show in Finder / restart), `updates.openReleaseNotes` (the running version's release page; Help menu, Settings › About › Release notes), `app.reportIssue` (the repository's new-issue page; Help menu, Settings › About › Report an issue, ⌘K).

## Signing

Each platform's publish uploads, beside its files, **`release-<platform>-<arch>.json`**: `{ version, platform, arch, files: [{ name, size, sha256 }] }` for every file it uploads (Squirrel's `RELEASES`, `.nupkg` and Setup, the macOS zip, the Linux packages), under the name GitHub gives each upload. **`release-<platform>-<arch>.json.sig`** is the Ed25519 signature (base64) of the manifest's exact bytes. One manifest per platform and CPU, since each platform's run adds its own files to the same draft and the publisher never replaces an asset of the same name.

- **Writing it**: Forge's `postMake` hook (`forge.config.mts` › `signMade`, code in `src/main/updates/sign.ts`) writes the manifest next to the build and, with the key, its signature, and adds both to what the publisher uploads. It refuses a key whose public half isn't in `RELEASE_PUBLIC_KEYS` (apps would refuse the release).
- **Before upload**: the publisher (`SignedPublisherGitHub`) checks, however publish was started (`--from-make` included), that each platform's manifest is signed by a key in `RELEASE_PUBLIC_KEYS` and that every file is the size and SHA-256 it lists. Without that it uploads nothing, unless `RELAY_UNSIGNED=1`.
- **In the app** (`src/main/updates/verify.ts`, Electron-free): the manifest and signature are downloaded (each at most 256 KB), the signature must be one of `RELEASE_PUBLIC_KEYS`' over those exact bytes, the manifest must say the release's version, this platform and this CPU, and every file downloaded must be the size and SHA-256 it lists. Anything else stops the update before anything installs, and the store says why. A signed manifest of an older version can't stand in for a newer one, and one platform's can't stand in for another's.
- **No key yet**: while `RELEASE_PUBLIC_KEYS` is empty, updates download and install as before signing (sizes checked against the release's listing), and the status says "unsigned build". Once a key is listed, a build only takes releases it signed.

### The release key

1. **Make it**, once, on the machine you publish from:
   ```
   mkdir -p ~/relay-keys
   npm run release:keygen -- ~/relay-keys/release-1.pem
   ```
   It asks a passphrase twice (12 characters at least), writes the private key as encrypted PKCS#8 PEM (aes-256-cbc) readable by you only, refuses a path inside this repository or over an existing file, and prints the public key.
2. **List the public key**: paste it into `RELEASE_PUBLIC_KEYS` in `src/shared/updates.ts`, commit, and ship that build. Builds made before it can't check signatures (they install unsigned releases, as today); from it on, every build refuses what the key didn't sign.
3. **Keep it safe**: outside the repository, never in the cloud folder of a shared account, never in CI logs. Back up the key file and, separately, its passphrase (a password manager for the passphrase, an encrypted USB drive or the password manager's file attachment for the key). Either alone is useless; losing both is losing the key.

### Publishing a signed release

1. Bump `version` in `package.json` (the tag is `v<version>`; the app compares numbers, so `1.10.0` > `1.9.0`).
2. On each platform you ship:
   ```
   GITHUB_TOKEN=… RELAY_RELEASE_KEY=~/relay-keys/release-1.pem npm run publish
   ```
   or, with the secrets in the system's store ([Secrets in the keychain](#secrets-in-the-keychain)), just `npm run publish`.
   It asks the passphrase (and checks it opens the key) before the build, then makes, signs and uploads to the draft. A fine-grained token with **Contents: read and write** on `nicu/relay` (and `nicu/relay-releases` for the move's release) is enough. Extra arguments go to Forge (`npm run publish -- --arch=x64`).
   - `RELAY_RELEASE_KEY_PASSPHRASE` gives the passphrase without asking (optional, for CI later; keep it in the CI's secret store).
   - Without `RELAY_RELEASE_KEY`, publish refuses. `RELAY_UNSIGNED=1` publishes unsigned, with a loud warning: apps holding a key will refuse that release.
3. On the draft, check that each platform has its `release-<platform>-<arch>.json` and `.sig`; write the notes and publish it. Only then do apps see it.

Users of macOS on Apple silicon need the `darwin-arm64` zip; an Intel build (`--arch=x64`) gets its own zip and manifest, matched by `process.arch`.

### Secrets in the keychain

`scripts/release-secrets.mjs` keeps what publishing needs in the operating system's own secret store: the Keychain on macOS (`security`), the Secret Service on Linux (`secret-tool`, from `libsecret-tools`), Credential Manager on Windows (PowerShell calling the Win32 Cred API). Each is stored under the service `relay-release`. A value is passed to those tools on stdin, never as an argument.

| Name                     | Variable                       | What                                                    |
| ------------------------ | ------------------------------ | ------------------------------------------------------- |
| `github-token`           | `GITHUB_TOKEN`                 | the fine-grained token above; also pushes the docs site |
| `release-key`            | `RELAY_RELEASE_KEY`            | the key file's path (`~/` is expanded)                  |
| `release-key-passphrase` | `RELAY_RELEASE_KEY_PASSPHRASE` | optional: leave it out to be asked each time            |

```
npm run secrets -- set github-token
npm run secrets -- list
npm run secrets -- delete github-token
```

`npm run publish` and `npm run docs:deploy` read each one they need that isn't already set as a variable (a variable always wins). `get` prints a value only to a pipe, not to the terminal.

Storing the passphrase beside the key's path means anyone signed in as you can sign a release, so it trades the "either alone is useless" split for convenience. Leave `release-key-passphrase` out to keep it.

## The docs site

`npm run docs:deploy` (`scripts/docs-deploy.mjs`) builds the site and pushes it to `gh-pages` of this repository as one commit that replaces the branch (served at nicu.github.io/relay). git gets the token as an HTTP header through its `GIT_CONFIG_*` variables, so it never shows in a URL, git's output or the process list.

The Guide's clips (`website/static/clips/`) are never committed: `npm run docs:clips` makes them on this computer, and the deploy publishes them from there. It refuses while a clip a page shows (`<Clip name>`) is missing, so a computer without them can't publish a guide without its videos. Screenshots stay committed.

### Rotating the key

1. Make a new key (`npm run release:keygen -- ~/relay-keys/release-2.pem`) and **add** its public key to `RELEASE_PUBLIC_KEYS`, keeping the old one.
2. Publish at least one release still signed with the old key: apps that update to it now trust both keys.
3. From the next release, sign with the new key. Once you're confident nobody runs a build that lists only the old key, remove the old public key (in a release signed with the new one).

### If the key is lost or leaks

- **Lost** (no backup): installed apps can't take another update by themselves. Make a new key, list only it, and publish; users must download that release by hand from the releases page once (say so in its notes and in the README). From it on, updates work again.
- **Leaked**: anyone holding it can sign a release the apps accept, but GitHub must still serve it, so they also need this repository. Rotate at once: a release signed with the old key that lists only the new key, then delete the old key. Revoke the GitHub token that publishes as well.

## Certificates (later)

The release key proves a build is the owner's to Relay itself. Operating systems want their own signatures:

- **Windows (Authenticode)**: a code-signing certificate (OV or EV, or Azure Trusted Signing) signs `Setup.exe` and the app so SmartScreen knows the publisher. In `forge.config.mts`, `MakerSquirrel` takes `windowsSign` (or `certificateFile` + `certificatePassword`); Squirrel then signs `Update.exe` and the package too.
- **macOS (Developer ID)**: the Apple Developer Program's Developer ID Application certificate lets macOS install in place: sign and notarize in `forge.config.mts` (`osxSign`, `osxNotarize`), drop the ad-hoc `postPackage` hook, and give macOS the `install` method (Squirrel.Mac) too. Gatekeeper then opens the downloaded app without asking. Keep the manifest check before handing the update to Squirrel.

## Moved here

Releases up to 1.1.0 went to `nicu/relay-releases` (`OLD_RELEASES_REPO`), a public repository with no source, and apps up to 1.1.0 check it. The first release after the move is published to both (two publishers in `forge.config.mts`): apps up to 1.1.0 find it there, and once installed it checks `nicu/relay`. Then drop the second publisher and archive `nicu/relay-releases`, never delete it: a copy that skipped that release still looks there, and finds its page.
