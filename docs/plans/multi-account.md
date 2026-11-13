# Multi-account

Several Jira accounts are signed in, the way Linear's workspaces are, and the switcher moves between them **in place, without a relaunch**. The app shows one account at a time in its one window. Only the shown account is open: its database, sync, rules, knowledge and notifications run, and the others stay closed until switched to, for performance (background sync for the others can come later). Tabs, history, view state, preferences that are about the site or its notifications, rules, Inbox, undo and MCP access belong to their account. Nothing merges across accounts. This is decision 7 of docs/plans/shell-redesign.md, stream F, and the canvas's Account switcher board is the visual spec.

Status: **approved (Nov 12). Phases 1a, 1, 2 and 3 done; phase 4's MCP part done (each client bound to the account it was added in, the server kept across switches: docs/mcp-server.md › Accounts); notifications naming their site next.** Accounts have no keyboard shortcuts by default (Switch to Account 1…9 can be given one in Settings › Keyboard shortcuts): ⌘1… may go to tabs instead. The switcher shows each account's host, not its sync state or unread count: those need its folder open. Built differently from decision 1's split in one way: a feature isn't split into `registerXxx(app)` and `startXxx(account)`. An account's features register as they always have, through a context whose commands, stores, listeners, timers, IPC and protocol handlers belong to the account's **scope** (`account/scope.ts`, `CommandBus.scoped`, `StoreHub.scoped`); closing the scope stops all of it, and the next account registers them again. A switch then reloads the window, which starts every page, store mirror and read port on the new account. Same outcome, without touching every feature's signature.

## Where it starts

Main is built for one account. `src/main.ts` opens one folder (`openAccounts`, `src/main/accounts.ts`) and one `relay.db`. It then builds one `AppContext` that every `registerXxx` closes over. That context holds one `settings`, one Jira client, one `SyncEngine`, one outbox, one rules scheduler, one undo stack, one read worker, one knowledge pair and one MCP toolset. Connecting another account writes into that account's folder and **relaunches** into it (`adopt`, `features/jira-connection.ts`).

These assume a single account today:

- **Preferences live in the account's database.** `createSettings(db)` holds `app.theme` and `app.preferences` (theme, shortcuts, `openAtLogin`, `mcpPort`, …) beside `jira.*`, so each folder has its own copy, and switching shows another account's theme.
- **Secret names are flat.** The keychain vault keeps `jira.apiToken` and `jira.refreshToken` (`secrets.ts`), and each connect replaces them. Today an account you switched away from therefore keeps its folder and data but loses its credentials.
- **Everything is fixed at startup.** Stores (`core/stores.ts`), the data IPC (`ipc/data.ts`), the read worker's connection, the attachment and avatar protocol handlers, `app.setBadgeCount`, and the focus, resume and online listeners are all bound to the one account.
- **Some things are already per account.** These are the folder (database, `knowledge.db`, `embeddings.db`, attachments, avatars, pending files), `ownerKey`, and the bundle of a sync topic's dependencies (`sync/deps.ts`'s `TopicDeps`).

## Decisions

### 1. The app's context and the shown account's context

- **`AppContext`** (one per process): `commands`, `stores`, `windows`, `secrets`, `outbound`, `accounts` (the registry, decision 8), `appSettings`, the app's error log, the MCP server and the plugin hosts.
- **`AccountContext`** (`src/main/account/context.ts`): the shown account. It holds:
  - `key` (the `ownerKey`), `slug` (its folder name) and `site` (`{ name, url }`);
  - `db`, `settings`, `errors`;
  - `jira`, `data` (repositories and `sync`), `outbox`, `inbox` (inbox, rules, statuses, notifications, change sets, requests), `undo`;
  - `queries`, `write`, `knowledge` and `pendingFiles`;
  - `close()`, which stops its timers, workers and sync, then closes its database.
