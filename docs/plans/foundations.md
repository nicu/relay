# Foundations

Status: Built. Phase 1 is built (Nov 28): `createTestApp` (`src/test/app.ts`) on a fake Electron, the fake Jira answering in process, MCP served by level (`servedTools`), and eight flows in `src/main/__tests__/flows/` (the outbox offline and refused, a rule's ask approved and undone, a change set applied and undone, MCP at read and at read & write, a rule turned off and applied, a move through a screen and undone); the e2e specs they cover (`jira-outbox`, `jira-rule-asks`, `jira-issues`) keep only what the window shows, confirmed by an e2e run. The Assistant and plugins joined it after (Nov 30): a plugin's process runs in the test's own (`servePlugin`, its code built from source), and an Assistant worker is one the test plays (`FakeWorker`), both on the real channel. Phase 2 is built (Nov 28): every command, query and mutation is defined once in `src/shared/features/<feature>/` and parsed at every door (`src/shared/operations.ts`; `commands.ts` is 260 lines, from 3,986), the old tables and the casts gone; two types stay written by hand, `settings.set`'s and `changeSetApply`'s, since their values name the registry itself. 60 MCP tools draw the fields they pass on from their operation (`fieldsOf`), mostly narrowed to the tool's own stricter schema, the model's view of all 105 unchanged; tools that translate their fields keep their own. Phase 3 is built (Nov 29): the lists are derived (effects and access from each definition, read by `src/shared/reach.ts`; MCP tools' from their own `tool()`; the read worker's from `worker: true`; default shortcuts from `keys`) and renames are one table (`src/shared/renamed.ts`); settings are by feature (each feature's `preferences.ts` and `settings-rows.ts`, collected by `src/shared/settings.ts`). Phase 4 is built (Nov 29): queries name the tables they read, main records what each write changed with SQLite's authorizer, and windows and main's own features refresh by table; topics only say what to fetch from Jira. Phase 5 is built (Nov 29): an account is two files, `relay.db` (what the user made, and Inbox's and Activity's history) and `cache.db` (Jira's copy, one schema with a version, no migrations), and an account made before moves to them on its first open. Phase 6 is built (Nov 30): main's three utility processes (the read worker, the plugin host, the Assistant worker) talk on one channel (`core/channel.ts`: typed requests and events, ids, timeouts, cancel, failures redacted), and Forge's Vite base builds every entry, each config saying only what differs (four configs from eight). Phase 7 is built (Nov 30): the lists the docs kept by hand are `docs/reference/`, made from the definitions (`npm run docs:reference`) and checked by lint, and the docs check has no known misses left.

## Why

The app's shape is right and stays: main owns SQLite, writes go through the outbox with undo, decisions are pure functions in `src/shared`, everything runs by name, and lint holds the boundaries. What costs time is that the same fact is written by hand in several places, and the places drift:

- **A command is written twice.** `src/shared/commands.ts` is 4,387 lines and about 900 entries, and it's the most-changed file in the repo (225 commits). Each entry's types (`'issues.move': Spec<…>`, line ~781) and its metadata (`{ host, title }`, line ~3014) are separate tables.
- **Nothing checks params at runtime.** `paramsOfQuery`, `paramsOfMutation` and `paramsOfCommand` are casts; `isParams` only checks for a plain object, and each handler normalises its own. MCP tools have their own zod schemas for the same inputs, in `src/main/mcp/tools/`.
- **Derived lists are kept by hand.** `MUTATION_TOPICS`, `QUERY_TOPICS`, `WORKER_QUERIES`, `TOOL_CALLS`, `MUTATION_ACCESS`, `LEFT_OUT_REASONS`, `ASSISTANT_LEFT_OUT`, the keymap and the ⌘K rows. Phases 0 and 4–6 of the overhauls were mostly making them agree.
- **Settings are one 2,416-line file** (`src/shared/settings.ts`, 110 commits), and renames are handled case by case (`MOVED_COMMANDS`, "old keys read").
- **Refreshing a view is declared by hand.** A mutation lists the topics it touches (`MUTATION_TOPICS`); a query lists its topic (`QUERY_TOPICS`), which also decides what to fetch from Jira. Two jobs, one hand-written key, and a missed entry is a view that doesn't refresh.
- **The Jira copy migrates like user data.** 61 migrations in seven weeks, several only drops (`0051_drop_bounce_back`, `0052_drop_evidence_rules`, `0057_drop_product_knowledge`), two numbers used twice (0034, 0037), imported by hand and out of order in `src/main/db/database.ts`. Most of it is a cache of Jira that could be rebuilt.
- **Each process has its own protocol.** `reads/`, `plugins/` and `assistant/` each have a `protocol.ts`, and `browser/`, `plugins/` and `mcp/` each a `bridge.ts`; nine Vite configs build them.
- **Behaviour is mostly tested through the packaged app.** The design runs headless, but the tests that cover flows are Playwright runs of the built app, and recent commits are about making them wait reliably.
- **The reference docs are lists the code already has.** `docs/ui-structure.md` (194 commits), `docs/data-layer.md` (169) and `docs/commands.md` change nearly as often as the code.

Adding timers, for one, touched `commands.ts` (+135 lines), `data/mutations.ts`, `settings.ts`, `stores.ts`, `mcp/tools/index.ts` and four docs.

## The lines

Each phase makes one of these true. A change that breaks one is a bug.

1. **A feature declares itself in its own folder.** Its operations, settings, stores, tables and shortcuts are defined there, once; the central files only collect them.
2. **One definition, checked at every door.** An operation's input and output are a schema. IPC, MCP, plugins and the Assistant all validate against it before the handler runs.
3. **Lists are derived, never kept.** Topics to refresh, worker queries, tool lists, access, palette rows and reference docs come from the definitions.
4. **What's Jira's can be thrown away.** The Jira copy rebuilds from Jira; only what the user made needs a migration.
5. **One way to talk to a process.** Every utility process speaks the same typed request, response, cancel and error protocol.
6. **Behaviour is tested headless.** A flow that needs no window is tested without one.

## How it runs

- Starts after `product-overhaul` merges into main, on branch `foundations`, one phase at a time: build, typecheck, lint, hand over, you test in the app, then the next. Merge to main after any phase you're happy with.
- **No behaviour changes.** Every phase is a refactor: the app does what it did, and the e2e suite stays green at the end of each phase. A bug found along the way goes straight to main on its own.
- **Feature by feature.** Phases 2–4 move one feature at a time behind a compatibility shim, so the app builds after every commit; the shim goes in the phase's last commit.
- Each phase updates the docs it touches in the same change, and this status line.
- **Order.** The harness first, so every later refactor has a fast net. Definitions next, because derivation, settings and refresh all read them. Storage and processes after, as they're independent of each other. Docs last, because they're generated from everything above.

## Phase 1: the headless harness

Line 6.

- **`createTestApp()`** in `src/test/`: builds main's context on an in-memory database with demo data and every `registerXxx` from `src/main.ts`, with no window, network or keychain. It returns `run(id, params)`, `read(query, params)`, `mutate(name, params)`, `store(id)`, `undo()`, and the outbound and outbox records.
- **The Jira fake** answers the client's calls from the same seed `RELAY_DEMO` uses, so sync, the outbox's push and the rules run as they do in the app.
- **Move flows that need no window out of `e2e/`**: a move with asks, outbox push and retry, undo across a change set, a rule's dry run and apply, MCP access by level, a plugin's asked write. Each keeps one e2e test for the part only a window can show.
- **What stays in `e2e/`**: navigation, keys, focus, dialogs, `reuse.spec.ts`, `performance.spec.ts`, `privacy.spec.ts`.

**Done when:** the moved flows run in vitest in seconds, and `e2e/` keeps only what needs a window.
**You test:** nothing in the app; `npm test` and `npm run test:e2e` pass.

## Phase 2: one definition per operation

Lines 1 and 2.

- **`command`, `query`, `mutation`** in `src/shared/operations.ts`: one object per operation, holding everything known about it:
  - `input` as a zod schema (zod is already a dependency), the TypeScript types inferred from it; `output` a result's type (`typed<T>()`, not checked at run time: the handler's own typed code makes it);
  - a command's `host`, `title` and `palette`; a query's `topic`; a mutation's `touches` (so `QUERY_TOPICS` and `MUTATION_TOPICS` are derived already);
  - for a query, `reads` (Phase 4) and `jira` (what to fetch).
  - **As built**: a command's `effect` and a mutation's `access` stay in `src/shared/access.ts`'s tables until Phase 3 derives them. `access.ts` reading the definitions at load would close an import cycle (`settings.ts` imports `access.ts`, `commands.ts` imports `settings.ts`).
