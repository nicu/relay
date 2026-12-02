# MCP server

The app exposes its data and actions to LLM apps (Claude Code, Claude Desktop, Codex and the ChatGPT desktop app, Cursor, ...) as a Model Context Protocol server hosted in the main process. The MCP server is **another client of the data layer and the command bus**, beside the renderer: it reads local SQLite, works offline, and changes data only through the same mutations and main-host commands the UI uses. Read [data-layer.md](data-layer.md) and [commands.md](commands.md) first.

## Topology

```
 Claude Code / Codex / Cursor ──HTTP──► 127.0.0.1:<port>/mcp ─┐
 Claude Desktop ──stdio──► mcp-bridge ──HTTP──────────────────┤
                                                      ▼
 main process   mcp/        transport, auth, clients, approvals, tools
                  │ by name
                data/ (queries, mutations) · commands (main host)  ◄── renderer
```

- `src/main/mcp/` is a thin adapter. A tool calls a query, a mutation or a main-host command by name. It never imports `db/`, `sync/` or `jira/`, and never writes SQL. When a tool needs data no query provides, the query is added to the registry, and the renderer gets it too.
- Window-host commands (navigation, panels, selection) are not exposed: they move a window, not data.
- MCP writes are never recorded on the undo stack ([commands.md](commands.md#undo-and-redo)).

## Transport

- Streamable HTTP via `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`, stateless: a fresh transport per request, no session ids), on a Node `http` server bound to `127.0.0.1` only. The default port is `47824` (`47823` is the OAuth callback), and it can be changed in Settings.
- **stdio bridge** (`mcp-bridge`): for clients that only start local processes (Claude Desktop). A small script shipped unpacked with the app, run by the app's own binary with `ELECTRON_RUN_AS_NODE=1`. It proxies stdio to the HTTP endpoint. Its config entry carries the client's token, and it reads the port from a file in `userData` (`mcp.json`) that main writes when the server starts. When the app isn't running, every call fails with "Open Relay to use its tools."
  - The port file is `{ port, pid, key }`, readable by the user only (mode `0600`): `pid` is the app's main process and `key` a fresh random secret per listen. Main removes it when the server stops or the app quits, and on startup when its `pid` no longer runs (a crash).
  - Before the token leaves, the bridge checks that `pid` still runs (`process.kill(pid, 0)`) and that the server knows `key`: it posts a random nonce to `/proof` (header `x-relay-nonce`, no token) and expects `x-relay-proof: HMAC-SHA256(key, nonce)` back, once per port file. A process that took the port of an app that crashed fails the check and never sees the token; the bridge says so instead of sending it.

## Accounts

Relay may hold several Jira accounts and shows one at a time (docs/plans/multi-account.md); only the shown one is open. MCP clients don't know about accounts: **each client belongs to exactly one**.

- **The server is the app's** (`registerMcpServer`, `features/mcp.ts`): one port, one port file, whichever account is shown. The open account attaches its tools to it (`registerMcp`), and a switch swaps them without restarting the server. It listens while the shown account has its server on (`mcpServer`), reads each client's level on every request, and restarts only when the port changes.
- **A client is bound to the account shown when it was added**: `mcp_clients` is in `userData/app.db`, each row with its `account` (key) and one `access`. Its calls run only while Relay shows that account; otherwise every call is refused, naming both sites: `Relay is showing personal.atlassian.net; this client is for work.atlassian.net. Switch to it in Relay first.` Between a switch's close and open, a call hears that no account is open. No call ever runs against an account other than the client's own.
- **Settings › Access lists and manages the shown account's clients only**; adding one binds it to the shown account. The same app can be added in two accounts: two clients, each with its own token. A client's config names the server after its site (`mcpServerName`: `relay-work` for work.atlassian.net), so the AI app's config shows which account it reaches.
- Tools are the same for every account; none takes an account.
- **Migration**: the clients an account's own database held (before clients were the app's) move to app.db on its first open, bound to it with their token and access. **Remove all data** removes that account's clients and their tokens.

## Clients and security

- **One token per client**, which belongs to one account (see Accounts). Settings › Access › **Add client** picks Claude Code, Claude Desktop, Codex / ChatGPT, Cursor or Other. The pick decides the config snippet and is the client's label, which can be renamed.
  - Main generates 32 random bytes per client and keeps them in the OS credential store; SQLite holds only the client row (id, kind, label, created, last used, and the `clientInfo` name and version it reported).
  - A token leaves main only as the result of an explicit user action, and only to the clipboard, never to a window: `mcp.copyConfig` (the config snippet) and `mcp.revealToken` (the token alone). Either is cleared from the clipboard after a minute if it's still there.
  - Each client can be revoked or have its token regenerated on its own.
  - **Every AI assistant has one level**: Relay's Assistant and every MCP client share `assistantAccess`, Off, Read or Read & write, set once in Settings › Access (giving more from a window asks first in a dialog main draws, [security.md](security.md) › Settings that widen access). The server reads it per request (`McpHttpOptions.level`), so a change takes effect at once. When they first shared it (Nov 2026) main set it to the lowest the Assistant and the account's clients had (`sharedAssistantLevel`, marker `assistantsShareAccess`), so none got more; a client turned off before stays off on its own (`access: 'off'`, its line says so; Remove is the way back). There is no server level: the server is only On or Off.
