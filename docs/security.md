# Security

Relay holds Jira credentials and model API keys, draws text anyone on a Jira site can write, hosts an MCP server, hands prompts to other apps and updates itself. What keeps each of those contained, and where it lives. Secrets and the data path are in [data-layer.md](data-layer.md) and [auth-broker.md](auth-broker.md); the MCP server's own checks in [mcp-server.md](mcp-server.md).

## What leaves the app: `context.outbound`

Everything main hands the operating system or another app goes through one seam, `src/main/outbound/` (`Outbound` on `AppContext`): opening a link or an AI app, showing a file in the file manager, opening a folder, the login item, the system-wide spotlight shortcut, desktop notifications, a relaunch, a file downloaded at the user's request (a Built-in model, `outbound.download`: its caller checks the host, size and checksum, `models/download.ts`), and files another app reads (`outbound.writeFiles`: the browser extension's native host manifests and launcher, docs/plans/browser-bridge.md). `outbound.ts` is Electron-free; `system.ts` is the only file that calls `shell.openExternal`, `shell.openPath`, `shell.showItemInFolder`, `app.getApplicationNameForProtocol`, `app.setLoginItemSettings`, `globalShortcut.register`, `new Notification` or `app.relaunch`. `scripts/check-boundaries.mjs` refuses those calls anywhere else (and `shell.writeShortcutLink`, `app.setAsDefaultProtocolClient`, which nothing uses; `shell.trashItem` only for `outbound.trash`).

In demo mode (`RELAY_DEMO`, [testing.md](testing.md)) none of it reaches the system: a download fetches nothing (the caller is told it was recorded); each is recorded (`records()`, and `globalThis.__relayOutbound` for end-to-end tests) and answered as if it happened, so flows go on. Every AI app counts as installed there, so its link is recorded rather than its prompt copied. The app badge and the clipboard stay as they are: they don't leave the app's own chrome, or are what the user asked for.

## Links: `checkLink`

`checkLink(url, { schemes? })` (`src/main/outbound/links.ts`) decides what may open outside, and `Outbound.open` takes only what it returns (`SafeLink`), so nothing opens unchecked. Every link takes it: Jira's text, comments and remote links, attachments in Jira, the Assistant's answers, links a window tries to open or navigate to (`hardenContents`), and main's own (sign-in, updates).