- **Defined in the feature's folder**: `src/shared/features/<feature>/operations.ts`, next to the feature's pure decisions. `src/shared/commands.ts` and `src/shared/data/{queries,mutations}.ts` collect the features' definitions (`DEFINED_COMMANDS`, `DEFINED_QUERIES`, `DEFINED_MUTATIONS`), and their types are derived from them; what hasn't moved stays in their hand-written tables (`LegacyCommandMap`, …) until the phase's last commit.
- **Checked at every door.** As built, every door from outside typed code already went through one of three functions: `paramsOfCommand` (a window's `command:run`, a plugin, a stored MCP request, a palette row), `paramsOfQuery` (`data:read`, the read worker, a plugin) and `paramsOfMutation` (`data:mutate`, a plugin, a stored MCP request). They parse a defined operation's params with its schema (`parseInput`), and the window's two doors record a refusal (`source: 'data'`, the operation's name) before throwing it back. The sender checks were already one function (`appSender`), so no separate router was needed. The casts went with the old tables. `isParams` stays: it also checks what has no schema (a read's options, a plugin's files).
- **MCP and plugins use the same schemas.** A tool that runs one operation takes its input schema, narrowed or described for the model where needed; no tool restates an operation's fields. Timers' tools wrap two commands each (`start_timer` is `timers.start` or `timers.switch`), so they keep their own.
- **Order, as built**: what reaches the app from outside it first (MCP, plugins, stored requests), then the window's own. A feature's outside-reachable operations moved before its window-only ones, so a feature may be in its folder and the tables at once until those follow.
- **typemockr** reads zod as an opaque module (`tsconfig.mocks.json`, `scripts/zod-for-mocks.d.ts`): it follows the data models' imports into the registries, and walking zod's types overflowed its stack.

