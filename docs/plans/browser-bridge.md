# Browser bridge

A Chrome extension (`extension/`) that connects Relay to pages open in the user's own Chrome. Relay hands an agent (an MCP client) the tools a page exposes with WebMCP, so it can act on a site the way the site meant: book a room on a booking site's staging, fill a form, walk a flow. Later phases add capture: screenshots, video walkthroughs, network logs as HAR, for reproducing bugs and showing new work.

For dev environments: the extension is off on every site until the user turns a site on, and once on, any tool the page exposes can run.

## Phases

1. **WebMCP bridge** (this phase): the extension, its native host, and the MCP tools to list tabs, read a page's tools, call one, wait for a page's tools, and a viewport screenshot.
2. Network and console: the debugger's `Network.*` with bodies, HAR export with noise filters and redaction (pure, in `src/shared`), console and exceptions.
3. Video walkthroughs: `tabCapture` into an offscreen `MediaRecorder` (webm), a cursor, click and caption overlay.
4. Full-page and element screenshots, page interaction beyond WebMCP (accessibility snapshot, trusted input).
5. Captures attached to issues through the outbox.

## Pieces

```
 MCP client ──MCP──► Relay main ──unix socket──► relay-browser-host ──native messaging──► extension ──scripting──► page
                    features/browser.ts          (Relay --browser-host)                  service worker          document.modelContext
```

| piece       | where                           | what it does                                                                                                                                                     |
| ----------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Protocol    | `src/shared/browser.ts`         | the messages between Relay and the extension, the tab and tool shapes, store `browser.status`, the extension's id and the host's name                            |
| Site rules  | `src/shared/browser-sites.ts`   | the extension's allow and block list: which rule decides a host (pure, tested)                                                                                   |
| Native host | `src/main/browser/host.ts`      | `Relay --browser-host` (dev: `browser-host.cjs` under `ELECTRON_RUN_AS_NODE`): native messaging's length-prefixed JSON on stdio ↔ newline JSON on Relay's socket |
| Install     | `src/main/browser/install.ts`   | the host's manifest for each Chromium browser found, and the launcher script it names, written through `context.outbound` (recorded in demo mode)                |
| Bridge      | `src/main/browser/bridge.ts`    | the socket server in `userData` (`browser.sock`, a named pipe on Windows), its connections, calls with ids and time limits, the tabs each extension reports      |
| Feature     | `src/main/features/browser.ts`  | store `browser.status`, commands `browser.install`, `browser.tabs`, `browser.pageTools`, `browser.pageCall`, `browser.waitForTools`, `browser.screenshot`        |
| MCP tools   | `src/main/mcp/tools/browser.ts` | `browser_tabs`, `browser_page_tools`, `browser_page_call`, `browser_wait_for_tools`, `browser_screenshot`                                                        |
| Extension   | `extension/`                    | Manifest V3: service worker, popup, options page. Built by `vite.extension.config.mts` to `extension/dist`, loaded unpacked                                      |

## Access: the extension's

- **Off on every site** until turned on. The popup turns on (or off) the tab's **host** (`booking.staging.acme.com`) or its **domain and every subdomain** (`*.acme.com`). The options page lists every rule.
- A rule is `{ pattern, on }`: `host` or `*.domain`. The most specific rule decides (an exact host over a wildcard, a longer wildcard over a shorter one), so `*.acme.com` on with `admin.acme.com` off works. No rule: off.
- Turning a site on asks Chrome for that site's permission (`optional_host_permissions`), so Chrome itself keeps the extension off every other site. Turning the last rule for it off removes the permission.
- The toolbar icon says it: no badge when off, the number of tools when on.
- Relay keeps no list. A call for a tab on a site that's off is refused by the extension, saying so.
- **No confirmation step**: the extension can't know what a page's tools do, and it's for dev environments. The MCP tools that call a page are `write` tools, so only a client set to read-write gets them.

## Transport

- Chrome starts the host when the extension calls `connectNative('com.relay.browser')`; the port keeps the service worker alive. The host connects to Relay's socket, and retries every two seconds while Relay isn't running, telling the extension so (`{ type: 'relay', connected }`).
- The socket is in `userData`, the user's own folder, mode `0600`. The host's manifest names only our extension's id (`allowed_origins`); the id is fixed by the `key` in `manifest.json`.
- Install: ⌘K › **Connect Chrome Extension** (`browser.install`, `browser/install.ts`) writes a launcher in `userData` that starts Relay as the host, and the manifest naming it, for every Chromium browser found (Chrome, Chrome Canary, Chromium, Brave, Edge). macOS and Linux: the manifest in each browser's `NativeMessagingHosts` folder, the launcher a shell script (`browser-host`: `exec <Relay> --browser-host`). Windows: one manifest in `userData`, named by a registry key per browser under `HKEY_CURRENT_USER\\Software\\…\\NativeMessagingHosts\\com.relay.browser` (Canary reads Chrome's; `outbound.setRegistryValues`, `reg.exe` with an argument list), the launcher a batch file (`browser-host.cmd`), and Relay listens on a named pipe.
- Messages, Relay → extension: `{ type: 'call', id, method, params }`; extension → Relay: `{ type: 'hello', version }`, `{ type: 'tabs', tabs }` (on every tab change), `{ type: 'reply', id, ok, result | error }`.

## WebMCP

