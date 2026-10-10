# MCP server

The app exposes its data to LLM apps (Claude Code, Claude Desktop, Cursor, ...) as a Model Context Protocol server, hosted in the main process. The MCP server is **another client of the data layer**, beside the renderer: it reads local SQLite, its writes go through the outbox, and it works offline exactly like the UI. Read [data-layer.md](data-layer.md) first; this file only adds what is specific to MCP.

## Topology

```
 LLM app ──HTTP──► 127.0.0.1:47824/mcp ─┐
 LLM app ──stdio──► mcp-bridge ──HTTP───┤
                                        ▼
 main process   mcp/      transport, auth, tool handlers
                  │ calls by name
                data/     query + mutation implementations  ◄── ipc/data (renderer)
                  │
                db/ · sync/ · jira/
```

- `src/main/mcp/` is a thin adapter, like `ipc/data`. Both call the same query and mutation implementations by registry name (`src/shared/data/queries.ts`, `mutations.ts`). So those implementations live in `src/main/data/`, callable without IPC, and `ipc/data` only routes to them.
- A tool handler never imports `db/`, `sync/`, or `jira/`, and never writes SQL. When a tool needs data no query provides, add the query to the registry; the renderer gets it too.
- A mutation from MCP commits locally, queues in the outbox, and broadcasts `data:changed`, so every open window shows the change (with its `pending` marker) right away.

## Transport

- Streamable HTTP via `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), on a Node `http` server in main, bound to `127.0.0.1` only. Default port `47824` (`47823` is the OAuth callback), configurable in settings.
- Stateless mode: a fresh transport per request, no session ids. Every tool call stands alone.
- **stdio bridge** (`mcp-bridge`): for clients that only start local processes (Claude Desktop's config file). A small script bundled with the app, run with `ELECTRON_RUN_AS_NODE=1` by the app's own binary. It proxies stdio to the HTTP endpoint and reads the port and token from a file in `userData` that main writes when the server starts. When the app is not running, it answers every call with an error saying "Open JiraAssistant".

## Security

The endpoint can read and change the user's Jira, so every request passes all of these checks before it reaches the SDK:

- **Bearer token**: `Authorization: Bearer <token>`. Main generates 32 random bytes on first enable and stores them in the OS credential store, like the other secrets in [data-layer.md](data-layer.md). Settings can show the token, copy it, and regenerate it; regenerating invalidates every connected client.
- **Host header** must be `127.0.0.1:<port>` or `localhost:<port>`. **Origin header**, when present, is rejected. MCP clients send none, so a request with an Origin header comes from a browser page (blocks DNS rebinding and drive-by pages).
- The Jira OAuth tokens never leave main. Tools return shared models only, never credentials, `raw` payloads, or settings.
- Failed auth answers `401` with no body detail and is logged without the presented token.

## Modes

Stored in SQLite settings (non-secret), shown and changed in the Settings view:

| mode            | effect                                      |
| --------------- | ------------------------------------------- |
| `off` (default) | no listener; port closed                    |
| `read`          | read tools only; write tools are not listed |
| `read-write`    | all tools                                   |

Changing the mode or port restarts the listener. Main broadcasts the server state as `mcp:status` (`{ mode, port, listening, error? }`).

## Tools

Names are snake_case verbs. Each tool maps onto one registry entry; the inputs are zod schemas whose fields match the registry params. Outputs are JSON (`structuredContent`, plus the same JSON as text content) built from the models in `src/shared/data/models.ts`.

Every read result carries `syncedAt` and keeps the `pending` / `syncError` markers, so the model can tell the user how fresh the data is and which changes have not reached Jira yet. Reads answer from SQLite immediately and ask sync to refresh stale topics, the same as `data:read`. Descriptions and comment bodies are Markdown; ADF never reaches a tool.

| tool                 | mode       | registry entry             | notes                                                                                                                                                      |
| -------------------- | ---------- | -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `search_issues`      | read       | query `searchIssues`       | full-text over cached issues (SQLite FTS5); optional project, status, assignee filters                                                                     |
| `list_issues`        | read       | query `issueList`          | the app's views: `needs-me`, `sprint`, `recent`, ...                                                                                                       |
| `get_issue`          | read       | query `issue`              | fields, status, assignee, links, subtasks                                                                                                                  |
| `get_issue_comments` | read       | query `issueComments`      |                                                                                                                                                            |
| `get_issue_worklogs` | read       | query `issueWorklogs`      |                                                                                                                                                            |
| `list_projects`      | read       | query `projects`           |                                                                                                                                                            |
| `jql_search`         | read       | query `jqlSearch`          | online only: runs JQL on Jira, upserts the results, returns them from SQLite; offline returns an error the model can act on ("offline, use search_issues") |
| `get_sync_status`    | read       | sync state                 | online flag, per-topic `lastSyncedAt`, failed outbox entries                                                                                               |
| `refresh`            | read       | `data:refresh`             | forces a topic fresh and waits for it, up to 15 s                                                                                                          |
| `transition_issue`   | read-write | mutation `transitionIssue` | takes a target status name; unknown names list the valid transitions in the error                                                                          |
| `add_comment`        | read-write | mutation `addComment`      | Markdown body                                                                                                                                              |
| `edit_description`   | read-write | mutation `editDescription` | Markdown body                                                                                                                                              |
| `log_work`           | read-write | mutation `logWork`         | duration as Jira text (`1h 30m`), optional start and comment                                                                                               |

The app's local-only mutations (`markSeen`, pinning, drafts) are left out of MCP: they describe what the user did, not the model. Attachments wait until there is a file-transfer design.

Tool descriptions are written for the model: one sentence on what the tool returns, one on when to prefer it over a neighbour (`search_issues` vs `jql_search`). Errors return `isError: true` with a sentence the model can act on, never a stack trace.

## Settings view

A Settings section (container, presenters, and primitives per [ui-structure.md](ui-structure.md)) with the mode switch, the port, the token (masked, with copy and regenerate buttons), listening status, and copy-ready client configs:

- Claude Code: `claude mcp add --transport http jira-assistant http://127.0.0.1:<port>/mcp --header "Authorization: Bearer <token>"`
- Cursor and other HTTP clients: `{ "url": "http://127.0.0.1:<port>/mcp", "headers": { "Authorization": "Bearer <token>" } }`
- Claude Desktop: a `command` entry that runs the stdio bridge.

