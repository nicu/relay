# Multi-account

Several Jira accounts are signed in at once, the way Linear's workspaces are. Each account syncs in the background, in its own folder. A **window shows one account**, and the switcher changes that window only. Tabs, history, view state, rules, Inbox, undo and notifications belong to their account, and nothing merges across accounts. Two windows can show two accounts. This is decision 7 of docs/plans/shell-redesign.md, stream F. The canvas's Account switcher board is the visual spec.

Status: **plan, for review.** Nothing is implemented yet.

## Where it starts

Main is built for one account. `src/main.ts` opens one folder (`openAccounts`, `src/main/accounts.ts`) and one `relay.db`, then builds one `AppContext` that every `registerXxx` closes over: one `settings`, one Jira client, one `SyncEngine`, one outbox, one rules scheduler, one undo stack, one read worker, one knowledge pair and one MCP toolset. Connecting another account writes into that account's folder and **relaunches** into it (`adopt`, `features/jira-connection.ts`).

These assume a single account today:

- **Preferences live in the account's database.** `createSettings(db)` holds `app.theme`, `app.preferences` (theme, shortcuts, `openAtLogin`, `mcpPort`, `mcpMode`, `pluginAccess`, `repositories`, …) beside `jira.*`, so each folder has its own copy.
- **The keychain vault's names are flat.** `jira.apiToken` and `jira.refreshToken` (`secrets.ts`) are replaced on each connect. Folders other than the open one have therefore lost their credentials already.
- **Every store has one value per process** (`core/stores.ts`), and `set` broadcasts to every webContents. No store is keyed by account, tabs included: `issues.tabs` is per account only because the settings table is.
- **IPC carries no account.** `command:run` passes the sender's window as `CommandContext.window`. `data:read`, `data:mutate`, `data:refresh` and `sync:status:get` (`ipc/data.ts`) run against the one `queries`, `write` and `sync`. `data:changed` and `sync:status` go to every window.
- **There is one window per kind.** `WindowManager` keeps `Map<WindowKind, BrowserWindow>`, and about ten call sites use `open('main')` or `get('main')`.
- **Some things exist once per process.** These are the attachment and avatar protocol handlers (URLs without an account), `app.setBadgeCount` (`features/inbox.ts`), and the listeners for `browser-window-focus`, `powerMonitor` resume and online, each tied to the one sync, outbox and rules scheduler. `userData/mcp.json` and the MCP server are single too, with clients stored in the account database (`mcp_clients`).
- **Some things are already per account.** These are the folder (database, `knowledge.db`, `embeddings.db`, attachments, avatars, pending files), `ownerKey`, and the bundle of a sync topic's dependencies (`sync/deps.ts`'s `TopicDeps`).

## Decisions

### 1. Two contexts: the app's and each account's