Only what Chrome provides (Chrome 150+, where `document.modelContext` replaced `navigator.modelContext`; before 155 a tool's input goes as JSON text, which `runPageTool` falls back to; the WebMCP origin trial or `chrome://flags/#enable-webmcp-testing`), nothing added to the page:

- `document.modelContext.getTools()` lists the page's tools (`name`, `title`, `description`, `inputSchema`, `annotations`).
- `document.modelContext.executeTool(tool, input)` runs one; it resolves to the tool's result as a string, or `null` when the tool navigated.
- The service worker runs both in the page's own world (`chrome.scripting.executeScript`, `world: 'MAIN'`), so no content script stays in the page.
- After a call, the result carries the page's tools again (or, after a navigation, waits for the new page's), so an agent sees the next step's tools without asking.

## Captures

- **What a screenshot takes** (`ShotArea`, `extension/src/capture.ts`): what the tab shows by default; the whole page (`fullPage`), taken as a person would see it, a screen at a time, scrolled and stitched on a canvas at one pixel per CSS pixel: first a pass down the page and back (what loads as it's reached loads, the page takes its final length), transitions and animations off and scrollbars hidden (`Emulation.setScrollbarsHidden`); each screen measured as it's taken, since Chrome's "started debugging" bar shrinks the screen just after attaching (measured once, the seams fell in the wrong places); what stays put (a fixed or sticky header) hidden after the first screen; everything put back after, up to 16,000px tall (`cut` past that). A page that scrolls inside a box of its own (an app shell) is stepped through that box, the parts around it taken once. Asking Chrome to paint past the viewport (DevTools' "Capture full size screenshot", `captureBeyondViewport`) repeated the first screen down the picture on a real page, with or without a clip. Or one element, by CSS `selector` or by `text` (the smallest element showing those words, `elementBox` in the page), scrolled to, clipped, and the scroll put back, so an agent that can't read the page's markup can still name one. The capture records its `area` and `target`.
- **Encoding** (`format`, `quality`, `shotEncoding`): PNG (lossless), JPEG or WebP at a quality (85 by default). A whole page is WebP unless asked (as PNG at the screen's 2× it ran to 43 MB); what shows and an element are PNG. A stitched page's screens are taken lossless and encoded once. The folder keeps each in its own format (`<uuid>.png` / `.jpg` / `.webp`, checked by its first bytes, `pictureFormat`); Copy Screenshot puts a PNG on the clipboard.
- An MCP client gets the picture in its format up to 8,000px a side (Claude's limit, `pictureSize` reads PNG, JPEG and WebP headers); a taller one comes as its `path` only.

- `browser.screenshot` keeps each picture in `userData/captures` (`<uuid>.png`, and `<uuid>.json` with the tab's URL, title and time; the folder `0700`, files `0600`), on this computer only (`browser/captures.ts`). It returns the capture and its file.
- The app draws one through `relay-capture://file/<uuid>` (`shared/captures.ts`), served only for an id the folder holds and only as a PNG (docs/security.md › The app's schemes).
- In the Assistant's chat, a screenshot's tool call reads as its picture, the attachments' tile (`turn-call-capture`, `callResult`'s `capture` part); the answer shows its tiles under the folded `› N tool calls` row too. A click opens it in the system's viewer (`browser.openCapture`); its menu copies it (`browser.copyCapture`) or shows the file (`browser.revealCapture`).
- The model never sees it: its result says the picture is shown to the user and that it mustn't describe, link or draw it (`data-tools.ts`), since a model left guessing invents an image link. MCP clients get the picture itself, with the file's `path`.
- Later: recordings and HAR files in the same folder, a Captures list, attaching one to an issue.

## Tests

- Unit: site rules (`browser-sites.test.ts`), native framing and the host's piping (`host.test.ts`), the bridge with a fake extension on a socket (`bridge.test.ts`), the manifests and launcher (`install.test.ts`), the MCP tools' names and modes.
- `extension/demo/booking.html`: a small booking flow (search, pick a room, guest details, confirm) registering WebMCP tools, to try the whole path by hand.
- End to end in a real Chrome (`e2e/flows/browser-extension.spec.ts`, after `npm run extension`, which `test:e2e` runs): the built extension in Playwright's Chromium, the built native host, and a `BrowserBridge` in the test in Relay's place, on the demo page served on loopback. The host's manifest goes in Chromium's own profile (it reads native hosts from there) and the launcher points the host at the test's socket (`RELAY_BROWSER_SOCKET`), so the user's Chrome and Relay are untouched. The test's copy of the extension is allowed loopback up front, since Chrome's prompt to turn a site on is a click no test can make. It checks: the tab reported, a viewport, stitched full page (WebP, 1×, the scroll put back) and element shot, a missing element said as such, a site turned off refused; and, when that Chromium has WebMCP on, the page's tools read and run.

## Trying it

1. `npm run extension`, then in Chrome (150+, WebMCP on: its origin trial or `chrome://flags/#enable-webmcp-testing`) open `chrome://extensions`, turn on Developer mode and **Load unpacked** `extension/dist`. Its id is `nnbhaodhgbaofbpflgccdabgmpnkocdl`.
2. In Relay, ⌘K › **Connect Chrome Extension**. Reload the extension once so it starts the host.
3. Serve the demo: `python3 -m http.server 8765 --directory extension/demo`, open `http://localhost:8765/booking.html`, and turn the extension on for `localhost` from its toolbar button (the badge shows the page's tool count).
4. From an MCP client set to read-write: `browser_tabs`, then `browser_page_call` with `search_rooms`, `select_room`, `enter_guest_details`, `confirm_booking` (which navigates; the result carries the confirmation page's `get_booking`).

A screenshot goes through Chrome's debugging protocol (`chrome.debugger`, `Page.captureScreenshot`) on a tab the extension may touch: `captureVisibleTab` wants every site's permission. Chrome shows its "started debugging this browser" bar for the moment it takes; DevTools open on the tab refuses it.