The renderer controls the server over the typed IPC channels in `src/shared/mcp.ts`: `mcp:get-settings`, `mcp:set-settings`, `mcp:regenerate-token`, `mcp:reveal-token`, and the `mcp:status` broadcast. The token reaches the renderer only through `mcp:reveal-token`, on an explicit user action.

## Build plan

Workstreams, so agents can build in parallel. **Contract first**: workstream 0 lands before the others start, and every later workstream codes against it.

| #   | workstream   | needs                   | delivers                                                                                                                                               |
| --- | ------------ | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0   | Contract     | (none)                  | `src/shared/mcp.ts` (modes, settings, status, IPC channel types); `searchIssues` and `jqlSearch` entries in the data registry; tool table above agreed |
| 1   | Server shell | 0                       | `mcp/server.ts`: listener lifecycle, auth, Host/Origin checks, mode gating, `mcp:status`; tested with one stub tool                                    |
| 2   | Read tools   | 0, data-layer queries   | `mcp/tools/read.ts`: every read tool, schemas, descriptions, error text                                                                                |
| 3   | Write tools  | 0, data-layer mutations | `mcp/tools/write.ts`: every write tool                                                                                                                 |
| 4   | Local search | 0, `db/`                | FTS5 migration on issues (summary, description, comments), `searchIssues` and `jqlSearch` implementations                                              |
| 5   | Settings UI  | 0                       | renderer container, presenters, and IPC handlers for the settings section                                                                              |
| 6   | stdio bridge | 1                       | bridge script, Forge packaging so it ships unpacked, Claude Desktop config snippet                                                                     |

Workstreams 2 and 3 can start against the registry types before the data layer is implemented, with fake implementations. Each one is done when `npm run typecheck` and `npm run lint` pass and its tools answer correctly through the [MCP Inspector](https://github.com/modelcontextprotocol/inspector) (`npx @modelcontextprotocol/inspector`) against a running dev app.