- **`openAccount(app, key)`** (`src/main/account/open.ts`) does what `main.ts` lines 165–381 do today for one folder, and returns the `AccountContext`. `app.account()` returns the current one, or `null` when none is signed in.
- **Feature modules split in two.**
  - `registerXxx(app)` registers the feature's commands and stores **once**. Their handlers read `context.account` (decision 2) instead of a captured `db` or `jira`.
  - `startXxx(account)` makes the per-account parts (repositories, timers, schedulers, listeners) and returns them with a disposer.
  - Module-level `setInterval`s move into `startXxx`: the inbox's request expiry and snooze wake, the knowledge schedule and the rules scheduler. The same goes for `browser-window-focus`, `powerMonitor` and online listeners, so `close()` clears all of them.
  - App-only features keep a single `registerXxx`: updates, spotlight, the window frame and the app menu.

### 2. Switching in place

`accounts.switchTo { account, waiting? }` (main command) does the following, in order:

1. **Changes not in Jira yet ask first** (`shared/account-switch.ts`). Every change is saved in the account's database as it's made, so a switch never loses one. With some queued or being sent and no `waiting`, the command switches nothing: it returns `asks: { waiting }` and sets the `accounts.switching` store, which the window shows as a dialog, like an app asking before it quits (`AccountSwitchContainer` on `ConfirmPresenter`):
   - **Switch Now** (the default, `waiting: 'queue'`): they stay in that account's database and go out the next time it's shown.
   - **Wait Until Sent** (`waiting: 'send'`): sends them now (backed-off ones too), shows how many are left, and switches once none is; offline or signed out, it asks again saying why. Switch Now still switches meanwhile.
   - **Cancel** (`accounts.cancelSwitch`): stays.
     No fixed wait: a push under way as the account closes writes nothing when it ends (its database is closing), so its op stays as being sent and the account looks for it in Jira before sending it again when it opens (`resetPushing`, uncertain). Switch to Account 1…9 and ⌘K ask the same way.
2. It ends the current account's work:
   - The outbox stops: nothing more is pushed or retried.
   - Running jobs are cancelled: Fetch everything, an Assistant turn, knowledge indexing, and a rules run.
   - The current context then closes.
3. `openAccount(target)` runs, the account's stores are loaded from its settings, and the read worker reopens on its file (decision 4).
4. Main sends `account:shown { key, slug, site }` to the window. The renderer empties its store mirror and React Query's cache, and remounts the shell under `key={account}`. Tabs and history come from the account's own `tabs` store (stream A), so each account has its own strip, restored as it was left.
5. The new account syncs at once, as at startup.

- `lastShown` in the registry records the account, and the next launch opens it.
- It's one window at a time: there is no "open account in new window", and two accounts are never shown together.
- Unit-test the order: a pending write survives the switch and is pushed when switching back, and timers from the old account don't fire after it.

### 3. Commands and stores

- `CommandContext` becomes `{ window, account }`, where `account` is `app.account()`. A handler that needs an account and gets `null` returns `{ error: 'not-signed-in' }`. A command's `params.account`, which only MCP and automation pass, must name the shown account. Any other name is refused with `{ error: 'account-not-shown', account }` (decision 9).
- Command ids stay as they are. `docs/commands.md` gains a rule: a `main` command's handler reads the account from its context, never from a captured variable.
- Every store in `shared/stores.ts` declares `scope: 'app' | 'account'`:
  - **app**: `app.theme`, `app.preferences`, `app.update`, `mcp.status`, `plugins.list`, `assistant.models`, `accounts`.
  - **account**: everything else (`jira.*`, `projects.followed`, `issues.*`, `tabs`, `week.display`, `inbox.display`, `activity.scan`, `outbox`, `app.undo`, `app.toast`, `assistant.turns`, `knowledge.status`, `errors.unseen`, `app.place`, `account.preferences`).
- Account stores are reloaded on a switch (`StoreHub.resetAccount(values)`), and the hub refuses an account store's `set` when no account is open. A test checks that every store declares a scope, and that a switch leaves no account store with the old account's value.
- Stream A's `{ [owner]: TabsState }` stays on disk as A writes it. Phase 2 turns it into an account-scoped `tabs` store kept in that account's own settings, and a migration splits the map into each owner's folder.