- Every request passes all of these before it reaches the SDK:
  - `Authorization: Bearer <token>` matching a client;
  - `Host` must be `127.0.0.1:<port>` or `localhost:<port>`;
  - an `Origin` header is rejected (MCP clients send none; a browser page does).
- A body over 4 MB answers `413`, and a JSON-RPC batch of more than 20 messages `400`.
- Failed auth answers `401` with no detail, and is logged without the token.
- Tools return shared models only: never credentials, `raw` payloads or secrets.

## Modes and approval

Preferences in `app.preferences` (Settings › Access rows, changed with `settings.set`, never by MCP). "Ask before changes", "Allow Jira searches" and the tool list apply to the Assistant and every client alike:

| preference         | values                        | default |
| ------------------ | ----------------------------- | ------- |
| `mcpServer`        | on / off (no listener)        | off     |
| `mcpPort`          | 1024–65535                    | `47824` |
| `askBeforeChanges` | on / off                      | on      |
| `allowJiraSearch`  | on / off                      | off     |
| `disabledTools`    | tool names switched off       | none    |
| `assistantAccess`  | `off` · `read` · `read-write` | `read`  |

Each tool's mode is its effect, and each tool declares it where it is defined (`tool({...})` in `src/main/mcp/tools/shared.ts`); no table lists tools by name. A tool that calls a mutation or main command names it in `calls`, and its effect is derived from those, the strongest (`callEffect` in `src/shared/reach.ts`); `writeOrAsk` asks by the effect of the call it makes and refuses one its tool doesn't name. Only tools that call nothing with an effect (reads, the browser's) or do less than what they call (`create_issue_draft`: a draft stays in Relay) state their own `effect`, which wins over the derived one; a tool with neither can't be built. The same definition says why the Assistant doesn't get a tool (`assistantLeftOut`: the rule writes, `proposes`) and whether it also needs Allow Jira searches (`jiraSearch`: `search_jira`). The built toolset is exactly the tools of `MCP_TOOL_GROUPS` (`src/main/mcp/__tests__/tool-access.test.ts`); the Assistant's own `propose_rule`, never served here, states its effect where it's built. The effect decides who sees the tool (it isn't listed otherwise), who may call it (the builder refuses before it runs, even a tool called unlisted), and whether it asks first:

| effect     | what it does                                                                    | level        | asks first  |
| ---------- | ------------------------------------------------------------------------------- | ------------ | ----------- |
| `read`     | reads                                                                           | Read         | no          |
| `draft`    | makes what stays in Relay until the user keeps it: drafts, proposed change sets | Read         | no          |
| `local`    | changes Relay's own state, never Jira: Inbox marks, tabs, timers, decisions     | Read & write | no          |
| `setup`    | changes what decides later, or the user's records: rules, skills, chats         | Read & write | yes         |
| `jira`     | changes Jira through the outbox                                                 | Read & write | yes         |
| `external` | acts outside Relay, for real: a page's own tool (`browser_page_call`)           | Read & write | yes         |
| `browser`  | acts in a tab of the user's browser: opens, goes back, clicks, types, records   | Read & write | once a site |