**Done when:** each operation is defined in one place, no cast stands between IPC and a handler, and `commands.ts` is a list of imports.
**You test:** the app as usual, plus one MCP write and one plugin write.

## Phase 3: derived lists, settings by feature, renames

Lines 1 and 3.

- **Derived from the definitions:** `TOOL_CALLS`, `MUTATION_ACCESS`, `LEFT_OUT_REASONS`, `ASSISTANT_LEFT_OUT`, the ⌘K rows and `WORKER_QUERIES` (a query whose definition says `worker: true`, checked by a test that it never writes).
- **Shortcuts with their command.** A command's default binding is part of its definition; `src/shared/keymap.ts` keeps only the keymap's machinery and the user's overrides.
- **Settings by feature.** Each feature declares its settings rows next to its operations: key, schema, default, section, label. `src/shared/settings.ts` keeps the registry's machinery and collects the rows; `normalizePreferences` becomes the schemas' parse.
- **One rename table.** `src/shared/renamed.ts` maps old ids to new ones for commands, settings keys and store ids, read at the doors (IPC, stored preferences, stored rules and playbooks, MCP calls). It replaces `MOVED_COMMANDS` and the per-key "old keys read". An entry says the date it was added and goes after two released versions.

- **As built**:
  - **Access.** A command's `effect` (with `leftOut`, `jiraSearch`), a query's and a mutation's `access` are in their definitions, required for queries and mutations. The tables (`QUERY_ACCESS`, `MUTATION_ACCESS`, `COMMAND_EFFECTS`, …) and the checks moved to `src/shared/reach.ts`, which reads the registries; `src/shared/access.ts` keeps the vocabulary (levels, effects, `LEFT_OUT_REASONS`, `windowOnly`), since `settings.ts`, which the registries load, imports it.
  - **MCP tools.** Each declares its access in its `tool()`: `calls` (what it runs that has an effect), `effect` (its own), `assistantLeftOut`, `jiraSearch`; its mode is derived from them. `TOOL_CALLS`, `TOOL_EFFECTS` and `ASSISTANT_LEFT_OUT` are gone, the served tools and modes unchanged.
  - **The read worker.** A query's `worker: true` decides; the preload keeps its copy of the names (`WORKER_QUERIES`), since it loads no registry, and a test holds the copy to the definitions. The never-writes test was already there: every worker query runs on a read-only connection.
  - **Shortcuts.** A command's default is its `keys`; `KEYMAP` is built from them plus the variants' (`VARIANT_KEYS`: `issues.moveToColumn#next`, `assistant.open#swap`…). The views' key lists (`LIST_KEYS`, `GO_KEYS`, …) stay in keymap.ts: they say which view runs a key, not what it is.
  - **Settings.** Each preference is a `preference({ default, scope, onceAppWide, read })` and each row a `settingRow({ section, group, order, … })` in its feature's folder (`src/shared/preferences.ts` the machinery; docs/settings.md › Registry says which feature has which). `settings.ts` keeps the layout (sections and groups), `LEGACY_SCOPE`, the old keys' renaming and the helpers; every export kept its name and value (checked against a frozen copy of the old file, removed once it passed). A read is each key's own expression, not a zod schema: the reads that take in an older key (`surfaces`, `darkFrame`, `mcpMode`, `repos`, …) live in the definition they feed. Kept by the definitions' order, `normalizePreferences`' keys come out by feature now, not in the old file's order.
  - **Renames.** `RENAMED` holds commands, MCP tools, preference keys, Settings sections and rows, and Open to's pages, with patterns for a family (recipes became skills); `renamedId` and `renamedKeys` read it. Each entry names the version that first shipped its new id (`since`), and a test fails once two more versions shipped. `nav.flow` (1.0.1) was due and went. Stores have had no renames.

