# Data layer

Offline-first. Local SQLite is the truth every window shows; Jira is a remote that the main process syncs with in the background. Everything works offline: browsing, editing, commenting, logging time. Changes made offline reach Jira when connectivity returns.

## Topology

```
 renderer (any window, the menu bar popover, any view)
   data hooks ── per-window cache ── preload bridge
                                        │  invoke: data:read / data:mutate / data:refresh
                                        │  events: data:changed / sync:status / net:status
 main process ──────────────────────────┴───────────────────────────
   ipc/data      typed handlers, broadcast to every webContents
   mcp/          MCP server for LLM apps (docs/mcp-server.md)
   data/         query + mutation implementations, shared by ipc/data and mcp/
   db/           node:sqlite connection, migrations, repositories
   sync/         refresh scheduler, outbox worker, connectivity
   jira/         Jira Cloud REST v3 client, DTO ↔ row mappers, credentials
```

One main process, one database connection, many renderers. Every renderer is a cache over the main process, never a source of truth.

## Main process

### SQLite (`src/main/db/`)

- `node:sqlite` (`DatabaseSync`, built into Electron's Node). One connection, opened at startup, file at `app.getPath('userData')/jira-assistant.db`, `journal_mode = WAL`, `foreign_keys = ON`.
- Schema changes are numbered migrations in `db/migrations/` (`0001_init.sql`, ...), applied in order, tracked with `PRAGMA user_version`. A shipped migration is never edited; add a new one.
- One repository per entity (`issues`, `comments`, `attachments`, `worklogs`, `projects`, `users`). Repositories are the only code that writes SQL.
- Rows keep the modelled columns the UI queries on, plus a `raw` JSON column with the full Jira payload, so new fields can be surfaced without a resync.
- Local-only state lives in its own columns or tables and is never overwritten by sync: `seen_at` (which issues the user has looked at), attention flags, drafts, pinned items.
- Bookkeeping tables: `sync_state` (per topic: `last_synced_at`, cursor, last error) and `outbox` (pending writes; see below).

### Jira (`src/main/jira/`)

- Jira Cloud REST v3 through a single client module; everything else calls this module, never `fetch` directly.
- Mappers convert Jira DTOs to rows and outbox payloads to Jira requests. Jira-specific shapes (ADF documents, field ids) stop at the mapper.
- Auth is Atlassian OAuth 2.0 (3LO), authorization-code grant, signed in through the system browser. Atlassian Cloud has no public-client/PKCE-only flow, so the token exchange needs a `client_secret`. Nothing secret ships with the app: each user registers their own OAuth app at developer.atlassian.com and enters its client ID and secret during setup. The redirect URI must exactly match the callback URL registered in that app (we use a fixed loopback address, `http://127.0.0.1:47823/callback`, served by main for the duration of sign-in).
- Request `offline_access` to get a refresh token. Refresh tokens rotate: every refresh returns a new one and disables the old, so persist the new token before using the new access token. A `403 invalid_grant` on refresh means re-run setup.
- After sign-in, `GET https://api.atlassian.com/oauth/token/accessible-resources` gives the site's `cloudid`; all Jira calls go to `https://api.atlassian.com/ex/jira/{cloudid}/rest/api/3/...`. `GET https://api.atlassian.com/me` (scope `read:me`) gives the account name and avatar.
- Secrets (client secret, refresh token, access token) live in the OS credential store via `@napi-rs/keyring`: macOS Keychain, Windows Credential Manager, Linux Secret Service. Never in SQLite, files, logs, or env vars. Non-secret settings (client ID, cloudid, site URL, account id) go in SQLite.
- Only main reads or writes secrets. Setup screens send the client ID and secret once over a dedicated IPC call and afterwards receive only progress and results (account, site, sync summary).

### Sync (`src/main/sync/`)

- **Refresh**: a request to make a topic fresh. Deduplicated per topic while in flight; skipped when offline or still within the topic's freshness window. Incremental where Jira allows it (JQL `updated >= last_synced_at`). Writes land in one transaction, then `data:changed` is broadcast.
- **Background schedule**: refreshes the working set (Needs me, open sprint, recently viewed issues) on an interval and on `online` / window focus.
- **Outbox**: every mutation is written to the local tables and appended to `outbox` in one transaction, so the UI updates instantly and offline. A worker drains the outbox FIFO per issue while online. On success it applies Jira's response and deletes the row. On a retryable failure it backs off. On a permanent failure it marks the row `failed` with the error, broadcasts, and the UI offers retry or discard; discard re-fetches the issue from Jira.
- **Conflicts**: a refresh never overwrites a field that has a pending outbox write; Jira wins for everything else.
- **Connectivity**: `net.isOnline()` plus request outcomes; broadcast as `net:status`.

### IPC (`src/main/ipc/`)

All data channels are typed in `src/shared/data/` and nowhere else:

| channel | direction | purpose |
| --- | --- | --- |
| `data:read` | invoke | `{ query, params }` → `Snapshot` from SQLite; also asks sync to refresh the topic if stale |
| `data:mutate` | invoke | `{ mutation, params }` → applies locally, queues outbox, returns the new `Snapshot` |
| `data:refresh` | invoke | force-refresh a topic (pull to refresh, retry) |
| `data:changed` | broadcast | `{ topics: Topic[] }` after any committed write, local or from Jira |
| `sync:status` | broadcast | `{ topic, state: 'idle' \| 'syncing' \| 'error', lastSyncedAt, error? }` |
| `net:status` | broadcast | `{ online: boolean }` |

Broadcasts go to every `webContents` (all windows and the menu bar popover), so all views stay in step without coordinating with each other.

## Shared contract (`src/shared/data/`)

- `models.ts`: the renderer-facing entity types (`Issue`, `Comment`, `Attachment`, `Worklog`, ...), plus `pending` / `syncError` markers for unsynced local changes.
- `topics.ts`: the topic vocabulary, built by functions so keys never drift: `topics.issue('ONE-2318')`, `topics.issueComments('ONE-2318')`, `topics.list('needs-me')`, `topics.projects()`.
- `queries.ts` / `mutations.ts`: a registry mapping each name to its params and result type, and the topics it reads or touches. Main implements every entry; the renderer calls by name.
- `Snapshot<T>`: `{ data: T; syncedAt: number | null }`.

## Renderer (`src/renderer/data/`)

### Per-window cache

TanStack Query (`@tanstack/react-query`) is the in-memory cache; the query key is the topic. Freshness belongs to the main process, so queries use `staleTime: Infinity` and are invalidated only by `data:changed`. A single listener (in `data/client.ts`) subscribes once per window and invalidates the matching keys. Refetching then reads SQLite through IPC, which is cheap.

### Data hooks

One hook per functionality, reusable from any container in any window:

- Reads: `useIssue(key)`, `useIssueComments(key)`, `useIssueAttachments(key)`, `useIssueWorklogs(key)`, `useIssueList(view)`, `useProjects()`, `useSyncStatus(topic?)`, `useOnline()`.
- Writes: `useTransitionIssue()`, `useAddComment()`, `useEditDescription()`, `useLogWork()`, `useAddAttachment()`, `useMarkSeen()`.

A read hook returns

```ts
{ data, status: 'loading' | 'ready' | 'error', refreshing: boolean, syncedAt, error }
```

- `status: 'loading'` only while there is no local data at all (first sync of a topic). Once SQLite has rows, the hook is `ready` and the user can interact.
- `refreshing` is true while main is syncing that topic with Jira; containers turn it into a quiet loading indicator (title bar sync status, a list header spinner), never a blocking state.

A write hook returns `{ run(params), pending, error }`. `run` resolves as soon as the local write commits; Jira sync state then arrives through `data:changed` and the entity's `pending` / `syncError` markers.

Rules:

- Data hooks are the only renderer code that calls the data bridge. Containers call data hooks; layouts, presenters, and primitives receive plain props.
- Hooks shape data for the UI (sorting, grouping, deriving "needs me") only when the shaping is shared; view-specific shaping stays in the container.
- UI-only state (theme, panel toggles, navigation) stays in `src/renderer/hooks/`.

## Flows

**Open an issue (cold)**: `useIssue` → cache miss → `data:read` → SQLite row returned and rendered → main sees the topic is stale and online, refreshes from Jira → writes → `data:changed` → every window showing that issue refetches from SQLite.

**Comment offline**: `useAddComment().run` → `data:mutate` → comment row (marked `pending`) and outbox entry in one transaction → `data:changed` → every window shows the comment with a pending marker. When online, the outbox worker posts it, stores Jira's id and timestamps, clears `pending`, broadcasts.

**Same issue in two windows**: both caches hold `topics.issue(key)`; a transition in one window commits locally and broadcasts; the other window invalidates and re-reads. No renderer-to-renderer messaging exists.