- A Read client gets the `read` and `draft` tools; Read & write gets them all. `set_field`, `set_fields`, `assign_issue`, `add_comment`, `link_issues` and `unlink_issues` are `jira`: on a draft issue (`D-…` (D-1, D-2)) they run at once, never asking, since a draft reaches Jira only when published, but only for a client that may write.
- `allowJiraSearch` gates `search_jira`, which queries Jira with the user's account beyond what the app has stored. Off, the tool isn't listed and refuses if called; `search_issues` covers the stored issues.
- `disabledTools` lists the tools nobody gets, by name, so a tool added later starts on. The server reads it on every request and leaves those tools out of the list it registers, so they can't be called either; the Assistant leaves them out too.
- Main publishes the store `mcp.status`: `{ listening, port, error?, clients[], tools[] }`; `tools` is every tool's name, effect and the first sentence of its description, for Settings.
- **Approval**: with `askBeforeChanges` on, a call `shouldAsk` (`src/shared/asking.ts`) says asks goes through approval (`writeOrAsk`): one with more than `MANY_TARGETS` targets whatever it does; else one whose effect asks (`EFFECT_ASKS`: `setup`, `jira`, `external`, `browser`), unless it only touches what this caller made and Jira hasn't got yet (`ownedByRun`: a comment or worklog it added, still `pending`; the registry, `RunMade`, also takes what an approved request made, by `onApproved`). A `browser` call asks once per site: on a site in `browserSites` it runs at once; on another, `writeOrAsk` stores it as `browser.allowSite { host, then }` with the summary `Let <client> act on <site>: …`, so approving it adds the site (`siteOf` the tab's URL: its host, without `www.`) and runs the call. Settings › Access lists the sites, each with Remove (`browser.forgetSite`). The page's own tool, `external`, asks every time.
  - The tool doesn't run. It creates a **request** that waits in Relay's review, never Inbox (which holds Jira issues only): query `mcpRequests` (topic `requests`, `usePendingMcpRequests`), oldest first, beside the change sets. Its review opens at once in the main window, and while Relay isn't in front a notification names it and the dock bounces until it is (docs/plans/notifications.md › Asks). The sidebar's `N to review` counts what still waits, with the change sets, and it, ⌥⌘A and ⌘K › Review Proposed Changes open the review dialog (`changes.review`), which steps through both kinds, oldest first.
  - In the dialog a request reads as a sentence naming the client and a readable summary ("Claude Code wants to turn off rule “Blocked”"), then its client, tool, summary, the rules it would replace and its Details (`McpRequestReviewContainer` › `McpRequestPresenter`, in the frame change sets use, `ReviewDialogPresenter`). ↵ approves; Esc or × closes, deciding nothing. A request that can't be decided (expired, already decided) stays, saying why.
  - The tool returns at once with `{ status: 'pending', requestId }` and a message that the request waits in Relay's review ("N to review" at the foot of its sidebar), and `get_request { id }` reports `pending`, `approved` (with the result), `denied` or `expired` (after 24 hours).
  - **Approve** (`mcpRequestApprove`) runs the stored call as a user action (undoable: the undo puts the request back and opens its review again, `changes.review { id }`), announcing `requests` and the stored write's own topics; a stored command announces its own as it runs, and `requests` again when its outcome lands; **Deny** (`mcpRequestDeny`) discards it. Removing a client denies its pending requests.
  - **Change sets** are the other way to write from text a client read: `propose_changes` never writes, whatever the approval setting; the set waits in Relay's review, never Inbox: the sidebar's footer shows `N to review`, which opens the review dialog, where the user ticks, edits and applies the set or dismisses it (docs/plans/change-sets.md).
  - Triage (Mark as read, Done, Not mine, Snooze, Bring back) runs directly, at most 20 items per call. Done, Not mine and Snooze on more than 3 items at once go through approval like the writes above; approved, they are undoable like any approved request.

## Tools

Names are snake_case. Inputs are zod schemas. A field a tool passes on to the operation it runs is drawn from that operation's definition (`fieldsOf`, `tools/shared.ts`): described for the model, or narrowed to what the tool asks (`min(1)`, `url()`, required), TypeScript checking that the operation still takes it; fields the tool translates (a status by name, a duration, an ISO date) stay its own. Outputs are JSON (`structuredContent`, plus the same JSON as text). Reads answer from SQLite at once and refresh stale topics like `data:read`, and carry `syncedAt`. Descriptions and comments are Markdown; ADF never reaches a tool. Embedded files appear as `attachment:<name>` links, and `get_issue` lists the issue's attachments (name, type, size, author, date) but never their contents. Errors return `isError: true` with a sentence the model can act on.

Jira writes run the same mutations as the app (docs/data-layer.md › Outbox): they change the local rows at once and queue an op that syncs to Jira in the background, offline too, with `origin` `app`. Each resolves names against the issue's details first (a status in `statusChoices`, a priority in `priorityChoices`, an epic in `epicChoices`, "me" for the signed-in account), refuses issues the app hasn't stored, and changes only the user's own comments and worklogs. Done, the result has the change as the app now shows it (`local`) and a `jira` note that it syncs in the background; `get_request` adds the same note to an approved Jira write. Asking for what the issue already has (its own status, assignee) changes nothing and says so.

Every tool, by toolset, with its effect, the least level that lists it, what it runs and what it does: [reference/mcp-tools.md](reference/mcp-tools.md), made from the tools' definitions (`npm run docs:reference`). A plugin's commands are tools of their own while it's on: `<plugin>_<command>` (`worklogs_csv_export`), each with the command's `effect`, never more than the plugin was granted.

## Tool names

