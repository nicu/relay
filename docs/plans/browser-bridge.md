# Browser bridge

Status: Built. Phases 1–3, and interaction, the per-site grant, screenshots to the model and captures on issues as [product-overhaul.md](product-overhaul.md) › Phase 7.

A Chrome extension (`extension/`) that connects Relay to pages open in the user's own Chrome. Relay hands an agent (an MCP client) the tools a page exposes with WebMCP, so it can act on a site the way the site meant: book a room on a booking site's staging, fill a form, walk a flow. Later phases add capture: screenshots, video walkthroughs, network logs as HAR, for reproducing bugs and showing new work.

For dev environments: the extension is off on every site until the user turns a site on, and once on, any tool the page exposes can run.

## Phases

1. **WebMCP bridge** (this phase): the extension, its native host, and the MCP tools to list tabs, read a page's tools, call one, wait for a page's tools, and a viewport screenshot.
2. Network and console (done): the debugger's `Network.*` with bodies, HAR export with noise filters and redaction (pure, in `src/shared`), console and exceptions.
3. Video (done): what a tab shows, recorded as MP4 while an agent, a script or the user acts on the page; started and stopped by Relay or the extension's popup.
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
- **The review is the confirmation step**: the extension can't know what a page's tools do, so `browser_page_call` has the effect `external`: only a Read & write caller gets it, and with Ask before changes on it waits for the user's OK in the review, like any change.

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

## Navigation and hand-off

- **Opening a page** (`browser.open { url, tab? }`, MCP `browser_open`): in the tab, or with none in a new one (`callAny`: the first connected browser, the tab named after its connection); only http(s) on a site the extension is on for, which the extension checks (`openable`). It waits for the page's tools (`browser_wait_for_tools`' wait) and returns them, so an agent starts a flow from the site's home or reaches a page no tool leads to. **Back** (`browser.back`, `browser_back`) the same.
- **Handing a step to the user** (`browser.waitForUser { tab, message, timeoutSeconds? }`, `browser_wait_for_user`): for what an agent mustn't or can't do (paying, 3-D Secure, a captcha, signing in). The tab comes to the front, its badge turns to an amber `!`, the popup shows **Your turn** with the message and **Done, carry on**, and Relay a sticky toast; it waits (every second) until the page moves on (another URL, or other tools), the user presses Done (`handoffDone`), or the time is up (600 s by default, 1,800 at most), then clears the badge and returns the page's tools and what ended it (`page changed`, `done`, `timed out`).
- **Room for a flow in the Assistant**: a turn with the browser tools while a tab is on a site that's on (`browserTabs`, store `browser.status`) gets 30 steps (`BROWSER_STEPS`; a plain question 5) and 30 minutes (`BROWSER_TURN_MS`; else `TURN_MS`, 10), so a booking that waits on the user's payment finishes in one turn.

## Interaction (phase 4)

Overhaul Phase 7's first part (docs/plans/product-overhaul.md):