### 4. Data IPC, read worker, images

- `ipc/data.ts`, `bus-ipc` and the broadcasts (`data:changed`, `sync:status`) look up `app.account()` on each call instead of fixed `queries`, `write` and `sync`. With nothing open, reads return empty data and writes are refused.
- **The read worker stays one process**, and on a switch it gets `{ type: 'open', file }`, which closes its previous connection. The window's MessagePort is remade (the renderer already handles `data:port`), so a read in flight across the switch is dropped, never answered from the wrong account.
- **Attachment and avatar URLs carry the account's slug**: `jira-attachment://<slug>/file/<id>/…` and `jira-avatar://<slug>/…`. The handler refuses a slug other than the shown account's. This way Chromium's image cache can't show one site's attachment `10023` in another, since both sites can have that id.
- **Product knowledge**: its two processes belong to the open account and stop with it. The embedding model in `userData/models/` is shared.

### 5. Preferences: app-wide and per account

- `userData/app.db` is new (`db/app-database.ts`, with its own migrations in `db/app-migrations/`). It holds `app.theme`, the app-wide preferences, `updates.announced`, the app's error log and MCP clients (decision 9).
- **Nothing is shared between accounts but how the app runs.** Each account keeps its own look, repositories, chats and window state; what stays app-wide is what can only be one thing on the computer.
- **App-wide**: how the app runs.
  - Running: `openAtLogin`, `spotlightShortcut`, `showInMenuBar`, `shortcuts`, `autoUpdate`, `crashReports`, `windowFrame`, `tabsKeptAlive`.
  - Shared resources: `builtinKeepLoadedMinutes` (the model files are on disk once), `mcpPort` (one port), MCP clients.
  - The user's own: `timeFormat` and `weekStartsOn`.