A tool's name is a verb, then what it works on: `get_` one thing, `list_` several, `search_` by words; a noun is plural when the tool takes a list (`delete_rules { ids }`, `open_tabs { keys }`). Inbox's tools use its own verbs (`mark_not_mine`, `bring_back`, docs/copy.md). The browser's tools keep their `browser_` prefix, as browser tools are usually named. Three searches, each its own: `search_issues` (stored issues), `search_all` (every kind Relay stores, as the Search page) and `search_jira` (Jira itself, JQL). `get_issue_comments` is one issue's newest comments; `list_comments` is comments across issues by who wrote them or whom they mention. A web link (`add_web_link`) is a URL on an issue; an issue link (`link_issues`) relates two issues.

Parameters say the same thing the same way: `key` is an issue's key (or an epic's) and `keys` several; times are ISO 8601 date-times; waits are in seconds (`timeoutSeconds`); every field is described. The old parameter names (`issueKey`, `epicKey`, `issueKeys`, `issue`, `ruleIds`, `timeoutMs`, `since` in epoch ms) are still read for a release (`PARAM_ALIASES` and a tool's own `aliases`, `mcp/tools/shared.ts`).

Arguments are checked once, by the tool (`tool()` in `mcp/tools/shared.ts`): the SDK lists the schema (`listedInput`, `mcp/server.ts`) but lets every call through, so an MCP client and the Assistant get the same sentence for arguments that don't fit.

**Old names** went in Nov 2026, after a release as aliases: a client calls each tool by its name now. A saved `disabledTools` (or `mcpDisabledTools`, its name before) that names an old one moves to the new name as preferences load (the table of renamed ids, `src/shared/renamed.ts`).

## Issue details (data layer)

The topic `issue:KEY` stores the description and the full comment thread, fetched when an issue is opened (or asked for) and kept in SQLite. ADF is converted to Markdown at the mapper. The query is `issueDetails { key }`. The Inbox detail panel shows the description and comments; a full issue panel elsewhere gets its own design round.

## Settings

Settings › Access (docs/settings.md):

- **Local MCP server**: On / Off (`mcp-server-switch`) with its listening status beside it; Port.
- **One list** (`SettingsAccessListContainer`): Relay's Assistant, then one row per client with its label (renamed in place), reported name and version, and last used, then each plugin; each with the same Off / Read / Read & write (`AccessLevelPresenter`, `access-level`). A client's ⋯ (`mcp-client-menu`) holds Copy config, Copy token, Regenerate token… and Remove…; **Add client** is under the list.
- **Ask before changes**, **Allow Jira searches**.
- **Tools**: folded under **Choose tools…**, with how many are on. Unfolded, every tool by feature (`MCP_TOOL_GROUPS` in `src/shared/mcp.ts`, the toolsets' (`src/shared/toolsets/`, docs/assistant.md › Toolsets): Issues, Releases, Issue changes, Comments, Inbox, Worklogs, Timesheet, Draft issues, Rules, Tabs, Assistant, Decision record, Timers, Playbooks, Plugins, Browser, App; a tool in none is under Other), as a grouped outline like My work's (`VirtualTreeContainer`, `GroupHeaderPresenter`, sticky headers, folds kept per window) that scrolls with the page, under the search and All / None Settings › Projects uses (`ChecklistPresenter`, `useChecklistSearch`). A row (`McpToolRowPresenter`) is the tool's name, its first sentence, what it changes when it isn't a read, and a switch at its end; a feature's header has its `n of m` on and a switch for all of it at its end. Space switches the row or feature under the cursor. Writes `disabledTools`. A new tool goes in a group there.
- **Config snippets**:
  - Claude Code: `claude mcp add --transport http relay http://127.0.0.1:<port>/mcp --header "Authorization: Bearer <token>"`
  - Cursor and other HTTP clients: `{ "url": "http://127.0.0.1:<port>/mcp", "headers": { "Authorization": "Bearer <token>" } }`
  - Claude Desktop: a `command` entry running the bridge with the token in its env.
  - Codex / ChatGPT: the `~/.codex/config.toml` entry the Codex CLI, its IDE extension and the ChatGPT desktop app share: `[mcp_servers.relay]` with `url = "http://127.0.0.1:<port>/mcp"` and `http_headers = { Authorization = "Bearer <token>" }`. A static header rather than `bearer_token_env_var`: an app started from the desktop may not see the shell's environment.
  - ChatGPT's own chats (web, and the desktop app's chat outside Codex) reach only public HTTPS servers with OAuth or no auth, so they can't use Relay's local server; Settings says so under Clients.

## Checking it

Tools answer through the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) (`npx @modelcontextprotocol/inspector`) against a running dev app, plus `npm run typecheck` and `npm run lint`.