- **See**: `snapshot` (`browser.snapshot`, MCP `browser_snapshot`) reads the page's accessibility tree with the debugger (`Accessibility.getFullAXTree`) and makes it an outline (`axOutline` in `src/shared/page-snapshot.ts`, pure and tested): a line per element that means something (role, name, value, states such as `checked` or `disabled`), indented by depth, grouping elements standing aside for their children, text as `- text "…"`, each element with its ref, its backend DOM node (`[ref=12]`); cut at `SNAPSHOT_MAX` (24,000 characters, `cut` says so).
- **Act**: `act` (`browser.act { tab, act }`, `PageAct`) is trusted input through the debugger (`extension/src/act.ts`), so the page can't tell it from the user's: `click` (scrolled into view, the element's middle, `Input.dispatchMouseEvent` moved, pressed, released), `type` (clicked, focused, `Input.insertText`, `submit` presses Enter), `key` (`keyStroke`: Enter, Tab, Escape, the arrows, one character…), `scroll` (a wheel on the element or the viewport's middle), `hover`. Each answers the snapshot after, once the page settles 400 ms. A ref the page no longer has says to take a snapshot again. MCP: `browser_click`, `browser_type`, `browser_press_key`, `browser_scroll`, `browser_hover`, effect `browser`.
- Only on a site the extension is on for, as every call; the session is the tab's shared one (`holding`), so a recording keeps running.
- **Asked once per site** (the `browser` effect, `shared/access.ts`): acting in a tab (`browser.act`, `open`, `back`, `recordStart`, `videoStart`) needs Read & write, and with Ask before changes on, the first call on a site waits in the review as "Let <assistant> act on <site>" (`browser.allowSite { host, then }`); approving it adds the site to `browserSites` (main-only, the account's) and runs the call, and later calls there run at once. Settings › Access lists the sites with Remove (`browser.forgetSite`). One list for every AI assistant, as their level is one. A page's own tool (`browser_page_call`) stays `external` and asks every time, since it does what the site's code decides. Plugins reach none of it (`LEFT_OUT_REASONS.browser`).

## Network and console (phase 2)

- **Recording** (`browser.recordStart` / `browser.recordStop`, MCP `browser_record_start` / `browser_record_stop`): the extension attaches to the tab's debugger and turns on Chrome's `Network`, `Runtime` and `Log` domains (`extension/src/record.ts`) until stopped: every request with its headers (the extra-info headers, cookies included, merged in), request body up to 64 KB, response, timing, size, redirects as their own hops, failures; with `bodies`, text responses' bodies (JSON, HTML, XML, text; not scripts or styles), up to 512 KB each and 20 MB in all; console messages, uncaught exceptions with their stack, and Chrome's own log (a failed load, a CSP violation). At most 3,000 requests and 2,000 console lines (`overflow` counts the rest). A recording ended by Chrome (the tab closed, its debugging bar's Cancel) keeps what it had and says why (`ended`).
- **One debugger session per tab** (`extension/src/debuggee.ts`): a recording and the screenshots taken while it runs share it (Chrome allows one), let go when the last is done.
- **The HAR is Relay's** (`shared/har.ts`, pure): `toHar` makes HAR 1.2 (timings from Chrome's ResourceTiming, `_resourceType`, `_error`), leaving out noise (`NOISE`; `DEFAULT_NOISE`: analytics and trackers by host, images, fonts, media, CORS preflights, data/blob URLs, extensions'), `exclude` patterns (a part of the URL, or `/regex/`) and hosts outside `only`; and redacts secrets unless `redact: false`: credential headers (Authorization, Cookie, Set-Cookie, API keys, CSRF tokens) and any header, query parameter or JSON/form field named like one (token, secret, password, session, api key, signature, card number, CVV…), plus `redactNames`, and a URL's own login. `recordingSummary` is what an agent gets back: requests kept, what was left out by why, failed requests (errors, 4xx, 5xx) and the slowest as `POST /api/book → 500 (812ms)` lines, console errors and warnings with the first errors' text.
- **Kept as a capture** (`kind: 'recording'`): `<uuid>.har`, `<uuid>.console.json` (redacted the same way) and the record. In the chat it's a file tile, `Network log · 34 requests · 2 failed · 1 error`, its failures as rows under the tool call; a click opens the HAR in its app (or shows it in Finder when none does), its menu shows the file. Browser tabs say `recording` while one runs.

## Video (phase 3)

- **Recording** (`browser.videoStart` / `browser.videoStop`, MCP `browser_video_start` / `browser_video_stop`, the popup's **Record video** / **Stop**): Chrome's screencast (`Page.startScreencast`, JPEG frames as the page repaints, each acknowledged) through the tab's debugger session, so no click is needed to start it (unlike `tabCapture`) and it runs beside a network recording and screenshots (`extension/src/video.ts`). Independent of network recording. Up to `maxWidth` × `maxHeight` (1280) at `fps` (30); 10 minutes at most (`MAX_VIDEO_SECONDS`), then it stops itself.
- **Encoding in the extension, nothing added**: the offscreen page (`offscreen.html`, `chrome.offscreen`, reason `BLOBS`) draws each frame on a canvas as it comes and records the canvas with Chrome's own `MediaRecorder` (`canvas.captureStream`), in real time, so a pause holds its frame as long as it lasted: MP4 (H.264, `video/mp4;codecs=avc1…`) where Chrome can, WebM where it can't (Chromium without its H.264 encoder), at 2.5 Mbps (a minute is about 20 MB at most). The first frame sets the size (even, as H.264 wants); a later frame of another size is fitted to it.
- **Handed over in chunks**: stopping leaves the file in the offscreen page; Relay takes it with `videoChunk` calls of 4 MB each (the last one lets it go), so no message carries a whole video. A video the browser stopped (the popup, the time limit, the tab closing) is announced with `videoReady`, and Relay takes it the same way and toasts `Saved a 0:42 · 1280×720 · 3.1 MB video of …` with **Open**.
- **Kept as a capture** (`kind: 'video'`, `<uuid>.mp4` or `.webm`, checked by its first bytes, `videoFormat`): a video tile in the chat, `Video · 0:42 · 1280×720 · 3.1 MB`; a click opens it in the system's player. Browser tabs say `video` while one records.
- **The popup** shows Record video on a site that's on while Relay is connected (the video is kept there), and Stop with the time while one runs.
- Only a tab on screen paints, so a hidden tab's video holds its last frame until it's shown again. No audio, no overlays.

## Captures

- **What a screenshot takes** (`ShotArea`, `extension/src/capture.ts`): what the tab shows by default; the whole page (`fullPage`) in one capture, as DevTools' "Capture full size screenshot" takes it (`Page.captureScreenshot` with `captureBeyondViewport` and `fromSurface`, no clip): nothing is scrolled to take it, Chrome stretches the viewport to the page's height to paint it, which leaves the page at its top, so the scroll is put back after; content that only loads when scrolled to isn't there; or one element, by CSS `selector` or by `text` (the smallest element showing those words, `elementBox` in the page), scrolled to, clipped, and the scroll put back, so an agent that can't read the page's markup can still name one. Every capture waits half a second first: Chrome's "started debugging" bar resizes the page a moment after attaching, and a page captured mid-resize repeated its first screen down the picture (stitching screens was tried, and dropped once the wait fixed the one capture). The capture records its `area` and `target`.
- **Encoding** (`format`, `quality`, `shotEncoding`): PNG (lossless), JPEG or WebP at a quality (85 by default). A whole page is WebP unless asked (as PNG at the screen's 2× one ran to 43 MB); what shows and an element are PNG. The folder keeps each in its own format (`<uuid>.png` / `.jpg` / `.webp`, checked by its first bytes, `pictureFormat`); Copy Screenshot puts a PNG on the clipboard.
- An MCP client gets the picture in its format up to 8,000px a side (Claude's limit, `pictureSize` reads PNG, JPEG and WebP headers); a taller one comes as its `path` only.

- `browser.screenshot` keeps each picture in `userData/captures` (`<uuid>.png`, and `<uuid>.json` with the tab's URL, title and time; the folder `0700`, files `0600`), on this computer only (`browser/captures.ts`). It returns the capture and its file.
- The app draws one through `relay-capture://file/<uuid>` (`shared/captures.ts`), served only for an id the folder holds and only as a PNG (docs/security.md › The app's schemes).
- **The Captures page** (`captures`, ⌘K and Go › Captures, `nav.captures`; not in the sidebar; `CapturesPageContainer`, the Errors page's shape): every capture, newest first (query `captures`, topic `captures`, the app's folder whichever account shows, `CaptureHub` on `AppContext`), the header's filter by kind (All, Screenshots, Videos, Network), each row its kind's icon, `Video · page title`, its details, who took it (`by`: the MCP client's name, `Relay Assistant`, or `You, in the extension`) and its age (`CaptureRowPresenter` on `ListRow`, `capture-row`, `data-kind`). Keys and selection as Errors': ↵ opens, ⌘C copies a screenshot, ⌘⌫ deletes the selected; ⌘K's selection commands (`captures.openSelected`, `revealSelected`, `copySelected`, `deleteSelected`; `SelectionKind` `capture`); the row's menu. The header's menu shows the folder (`captures.showFolder`).
- **Its panel** (`CapturesPanelContainer` on `PagePanelContainer`): the picked capture's picture (`AttachmentImage`, a click opens it), its video playing in place (`VideoPlayer`; `relay-capture:` serves videos a byte range at a time, so it seeks), or a recording's failed requests, console errors, slowest requests and what was left out (the summary kept in its record), then its facts (when, page, taken by, details); Open, Show in Finder, Copy (a screenshot) and Delete on the header's toolbar.
- **Deleting** (mutation `captureDelete`, an undo step from a window): the files move to the folder's `deleted/`; ⌘Z brings them back; when Relay quits (or next starts, after a crash) what's there goes to the system's Trash (`outbound.trash`).
- The demo seeds one capture of each kind (`demo/captures.ts`); `e2e/flows/captures.spec.ts` walks the page.
- In the Assistant's chat, a screenshot's tool call reads as its picture, the attachments' tile (`turn-call-capture`, `callResult`'s `capture` part); the answer shows its tiles under the folded `› N tool calls` row too. A click opens it in the system's viewer (`browser.openCapture`); its menu copies it (`browser.copyCapture`) or shows the file (`browser.revealCapture`).
- The Assistant's model sees it when it takes pictures in a tool's result (Claude's API, `seesPictures`): the picture goes beside the result's text, up to 5 MB. Any other model, or a larger picture, is told the picture is the user's and mustn't be described, linked or drawn, and gets the page's outline instead (`browser_snapshot`), since a model left guessing invents what it shows (`answerDataTool`, `data-tools.ts`). MCP clients get the picture itself, with the file's `path`.
- **On an issue** (`captures.attach { id, key }`, MCP `attach_capture`, effect `jira`; the Captures page's Attach to issue… in the row menu, ⌘K and the panel's toolbar, `captures.attachSelected`, picking from the issue menu links use): the capture's files go to the issue through the outbox as any attachment (`issueAttachmentAdd`, an undo step from a window), named by kind and time (`captureAttachment`: `screenshot 2026-11-27 14-05-09.png`, a recording's `network ….har` and `console ….json`, `video ….mp4`). A recording that kept its secrets (`unredacted`) is refused. Captures stays a page.

## Tests

- Unit: site rules (`browser-sites.test.ts`), native framing and the host's piping (`host.test.ts`), the bridge with a fake extension on a socket (`bridge.test.ts`), the manifests and launcher (`install.test.ts`), the MCP tools' names and modes.
- `extension/demo/booking.html`: a small booking flow (search, pick a room, guest details, confirm) registering WebMCP tools, to try the whole path by hand.
- End to end in a real Chrome (`e2e/flows/browser-extension.spec.ts`, after `npm run extension`, which `test:e2e` runs): the built extension in Playwright's Chromium, the built native host, and a `BrowserBridge` in the test in Relay's place, on the demo page served on loopback. The host's manifest goes in Chromium's own profile (it reads native hosts from there) and the launcher points the host at the test's socket (`RELAY_BROWSER_SOCKET`), so the user's Chrome and Relay are untouched. The test's copy of the extension is allowed loopback up front, since Chrome's prompt to turn a site on is a click no test can make. It checks: the tab reported, opening a page in it and in a new tab, Back, a site that's off and a non-web URL refused, the hand-off's badge, a video (MP4 or WebM, handed over in chunks, the tab marked while it records), a recording (console, a POST's redacted headers, query and body, its response body, analytics left out, a screenshot taken while it records), a viewport, full page (WebP, the scroll put back) and element shot, a missing element said as such, a site turned off refused; and, when that Chromium has WebMCP on, the page's tools read and run.

## Trying it

1. `npm run extension`, then in Chrome (150+, WebMCP on: its origin trial or `chrome://flags/#enable-webmcp-testing`) open `chrome://extensions`, turn on Developer mode and **Load unpacked** `extension/dist`. Its id is `nnbhaodhgbaofbpflgccdabgmpnkocdl`.
2. In Relay, ⌘K › **Connect Chrome Extension**. Reload the extension once so it starts the host.
3. Serve the demo: `python3 -m http.server 8765 --directory extension/demo`, open `http://localhost:8765/booking.html`, and turn the extension on for `localhost` from its toolbar button (the badge shows the page's tool count).
4. From an MCP client set to read-write: `browser_tabs`, then `browser_page_call` with `search_rooms`, `select_room`, `enter_guest_details`, `confirm_booking` (which navigates; the result carries the confirmation page's `get_booking`).

A screenshot goes through Chrome's debugging protocol (`chrome.debugger`, `Page.captureScreenshot`) on a tab the extension may touch: `captureVisibleTab` wants every site's permission. Chrome shows its "started debugging this browser" bar for the moment it takes; DevTools open on the tab refuses it.
