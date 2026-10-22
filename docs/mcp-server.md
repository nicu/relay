# MCP server

The app exposes its data and actions to LLM apps (Claude Code, Claude Desktop, Cursor, ...) as a Model Context Protocol server hosted in the main process. The MCP server is **another client of the data layer and the command bus**, beside the renderer: it reads local SQLite, works offline, and changes data only through the same mutations and main-host commands the UI uses. Read [data-layer.md](data-layer.md) and [commands.md](commands.md) first.

## Topology

```
 Claude Code / Cursor ──HTTP──► 127.0.0.1:<port>/mcp ─┐
 Claude Desktop ──stdio──► mcp-bridge ──HTTP──────────┤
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

## Clients and security

- **One token per client.** Settings › MCP & integrations › **Add client** picks Claude Code, Claude Desktop, Cursor or Other. The pick decides the config snippet and is the client's label, which can be renamed.
  - Main generates 32 random bytes per client and keeps them in the OS credential store; SQLite holds only the client row (id, kind, label, created, last used, and the `clientInfo` name and version it reported).
  - A token leaves main only as the result of an explicit user action (`mcp.copyConfig`, `mcp.revealToken`).
  - Each client can be revoked or have its token regenerated on its own.
  - **Each client has its own access**, `read` (the default, also for clients added before it existed) or `read-write`, set in its row (`mcp.setClientAccess`). A client may write only when the server and the client are both read-write. Access is read on every request, so narrowing a client takes effect at once.
- Every request passes all of these before it reaches the SDK:
  - `Authorization: Bearer <token>` matching a client;
  - `Host` must be `127.0.0.1:<port>` or `localhost:<port>`;
  - an `Origin` header is rejected (MCP clients send none; a browser page does).
- A body over 4 MB answers `413`, and a JSON-RPC batch of more than 20 messages `400`.
- Failed auth answers `401` with no detail, and is logged without the token.
- Tools return shared models only: never credentials, `raw` payloads or secrets.

## Modes and approval

Preferences in `app.preferences` (Settings rows, changed with `settings.set`, never by MCP):

| preference          | values                                      | default |
| ------------------- | ------------------------------------------- | ------- |
| `mcpMode`           | `off` (no listener) · `read` · `read-write` | `off`   |
| `mcpPort`           | 1024–65535                                  | `47824` |
| `mcpAskBeforeWrite` | on / off                                    | on      |
| `mcpAllowJql`       | on / off                                    | off     |

- Write tools are listed only to a client that may write (server and client both read-write). The tool builder refuses a write from any other client, even one that calls a tool it wasn't offered, and the write helpers check again against the live preference. Changing the mode or port restarts the listener.
- `mcpAllowJql` gates `jql_search`, which queries Jira with the user's account beyond what the app has stored. Off, the tool isn't listed and refuses if called; `search_issues` covers the stored issues.
- Main publishes the store `mcp.status`: `{ listening, port, error?, clients[] }`.
- **Approval**: with `mcpAskBeforeWrite` on, writes that change what the user will see later go through approval: rule edits, import, re-sort, and every Jira write.
  - The tool doesn't run. It creates a **request**: an "Asks first" item in Inbox naming the client and a readable summary ("Claude Code wants to turn off rule “Blocked”").
  - The tool returns at once with `{ status: 'pending', requestId }`, and `get_request { id }` reports `pending`, `approved` (with the result), `denied` or `expired` (after 24 hours).
  - **Approve** runs the stored call as a user action (undoable); **Deny** discards it.
  - Triage (read, done, dismiss, snooze, wake) runs directly, at most 20 items per call. Done, dismiss and snooze on more than 3 items at once go through approval like the writes above; approved, they are undoable like any approved request.

## Tools

Names are snake_case. Inputs are zod schemas matching the registry params. Outputs are JSON (`structuredContent`, plus the same JSON as text). Reads answer from SQLite at once and refresh stale topics like `data:read`, and carry `syncedAt`. Descriptions and comments are Markdown; ADF never reaches a tool. Embedded files appear as `attachment:<name>` links, and `get_issue` lists the issue's attachments (name, type, size, author, date) but never their contents. Errors return `isError: true` with a sentence the model can act on.

Jira writes run the same mutations as the app (docs/data-layer.md › Outbox): they change the local rows at once and queue an op that syncs to Jira in the background, offline too, with `origin` `app`. Each resolves names against the issue's details first (a status in `statusChoices`, a priority in `priorityChoices`, an epic in `epicChoices`, "me" for the signed-in account), refuses issues the app hasn't stored, and changes only the user's own comments and worklogs. Done, the result has the change as the app now shows it (`local`) and a `jira` note that it syncs in the background; `get_request` adds the same note to an approved Jira write. Asking for what the issue already has (its own status, assignee) changes nothing and says so.

| tool                                                                                                                                                        | mode       | calls                                           | notes                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_issues`                                                                                                                                               | read       | query `issueList`                               | `assigned` (My work) or `involved`                                                                                                                                            |
| `search_issues`                                                                                                                                             | read       | query `searchIssues`                            | full text and operators, local; `match` excerpt for description, comment or field hits                                                                                        |
| `jql_search`                                                                                                                                                | read       | command `issues.jqlSearch`                      | only when `mcpAllowJql` is on; online only; results are stored; offline error suggests `search_issues`                                                                        |
| `get_issue`                                                                                                                                                 | read       | query `issueDetails`                            | fields, description, comments, recent activity with levels                                                                                                                    |
| `get_inbox`                                                                                                                                                 | read       | query `inbox`                                   | items, snoozed, cleared today                                                                                                                                                 |
| `get_worklogs`                                                                                                                                              | read       | query `worklogs`                                | one week                                                                                                                                                                      |
| `get_notifications`                                                                                                                                         | read       | query `notifications`                           |                                                                                                                                                                               |
| `get_sync_status`                                                                                                                                           | read       | sync state                                      | online, per-topic `lastSyncedAt`                                                                                                                                              |
| `refresh`                                                                                                                                                   | read       | command `issues.refresh`                        |                                                                                                                                                                               |
| `settings_get`                                                                                                                                              | read       | store `app.preferences`                         | read only; calendar and sync preferences only, never the MCP, Assistant or repository settings                                                                                |
| `rules_list` · `rules_get` · `rules_export` · `rules_history`                                                                                               | read       | query `rules` / `ruleHits`                      | export returns the JSON file content                                                                                                                                          |
| `rules_run`                                                                                                                                                 | read       | command `rules.run`                             | a dry run of every kind over the stored data; nothing changes (applying is `rules_resort`)                                                                                    |
| `rules_find_status`                                                                                                                                         | read       | command `rules.findStatus`                      | a spoken status against the stored ones, best first; one name across projects is one match saved by name                                                                      |
| `rules_draft`                                                                                                                                               | read       | command `rules.draft`                           | a rule from a short description, through the rule factory; unknown or ambiguous statuses come back `unresolved` with candidates                                               |
| `rules_check`                                                                                                                                               | read       | command `rules.check`                           | the rule's heads-up (`warnings`, each with its kind and words: duplicate, extends, covered, blocked, no effect, never matches, …), the examples and the stored-changes impact |
| `get_request`                                                                                                                                               | read       | MCP requests                                    | status of an approval                                                                                                                                                         |
| `find_people`                                                                                                                                               | read       | command `people.search`                         | account ids to assign; stored people first, then Jira's user search when online                                                                                               |
| `inbox_mark_read` · `inbox_mark_unread` · `inbox_done` · `inbox_dismiss` · `inbox_snooze` · `inbox_wake`                                                    | read-write | inbox mutations                                 | run directly; at most 20 ids; done, dismiss and snooze on more than 3 ask first when approval is on                                                                           |
| `tabs_list`                                                                                                                                                 | read       | store `issues.tabs`                             | open tabs, groups, recent issues                                                                                                                                              |
| `tabs_open` · `tabs_close` · `tabs_pin` · `tabs_group` · `tabs_ungroup` · `tabs_update_group` · `tabs_move_group` · `tabs_ungroup_all` · `tabs_close_group` | read-write | `tabs.*` commands                               | run directly, never on the undo stack                                                                                                                                         |
| `rules_save` · `rules_delete` · `rules_toggle` · `rules_reorder` · `rules_import` · `rules_resort`                                                          | read-write | rule mutations                                  | `rules_save { rule, apply? }`: `apply` re-decides the stored changes `rules_check` counted; approval when on                                                                  |
| `transition_issue`                                                                                                                                          | read-write | mutation `issueTransition`                      | status by name or id; approval when on                                                                                                                                        |
| `assign_issue`                                                                                                                                              | read-write | mutation `issueAssign`                          | an account id, `"me"`, or null to unassign; approval when on                                                                                                                  |
| `set_field`                                                                                                                                                 | read-write | mutation `issueSetField`                        | `summary`, `description`, `labels`, `duedate`, `priority`, `points`, `epic`, `sprint`, `startDate`, `reporter`, `fixVersions`; approval when on                               |
| `add_comment` · `edit_comment` · `delete_comment`                                                                                                           | read-write | `issueComment*` mutations                       | Markdown bodies; your own comments only; approval when on                                                                                                                     |
| `log_work` · `edit_worklog` · `delete_worklog`                                                                                                              | read-write | `worklog*` mutations                            | durations like `1h 30m` (`parseDuration`), start defaults to now; approval when on                                                                                            |
| `get_timesheet_drafts`                                                                                                                                      | read       | query `worklogDrafts`                           | a range, this month by default (docs/plans/activity.md › Timesheet generation)                                                                                                |
| `generate_timesheet_drafts` · `discard_timesheet_drafts`                                                                                                    | read-write | `worklogDraftsGenerate`, `worklogDraftsDiscard` | local only, run at once                                                                                                                                                       |
| `accept_timesheet_drafts`                                                                                                                                   | read-write | `worklogDraftsAccept`                           | logs them through the outbox; approval when on                                                                                                                                |

## Issue details (data layer)

The topic `issue:KEY` stores the description and the full comment thread, fetched when an issue is opened (or asked for) and kept in SQLite. ADF is converted to Markdown at the mapper. The query is `issueDetails { key }`. The Inbox detail panel shows the description and comments; a full issue panel elsewhere gets its own design round.

## Settings

Settings › MCP & integrations:

- **MCP server**: mode, port, "Ask before write tools", listening status.
- **Clients**: one row per client with its label, reported name and version, and last used; Copy config, Regenerate and Remove per client; **Add client**.
- **Config snippets**:
  - Claude Code: `claude mcp add --transport http relay http://127.0.0.1:<port>/mcp --header "Authorization: Bearer <token>"`
  - Cursor and other HTTP clients: `{ "url": "http://127.0.0.1:<port>/mcp", "headers": { "Authorization": "Bearer <token>" } }`
  - Claude Desktop: a `command` entry running the bridge with the token in its env.

## Checking it

Tools answer through the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) (`npx @modelcontextprotocol/inspector`) against a running dev app, plus `npm run typecheck` and `npm run lint`.