- **Parsed as a browser does** (WHATWG `URL`): leading and trailing whitespace and controls go, tabs and newlines inside go, the scheme is lower case, `\` is `/` in web links, IP addresses are in one form (`http://2130706433/` is `127.0.0.1`), IDNs are punycode. What opens is the parsed link, never the text as given.
- **Opens at once:** https, and mailto filling only `to`, `cc`, `bcc`, `subject` and `body` (`attach=` and other client extras are refused: some mail apps attach a local file from them).
- **Asks first** (a dialog showing the link): plain http; a host on this machine or the local network (loopback, RFC 1918, link-local, ULA, `.local`, `.localhost`); a host with an international (`xn--`) label, which may imitate another site's name, shown both as punycode and as it reads.
- **Refused without a word** (but kept in the error log, scheme, host and path only: docs/data-layer.md › Error log): every other scheme (`javascript:`, `vbscript:`, `data:`, `file:`, `ms-msdt:`, `search-ms:`, `smb:`, the app's own `app:` and image schemes, ...), UNC and drive paths, text that isn't an absolute URL (so a percent-encoded scheme), any link with a user name or password (`https://atlassian.net@evil.example/`), and anything over 8,192 characters.
- **`schemes`**: more a caller may open. Only `agents.open` passes any (`claude:`, `claude-cli:`, `codex:`), for links it builds itself, never ones read from text.

## Windows

- Every window (`windows/manager.ts`) runs with `contextIsolation`, `sandbox`, `webSecurity`, no `nodeIntegration` and no `webviewTag`, said explicitly; the page reaches main only through the preload bridge, and IPC is answered only for the app's own pages (`assertAppSender`).
- `hardenContents` (`windows/app-url.ts`): new windows are denied and their link goes to `app.openExternal`; navigating away from the app's own URL is prevented and goes there too; redirects away are prevented; a `<webview>` is never attached. `hardenEveryContents` (`windows/harden.ts`) applies it from `app.on('web-contents-created')`, so every web contents gets it the moment it exists: a window's, a view main makes (`WebContentsView`, none today), anything later. No window or view sets its own.
- Pages may ask only for the clipboard and full screen (`windows/permissions.ts`), in the default session and any other a web contents uses; packaged builds have no devtools; fuses turn off RunAsNode, `NODE_OPTIONS`, inspect flags and file:// privileges, and check the asar's integrity (`forge.config.mts`).
- CSP (`vite.renderer.config.mts`): scripts, styles, fonts and connections from the bundle only, with no `'unsafe-inline'` for either (dev's HMR alone needs it); images from it, `data:` and the two image schemes; no objects, frames, workers, `<base>` or form posts. React's `style={}` sets properties through the CSSOM, which the CSP doesn't govern; TipTap's own `<style>` is off (`injectCSS: false`), its rules in `RichTextEditor.module.css`. `e2e/privacy.spec.ts` fails on any CSP refusal while walking the pages, the editor and a dialog.

## The app's schemes

- `app://relay/` serves the bundle: GET only, one host, the path decoded and resolved under the bundle folder, and anything resolving outside it (`..`, encoded `%2e%2e%2f` or `%5c`, an absolute path, a NUL) refused.
- `jira-attachment://` answers only `<numeric id>/(thumb|full)` or `local:<uuid>/…`, only for a file Jira listed on a stored issue (or one held while writing), only PNG, JPEG, GIF, WebP, MP4 and WebM checked by their bytes, with `nosniff`. Cache files are named by that id, so no request names a path.
- `relay-capture://file/<uuid>` serves only a screenshot the browser bridge kept in `userData/captures` (each named by a fresh UUID, so no request names a path), only one that starts as a PNG, JPEG or WebP, served as that type, with `nosniff` and `no-store` ([plans/browser-bridge.md](plans/browser-bridge.md) › Captures). It's in the CSP's `img-src`.
- `jira-avatar://` carries a base64url avatar URL, fetched only from Atlassian's and Gravatar's hosts and cached under its SHA-256.

## Other apps and processes

- AI apps open by link only (`claude:`, `claude-cli:`, `codex:`, `https://chatgpt.com`), the prompt and folder percent-encoded: no process is spawned, so no text reaches a command line. The prompt holds an issue's summary from Jira; the app never sends it, the user reads it first.
- The Assistant's worker and Activity run only `git` and ripgrep, with `execFile` (no shell) and argument arrays, git with every config hook, pager, driver and transport turned off (`assistant/tools/run.ts`).

## Sign-in

The OAuth callback (`jira/callback-server.ts`) listens on `127.0.0.1:47823` only while a sign-in waits, takes the code only with the `state` it sent, and answers only a `Host` of the address the browser was sent to: a page elsewhere whose name now points at loopback (DNS rebinding) gets a 421 and the sign-in goes on. Any page can send the browser to the callback, so a request without the right `state` (a forged code, a forged `error`) gets a 400 and the sign-in goes on: only the real callback ends it. The browser then lands on a code-free page, so its history keeps no code. Atlassian has no PKCE, so the broker is what redeems a code; what limits a stolen one is in [auth-broker.md](auth-broker.md) › Trade-off.

## Settings that widen access

A window can change preferences (`settings.set`), MCP clients (`mcp.setClientAccess`) and plugins (`plugins.setAccess`), so a compromised page could otherwise open the app up without the user. Every command a window sends passes `askFromWindow` (`core/ipc-params.ts`, pure, unit-tested) before it runs; a change that widens what other apps or the model may reach, or points a credential somewhere else, waits for the user in a native dialog main draws (`core/bus-ipc.ts`), which no page can draw or click. Cancel leaves everything as it was.

- **Asks**: the MCP server on, or from read to read-write (`mcpMode`); MCP or Assistant writes without asking (`mcpAskBeforeWrite`, `assistantAskBeforeWrite` off); the Assistant's write tools (`assistantAccess` read-write); MCP clients searching Jira itself (`mcpAllowJql`); an MCP tool turned back on (`mcpDisabledTools`); the Assistant reading linked repositories (`useCode`); a new address for the OpenAI-compatible endpoint (`assistant.baseUrl`: its API key goes there), shown in the dialog; an MCP client set to read-write; a plugin turned on, or from read to read-write (`plugins.setAccess`, named in the dialog; never above what its manifest asks).
- **Never asks**: narrowing (turning any of these off or down), anything else, and main's own callers (menus, other commands, MCP tools, which have their own gating). Linked repositories never change from a window at all (`MAIN_ONLY_PREFERENCES`: the folder dialog picks them).
- **Not gated**: the Jira site and token (`jira.connectWithToken` needs the token itself, so it can't redirect a stored one), the calendar feed (its URL is the secret; nothing is sent to it), the MCP port (moving it opens nothing new).

## Tokens on the clipboard

An MCP client's token never reaches a window: `mcp.revealToken` copies the token, `mcp.copyConfig` and `mcp.addClient` / `mcp.regenerateToken` the config snippet holding it, each on the user's click, and a minute later the clipboard is cleared if it still holds that text (`features/mcp.ts` › `copySecret`). `e2e/privacy.spec.ts` checks secrets never reach the renderer.

## Updates

A release installs only if the owner's release key signed it ([updates.md](updates.md) › Signing).

- **Signed manifest**: each platform's `release-<platform>-<arch>.json` lists every uploaded file's name, size and SHA-256; `.sig` is its Ed25519 signature. The app holds the public keys (`RELEASE_PUBLIC_KEYS`, more than one while rotating) and checks the signature over the manifest's exact bytes, its version, platform and CPU, then each downloaded file, before anything installs (`updates/verify.ts`). A failure stops the update, and the Version row says why.
- **Downloads**: `https` on GitHub's release hosts only, every redirect checked before it's followed, into a fresh `.partial` file (never one left from before) that must reach exactly the signed size and SHA-256 before it takes its name (`updates/download.ts`).
- **Windows**: Squirrel installs only from a folder of the app's own under userData holding the checked `RELEASES` and package, not from a server.
- **macOS**: the checked zip gets the `com.apple.quarantine` flag before it's renamed, so Gatekeeper checks the app inside on first launch.
- **Publishing**: the publisher uploads nothing whose manifest isn't signed by a listed key or whose files differ from it, unless `RELAY_UNSIGNED=1` says so. The private key is encrypted with a passphrase and lives outside the repository (`npm run release:keygen` refuses a path inside it).
- **Until a key is listed** (`RELEASE_PUBLIC_KEYS` empty), updates install unchecked and the status says "unsigned build".

## Built-in models (experiment)

A Built-in model's file ([plans/builtin-model.md](plans/builtin-model.md)) comes only over https from Hugging Face (`huggingface.co`, `*.huggingface.co`, `*.hf.co`: its file hosts), every redirect checked before it's followed (`isModelHostUrl`), from a URL pinned to a repository commit, through `outbound.download` (demo mode records it). It lands in `<file>.partial`, which Pause keeps and Resume continues with a Range request; the whole file must reach exactly the pinned size and SHA-256 (the partial bytes are hashed again on resume) before it takes its name, so a file under its own name has always been checked. A checksum that doesn't match removes the partial file. The model runs only in the Assistant's utility process, never in main, and never builds native code on the user's computer (`build: 'never'`).

## MCP server

Bound to `127.0.0.1` only; every `/mcp` request needs a client's bearer token (compared in constant time); a `Host` other than `127.0.0.1:<port>` or `localhost:<port>` (DNS rebinding) and any `Origin` (a browser page) are refused before the token is read; writes need both the server and the client in read-write mode and are checked again when they run ([mcp-server.md](mcp-server.md) › Clients and security).

## Browser bridge

Relay's Chrome extension reaches Relay through a native messaging host ([plans/browser-bridge.md](plans/browser-bridge.md)): Chrome starts it only for our extension's id (the manifest's `allowed_origins`; the id is fixed by the extension's `key`), and it talks to Relay on a socket in `userData`, mode `0600`, so no port is open. On Windows it's a named pipe named after `userData`; Node can't set a pipe's access list, so it keeps Windows' default: full access for the user, administrators and the system, and read access for other accounts on the computer, so on a computer shared between accounts another one could open it to read. Setting the pipe's own access list (a native module) is the fix if Relay runs on shared machines. Installing it on Windows sets registry keys under `HKEY_CURRENT_USER` only, through `outbound.setRegistryValues` (`reg.exe` with an argument list, no shell; recorded in demo mode). The extension acts only on sites the user turned on, with Chrome's permission for each; Relay keeps no list and can't widen it. On a site that's on, any tool the page exposes with WebMCP can run: it's for development environments. Calling a page's tool is a `write` MCP tool, so only a read-write client gets it. A recording's HAR and console log redact secrets by default (credential headers, and any header, query parameter or JSON or form field named like a token, password, session or key; `shared/har.ts`) before they're written to the captures folder; a caller has to ask for `redact: false` to keep them, and only one that may write can (a read-write MCP client, the Assistant allowed to make changes); what the call returns and the capture shows (its address, the failed and slowest requests, the first console errors) is redacted either way. `browser.open` loads only an http or https link, through `checkWebLink` (`checkLink`, web schemes only): the parsed link goes to the extension, never the text as given.