- **`AppContext`** (app-wide, one per process) holds `commands`, `stores`, `windows`, `secrets`, `outbound`, `accounts` (the registry, below), and `appSettings`. It also holds the app's error log, the MCP server and the plugin hosts.
- **`AccountContext`** (one per signed-in account, `src/main/account/context.ts`) holds:
  - `key` (the `ownerKey`), `slug` (its folder name: URL-safe and unique) and `site` (`{ name, url }`);
  - `db`, `settings` (the account's own keys), `errors` (its error log);
  - `jira` (connection and client);
  - `data` (repositories and `sync`), `outbox`, `inbox` (inbox, rules, statuses, notifications, change sets, requests), `undo`;
  - `queries` and `write` (what `main.ts` assembles today);
  - `knowledge`, `reads` (its read connection in the worker, decision 5), `pendingFiles`, `attachments` and `avatars` caches;
  - `close()`: stops its timers, workers and sync, then closes its database.
- **`openAccount(app, key)`** (`src/main/account/open.ts`) does what `main.ts` lines 165–381 do today for one folder, and returns the `AccountContext`. `main.ts` keeps the app-wide part and calls `openAccount` once per signed-in account. Sign-in calls it, and sign-out calls `close()`.
- **Feature modules split in two.** `registerXxx(app)` registers the feature's commands and stores **once**. Their handlers take the account from the command's context (decision 2) instead of closing over a `db` or `jira`. `startXxx(account)` makes the per-account parts (repositories, timers, schedulers) and returns what it adds to the `AccountContext` plus a disposer. App-only features (updates, spotlight, window frame, app menu) keep a single `registerXxx`. The timers that were module-level `setInterval`s (inbox request expiry and snooze wake, the knowledge schedule, the rules scheduler) move into `startXxx`, so `close()` clears them.
- **App settings** move to `userData/app.db` (`db/app-database.ts`, with migrations of its own in `db/app-migrations/`). It holds `app.theme`, `app.preferences`, `updates.announced`, the app's error log, and MCP clients (decision 9). An account's database keeps everything about its site and its own views: `jira.*`, `projects.followed`, `setup.skipped`, `issues.display`, `issues.filters`, tabs, `app.place`, `week.display`, `inbox.display`, `rules.*`, `notifications.held`, `drafts.next` and `calendar.feed`'s days off (copied per account; the feed URL is app-wide).
- **Preferences are app-wide**, except the ones that name a site's own ids. Those move into the account as `account.preferences`: `testField`, `testTemplate`, `projectRepos`, `draftExcluded` and `draftIgnoredFields`. Settings shows those under a section headed with the site's name. (Open question 1.)

### 2. Commands carry the account

- `CommandContext` becomes `{ window, account }`, where `account: AccountContext | null`. `CommandBus.run(id, params, from)` resolves it in this order:
  1. `params.account`, when given: a `key`, a `slug` or a site host (`acme.atlassian.net`). MCP, plugins and automation name it this way.
  2. Else the account shown by `from` (the window the trigger came from).
  3. Else the account of the **last focused main window** (`windows.lastFocusedAccount()`).
  4. Else the only signed-in account.
  5. Else `null`.

  A handler that needs an account and gets `null` returns `{ error: 'not-signed-in' }`.
- A command that **targets** something in an account (`issue.peek { key }`, `changes.review { id }`) runs on the resolved account. A window command dispatched to a window goes to a window that shows that account (decision 4).
- Command ids stay as they are, with no prefix per account. The palette, shortcuts, menus and MCP keep using the same ids. `docs/commands.md` gains a line: a `main` command's handler reads the account from its context and never from a captured variable. A unit test registers a handler, runs it from two windows showing different accounts, and checks that it saw each one's account.

### 3. Stores are scoped

- Every store in `shared/stores.ts` declares its scope with `scope: 'app' | 'account'`:
  - **app**: `app.theme`, `app.preferences`, `app.update`, `mcp.status`, `plugins.list`, `assistant.models`, the new `accounts` (below), and `calendar.feed`'s feed status.
  - **account**: `jira.connection`, `jira.projects`, `jira.projectList`, `jira.siteFields`, `projects.followed`, `issues.display`, `issues.filters`, `issues.fetchEverything`, `issues.renamed`, `issues.preview`, `tabs` (stream A's, below), `week.display`, `inbox.display`, `activity.scan`, `outbox`, `app.undo`, `assistant.turns`, `knowledge.status`, `errors.unseen`, `app.place`, `setup.flow`.
  - **window** (already per window in meaning): `app.page` and `app.toast`. Stream A owns `app.page`. A toast is an account store for now: it goes to the windows that show the account which raised it.
- `StoreHub` keeps `Map<accountKey, Map<StoreId, value>>` beside the app map. `get(id, account?)` and `set(id, value, account?)` require the account for an account store (typed: the overload takes `AccountContext` for one and nothing for the other). Broadcasts of `store:changed` go only to windows showing that account. `store:get` answers from the sender window's account.
- **Renderer**: `useStore` is unchanged, because a window shows one account. When a window switches account, main sends `account:shown { key }`. The renderer then empties its store mirror and React Query's cache, and remounts the shell under `key={account}`. Tabs and history then come from that account's `tabs` store (stream A), so each account has its own strip.
- **Stream A's `{ [owner]: TabsState }`** stays the shape on disk until phase 2. Phase 2 turns it into an account-scoped `tabs` store read from that account's own settings, and a migration splits the map into each owner's folder.
- New app store **`accounts`**: the signed-in and known accounts in switcher order. Each entry is `{ key, slug, site: { name, url }, email, avatarUrl, signedIn, status: 'synced' | 'syncing' | 'offline' | 'error' | 'signed-out', unread }`. `unread` is the Inbox count, which the switcher shows.

### 4. Windows show an account

- `WindowManager` keys windows by id. Kinds stay (`main`, `setup`, `spotlight`), and there may be several `main` windows. Each main window has `account` (`windows.accountOf(contents)`, `windows.showing(key)`), set at `open('main', { account })` and changed by `windows.show(window, key)`. Window state (bounds, account) is saved in `app.db`, and a restart reopens each window on its account.
- `get('main')` call sites become `focusedMain()` or `forAccount(key)`, depending on what they mean: the menu and the Dock act on the focused window, and a notification's click acts on the account's window.
- `windows.lastFocusedAccount()` tracks `browser-window-focus` on main windows. It is the default account for MCP, the spotlight and the tray.

### 5. Data IPC and the read worker

- `data:read` (the fallback), `data:mutate`, `data:refresh` and `sync:status:get` resolve the sender's account (`windows.accountOf(event.sender)`) and run against its `queries`, `write` and `sync`. `data:changed` and `sync:status` go to the account's windows only (`sendToAccount(key, …)` replaces `sendToWindows`).
- **One read worker process, one read connection per account.** Main sends `{ type: 'open', account, file }` for each open account and `{ type: 'close', account }` on sign-out. A window's MessagePort is bound to one account when it is made, as `{ type: 'port', window, account }`. Switching a window's account makes a new port (the renderer already handles `data:port`) and closes the old one. `reads.stop` takes the account. A crash reopens every account's connection. `ReadContext.keepFor` stays app-wide.
- **Protocol URLs carry the account's slug**: `jira-attachment://<slug>/file/<id>/…` and `jira-avatar://<slug>/…`. The one handler looks up the account by slug and refuses unknown slugs. The renderer builds these URLs from its window's slug (`relay.account`).

### 6. Credentials per account

- Vault names are scoped by account: `jira.apiToken@<key>` and `jira.refreshToken@<grant>`. App-wide secrets stay flat: `assistant.apiKey*`, `mcp.client.*`, `calendar.feedUrl`.
- **An OAuth grant can cover several sites.** Atlassian's 3LO token reaches every site its user allowed, and refresh rotates it (docs/auth-broker.md › Refreshes: "one session per sign-in"). Two sites signed in with the same Atlassian account must therefore share **one** OAuth session. Otherwise each rotation would revoke the other's token. The grant is keyed by the Atlassian account id (`oauth:<accountId>`). `src/main/jira/oauth-sessions.ts` keeps one `createOAuthSession` per grant, used by every `AccountContext` on it. Each `AccountContext`'s client asks it for a token and uses its own `cloudId`.
- Token expiry (`invalid_grant`) signs out every account on that grant. Each shows `signed-out` in the switcher, and the windows showing them open sign-in for that account (decision 8).

### 7. Sync across accounts

- **Every signed-in account syncs, whether shown or not**, like Linear's workspaces. `src/main/account/schedule.ts` is the one app-wide scheduler that replaces the per-feature listeners:
  - **Interval** (`syncEveryMinutes`, app-wide): each account on its own timer, offset by `interval / n` so they don't fetch together.
  - **Window focus**: refreshes the focused window's account only.
  - **Online** and **resume** (`syncOnWake`): every account, 5 s apart, shown accounts first.
  - The outbox is pushed per account on the same events.
- **Product knowledge**: indexing runs **one account at a time** (a queue in the app, in turn every 6 h, the shown account first after start). Only the indexing process holds its 8 GB heap limit. Each account's answering process starts on its first query and still stops after 15 minutes idle. The embedding model in `userData/models/` is shared.
- **Fetch everything** (`issues.fetchEverything`) is per account. Only one runs at a time across accounts, and a second waits with `Waiting for acme…`.
- `sync.retry` and the rest stay as they are and act on the resolved account.

### 8. Signing in, out and away

- **Add account…** (switcher, ⌘K, `accounts.add { method?: 'oauth' | 'token' }`) opens the setup window in **adding** mode (`setup.flow.adding: true`), with the same two methods:
  - **OAuth** (broker): after the code exchange, `accessible-resources` may list several sites. Setup then lets the user pick one, or several, which become one account each on the same grant. Choosing a site already signed in only switches to it.
  - **API token**: site, email and token. It is verified as today and saved under that account's key.
  
  On success `accounts.signIn` writes the account into the registry, makes its folder, saves its secret, runs `openAccount`, and shows it in the window that asked. **No relaunch.** Setup's site steps (projects to follow and the rest) run for the new account.
- **Sign out** (`accounts.signOut { account }`) deletes that account's secret (the grant's only once no account uses it), closes its `AccountContext` and marks it `signedIn: false`. Its data stays. Windows showing it switch to another signed-in account, or open setup when none is left. A signed-out account stays in the switcher, greyed, under **Signed out**. Choosing it opens sign-in with its site and email filled in, and signing back in finds everything as it was.
- **Remove data** (`accounts.remove { account }`, Settings › Data, with a confirm) signs out, then deletes the folder and the registry entry. It no longer relaunches. Remove all data on the last account still returns to a fresh setup, without a relaunch.

### 9. MCP

- One server, one port and one `mcp.json`, as today (`mcpMode`, `mcpPort` and Ask before write are app-wide). **Clients are app-wide**: `mcp_clients` moves to `app.db`, and a client reaches every signed-in account.
- Every tool takes an optional **`account`** (a site host like `acme.atlassian.net`, a slug or a key). Without it, the tool uses the account of the last focused main window (decision 4), else the most recently shown account. A new tool **`list_accounts`** returns each account's site, email, `signedIn` and whether it is the default. Each result names the account it read (`account: "acme.atlassian.net"`), so a client can tell.
- `createMcpToolset` is built once over `(account) => AccountContext`, and its tools call `account.queries` and `account.write`. A pending request (`mcp_requests`) stays in the account's database. It waits in the review of that account's windows, and `get_request` finds it by `account` plus id. Tool descriptions say: "Relay may hold several Jira sites; pass `account` to choose one, `list_accounts` lists them".

### 10. Plugins and the Assistant

- **Plugins**: one host per plugin, as now. Each bridge call (`relay.query`, `relay.mutate`) runs against the account of the command that started it, which the host passes with the call. A plugin never chooses an account. `pluginAccess` and exports (`userData/exports/<plugin>`) are app-wide.
- **Assistant**: conversations, skills and drafts are in the account's database, so each account has its own. API keys, models and linked repositories are app-wide. A turn runs for the account of the window it came from.
- Agents, standup, docs, decisions and change sets already depend only on `{ queries, write, db, stores }`, so each runs on its command's account.

### 11. Notifications, badge and menu bar

- **A notification names its site whenever more than one account is signed in.** On macOS the site's name is the notification's `subtitle`. On Windows and Linux it prefixes the title (`acme · PAY-12 Fix totals`). A digest sums only its own account's events (`acme: 4 updates`). With one account, nothing changes.
- **Clicking** focuses a main window that already shows that account. If none does, the last focused main window switches to it. Then it runs `issue.peek` or `nav.open needs-me` there, as today. (Open question 4.)
- Quiet hours, digests and held notifications follow app-wide preferences but are kept per account (`notifications.held` is in the account's settings).
- **Dock badge**: the sum of each account's `badgeCount`. **Menu bar** (`showInMenuBar`): one section per account, each headed by its site with its own count. (Open question 2.)
- `context.outbound.notify` records `{ title, subtitle }` in demo mode, so e2e can check the site.

### 12. The switcher and shortcuts

- Stream B draws the switcher for one account. Phase 3 extends it, once B has merged, with these rows:
  - each signed-in account (mark, site name, email, unread count, `⌥⌘1…9`, a check on the shown one);
  - **Signed out** accounts;
  - **Add account…**, **Open account in new window ▸** (a submenu of accounts), **Sign out of acme**.
- Commands:
  - `accounts.switchTo { account }` (main; it acts on its `from` window and returns the shown key);
  - `accounts.switchToIndex { index }` (`⌥⌘1`…`⌥⌘9`, in switcher order);
  - `accounts.openInNewWindow { account }`;
  - `accounts.add`, `accounts.signIn`, `accounts.signOut`, `accounts.remove`;
  - `accounts.reorder { keys }` (dragging in the switcher).
- ⌘K gets one **Switch to acme** row per other account (`Switch to…` section), **Open acme in New Window**, and **Add Jira Account…**.
- The order is kept in the registry. `⌥⌘N` follows it.

### 13. The registry and migrating today's account

- `accounts.json` becomes version 2:

  ```
  { version: 2,
    accounts: [{ key, slug, dir, site: { name, url }, email, avatarUrl, signedIn, grant? }],
    order: [key…], lastShown: key | null }
  ```

  It is enough to draw the switcher without opening a database. `Accounts` (`accounts.ts`) gains `list()`, `add()`, `setSignedIn()`, `remove(key)` and `dirOf(key)`. `prepare`, `select`, `claim` and `removeCurrent` go once nothing calls them.
- **Migration** (`account/migrate.ts`, once, before anything opens, unit tested on fixture folders):
  1. Read v1 (`current`, `dirs`). Each `dirs` entry becomes an account. `current`, or the userData data no one claimed, follows today's `claim` rule from its own settings.
  2. Make `app.db`. Copy `app.theme`, `app.preferences`, `updates.announced` and `mcp_clients` from the **current** account's database. Other folders' copies are left in place, unread.
  3. Copy the site-specific preferences (decision 1) from **each** folder's own `app.preferences` into its `account.preferences`.
  4. Rename the current account's `jira.apiToken` or `jira.refreshToken` to its scoped name. It stays signed in. Other folders' tokens were already overwritten by later connects, so those accounts start **signed out**. Their data is kept, and a sign-in brings them back.
  5. Split stream A's `tabs` map into each owner's folder.
  6. Write v2. A v1 build opening v2 finds no `current` and starts fresh in `accounts/unowned`, without deleting anything. Downgrade isn't supported, and the release notes say so.
- Data stored before accounts existed (`dir: '.'`, userData itself) stays where it is. Only its registry entry changes.

### 14. Demo mode

- `RELAY_DEMO_ACCOUNTS` (default `1`) seeds that many accounts. `1` is today's demo, so every existing e2e stays as it is. `2` adds **`acme-demo.atlassian.net`**, a smaller, distinct site with project `ACME`, a few issues, a different user name, its own rules (the built-ins) and an Inbox of its own. Both accounts are signed in, and the first is shown.
- `demoSecrets()` holds a token per account. `seedDemo(account, …)` runs per `AccountContext` and is skipped once the account has data, as today.
- With `RELAY_DEMO_JIRA`, the fake server (`e2e/fake-jira/`) answers both sites by host, so sign-in, sign-out and Add account run end to end. OAuth stays unreachable in demo mode, as now: API token is the e2e path.

## Phases

Each phase leaves the app working and shippable, with `npm run typecheck`, `npm run lint`, unit tests and the whole e2e suite green.

### Phase 1: app-wide settings, scoped secrets, registry v2 (one account still)

- `app.db` with its migrations. App-wide settings move into it, and `registerSettings` reads `app.preferences` and `app.theme` from it. The site-specific preferences move to `account.preferences`.
- Vault names scoped by account and by OAuth grant (`oauth-sessions.ts` with one session per grant), with the rename migration.
- `accounts.json` v2 and its migration. Switching still relaunches, now through `lastShown`.
- The `AccountContext` type, with `main.ts`'s per-account half moved into `openAccount(app, key)`, still called once. `CommandContext.account` is filled in (always the one account).
- The scope of each store declared in `shared/stores.ts` (a test checks every store has one). It isn't enforced yet.
- **Tests**:
  - unit: v1 → v2 for a fresh install, a pre-accounts folder, two folders, and current unset;
  - unit: the settings move, the secret rename, `account.preferences`;
  - e2e `account-upgrade.spec`: starts on a seeded v1 folder, checks that the theme, preferences, MCP clients and tabs are kept and that it is still signed in;
  - the rest of the suite stays unchanged.

### Phase 2: everything routes by account (still one open)

- Features split into `registerXxx(app)` and `startXxx(account)`, with handlers reading `context.account`. Module-level timers move into `startXxx`.
- `StoreHub` enforces scopes. `bus-ipc` and `ipc/data.ts` resolve the sender's account. Broadcasts go to the account's windows.
- The read worker holds per-account connections and ports. Protocol URLs carry the slug.
- `WindowManager` allows several main windows, each with an account, with call sites moved off `get('main')`. Window state is restored per window.
- Undo, toasts and errors are per account. The Errors page shows the account's errors plus the app's.
- Stream A's tabs become an account store.
- **Tests**:
  - unit: StoreHub scoping (one account's set reaches only its windows), CommandBus resolution order, read-worker routing with two fake accounts;
  - e2e: a second main window on the same account (`app.openNewWindow`) behaves as the first, and `performance.spec`'s budgets hold.

### Phase 3: several accounts at once

- Every signed-in account is opened at start. The app scheduler (decision 7) and the knowledge queue run across them.
- Add account (API token, and OAuth with site choice), sign out keeping data, Remove data, all without a relaunch.
- The `accounts` store, the `accounts.*` commands, ⌥⌘1…9, the ⌘K rows, and Open account in new window. The switcher's rows extend stream B's container (after B merges).
- Demo `RELAY_DEMO_ACCOUNTS=2`, and the fake Jira answering two sites.
- **Tests** (e2e `accounts.spec`, two demo accounts):
  - switching a window changes its issues, Inbox, rules and tab strip, and switching back restores them;
  - ⌥⌘2 and ⌘K › Switch to acme switch the window;
  - Open in new window shows both accounts side by side, and an edit in one never appears in the other;
  - undo in one account's window doesn't undo the other's;
  - Add account through the fake Jira works;
  - after sign-out the account shows as Signed out, and signing back in finds its data;
  - Remove data deletes its folder;
  - a restart reopens both windows on their accounts.
  - `reuse.spec` adds the switcher's rows. `privacy.spec` checks that each account's secret is scoped and that no window holds another account's data. `performance.spec` gets a budget for start-up and memory with 3 accounts.

### Phase 4: notifications, MCP, plugins

- Notifications naming their site and routing their click, the badge sum, and the menu bar per account.
- MCP's `account` parameter, `list_accounts`, and app-wide clients. Plugins and the Assistant run on the command's account.
- **Tests**:
  - e2e: a rule firing in the not-shown account records a notification with its site as subtitle, and clicking it switches the window;
  - MCP over HTTP in demo: `list_accounts`, `search_issues` with and without `account`, a write landing in the named account's outbox, and the default following the last focused window;
  - a plugin command run from the acme window reads acme's data.

### Phase 5: docs and polish

- Docs: data-layer › Accounts (rewritten), commands (the account in the context, store scopes), mcp-server (`account`, `list_accounts`), plugins (bridge account), security (slugged protocol URLs, scoped secrets), rules (notifications per account), auth-broker (one session per grant), and docs/plans/shell-redesign.md decision 7 marked done.
- Settings › Accounts: the list, reorder, sign out, remove, and each account's site-specific preferences.

## Open questions

1. **Which preferences are per account?** The proposal is app-wide except the five that name site ids (`testField`, `testTemplate`, `projectRepos`, `draftExcluded`, `draftIgnoredFields`). Should notification rules' preferences (`notifyFor`, quiet hours, digest) also be per account, for a work site and a side site?
2. **Dock badge**: the sum across accounts (proposed), or only the shown account's count?
3. **Background sync for accounts no window shows**: always (proposed, like Linear), or paused after some days unshown to save battery and memory?
4. **Notification click** for an account no window shows: switch the last focused window (proposed, like Linear), or open a new window?
5. **MCP clients reach every account** (proposed). Or should a client be granted per account (`read-write` on work, `off` on acme)? That could come later as an option on each client.
6. **Folders whose tokens are gone** (connected before, then overwritten) start as Signed out in the switcher (proposed). Should they be hidden until signed in again instead?
7. **One OAuth sign-in, several sites**: offer to add every site the grant reaches (checkboxes, none ticked beyond the chosen one), or only the chosen one?