- **Per account, its look** (so accounts can be told apart at a glance, when someone customizes one): light / dark (`app.theme` in the account's database), `seed`, `darkBackground`, `lightBackground`, `contrast`, the custom frame's colours, `clay`, `fontSize`. And its `repositories` and `commitEmails`: each account's code, and who commits to it, are its own. And its Assistant (`assistant`: provider and model) with its API keys, and its calendar feed (secrets `assistant.apiKey*` and `calendar.feedUrl` as `<name>@<account>`, `accountSecrets` in `secrets.ts`): a company may require its own key or a local model, and a job's days off come from its calendar. The ones every account shared before are copied to each account known at the upgrade, then the shared copy goes (`moveSharedSecrets`, at startup), so an account added later starts with none; Remove all data forgets an account's. An account with none of its own yet starts from what app.db kept before they moved (`mergePreferences`).
- **Window state, per account**: everything a window keeps in its storage (folds, filters, panel sizes and open panels, view modes, the Timesheet's range, the Assistant's chat tabs) is under the shown account's key (`renderer/hooks/accountStorage.ts`); a value kept before is where each account starts, and chat tabs, which name one account's conversations, go to the first account that opens.
- **Per account** (`account.preferences`, in the account's database): what is about the site, its work or its notifications.
  - Site ids: `testField`, `testTemplate`, `projectRepos`, `draftExcluded`, `draftIgnoredFields`.
  - Notifications: `notifyFor`, `sound`, `quietHours`, `digest`, `dockBadge`.
  - Sync: `syncEveryMinutes`, `syncOnWake`, `keepDays`, `rulesRunAfterSync`, `cacheAttachments`, `attachmentsMaxMB`.
  - Work: `workingHours`, `workingDays`, `daysOff`, `breakMinutes`, `worklogStepMinutes`, the draft weights, `openTo`, `sidebarEpics`, `threadOldestFirst`, `worklogsMineOnly`.
  - Access: `mcpMode`, `mcpAskBeforeWrite`, `mcpAllowJql`, `mcpDisabledTools`, `pluginAccess`, `agentDefault`, `claudeCodeIn`, `composerSendTo`, `quickActions`, `useCode`, `assistantAccess`, `assistantAskBeforeWrite`.
- The `app.preferences` store stays the one object the renderer reads: main merges the two (`{ ...app, ...account }`). `settings.set` writes each key to where it belongs (`PREFERENCE_SCOPE` in `shared/settings.ts`, one entry per key, with a test that none is missing). Settings shows the per-account ones under a heading with the site's name. A new account starts from the defaults, except the notification and work preferences, which it copies from the account shown when it was added.
- The calendar feed is each account's (above): its URL and the days off read from it.

### 6. Credentials

- Secret names are scoped: `jira.apiToken@<key>`, `jira.refreshToken@<grant>`, and an account's Assistant keys and calendar feed, `assistant.apiKey*@<key>` and `calendar.feedUrl@<key>` (`accountSecrets`). `mcp.client.*` stays flat, because a client's token is app-wide and its access is per account (decision 9).
- **One OAuth sign-in can reach several sites.** The OAuth flow signs in an Atlassian _user_, and Atlassian lets that one sign-in reach every Jira site the user allowed (work and a side project, say). Each refresh rotates the token, and an old one used after 10 minutes revokes the whole sign-in (docs/auth-broker.md › Refreshes). If two accounts on the same Atlassian user each kept their own copy, switching to the second would use a stale token and sign both out. So the refresh token is stored once per **grant**, and a grant is one sign-in, not one user: `oauth:<accountId>:<uuid>`, made at each browser sign-in (`newOAuthGrant`) and kept in the account's registry entry. Atlassian's approval names the site it is for, so a later sign-in's token may not reach an earlier one's sites: keyed by the user alone (as first built, `oauth:<accountId>`), adding a second site replaced the first's token and every request to the first site got 403. Accounts signed in before keep that user-keyed grant (`legacyOAuthGrant`) until they sign in again. Every account on a grant uses its one token, through one session (`src/main/jira/oauth-sessions.ts`). `invalid_grant` signs out every account on that grant.

### 7. Signing in, out and away

- **Add account…** (switcher, ⌘K, `accounts.add { method?: 'oauth' | 'token' }`) shows the setup page in the window in **adding** mode, with the same two methods:
  - **OAuth**: after the exchange, Atlassian lists the sites the sign-in reaches. Setup shows them, the first ticked, and each ticked site becomes an account on the same grant. A site already signed in only switches to it.
  - **API token**: site, email and token, verified as today.

  On success, the registry gains the account, its folder and secret are made, and `accounts.switchTo` shows it. Setup's site steps (projects to follow, …) then run for it. **No relaunch.** Cancelling returns to the account that was shown.

- **Sign out** (`accounts.signOut { account }`) deletes the account's secret (the grant's only once no account uses it) and marks it signed out, keeping its data. If it was shown, the app switches to the next signed-in account, or shows setup when none is left. A signed-out account stays in the switcher under **Signed out**. Choosing it opens sign-in with the site and email filled in, and signing back in finds everything as it was.
- **Remove data** (Settings › Data, with a confirm, `accounts.remove { account }`) signs out and deletes the folder and the registry entry, without a relaunch.

### 8. The registry and migrating today's accounts

- `accounts.json` becomes version 2. It is enough to draw the switcher without opening a database.

  ```
  { version: 2,
    accounts: [{ key, slug, dir, site: { name, url }, email, avatarUrl, signedIn, grant? }],
    order: [key…], lastShown: key | null }
  ```

- `Accounts` gains `list()`, `add()`, `setSignedIn()`, `remove(key)` and `dirOf(key)`. `prepare`, `select`, `claim` and `removeCurrent` go away once nothing calls them.
- **Migration** (`account/migrate.ts`, once at startup, before anything opens, unit tested on fixture folders):
  1. Each v1 `dirs` entry becomes an account. `current`, or the pre-accounts data in userData, follows today's `claim` rule.
  2. `app.db` is made, and the app-wide preferences, theme, `updates.announced` and MCP clients are copied from the **current** account's database.
  3. Each folder's per-account preferences are copied from its own `app.preferences` into its `account.preferences`.
  4. The current account's token is renamed to its scoped name, so it stays signed in. An account connected before, but replaced since, still has its folder and data but no token, because the next connect overwrote it. Those come back as **Signed out** in the switcher (decision 7): one sign-in and they're as they were.
  5. Stream A's `tabs` map is split into each owner's folder.
  6. v2 is written, keeping v1's `current` and `dirs` beside it, so a v1 build still opens the same folder.

### 9. MCP, plugins, the Assistant, notifications

- **MCP** (built, docs/mcp-server.md › Accounts; redesigned in review, Nov 13: "bind to one"): one server, port and `mcp.json`, kept across switches, with the open account's tools swapped in. MCP clients don't know about accounts: **each client is bound to the account shown when it was added** (`mcp_clients` in `app.db`, its `account` and one `access`). Its calls run only while Relay shows that account; otherwise they're refused naming both sites ("Relay is showing personal.atlassian.net; this client is for work.atlassian.net. Switch to it in Relay first."). Settings › MCP lists the shown account's clients; the same app added in two accounts is two clients with two tokens, and each config names the server after its site (`relay-work`). Tools take no account argument and there is no `list_accounts`. Existing clients bind to the account whose database held them; Remove all data removes the account's clients and tokens. A pending request lives in the shown account's database and is reviewed there.

- **Plugins**: one host per plugin. Bridge calls run on the shown account, and each account's `pluginAccess` decides.
- **Assistant**: conversations, skills and drafts are in the account's database. API keys, the model and repositories are app-wide. A turn running at a switch is cancelled.
- **Notifications** come only from the shown account, the only one syncing. With more than one account signed in, each names its site: the `subtitle` on macOS, and a title prefix (`acme · PAY-12 Fix totals`) elsewhere. `outbound.notify` records `{ title, subtitle }` in demo mode.
- **Dock badge and menu bar**: the shown account's count only.

### 10. The switcher, shortcuts and ⌘K

- Stream B draws the switcher for one account. Phase 3 extends it, once B has merged, with:
  - each signed-in account: mark, site name, email, `2 waiting` when its outbox holds writes, `⌥⌘1…9`, and a check on the shown one;
  - **Signed out**;
  - **Add account…**;
  - **Sign out of acme**.
- Commands:
  - `accounts.switchTo { account }`;
  - `accounts.switchToIndex { index }` (⌥⌘1…9, in switcher order);
  - `accounts.add`, `accounts.signOut`, `accounts.remove`;
  - `accounts.reorder { keys }` (drag in the switcher).
- ⌘K gets **Switch to acme**, one row per other account, plus **Add Jira Account…**.
- The app store `accounts` lists each account as `{ key, slug, site, email, avatarUrl, signedIn, shown, waiting }`. It reads `waiting` from each folder's outbox count, saved at switch-away, without opening the folder.

### 11. Demo mode

- `RELAY_DEMO_ACCOUNTS` (default `1`, so today's e2e stays as it is). With `2`, it adds `acme-demo.atlassian.net`: project `ACME`, a few issues, a different user, the built-in rules, and an Inbox of its own. Both accounts are signed in, and the first is shown.
- `demoSecrets()` keeps a token per account. `seedDemo` runs on each account's first open.
- With `RELAY_DEMO_JIRA`, the fake server answers both sites by host, so Add account (API token) and sign-out run end to end.

## Phases

Each phase leaves the app working, with `npm run typecheck`, `npm run lint`, unit tests and the whole e2e suite green.

### Phase 1a: registry v2, credentials per account (done)

- `accounts.json` version 2 (`readRegistry`, `Accounts.list` and `describe`), still writing version 1's `current` and `dirs` for earlier builds; switching still relaunches.
- Secrets `jira.apiToken@<owner>` and `jira.refreshToken@<grant>`, flat names moved on first read (`scopedSecret`); a grant's token kept while another account signed in on it uses it; `invalid_grant` signs out every account on the grant. The connection keeps the registry's site, email, grant and signed-in state current.
- Tests: `accounts.test.ts` (v1 → v2, fresh install, unowned folder, claim, second folder, grant), `jira-credentials.test.ts` (token under its account, legacy token moved, sign-out keeps others, shared grant).
- Not yet: sign-in sharing one OAuth session between accounts at once (only one is open until phase 2), and listing every site at OAuth sign-in (phase 2's Add account).

### Phase 1: app-wide settings, scoped secrets, registry v2

- `app.db` and `PREFERENCE_SCOPE`: the app-wide preferences and theme move there, the per-account ones to `account.preferences`, and the `app.preferences` store is merged from both.
- Secrets scoped by account and grant (`oauth-sessions.ts`), with the rename migration.
- `accounts.json` v2 and its migration. Switching still relaunches, now through `lastShown`.
- The `AccountContext` type: `main.ts`'s per-account half moves into `openAccount(app, key)`, called once at startup. `CommandContext.account` is filled in.
- Every store declares its scope (checked by a test, not enforced yet).
- **Tests**:
  - unit: v1 → v2 (fresh install, pre-accounts data, two folders, `current` unset);
  - unit: the preference split and merge (`PREFERENCE_SCOPE` covers every key);
  - unit: the secret rename and the shared grant;
  - e2e `account-upgrade.spec`: a seeded v1 folder starts still signed in, with its theme, preferences, MCP clients and tabs kept.

### Phase 2: switching in place

- Features split into `registerXxx(app)` and `startXxx(account)`, with handlers reading `context.account` and timers and listeners in `startXxx`.
- `accounts.switchTo` (decision 2), `StoreHub.resetAccount`, the data IPC looking up the account per call, the read worker reopening, slugged image URLs, and the renderer's reset on `account:shown`.
- Sign-in of another account and sign-out without relaunch (setup's adding mode), with the switch reachable from ⌘K and ⌥⌘1…9.
- Demo `RELAY_DEMO_ACCOUNTS=2`, and the fake Jira answering two sites.
- Stream A's tabs become an account store.
- **Tests**:
  - unit: the switch order (a pending write survives and is pushed on return; old timers don't fire);
  - e2e `accounts.spec` (two demo accounts):
    - ⌥⌘2 shows acme's issues, Inbox, rules, preferences and tab strip, and ⌥⌘1 restores the first as it was left;
    - undo after switching doesn't undo the other account's edit;
    - an edit made offline in one account is still waiting after a switch away and back;
    - Add account through the fake Jira, sign out (Signed out row, data kept, sign back in);
    - a restart opens the last shown account.
  - `performance.spec`: a budget for the switch time. `privacy.spec`: secrets scoped, and no attachment URL of the other slug answers.

### Phase 3: the switcher

- Stream B's switcher (after B merges) extended with the rows in decision 10, the `accounts` store and `accounts.reorder`.
- Settings › Accounts: list, reorder, sign out, remove data, and each account's preferences under its site.
- **Tests**: `reuse.spec` adds the switcher's rows. `accounts.spec` adds switching, adding and signing out from the switcher.

### Phase 4: MCP, plugins, notifications, docs

- MCP clients bound to one account each (done). Plugins on each account's grant. Notifications naming their site.
- **Tests**:
  - e2e: MCP over HTTP in demo (a client added in the first account runs there, and is refused after a switch to Acme naming both sites; a client added in Acme runs there);
  - e2e: a notification records its site as subtitle with two accounts, and none with one.
- Docs: data-layer › Accounts (rewritten), commands (account in the context, store scopes), mcp-server, plugins, security (slugged URLs, scoped secrets), auth-broker (one session per grant), rules (preferences per account), and shell-redesign's decision 7 marked done.

## Later

- Background sync for accounts not shown, with notifications naming their site. Its scheduling (staggered intervals, one knowledge indexer at a time) is sketched in this plan's first version, in git history.

## Settled in review

- **Writes waiting at a switch** ask first (decision 2): Switch Now keeps them queued in their account, pushed when it's shown again; Wait Until Sent sends them, then switches. No fixed wait.
- **One OAuth sign-in reaching several sites**: sign-in lists every site it reaches, with the chosen one ticked, and each ticked site becomes an account on the same grant.
