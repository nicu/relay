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

### Accounts (`src/main/accounts.ts`)

- Each Jira account (site and account id) keeps its own folder: its database and attachment images. `userData/accounts.json` maps accounts to folders (relative to userData) and names the open one. Data from before accounts existed stays in userData itself and is claimed at startup by whoever its settings say signed in.
- Signing out deletes nothing; signing back in to the same account carries on. Connecting another account writes its site, email and account into that account's folder (created if new) and relaunches into it, so one running app only ever holds one account's data.
- "Sign out and remove all data" deletes the open account's database and images, then relaunches unowned; other accounts' folders stay.
- App-wide files stay in userData: `accounts.json`, the MCP port file, logs. The API token is one keychain entry, replaced on each connect.

### SQLite (`src/main/db/`)

- `node:sqlite` (`DatabaseSync`, built into Electron's Node). One connection, opened at startup, file `jira-assistant.db` in the open account's folder (see Accounts), `journal_mode = WAL`, `foreign_keys = ON`.
- Schema changes are numbered migrations in `db/migrations/` (`0001_init.sql`, ...), applied in order, tracked with `PRAGMA user_version`. A shipped migration is never edited; add a new one.
- One repository per entity (`issues`, `comments`, `attachments`, `worklogs`, `projects`, `users`, `issue-links`). Repositories are the only code that writes SQL.
- Rows keep the modelled columns the UI queries on, plus a `raw` JSON column with the full Jira payload, so new fields can be surfaced without a resync.
- Local-only state lives in its own columns or tables and is never overwritten by sync: `seen_at` (which issues the user has looked at), attention flags, drafts, pinned items.
- Bookkeeping tables: `sync_state` (per topic: `last_synced_at`, cursor, last error) and `outbox` (pending writes; see below).

### Search (`src/main/db/search.ts`)

- Full-text search over stored issues with SQLite FTS5 (built into `node:sqlite`): `issue_search` (`0011_search.sql`) holds one row per issue, keyed by its Jira id, with its key, summary, description and comments ("Author: body"). Porter stemming with `unicode61`, so "locations" finds "location" and accents don't matter.
- Triggers on `issues`, `issue_details` and `issue_comments` only mark changed issues in `issue_search_dirty`; the next search rebuilds those rows from the `issue_search_source` view in one transaction, so a sync or a long thread replacement never reindexes per row. A dropped issue leaves the index at once.
- Queries quote every word (FTS syntax is plain text) and match the last as a prefix. Results rank by `bm25` with key and summary weighted highest, then by `updated_at`. A match outside the key and summary carries an excerpt (`IssueSearchResult.match`), which ⌘K shows under the row and the MCP `search_issues` tool returns with matched words in bold.
- Only what is stored is searchable: descriptions and comments exist for issues opened in the app or fetched with `issues.fetchEverything`.

### Looking up issues in Jira

- When local search finds nothing, ⌘K offers `Look up "…" in Jira`. It runs only when picked, as the `issues.lookup` command (main, online only): whatever was typed, trimmed and upper-cased, as `key = "…"` (`lookupIssueKey` in `jira/jql.ts`). Jira refuses the query (400) for a key that doesn't exist or that the user can't see, which reads as "not found".
- A found issue joins the `searched` list (the **Searched for** page) and opens there. `issue_lists.at` (`0013_searched.sql`) is when it was found or last opened (`issueMarkSeen` moves it); the list shows newest first, and keeps each issue for _Keep history for_ after that (`keepWindow` in `shared/settings.ts`), at most 200, checked at startup and on each lookup. `issuesRemoveSearched` and `issuesClearSearched` are undoable: they take entries out without pruning the rows, so undo can put them back.
- Searched for issues refresh only when opened (their `issue:KEY` topic, which also reads the issue's own fields). If Jira answers 404, a toast says the issue is gone or out of reach; the stored version stays until the user removes it.
- **Free text** (⌘P): the `issues.textSearch` command (main, online only; offline it throws) runs `searchJiraText` (`text ~ "…"`, which covers summary, description, environment, comments and text fields but not keys; the last word as a prefix), newest first, 8 results by default (at most 50). The issues' rows are stored so opening one shows it at once, but join no list (`upsertRows`): the next list change prunes those no list has taken in. Text Jira refuses outright reads as no results.

### Jira (`src/main/jira/`)

- Jira Cloud REST v3 through `jira.js` (`createCloudClient`), wrapped by `src/main/jira/`. That module is Electron-free and stateless: functions take credentials and return results (`startSignIn`, `createJiraClient`, `fetchConnectionSummary`, ...), so any main module can call them. Everything else goes through it, never `fetch` directly.
- The live connection (current client, sign-in state) is owned by the `jira-connection` feature (`src/main/features/jira-connection.ts`). It exposes the `jira.*` commands and the `jira.connection` store to the UI, and returns a `JiraService` (`client()`) for sync and MCP.
- Mappers convert Jira DTOs to rows and outbox payloads to Jira requests. Jira-specific shapes (ADF documents, field ids) stop at the mapper.
- **Auth today: personal API token.** Setup opens Atlassian's API-token page; the user pastes their site, email and token, and main verifies them (`verifyApiToken`: `GET /rest/api/3/myself`) before saving anything. Calls go to `https://<site>.atlassian.net/rest/api/3/...` with basic auth. Users never register an OAuth app or see a client ID or secret.
- **Auth later: one-click OAuth through a token broker.** Atlassian Cloud's OAuth 2.0 (3LO) has no public-client/PKCE flow, so the code exchange and every refresh need the app's `client_secret`, which must never ship in the app. A small hosted broker will hold it and only exchange and refresh tokens (docs/auth-broker.md, code in `server/auth-broker/`); the app keeps the browser sign-in (`startSignIn`, loopback callback `http://127.0.0.1:47823/callback`, already in `src/main/jira/`). Refresh tokens rotate on every refresh: persist the new one before using the new access token. With OAuth, calls go to `https://api.atlassian.com/ex/jira/{cloudid}/rest/api/3/...`; the site's `cloudId` is already recorded at setup from its public `/_edge/tenant_info`.
- Secrets (the API token; later OAuth tokens) live in the OS credential store via `@napi-rs/keyring`: macOS Keychain, Windows Credential Manager, Linux Secret Service. Never in SQLite, files, logs, or env vars. Non-secret settings (site, email, account) go in SQLite.
- Only main reads or writes secrets. The setup screen sends the token once, as a command param (`jira.connectWithToken`), and afterwards sees only progress and results (account, site, sync summary).

### Sync (`src/main/sync/`)

- **Refresh**: a request to make a topic fresh. Deduplicated per topic while in flight; skipped when offline or still within the topic's freshness window. Incremental where Jira allows it (JQL `updated >= last_synced_at`). Writes land in one transaction, then `data:changed` is broadcast.
- **Background schedule**: refreshes the working set (Needs me, open sprint, recently viewed issues) on an interval and on `online` / window focus.
- **Outbox**: every Jira write is applied to the local tables and queued in `outbox` in one transaction, then pushed in the background (see Outbox below).
- **Conflicts**: a refresh never overwrites a field that has a pending outbox write (the write is re-applied over Jira's copy); Jira wins for everything else.
- **Connectivity**: `net.isOnline()` plus request outcomes; broadcast as `net:status`. Main has no event for the connection coming back, so each window reports its `online` event as `app.wentOnline` (`useOnlineSignal`); main then refreshes stale topics and pushes the outbox (`SyncEngine.onOnline`). With no window open, the next scheduled sync catches up, and its changes start the outbox.
- **Fetch Everything** (`issues.fetchEverything`, `features/offline.ts`): readies every issue rules look at (`RULE_SCOPE`: the involved list, which holds My work, and Needs me's issues) for offline, like downloading an offline map. Manual: My work's ⋯ menu or ⌘K. Three phases, progress in the `issues.fetchEverything` store: details and comment threads in bulk (`storeDetails`), then each issue's remote links and development (`storeExtras`, skipped while fresh), then each image attachment's thumbnail and full file into the attachment cache (`AttachmentsFeature.cache`, skipped when already on disk), then the avatars of the people on them (assignee, reporter, commenters, the user; `AvatarsFeature.cache`). While it runs the title bar reads Syncing… with a stop button (`issues.cancelFetchEverything`, which stops after the request in flight). One issue is read again on demand with `issue.refresh { key }` (⌘K: Refresh issue KEY from Jira), whatever its freshness. Four per-issue reads at a time; one failure skips that item only. It stops at the next step on disconnect. Images follow the Data settings: none with the cache off, and the size limit and _Keep history for_ still prune them.
- **Issue sets** (`shared/involvement.ts`, the one place their JQL lives):
  - **My work** (`list:assigned`): assignee is me, open or done within _Keep history for_.
  - **Involved** (the `involved` list, synced with the inbox): assignee, reporter or watcher, the same window. It holds My work by construction (the assigned sync adds its issues too). A first sync replaces it; later syncs add what changed, then read the whole set's keys (`fetchInvolvedKeys`, `status` field only, paged by 100) and drop what left it (unassigned, unwatched, done before the window). Past 500 keys nothing is dropped.
  - **An epic's issues** (the `epic:KEY` list, topic `list:epic:KEY`): every issue in the epic, whoever it's assigned to, for the epic page. Fetched when the page reads it (`parent = KEY`, which covers company- and team-managed epics on Jira Cloud; at most 500), refreshed like any topic (fresh for 2 minutes, kept warm 30 minutes after a read), replaced whole on each sync. Kept while the epic's page can be shown: an open or recent tab, the page shown in place (`app.page` `epic:KEY`), or an epic of the user's assigned issues (the sidebar's Epics). The `tabs` list holds those epics' own rows too, so pruning never takes an epic whose page is showing (`keepStored` in `features/tabs.ts`, which runs `keepEpicLists`). Then the list goes, with the issues no other list holds.
  - **Needs me's issues** (the `needs-me` list): the issues of live and snoozed items, kept equal to them after every inbox change. Needs me never expires, so these rows survive whatever the other lists and the window let go, and Clear data keeps them unless Needs me is cleared too.
  - **Keep history for** (`keepDays`: 7 / 14 / 30 / 90 days, default 30) is the one window for everything kept around: done issues in My work and the involved set, stored events and the Activity tab, rule runs, hits and notifications, Searched for, and unviewed cached images. Never Needs me items. A longer window re-syncs the inbox from scratch, quietly; a shorter one lets go at the next prune.
- **Light syncs, details on demand**: list syncs (`list:assigned`, the inbox's `involved`) never request descriptions or store issue details. Details (description and whole comment thread) are fetched when an issue is opened (its `issue:KEY` topic) or for every listed issue by Fetch Everything (below). The same read asks for the issue's own fields, so opening an issue also refreshes its row (status, assignee, summary) wherever it's listed, and stores it when no list has it (an open tab whose row was cleared); it never adds issues to a list. The tabs list takes open and recent issues back in after each issue fetch, so the next list change doesn't prune them. The inbox sync appends the comments it reads to issues whose details are already stored.
- **Batching**: every topic asks Jira for as much as one request allows, and each sync logs its request count (`console.debug`, `[jira] <topic>: N request(s)`, counted by `jira/requests.ts`).

  | topic                    | endpoints (per sync)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
  | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `list:assigned`          | JQL search (`POST /search/jql`), paged by 100                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | `inbox`                  | JQL search of involved issues with `expand=changelog` and the inline `comment` field; after a first sync, the involved set's keys (`status` field only, paged by 100); `GET /issue/{key}/comment` (newest 50) only for truncated threads; linked issues by `key in (...)` searches of 100 keys, `status` field only                                                                                                                                                                                                                                                                                                              |
  | `worklogs:<week>`        | JQL search with the inline `worklog` field; for issues with truncated worklogs: after a first sync, `GET /worklog/updated` + `GET /worklog/deleted` since the stored cursor and `POST /worklog/list` (1000 ids a call), merged into the stored week; on a first sync, an old cursor (> 1 day) or fewer than 3 such issues, `GET /issue/{key}/worklog` per truncated issue                                                                                                                                                                                                                                                        |
  | `issue:KEY`              | skipped while the stored details are fresh (then only links and development, if never read); else topics due within 30 ms share `POST /issue/bulkfetch` (100 keys, `description` + `comment` + `attachment` + the list fields), plus `GET /issue/{key}/comment` for truncated threads; a key bulkfetch doesn't return (moved) falls back to `GET /issue/{key}`. In parallel, per issue: `GET /issue/{key}/remotelink`, `GET /issue/{key}/transitions` and dev-status (`GET /rest/dev-status/latest/issue/summary`, then `…/issue/detail` per instance type for `repository` and `pullrequest` only when the summary reports any) |
  | `list:epic:KEY`          | JQL search (`POST /search/jql`), `parent = KEY`, paged by 100                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | `issues.fetchEverything` | `POST /issue/bulkfetch` per 100 keys, plus `GET /issue/{key}/comment` per truncated thread                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
  | `issues.textSearch`      | one JQL search, `text ~ "…"`, 8 results by default                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
  | `issues.lookup`          | one JQL search, `key = "…"`, 1 result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
  | `statuses`               | `GET /project/{key}/statuses` per project, only for projects new or read over an hour ago (no single-call endpoint keeps per-project scope without admin rights)                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

### Outbox (`src/main/sync/outbox.ts`, `src/main/db/outbox.ts`)

Every change meant for Jira (a status, a field, an assignee, a comment, a worklog) is a mutation like any other: it changes the local rows and queues an **op** in the `outbox` table in one transaction, so every window shows it at once, online or not. A worker pushes ops to Jira in the background; nothing in the renderer waits for Jira.

**An op** (`outbox` row):

| column                         | meaning                                                                                                                           |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `id`                           | increasing integer; the push order                                                                                                |
| `issue_key`                    | the issue it changes; ops push in order per issue                                                                                 |
| `kind`                         | `transition`, `field`, `assign`, `comment.add`, `comment.edit`, `comment.delete`, `worklog.add`, `worklog.edit`, `worklog.delete` |
| `target`                       | what it changes within the issue: a field id, a comment or worklog id (`local:<uuid>` until Jira gives one)                       |
| `payload`                      | the new value, as JSON, in the app's shapes (Markdown, status id), never Jira's                                                   |
| `base`                         | the value before the write, as JSON: for conflict checks, undo's inverse and discard                                              |
| `state`                        | `queued`, `pushing`, `failed` or `conflict`                                                                                       |
| `attempts`, `next_at`, `error` | retry bookkeeping and the last error, worded for the user                                                                         |
| `origin`                       | `app`, `mcp` or `rule`                                                                                                            |
| `created_at`                   | epoch ms                                                                                                                          |

**Local apply and reapply**

- One function per kind, `applyLocal(op)`, writes the op's effect into the Jira-copy rows (`issues`, its `raw`, `issue_details`, `issue_comments`, `worklogs`). The mutation calls it; so does every sync write.
- Any sync write that touches an issue with ops calls `outbox.reapply(keys)` in the same transaction: Jira's fresh copy lands, then the issue's pending ops are replayed over it. Queries, search, the inbox and rule facts never need to know about the outbox.
- Rows an op created locally (a comment, a worklog) carry the `local:` id until the push returns Jira's; the op's `target` and every later op on it are renamed in the same transaction.

**Coalescing**: an op that is still `queued` absorbs a later one on the same target. Field edits keep the earliest `base` and the latest value, and are dropped when the value is back at `base`; an edit or delete of a comment or worklog not yet pushed folds into its `add` (a deleted one drops it); a status (`transition`) or assignee (`assign`) change still `queued` or `failed` takes the newer value, and is dropped when it is back at `base`. A worklog op also names the weeks it touches (`worklogs:<Monday>`, its start before and after), so the Week page re-reads; sync writes of a week put pending worklog ops back over it.

**Pushing**

- The worker wakes on enqueue, on `app.wentOnline`, on window focus and on sign-in; online and focus also push ops that are backing off. A backed-off op sets a timer for when it is due. Nothing polls while offline.
- Per issue, before pushing: refresh `issue:KEY` (forced), then compare each op's `base` with Jira's current value. After the last op: refresh `issue:KEY` again so the row shows what Jira derived (resolution, `updated`).
- An op is marked `pushing` before its request. An op found `pushing` at startup, or whose request timed out, may already be in Jira (Jira has no idempotency keys): before sending it again, the worker looks for it (a comment or worklog by the user with the same body, created after the op) and adopts what it finds.
- `transition` resolves the target status against `GET /issue/{key}/transitions` at push time; a status the issue already has counts as done (`GET /issue/{key}?fields=status`). Every `issue:KEY` read of its extras also stores where the issue can move (`issue_transitions`, `0017_issue_transitions.sql`), so the status picker (`IssueDetails.statusChoices`) works offline. While a move waits, those are from the old status, so the picker offers the project's statuses instead; Jira refuses one the workflow doesn't allow, and it shows as failed.
- After an issue's ops are pushed, its details and extras are read again whatever their freshness (`storeDetails`, `storeExtras`).

| Jira's answer              | what happens                                                               |
| -------------------------- | -------------------------------------------------------------------------- |
| 2xx                        | Jira's response is applied (ids, timestamps), the op is deleted            |
| offline, network, 5xx, 429 | back off (`next_at`, honouring `Retry-After`), stay `queued`               |
| 401                        | the whole outbox pauses until the connection is signed in again            |
| 400, 403, 404, 409         | `failed` with Jira's `errorMessages`; the issue's later ops wait behind it |

**Field edits** (`issueSetField`, `jira/issue-edits.ts`): one `field` op per Jira field, its `target` the field id (`summary`, `description`, `labels`, `duedate`, `priority`, or the site's story points field). Values are in the app's shapes (the description as Markdown, a priority as `{ id, name }`, labels as a list, a day as `YYYY-MM-DD`, points as a number, `null` to clear) and become Jira's at push time. Applied locally to the summary column, the stored description, or the issue's raw fields. The site's priorities are read with its custom fields once per connection and kept per account (`jira.priorities`), so the priority menu works offline; points need the site's fields, looked up once online.

**Conflicts**: before a `field` op is pushed, the field is read from Jira (`GET /issue/{key}?fields=…`). Already at the new value: done. Still at `base`: pushed. Anything else (someone changed it since): the op becomes `conflict` with Jira's value kept in `theirs` (`0019_field_edits.sql`), and isn't pushed. The changes list offers Keep mine (`outbox.keepMine`: `theirs` becomes the `base`, and it goes again) and Keep theirs (discard). Adds, transitions and assignments don't conflict. Conflicts count as Not saved in the title bar.

**Retry and discard** (`outbox.retry`, `outbox.retryAll`, `outbox.discard`): retry puts a `failed` op back to `queued` now. Discard deletes the op and restores its `base` locally, then refreshes the issue; the issue's later ops that depended on it (an edit of a discarded comment) go with it.

**Undo**: a Jira-writing mutation's `capture()` returns `revertOutboxWrite`. `cancelPending` deletes the op while it is `queued` or `failed`; once pushed, `queueInverse` queues the opposite op: the field back to `base`, the added comment or worklog deleted. Status and assignee changes (`issueTransition`, `issueAssign`) instead queue the value they replaced: it merges into the op while that waits (dropping it when back at `base`), else follows it to Jira; a status move back may fail, and shows like any failed op. Worklogs (`worklogAdd`, `worklogEdit`, `worklogDelete`, `data/worklog-mutations.ts`): a new one is cancelled or deleted, an edit queues the values it replaced, a delete is cancelled or, once pushed, logs the same time again as a new worklog. Comments: an edit (`issueCommentEdit`, from your comment's menu: Edit Comment, `comment.edit`, edited in place in the thread) queues the text it replaced; a delete (`issueCommentDelete`, `comment.delete`) is cancelled, or once Jira deleted it, posts the same text again as a new comment.

**Shown to the user**

- Entities carry `pending: true` while an op on them is queued or pushing, and `syncError` while one failed or conflicts: comments on themselves, issues per field (`Issue.pending.status` / `.assignee`, from `Outbox.issuePending`, on list and epic rows and `IssueDetails.pending`).
- **On the item, a mark and no words** (`SyncMark`): a grey dashed up-arrow beside what changed (the status or assignee chip, the issue page's Details, a comment's time, a card's key line or avatar, a worklog on the Week page), a red "!" once Jira refused it; what it means is in its tooltip. It goes when Jira has the change, without a toast.
- **In the title bar, one status that explains the marks** (`StatusButton`, `view/syncStatus.ts`): `● Synced`; `Syncing N` while changes are sent; `Offline N` with what waits (also when signed out); `Not saved N`, red, once Jira refused one. With changes waiting it opens their list (`outbox.showChanges`, `OutboxPopoverPresenter`): what the state means, each change (its key, what changed, when; hover for Retry and Discard; click opens the issue), and Try now (`outbox.retryAll`). A new refusal also raises a toast.
- The inbox counts an op as the user's own activity at once (a local `self` event, replaced by Jira's when the inbox sync reads it), so _My own change clears the item_ works offline.

**Keeping ops**: issues with ops are in the prune keep-set like open tabs. Clear data never clears the outbox; signing out keeps it with the account's folder; "Sign out and remove all data" says how many changes would be lost first.

**Rich text** (comments and descriptions): Jira's ADF is the source of truth and the app edits it directly, with Tiptap (ProseMirror, whose document model ADF is built on).

- **Stored**: every read keeps Jira's ADF beside the Markdown (`issue_details.description_adf`, `issue_comments.body_adf`, `0020_rich_text.sql`). The read-only display draws the ADF (`RichTextPresenter`, docs/ui-structure.md › Rich text editing), and the Markdown only for rows stored before the ADF was kept. The Markdown (`adfMarkdown`) stays what lists, search and link extraction use.
- **Edited**: the editor loads the ADF, converted to Tiptap's JSON (`shared/rich-text.ts`: mostly renames, `strong` ↔ `bold`, `em` ↔ `italic`, `rule` ↔ `horizontalRule`, task states ↔ `checked`, a mention's `text` ↔ `label`), and saves ADF converted back. ADF with no Tiptap node (panels, media, smart links, status, dates, emoji, expands, macros…) is carried through untouched as an atom (`adfBlock`, `adfInline`) the editor shows as a chip, so editing never drops it.
- **Sent**: ops carry the ADF (`comment.add`, `comment.edit`, the description's `field` op) and the Markdown derived from it for the local rows; the ADF goes to Jira as is. Mutations also take Markdown (MCP, older callers), converted with `markdownAdf`.
- **Mentions**: `@` in the editor suggests people: those the app holds (assignees, reporters, commenters, worklog authors), then a Jira user search when online. A pick is an ADF `mention` (`{ id: accountId, text: '@Name' }`).
- **Files**: a file pasted or dropped into the editor is attached to the issue (`issueAttachmentAdd`, `attachment.add`; `useAttachFiles`) under a local id (`local:<uuid>`, made by the caller) and stands in the text as an ADF media node naming that id: an image in `mediaSingle`, any other file in `mediaGroup`. Until Jira has it, the file waits in the account folder (`attachments/pending/<uuid>`, `sync/pending-files.ts`), listed under Attachments and served by the attachment scheme from there. It uploads in turn (`POST /issue/{key}/attachments`), before the text that shows it; an uploaded image moves into the attachment cache as `<id>-full`. When the text is sent, each media node naming a local id takes the file's media id, read from where Jira redirects the attachment's content (`GET /attachment/content/{id}`, the redirect read and not followed: `watchRedirect` in `jira/requests.ts`; Jira's media store names the file `…/file/<media id>/…`); failing that, the node becomes a link to the file. Undo removes the file, in Jira too once uploaded (`attachment.delete`). Up to 100 MB a file.

**Requests**

| kind             | endpoint                                   |
| ---------------- | ------------------------------------------ |
| `transition`     | `GET` then `POST /issue/{key}/transitions` |
| `field`          | `PUT /issue/{key}` (`fields`)              |
| `assign`         | `PUT /issue/{key}/assignee`                |
| `comment.add`    | `POST /issue/{key}/comment`                |
| `comment.edit`   | `PUT /issue/{key}/comment/{id}`            |
| `comment.delete` | `DELETE /issue/{key}/comment/{id}`         |
| `worklog.add`    | `POST /issue/{key}/worklog`                |
| `worklog.edit`   | `PUT /issue/{key}/worklog/{id}`            |
| `worklog.delete` | `DELETE /issue/{key}/worklog/{id}`         |

### Attachments (`src/main/features/attachments.ts`)

- **Metadata** comes with an issue's details (the `attachment` field in the same `issue:KEY` fetch) into `issue_attachments`: id, file name, type, size, author, created. File contents are never stored in SQLite.
- **Embedded files**: ADF media ids can't be looked up through REST, so `adfMarkdown` writes each one as a reference by file name, `![name](attachment:<name>)` for a block and `[name](attachment:<name>)` inline (`shared/attachments.ts`). The renderer resolves the name against the issue's attachments; when names repeat, the one added closest to the comment's time wins. External media (a URL) is never loaded: it stays an `[attachment: name]` placeholder.
- **Images and videos only in the app.** PNG, JPEG, GIF and WebP up to 25 MB are shown: inline, as tiles under the description, and in the viewer. MP4, QuickTime (`.mov`), WebM and M4V up to 500 MB (`MAX_VIDEO_BYTES`) play in the viewer with native controls; in text and tiles they are a poster (Jira's thumbnail, when it makes one; else an icon) or a chip, never a live `<video>`. Whether a video really plays is known only when it loads (Chromium lacks HEVC and ProRes): the viewer then offers Open in Jira. Every other file (SVG, PDF, Office, archives, executables) opens in Jira in the browser (`attachments.openInJira`), so the browser's download protections apply and the app never opens a file itself.
- **Serving**: main handles the `jira-attachment://file/<id>/<thumb|full>` scheme (privileged `standard`, `secure` and `stream`, which `<video>` needs). It serves only numeric ids listed on a stored issue, only image and video types, and checks the bytes (not Jira's type label) before caching or serving them, with `nosniff`: PNG, JPEG, GIF and WebP magic for images; an ISO BMFF / QuickTime box (`ftyp`, `moov`, …) for MP4 and `.mov` (both served as `video/mp4`), EBML for WebM. Files are read from `userData/attachments/<id>-<variant>` (folder `0700`, files `0600`) or downloaded through the Jira client and cached. The renderer never sees a Jira URL or credentials.
- **Videos** play while they download. A video whole on disk (cached or temporary) is served from disk with HTTP ranges, so seeking works offline: one range (`bytes=a-b`, `a-`, `-n`) gets `206` with `Content-Range`, none `200`, both with `Accept-Ranges: bytes`; anything else `416` with `bytes */size`. Until then, a range whose start the download has already written is served from its `.part` (`servePart`; the `206` may end before what was asked, and the player asks again), so watching from the start fetches each byte once; only a range past what's written is answered straight from Jira (`proxyVideo`): the same range is asked for with a `Range` header (always closed, `bytes=a-b`, from the size stored with the attachment) and the body is streamed through, never held in memory, and cancelled when the player drops the request (a seek). Meanwhile `videoFile` downloads the whole file once, however many requests ask: streamed to a `.part` file (`takeBody` in `jira/requests.ts` hands the response, status, headers and body, to the caller and jira.js an empty one; auth, token refresh and retries stay jira.js's), capped at 500 MB, checked, then renamed; later requests use it. The ranged request goes through the client's `sendRequest` (jira.js's `getAttachmentContent` takes no headers), so it carries the same auth.
  - **Jira's answer is checked**: `206` whose `Content-Range` is exactly the range asked for of a file of the stored size (and a matching `Content-Length`, when sent), or `200` when the whole file was asked for; the player always gets our own `206`/`Content-Range`. A range starting at 0 has its first bytes checked like a download's (the type is remembered); a later range is served as the attachment's type (QuickTime as MP4). Anything else, or an error, falls back to waiting for the download and serving from disk.
  - **Jira may ignore `Range`** (unverified): a `200` to a partial range sets a per-session flag (`rangeIgnored`), and from then on a range past what's written waits until the download reaches it, then is served from the `.part`. The first ranged answer is logged once, `[jira] attachment range: asked bytes=a-b of size, got <status>, content-range …, content-length …`.
  - A video goes into the cache only when caching is on and it takes at most half the cache limit; otherwise into `attachments/playing/`, removed once unwatched for an hour, on Clear, at quit and at launch. Fetch Everything caches a video's thumbnail only. A video's thumbnail never falls back to the full file.
- **Cache**: a file's modified time is when it was last viewed. The Data settings remove files not viewed for N days and keep the folder under a size limit (least recently viewed first), at launch, on change and after downloads. Settings also clear files older than 7 days, over 5 MB, or all. Turning caching off empties it; Clear data (Attachment images) empties it; it lives in the account's folder. Downloads in progress (`.part`) are never counted or cleared, and a file that can't be deleted while it plays (Windows) is left for the next pass.

### Avatars (`src/main/features/avatars.ts`)

- People's pictures load through `jira-avatar://img/<url, base64url>` (`shared/avatars.ts`): the `Avatar` primitive turns every Jira avatar URL into one, so they show offline. Main serves them from the account folder's `avatars` (named by the URL's SHA-256), else downloads them without credentials and caches them. Only Atlassian's and Gravatar's https hosts (`isAvatarHost`, Gravatar's `d=` fallback too, since Electron's fetch hides redirects); only PNG, JPEG, GIF and WebP up to 1 MB, checked by their bytes. Anything else shows initials.
- The renderer's CSP (`vite.renderer.config.mts`) lists the scheme in `img-src`, like `jira-attachment:`: a scheme missing there is blocked in the renderer and main never sees the request, which is why avatars once didn't show through it.
- A folder of its own: outside the attachment cache's size and age limits and its on/off setting. Clear data's "Images and avatars" empties both.

### Issue page: details, related, links, development

- **Details** come from the stored `raw` of the issue's row, so they need no resync: reporter, fix versions, labels, the estimate (the site's story points fields, "Story Points" or "Story point estimate", found by name like the sprint field; else `timeoriginalestimate` as `formatDuration`), the due date, and the site's "Start date" (a custom field found by name, `findStartDateField`, requested with the other extra fields). Every issue read asks for `issuelinks`, `subtasks`, `timeoriginalestimate` and `duedate` too (`ISSUE_FIELDS`), so a list sync never drops them from `raw`.
- **Epic page** (`epicPage { key }`, topic `list:epic:KEY`): the epic's issues from its list, each with its story points, assignee, fix versions, and its open (else first) pull request once its development was read; plus what they add up to (`shared/epic.ts`): progress by status column (`EPIC_COLUMNS`: blocked, in progress, in review, to do, done) in points, or in issue counts when none has points, and one release per fix version (done / all). The epic's own fields, description, activity, development and links are its `issueDetails`. The topic changes with every issue read, list sync and the inbox, since it sums their rows.
- **Worklogs** (the issue's third tab, after Comments and Activity): everyone's time on the issue, from the same `issue:KEY` read (the inline `worklog` field, then `GET /issue/{key}/worklog` paged by 100 when it was truncated; at most 1000), in `issue_worklogs` (`0018_issue_worklogs.sql`): id, author, start, seconds, plain-text comment. A Jira copy: replaced on each read, pruned with its issue, cleared with descriptions and comments. The tab counts them, sums the time (yours and everyone's), and orders them by start like the other tabs (`threadOldestFirst`). Yours can be edited and deleted from the entry's menu (`worklog.edit`, `worklog.delete`), and Log time (`worklog.log`, ⇧⌘L: the clock in every issue header, side panel or page; without a key it logs on the issue the window shows) adds one; the worklog outbox ops write this table too, so a change shows here and on the Week page at once, with its sync mark. The Week page's `worklogs` table stays the user's own time by week.
- **Related**: the parent (not an epic, which has its own label), subtasks, then Jira issue links worded from this issue's side ("is blocked by" → "Blocked by"), each with the status Jira nests in the link.
- **Links** (`IssueDetails.links`, built by `data/links.ts`), each address once, in this order:
  - **local**: added in the app (`issueLinkAdd`, `issueLinkRemove`; http(s) only, the title defaults to host and path). The user's own data in `issue_local_links` (`0015_issue_links.sql`): never sent to Jira, never pruned with issues, and not cleared by Clear data (they go with the account's folder).
  - **jira**: remote links (`GET /issue/{key}/remotelink`, http(s) only) in `issue_remote_links`, replaced on each `issue:KEY` refresh.
  - **text**: http(s) URLs in the description and comments, titled by the Markdown link text (smart links have none, so host and path); the Jira site's own pages and Atlassian's media store are skipped.
- **Development** (`jira/development.ts`): Jira's dev-status API (undocumented; read defensively, through the client's raw `sendRequest`). The summary names the instance types (GitHub, bitbucket, GitLab…); only then are their `repository` (commits) and `pullrequest` (branches, pull requests with reviewer states) details read. Builds come from the summary's counts. Stored as one JSON document per issue in `issue_development`; null when Jira reports nothing. Remote links, development and transitions never fail the refresh: an error is logged and the stored value stays.
- Remote links and development are Jira copies: pruned with their issue, cleared with descriptions and comments.

### IPC (`src/main/ipc/`)

All data channels are typed in `src/shared/data/` and nowhere else:

| channel        | direction | purpose                                                                                    |
| -------------- | --------- | ------------------------------------------------------------------------------------------ |
| `data:read`    | invoke    | `{ query, params }` → `Snapshot` from SQLite; also asks sync to refresh the topic if stale |
| `data:mutate`  | invoke    | `{ mutation, params }` → applies locally, queues outbox, returns the new `Snapshot`        |
| `data:refresh` | invoke    | force-refresh a topic (pull to refresh, retry)                                             |
| `data:changed` | broadcast | `{ topics: Topic[] }` after any committed write, local or from Jira                        |
| `sync:status`  | broadcast | `{ topic, state: 'idle' \| 'syncing' \| 'error', lastSyncedAt, error? }`                   |
| `net:status`   | broadcast | `{ online: boolean }`                                                                      |

Broadcasts go to every `webContents` (all windows and the menu bar popover), so all views stay in step without coordinating with each other.

### Undo (`src/main/data/undo.ts`)

The undo stack and its commands are described in [commands.md](commands.md#undo-and-redo); this is how a mutation takes part.

- A mutation opts in by giving its implementation `undoable(params)`, which returns an `UndoPlan` (or `null` when nothing would change) instead of writing: `label` ("Mark ONE-12 as done"), `done` ("Marked ONE-12 as done"), `capture()`, `apply()`, and optionally `afterUndo`, a command run in the triggering window (the inbox reopens an item that came back).
- The plan resolves its params first (`every read item` → the ids it meant), so redo re-applies the same write to the same rows.
- `capture()` runs just before `apply()`, in one transaction, on the first run and on every redo; it returns the revert. **Local-only state** (`inbox_state`): snapshot the affected rows (or their absence) and restore them. **Jira writes**: return `revertOutboxWrite(restoreLocal, { cancelPending, queueInverse })`, which drops the write's outbox entry while it is still unpushed, else queues the compensating write. No Jira-writing mutation exists yet.
- `runMutation(mutations, name, params, topics, record?)`: `data:mutate` passes the undo feature's `record` (unless the renderer sent `undoable: false`); MCP and background work call it without one, so their writes are never recorded.
- Reads and refreshes are never recorded.
- Undoable today: every inbox mutation (`inboxMarkRead`, `inboxMarkUnread`, `inboxMarkAll`, `inboxClear`, `inboxClearAll`, `inboxSnooze`, `inboxWake`), Jira writes through the outbox (`issueCommentAdd`, `issueTransition`, `issueAssign`; Outbox › Undo), and links added in the app (`issueLinkAdd`, whose plan makes the link's id once so redo puts back the same row; `issueLinkRemove`, which snapshots the row).
- A mutation's topics are fixed, or computed from its params (`issueLinkAdd` touches `issue:KEY`; `mutationTopics`).

## Shared contract (`src/shared/data/`)

- `models.ts`: the renderer-facing entity types (`Issue`, `Comment`, `Attachment`, `Worklog`, ...), plus `pending` / `syncError` markers for unsynced local changes.
- `topics.ts`: the topic vocabulary, built by functions so keys never drift: `topics.issue('ONE-2318')`, `topics.issueComments('ONE-2318')`, `topics.list('needs-me')`, `topics.projects()`.
- `queries.ts` / `mutations.ts`: a registry mapping each name to its params and result type, and the topics it reads or touches. Main implements every entry; the renderer calls by name.
- `Snapshot<T>`: `{ data: T; syncedAt: number | null }`.

## Renderer (`src/renderer/data/`)

### Per-window cache

TanStack Query (`@tanstack/react-query`) is the in-memory cache; the query key is the topic. Freshness belongs to the main process, so queries use `staleTime: Infinity` and are invalidated only by `data:changed`. They read SQLite, never the network, so they use `networkMode: 'always'`: the default pauses every query while Chromium reports offline, which hides local writes made offline. A single listener (in `data/client.ts`) subscribes once per window and invalidates the matching keys. Refetching then reads SQLite through IPC, which is cheap.

### Data hooks

One hook per functionality, reusable from any container in any window:

- Reads: `useIssue(key)`, `useIssueComments(key)`, `useIssueAttachments(key)`, `useIssueWorklogs(key)`, `useIssueList(view)`, `useProjects()`, `useSyncStatus(topic?)`, `useOnline()`.
- Writes: `useMutation(name)` over the mutation registry (`issueCommentAdd`, `issueTransition`, `issueAssign`, `worklogAdd`, `worklogEdit`, `worklogDelete`, the inbox's, the rules'…); a command handler runs it, so every write has a palette entry and a shortcut where it has one.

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

## What exists today

The first slice: `0002_issues.sql` (`issues`, `issue_lists`, `sync_state`), repositories in `db/issues.ts` and `db/sync-state.ts`, the `assigned` list fetched by `jira/issues.ts`, `SyncEngine` in `sync/engine.ts`, the `issueList` query, `ipc/data.ts` (`data:read`, `data:refresh`, `data:changed`, `sync:status`), all composed by `features/issues.ts`. Renderer: `data/client.ts`, `useDataQuery`, `useIssueList`, `useSyncStatus`. Worklogs: `0003_worklogs.sql`, `db/worklogs.ts`, `jira/worklogs.ts` (JQL `worklogAuthor = currentUser()` for the week, then each issue's worklogs filtered to the user), the `worklogs` query and `useWorklogs(week)`. Week topics (`worklogs:2026-10-05`) are a topic family: fetched when read, kept in the background sweep for 30 minutes after the last read. Needs me inbox: `0004_inbox.sql` (`inbox_events`, `inbox_state`), `db/inbox.ts`, `jira/inbox.ts` (activity on issues the user is assigned to, reported or watches: status changes, assignments, comments and @mentions, linked issue moves; the user's own activity is stored as `self` and hides everything before it; a field change keeps the changelog's `fromString` / `toString` whole as the payload's `from` / `to`, which the Activity tab diffs for prose fields), `data/inbox.ts` (pure, deterministic build of items and checks), the `inbox` query and `useInbox`. The inbox topic is related to the assigned list and worklog weeks (`SyncEngine.relate`), so it recomputes when they change. First local-only mutations through `data:mutate`: `inboxMarkRead`, `inboxClear`, `inboxSnooze`, `inboxWake` (`useMutation`); they change `inbox_state` only and never reach Jira, so there is still no outbox. `net:status` is folded into the `offline` sync state. Rules (docs/rules.md): `0005_rules.sql` (`rules`, `event_levels`, `rule_matches`, `rule_runs`, `rule_hits`, `rule_asks`, `notifications`, `project_statuses`), repositories `db/rules.ts`, `db/notifications.ts`, `db/statuses.ts`; the engine in `main/rules/` (`facts`, `evaluate`, `engine` are pure; `service` applies a run's effects); the inbox sync stores every event, the user's own marked `self`, runs the rules over new ones, then prunes events older than 30 days except those of items still in Needs me (docs/rules.md → Retention: Needs me never expires); `data/inbox.ts` builds items from event levels, rule matches and asks. Rule mutations (`data/rule-mutations.ts`) are local-only; rule changes apply to new events only; list changes (including `ruleCreate`) are undoable by restoring the whole list, so is the editor's Save (`ruleSave`, update-only; the stored `enabled` stays); `rulesResort` (the `rules.resort` command, Apply rules to existing events) is undoable by restoring the levels of the events it changed. Settings (docs/settings.md): `features/settings.ts` owns the `app.preferences` store (one JSON row in `settings`) and the `settings.*` commands; each feature applies its own preferences by subscribing (sync interval and wake in `features/issues.ts`, the involved JQL's watcher clause and the dock badge in `features/inbox.ts`, rule options in `rules/service.ts`, notifications in `features/rules.ts`, with held ones in the `notifications.held` setting and the quiet-hours / digest windows in `rules/hold.ts`). The `settingsInfo` query (topic `settings`, related to the inbox, rules and lists) reads sizes, counts and the site's custom fields, fetched once per connection by the `settings` topic (`jira/fields.ts`). Clear data (Settings › Data) clears only what is ticked (`settings.clearData`, choices in `CLEAR_DATA`): Jira copies re-sync without notifying; the user's own data (Searched, "New" markers in `issue_seen` (`0014_issue_seen.sql`), Needs me, history) is unticked by default. "Activity history" keeps open items' events and decisions (`forgetClosedEvents`). Each account keeps its own folder, so signing out and reconnecting never forget anything (see Accounts). Issue details: `0006_issue_details.sql` (`issue_details`, `issue_comments`), `db/issue-details.ts`, `jira/issue-details.ts` (description and comments, ADF → Markdown via `adfMarkdown`), the `issue:KEY` topic family and the `issueDetails` query; `issues.jqlSearch` stores results in the `jql` list. MCP (docs/mcp-server.md): `0007_mcp.sql` (clients), `0008_mcp_requests.sql` (approvals), `src/main/mcp/`. Attachments: `0009_attachments.sql` (`issue_attachments`), kept by `db/issue-details.ts` with each issue's details, `features/attachments.ts` (scheme, disk cache, `attachments.*` commands) and `IssueDetails.attachments`; the renderer's `AttachmentViewerContainer` steps through an issue's images.

## Flows

**Open an issue (cold)**: `useIssue` → cache miss → `data:read` → SQLite row returned and rendered → main sees the topic is stale and online, refreshes from Jira → writes → `data:changed` → every window showing that issue refetches from SQLite.

**Comment offline**: `useAddComment().run` → `data:mutate` → comment row (marked `pending`) and outbox entry in one transaction → `data:changed` → every window shows the comment with a pending marker. When online, the outbox worker posts it, stores Jira's id and timestamps, clears `pending`, broadcasts.

**Same issue in two windows**: both caches hold `topics.issue(key)`; a transition in one window commits locally and broadcasts; the other window invalidates and re-reads. No renderer-to-renderer messaging exists.