**Done when:** none of the lists above is edited by hand, and adding a setting touches only its feature's folder.
**You test:** Settings (search, every section), ⌘K, a remapped shortcut, an MCP client at each level.

## Phase 4: refresh from what was written (built)

Line 3.

- **A query declares the tables it reads** (`reads: ['issues', 'issue_lists']`). A test runs each query on the demo data with SQLite's authorizer, or a statement log if `node:sqlite` has none, and fails when the declaration is short.
- **Repositories report what they write.** Every write already goes through a repository in `src/main/db/`; each marks its tables, and a mutation's transaction broadcasts `data:changed` with the tables it touched once it commits. `MUTATION_TOPICS` goes.
- **The renderer refreshes by table.** `useDataQuery` keys its cache by the query's tables; a change refreshes what read them. The read worker answers the same way.
- **Jira freshness is sync's alone.** A query's `jira` field (today's `QUERY_TOPICS`) only says what to fetch when it's read. Sync writes through the same repositories, so its changes arrive by table like the user's.

- **As built** (by table, not row: the user's choice; a write to `issues` refreshes every read of it on show):
  - **Part one.** Main's connections record each statement's tables with SQLite's authorizer when it's prepared (`db/tables.ts`), so repositories say nothing; a write's tables are announced once committed. `TABLES` is the schema's, `captures` and `files` the sources outside it. Every query's `reads` is required, held by `query-reads.test.ts` on the demo's data.
  - **Part two.** Windows hear the tables (`data:changed`, `announceTables` in `features/issues.ts`, both databases) and read again what reads one (`meta.reads`); `Snapshot.dependsOn` is gone, and `useCommandRead` takes `reads`. A write is announced only when it changed rows: a no-op UPDATE on a read path kept windows re-reading.
  - **Part three.** Main's own listeners follow tables too (`onWritten(db, tables, listener)`: the outbox on `sync_state`, indexing on the dirty tables, Inbox on what its build reads, the rules' scheduler, tabs, timers, playbooks, statuses, Releases, the load log). Gone: `SyncEngine`'s `changed` / `onChanged` / `onTopic`, `SyncHost.announceChanged`, `sync/depends-on.ts`, every mutation's `touches` and `MUTATION_TOPICS`, undo entries' topics, and every `changed(...)` call. `calendar` joins the sources outside the database (the feed, marked by the handover). Topics now only say what to fetch from Jira (`QUERY_TOPICS`, ⌘R, sync status).

**Done when:** no hand-written list says what a write refreshes, and a query whose `reads` is wrong fails a test.
**You test:** edit, move and undo in a list, a peek and an issue page at once; a sync landing while a list is open; two windows.

## Phase 5: the Jira copy and the user's data (built)

Line 4.

- **Two files per account.** `cache.db` holds what came from Jira (issues, details, fields, links, statuses, status history, worklogs, people, sprints, the read cache, sync state). `relay.db` holds what the user made (rules, Inbox state, outbox, drafts, conversations, timers, decisions, skills, playbooks, settings). The account's connection `ATTACH`es the cache, so queries still join across both.
- **The cache has one schema and a version.** On a version mismatch it's deleted and synced again, with a progress state in the sync store. Its schema is one file, edited in place; it has no migrations.
- **Local-only columns move out of the cache.** `seen_at` on `issues`, and anything else the user sets on a Jira row, become user tables keyed by issue key.
- **The user's migrations load themselves.** `import.meta.glob` over `migrations/`, ordered by number. `npm run lint` refuses a duplicate or missing number, and the runner refuses to start on one. The existing 61 are folded into one baseline for `relay.db`: a database already at the last step is recorded as at the baseline.
- **The first open after the update** moves the user tables' rows from the old `relay.db` into the new one and rebuilds the cache from Jira. Offline, it keeps the old file and tries again on the next open.

- **Which file holds what** (decided Nov 29):
  - `cache.db`: `issues`, `issue_lists`, `issue_details`, `issue_development`, `issue_comments`, `issue_attachments`, `issue_remote_links`, `issue_transitions`, `issue_worklogs`, `issue_status_history`, `issue_people`, `issue_search` (its triggers, view and dirty table), `issue_mentions` (and its dirty table), `project_statuses`, `worklogs`, `git_commits`, `jira_reads`, `sync_state`. Its triggers and view only name its own tables, as SQLite requires.
  - `relay.db`: `inbox_events`, `activity_events`, `settings`, `rules`, `rule_asks`, `rule_matches`, `rule_runs`, `event_levels`, `notifications`, `inbox_state`, `outbox`, `outbox_ids`, `worklog_drafts`, `draft_runs`, `timer_entries`, `timer_events`, `conversations`, `conversation_messages`, `decisions`, `skills`, `skill_defaults_removed`, `change_sets`, `mcp_clients`, `mcp_requests`, `error_log`, `triage_dismissed`, `release_notes`, `issue_local_links`, `issue_seen`. (`issues.seen_at` is already unused: `issue_seen` took it in 0014.)
- **Inbox's events and Activity's history are the user's too** (decided Nov 29). They come from Jira, but a sync reads back only _Keep history for_: older events an open item holds, and every event Activity keeps, exist only here. So a rebuild never touches Inbox or Activity, and `event_levels` keeps its foreign key to its events.
- **Across the two files**, a transaction commits each file on its own (WAL): a write that lands in `relay.db` and not the cache is mended by the outbox's `reapply` and the next sync, as the cache is Jira's copy. The read worker attaches the cache read-only.
- **Parts.** One: migrations load themselves (`import.meta.glob`, the number check, past duplicates grandfathered until the fold). Two: the two files for a new account and the demo (cache schema and version, `ATTACH`, the read worker, the rebuild on a version change). Three: existing accounts move (user rows copied into a new `relay.db`, the cache rebuilt, offline keeps the old file, the 61 folded into a baseline, the old file kept one release), tested on a copy of a real account's database.

- **As built:**
  - **Part one.** `MIGRATIONS` and `APP_MIGRATIONS` are their folders' files (`import.meta.glob`), sorted by name (`migrationsFrom`, `db/migration-list.ts`): the same order the hand list had, which databases counted by `user_version` rely on. What SQL can't say is a `.ts` beside it (`0024`'s step, `0033`'s `present`, `0057`'s `compacts`). The app refuses a shared or skipped number, and so does `npm run lint` (`scripts/check-migrations.mjs`), but for `ACCOUNT_PAST` (0034 and 0037 shared, 0041 gone) until the fold.
  - **Part two.** A new account (and the demo) opens as two files: `relay.db` from `migrations/0001_baseline.sql`, `cache.db` from `db/cache-schema.sql`, attached as `cache` (the read worker's connection too, read-only). Both were generated from what the 61 steps make, and a test holds them to it (but `issues.seen_at`, unused since 0014, gone). The cache's version is a hash of its schema; another version is deleted and made again on open, and the outbox puts back what's waiting. The 61 steps moved to `legacy-migrations/`: an account made before the split still opens as one file until part three moves it. Settings' size counts both files, its Clear data sizes read both, and removing an account deletes both. The progress state for a rebuild waits for the first schema change that needs one.
  - **Part three.** An account made before the split moves on its first open (`db/split.ts`): brought up to its last step, its rows copied into a new pair beside it, Jira's copy included (copied, not read from Jira: it works offline, so the plan's offline retry isn't needed, and nothing shows missing while a sync catches up), each table's count and every foreign key checked, then put in place, the old file kept as `relay.before-split.db`. A failed move opens the old file as it was and tries again on the next open; one stopped halfway is finished. `npm run eval:split` runs it on a copy of a real database. The 61 steps stay in `legacy-migrations/` for accounts not yet moved; a later release removes them, the kept old file and the one-file path.

  - **After (Nov 30): the cache's progress state.** A cache made again on open is read again once connected and online: its lists, then everything as Fetch Everything reads it, through that run and its progress (the sidebar's row, the title bar's list, Stop), titled `Reading Jira again` with why (`issues.fetchEverything`'s `refill`). Stopped by going offline, a rate limit or an error, it starts again on the next connection.

**Done when:** a change to a Jira table needs no migration, and `src/main/db/database.ts` imports nothing by hand.
**You test:** update an existing account (online, then offline), and check that Inbox, rules, drafts, pending outbox writes and timers survive; demo mode; a second account.

## Phase 6: one protocol for every process

Line 5.

- **`defineChannel`** in `src/main/core/`: a typed set of requests and events between main and a utility process, with request ids, cancellation, timeouts, and errors carried as `{ message, ref }`, redacted before they cross. One implementation for each side (`utilityProcess` in main, `parentPort` in the worker).
- **The read worker, the plugin host, the Assistant worker and the browser host** move onto it; their `protocol.ts` files become channel definitions. The MCP stdio bridge keeps the MCP protocol and uses the channel only to reach main.
- **One Vite base config** for main, preload and the utility processes; each entry's config only names its entry and output. The renderer and the extension keep their own.
- **Crash and restart are the channel's**: a process that exits rejects its pending requests and restarts as its host decides (the plugin host's disabled buttons and Restart stay as they are).

- **Scope** (decided Nov 29: simple and robust). The channel is for the three utility processes main starts itself (the read worker, the plugin host, the Assistant worker), over their message ports: that's where the crash, timeout and cancel code is duplicated. The browser host and the MCP stdio bridge stay as they are: each speaks what the app on its other end requires (Chrome's native messaging, MCP's JSON-RPC), and their proof checks stay untouched. Each host keeps its own restart policy: the channel fails what's pending when its process exits, and the host decides whether to start it again.
- **Parts.** One: `defineChannel`, and the plugin host on it. Two: the read worker and the Assistant worker (its streamed turn as events, Stop as cancel). Three: one Vite base config.

- **As built:**
  - **Part one.** `defineChannel` (`core/channel.ts`) names each side's requests and events, as types; `mainEnd` and `processEnd` open either end on a port (`processPort` for a forked child, `parentPort` in the process). A request has an id, an optional timeout (it fails and the other side is told to stop) and an abort signal; a handler gets a signal aborted on cancel or close; a failure crosses as `{ message, ref }`, its text redacted; `close` fails what waits and aborts what runs; messages of another channel, or none, are ignored. The plugin host and worker are on it (`PLUGIN_CHANNEL`: `load` told, `run` and `call` asked), its idle, cut-off and restart rules unchanged.

  - **Part two.** The read worker is on `READ_CHANNEL` (`reads/protocol.ts`): main tells `open`, `context` and `port`, the worker tells `read`, `took` and `failed`, and its host closes the channel on exit, its restart rules unchanged. Windows' own ports keep `PortRead` / `PortAnswer`: they're the page's, not main's. The Assistant worker is on `ASSISTANT_CHANNEL` (`assistant/protocol.ts`): main tells `turn` and `stop` and answers `tool` (a data tool, now a request with an id, so `toolResult` and the worker's call ids are gone); the worker tells `progress` (step, delta, call, callEnd) and how the turn `ended` (done, failed, unsure, notFound). The turn stays told, not asked: its ending arrives as it's said, as Stop, the park and the turn's timer expect, and Stop stays `stop` (the worker kills its git and ripgrep and exits), the channel closed with it so a tool still running is aborted. Tests' fake worker runs the real worker end.

  - **Part three.** Forge's Vite plugin is the base: it keeps Electron and `node:` built-ins outside, builds CommonJS to `.vite/build`, and names a file after its entry (`[name].cjs`). So each entry in `forge.config.mts` names its output (`{ 'read-worker': 'src/main/reads/worker.ts' }`), and the configs say only what differs: `vite.node.config.mts` nothing (preload and the two bridges), `vite.process.config.mts` one file each (the read worker, the plugin host, the built-in plugins), `vite.assistant-worker.config.mts` that and its native modules outside, `vite.main.config.mts` the keyring addon outside. Four configs from eight, the same files built. The renderer and the extension keep their own. Phase 6 built.

  - **After (Nov 30): the turn is a request.** Main asks `turn` and the worker answers how it ended, so the turn's time limit is the request's timeout and Stop is its cancel, as for a plugin's command: the worker aborts the turn's model call, code tools, repository search and data tools, then main stops it as before. The runner's own timer is gone. The tests read an ending once it has arrived (`flush`), and check that Stop and the time limit cancel. The read worker asks nothing, so it has nothing to time out or cancel.

**Done when:** none of main's utility processes has its own message format, and a request's timeout and cancel work the same in each.
**You test:** an Assistant turn stopped midway, a plugin crashing and restarting, a heavy list served by the read worker, the browser bridge's capture.

## Phase 7: reference docs from the code

Line 3.

- **`npm run docs:reference`** writes the lists the docs keep today, from the definitions: commands (id, title, host, effect, shortcut), queries and mutations, settings rows, stores, MCP tools by toolset and level. It writes them into marked sections of `docs/commands.md`, `docs/settings.md` and `docs/mcp-server.md`.
- **`npm run lint` checks them** the way `oxfmt --check` checks formatting: a stale section fails, and the fix is to run the script.
- **The prose docs keep the rules and the reasons**: what a role may do, why the outbox exists, when to ask. `scripts/check-docs.mjs` checks less, and `check-docs.known.json` shrinks.

- **Where they go** (decided Nov 30): their own pages, `docs/reference/`, not marked sections in the prose docs. There are 452 commands, 81 mutations, 50 queries, 35 stores and about 90 MCP tools: in `docs/commands.md` (92 lines) they would bury the rules CLAUDE.md sends agents there to read. The prose docs link to them.
- **Parts.** One: the generator, its check in lint, the pages, and the MCP tools table gone from `docs/mcp-server.md`. Two: the docs check's known misses fixed, so `check-docs.known.json` is empty, and what prose still lists by hand (names in a row) pointed at the reference instead.

- **As built:**
  - **Part one.** `scripts/reference/pages.ts` makes five pages from the definitions: commands by group (host, whether a caller outside Relay's windows may run it and by which effect, default keys, title), queries and mutations (access, the tables a query reads, the read worker), stores, settings rows (control, preference, shown when) and MCP tools by toolset (what it does, its description's first sentence; effect, level, calls, the Jira-search and Assistant notes, listed from `createMcpToolset` with stand-ins that never run). `scripts/docs-reference.mjs` runs it through Vite's module runner (no other TypeScript runner), writes `docs/reference/` (`npm run docs:reference`) or, with `--check`, fails on a stale, missing or extra page; `npm run lint` runs the check. The formatter leaves the pages alone; `scripts/` is in the TypeScript project now, so the generator is typechecked. `docs/mcp-server.md`'s tools table is a link (`ruleHits`, a known miss, went with it); `docs/commands.md`, `settings.md` and `data-layer.md` link to their pages, and CLAUDE.md says to run it.
  - **Part two.** The docs check's 16 known misses fixed, each to what the code is now: `app.place`'s `history` and `tab`, a kind's `apply(op)` (`KindImpl`), Jira's `createSurfaceClient`, `createTokenClient` and `fetchAccount`, a view's `layout` in store `views`, `outbound.open` and `outbound.openPath`, a review's `noChange` and `note`, `DEMO_OUTBOUND`, and the chat's skills and issue keys as `useAssistantSkills` and `useMentionedIssueRefs` draw them now. With none left, `check-docs.known.json` is gone: a name the check can't find fails lint. MCP's preferences table stays: it says what each means, not what exists. Phase 7 built.

**Done when:** no doc is a hand-kept list of what's in the code.
**You test:** read `docs/commands.md` and `docs/settings.md`.

## Not changing

- **Electron.** `node-llama-cpp`, the MCP SDK, tree-sitter, ripgrep and `node:sqlite` all run in Node; another shell would cost more than it saves.
- **The four UI roles, the boundaries lint, the outbox, undo, `context.outbound`, the preload bridge.** They work and nothing above needs them changed.
- **Accounts.** `AccountContext` (docs/plans/multi-account.md) already scopes an account's services; Phase 2 only moves the `leftBehind` checks into the router.
- **Stored shapes of rules, playbooks and change sets.** As product-overhaul.md decided.

## Risks

- **Phase 5 moves user data.** It runs only on a copy until the move succeeds, keeps the old file for one release, and is tested on a real account's database before merging.
- **Phase 2 is wide.** About 900 commands and 109 queries move; done feature by feature behind the shim, it's long but never broken. A codemod writes the first draft of each feature's definitions from today's two tables.
- **Schemas that are stricter than today's handlers** could refuse a call that worked. Each schema starts as loose as its handler's normalising, and is tightened later with its own tests.
- **Phase 4's table declarations** are only as good as the test that checks them; a query the demo data doesn't exercise could slip through. The test fails on a query with no demo coverage.
