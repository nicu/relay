# Shell redesign

The window's frame works the way Linear's does. The title bar is a strip of tabs, and every tab is a page with its own history. The sidebar holds the account switcher, search and New issue at the top, and the sync status at the bottom. Each page has its own toggle for its right panel. Dark can be pure black, or any background the user picks. Motion is smooth throughout. Search gets a page of its own. Several Jira accounts are signed in at once, and each window shows one of them.

Visual spec: the canvas [Relay shell redesign](https://claude.ai/artifact/5EsLTem44CX3UD7syMnYtp) (Shell, Account switcher, Sidebar footer, Search page, Appearance, and the motion note). Its values go through tokens, as `reference/` does. Its issue rows are placeholders (below).

## What does not change

- **Issues look as they do today.** `IssueRowPresenter`, `IssueCardPresenter`, `StatusIcon`, `PropChip`, keys, pills and avatars are not restyled. A new place that shows issues uses them (`e2e/reuse.spec.ts`). Linear-style rows are a later, separate item (Later, below).
- Commands, stores, undo, the outbox, rules and MCP stay as they are. A new action is a command with a ⌘K entry and a shortcut, as everywhere else (CLAUDE.md).
- Lists stay on the shared virtual components, and loaders on `useLoaderVisible`.

## Decisions

### 1. Tabs: any page, its own history

- A tab is a place in the app: Inbox, My work, Triage, an issue, an epic, a project, `Search: diagram`, Settings pages. Each tab keeps its own back/forward stack. Clicking a sidebar row or an issue key navigates the current tab. ⌘-click, middle-click and `issue.openInTab` open a new tab. **+** (⌘T) opens a new tab on the "Open to" page.
- **Pinned tabs** stay. They sit first in the strip, icon only, and survive Close all. **Groups, auto-grouping (`tabsGroupBy`) and preview (`issuePreview`) go away**, along with their commands, settings, menu rows and MCP tools (`tabs_group`, `tabs_ungroup`, `tabs_ungroup_all`, `tabs_update_group`, `tabs_move_group`, `tabs_close_group`). A one-time migration turns open issue tabs into tabs, keeping pins and order.
- The sidebar's **Open** section goes, because the strip shows open tabs. **Pinned** stays in the sidebar as a list of the pinned tabs (the mockup shows it).
- The **clock button** opens Recently viewed. It lists any page, not only issues (the `recent` list grows to pages). Each row is `kind · title`, and selecting a row opens it in the current tab. ⌘P still lists recent issues first.
- **State**: main owns it, as today (store `issues.tabs` becomes `tabs`). Each tab has an id, its history (page ids) and an index, and may be pinned. The state is kept **per account** (`{ [owner]: TabsState }`, using `ownerKey` from `main/accounts.ts`), so multi-account (decision 7) finds it already split. Every change is a command running a pure transition in `shared/tabs.ts`. Undo works as today for open, close and pin. Navigating within a tab is not an undo step.
- **Window's history**: `useNavigation`'s single stack becomes the active tab's stack. `nav.back` and `nav.forward` act on that tab. Each window has its own active tab (store `app.page` reports it as now).
- **Keep-alive**: tabs that were visited recently stay mounted but hidden, in React 19's `<Activity mode="hidden">` (no effects, no renders while hidden). The rest unmount and restore from a **snapshot** when shown again: scroll position, selection, open panel pane, filters, folds. The snapshot is saved on hide, kept in memory per tab, and dropped when the tab closes. The number kept is preference `tabsKeptAlive` (1 to 10, **default 1 for now**), in Settings › Advanced. The snapshot covers what the shared hooks already persist (`useListPageCursor`, the virtual list's scroll, `useSwitchedPane`); a page whose state isn't covered there joins it. `e2e/performance.spec.ts` gains a budget for switching tabs and for memory with 20 tabs open.
- **Strip overflow**: tabs shrink down to a minimum width, then the strip scrolls sideways, with the active tab kept in view. The strip draws in the title bar's drag region, and its tabs are `no-drag`.
- **Built (stream A)**, as docs/commands.md › Tabs and docs/ui-structure.md › Sidebar and tabs say. Left for after E's motion tokens reach main (TODO): the tab cross-fade (`view-transition-name` on the page area and the shown tab), the title bar's lead column following the sidebar's fold (`transition: flex-basis var(--dur-slow) var(--ease-in-out)` on `TitleBarLayout`'s `.lead`, none under reduced motion), and the row sliding to the window's edge as macOS full screen takes the lights. `tabs.spec` opens a page, an issue and an epic in tabs; a search tab joins it once D's Search page lands.

### 1b. The frame on every platform (as Linear does)

One row at the top holds the window controls and the tabs. There is no separate title bar on any platform. It builds on `shared/window-frame.ts` (`captions: overlay | drawn | frame`) and the `env(titlebar-area-*)` spacers, and never guesses a fixed width.

- **macOS**: `titleBarStyle: 'hiddenInset'`, the traffic lights inset into the row and vertically centred on it (`trafficLightPosition` follows the row's height token). The sidebar toggle, clock and back/forward come after the lights. In full screen the lights go away and the row moves left to the window's edge, without a jump (animated with the sidebar, decision 6). Double-clicking empty strip does what the system setting says (zoom or minimise, `systemPreferences` `AppleActionOnDoubleClick`).
- **Windows**: frameless with `titleBarOverlay`. The system draws minimise, maximise and close at the right, coloured from the derived `--desk` and the text token (updated when the theme or background changes, `setTitleBarOverlay`), and its height matches the row. The app's ≡ menu (`AppMenuPresenter`) comes first on the left, where macOS has the lights. The tabs end before the controls' area (`titlebar-area-width`). Snap layouts work on hovering maximise, because the overlay is the system's own. Double-clicking empty strip maximises.
- **Linux**: GNOME and the default use `captions: 'drawn'`: the app draws the round GNOME-style buttons at the right (or at the left when the desktop's button layout says so), with the ≡ menu at the left. A user can choose the native frame (`captions: 'frame'`) in Settings, and the row then holds no controls. A tiling window manager gets the native frame by default.
- **Everywhere**: empty strip is the drag region, and each tab, button and the + are `no-drag`. A tab is dragged within the strip to reorder it, which needs the strip as a `no-drag` area holding drag-region gaps between controls, as Linear does. The row keeps each platform's own height (`--titlebar-h-macos` 44, `-windows` 40, `-linux` 46: the native controls' metric), and the tabs are centred in it. Most of the window setup is already in `main/windows/frame.ts` and `windows/ipc.ts` (`setTitleBarOverlay`); stream A changes what the row holds, not how windows are made. The page area below is an inset card with rounded corners on the window's `--desk` (the mockup), and the sidebar sits on `--desk` with no line. Develop › Window Frame previews all three frames on any host, and `e2e/window-frame.spec` takes a screenshot of each with three tabs plus overflow, so a change that breaks one platform shows up.

- The title bar's panel toggle goes. A page that has a right panel shows a toggle at the end of its toolbar (a `HeaderBar` action, `PanelTogglePresenter`). Pages without a panel, or with a panel that can't hide, show none.
- `view.toggleInspector` keeps its shortcut. It is offered only while the shown page has a togglable panel. Whether the panel is open is stored **per page kind** (My work, Triage, an epic page, an issue page, Timesheet, Activity), not once per window. `useWindowPanels` reads it for the page shown.

### 3. Sidebar header and footer

- **Header**: the account switcher (decision 7: the current site's mark and name, with ▾), then two round buttons: Search (opens or focuses the Search page, `view.focusSearch`, ⌘F stays find-in-page) and New issue (`issue.new`). The title bar's ⌘K search field goes, though ⌘K and ⌘P stay.
- **Footer** (`SidebarLayout`'s existing `footer` slot): the sync status (a dot and a label: `Synced 2 min ago`, `Offline · 3 waiting`, `Fetching everything · 62%`, `1 sync failed`), then the errors badge and the review count, each shown only when it isn't zero. The status opens today's `OutboxPopoverPresenter`, now opening upward. The errors badge runs `nav.errors`, and the review count runs `changes.review`. `outbox.showChanges` anchors there. With the sidebar folded to a rail, the footer becomes one dot with the badges stacked as icons above it.
- The title bar keeps only: the platform's captions or menu, the sidebar toggle, the clock, back and forward, the tab strip, and +.

### 4. Background: pick the colour, not a deviation

- New preferences `darkBackground` and `lightBackground` (hex), one per mode. Settings › Appearance shows presets: Dark has Pure black `#000000`, Midnight `#08090a`, Graphite (today's `--desk`), Ink, Plum and Forest; Light has White, Mist, Paper (today's), Cream, Sky and Sage. A custom colour field sits under them. The default stays today's look (Graphite and Paper), so nobody's app changes colour on update.
- Every surface token (`--desk` … `--widget`, `--hairline`, the menu's lit row, `--sel-soft`) is derived in OKLCH from the background (`--bg-seed`): the same lightness steps as today's ramp, measured from the picked colour's lightness instead of a fixed one, and kept on its hue and chroma. In Dark they step lighter, in Light darker. Text, statuses and accents stay at their contrast against the derived surfaces. The contrast checks in `__tests__` run across every preset.
- `surfaces` (neutral, warm or tinted) becomes presets of the new picker: Warm is a cream or a warm dark, and Tinted is the seed's hue at low chroma. These are migrated once (`migrateTheme`). The `seed` stays the accent. Clay stays a shape option.
- The window's own background (`BrowserWindow.backgroundColor`, macOS vibrancy off) follows the derived `--desk`, so resizing never flashes the old colour.

### 5. Search page

- Page id `search` (and `search:<query>`, so a tab is named `Search: diagram` and comes back from Recently viewed). It opens from the sidebar's Search button, from ⌘K's "Search for …" row, from ⌘P's "Go to advanced search", and from `search.open { query }` (main command, so MCP and plugins can run it).
- Layout: a query field with today's operators (`SearchOperatorsContainer`, `is:` `project:` `author:` …). Under it, chips: **All · Issues · Comments · Code · Docs**, each with a count. Then the results, one section per kind, each a virtual list. A toggle opens a preview panel (decision 2) showing the selected result: an issue's inspector, a commit, a doc.
- **Kinds** (one query each, all `WORKER_QUERIES`, returning only what's stored):
  - Issues: today's `searchIssues` (local FTS) with the matched words marked. At the end, **Search Jira for "…"** runs a mutation (`search.jira { query, account }`) that fetches matching issues with JQL `text ~`, stores them the way an issue opened from a key is stored, and returns their keys, so they join the list.
  - Comments and descriptions: the matching line under its issue (FTS over comments and descriptions).
  - Commits and code: `knowledgeSearch` (commits, releases, code topics).
  - Docs and decisions: project docs (`docs_search`) and decision records.
- Rows reuse the existing presenters (issue rows are `IssueRowPresenter` with a match line). Keyboard: ↑↓, ↵ opens in this tab, ⌘↵ opens a new tab, Tab moves between chips. MCP gets one `search` tool that returns every kind.

### 6. Motion

- Tokens in `tokens.css`: `--dur-fast` 80 ms, `--dur` 120 ms, `--dur-slow` 180 ms, `--ease-out`, `--ease-in-out`. Today's `--dur-fast` and `--dur-base` are renamed onto these. No motion library is added.
- **Primitives** animate in and out: `Floating`, `Popover` and `Menu` fade in with a 4 px rise and fade out faster. `Overlay` (dialog and sheet) fades its scrim and scales the panel from 0.98. `Toast` slides in. `Disclosure` and fold rows animate their height. Exit animations need the element to stay mounted until they finish: one shared hook, `usePresence(open)`, returns `entering | shown | leaving | gone`.
- **Shell**: switching tabs cross-fades the page through the View Transitions API (`document.startViewTransition` around the tab switch, with `view-transition-name` on the page area and the active tab's pill, so the pill slides). The right panel slides from its edge, and the sidebar's width animates when it folds. A new row in a list fades in.
- `prefers-reduced-motion` and the existing reduce-motion preference: opacity only, 80 ms or none. Nothing waits on an animation: a command's result never depends on one finishing, and e2e runs with motion reduced.

### 7. Multi-account

- It behaves like Linear's workspaces. Several Jira accounts are signed in at once, each with its own folder (database, attachments; `main/accounts.ts` already keeps one per account) and its own sync. A **window shows one account**, and the switcher (⌥⌘1…9, ⌘K "Switch to …") changes that window only. Tabs, history, view state, rules, Inbox and notifications belong to their account. A notification names its site. Nothing merges across accounts. Two windows can show two accounts. "Open account in new window" is in the switcher.
- Main becomes account-scoped: an `AccountContext` (database, Jira client, outbox, sync, rules engine, knowledge index, read worker) per signed-in account, made on sign-in and closed on sign-out. Queries, mutations and commands carry the window's account. Stores that hold account data are keyed by account, and app-wide stores (preferences, window state) are not. MCP takes an optional `account` (default: the account shown in the last focused window). Credentials are kept per account in the secrets store.
- This is the largest part. Its own plan (`docs/plans/multi-account.md`) comes first and decides: how commands and IPC carry the account, the store keys, the read worker per account, sync scheduling across accounts, what demo mode seeds, and migrating today's single account.
- Until it lands, the switcher shows the one account plus Add account… and Sign out. Tabs are already stored per account (decision 1).

## Workstreams

Each runs in its own worktree session. The **files** lists say what each one owns; a stream changes another stream's files only where its brief says so, and then only by a line or two.

|     | Stream                                                    | Owns                                                                                                                                                                                                                                                                                 | Depends on                                                                                 |
| --- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| A   | Tab strip and keep-alive                                  | `shared/tabs.ts`, `main/features/tabs.ts`, `main/mcp/tools/tabs.ts`, `TitleBarContainer`, `TitleBarLayout`, `useNavigation`, `useWindowPage`, `useTabs`, `useTabCommands`, `useTabDrag`, `WindowMainContainer` (keep-alive), the sidebar's Open and Pinned sections, Recently viewed | —                                                                                          |
| B   | Sidebar header and footer, panel toggles in page toolbars | `SidebarLayout`, new `SidebarHeaderContainer` and `SidebarStatusContainer`, the status presenters, `useWindowPanels`, every page header's panel toggle                                                                                                                               | — (A takes the title bar's search, status and toggle out; B puts them in their new places) |
| C   | Background theme                                          | `tokens.css` surface ramps, `useTheme`, `AppContainer`'s theme attributes, preferences, Settings › Appearance, `migrateTheme`, window background                                                                                                                                     | —                                                                                          |
| D   | Search page                                               | page `search`, its containers, layout and hooks, queries `searchComments` and `searchDocs`, mutation `search.jira`, command `search.open`, MCP `search`                                                                                                                              | adds one route line to `WindowMainContainer`                                               |
| E   | Motion                                                    | motion tokens, `usePresence`, `Floating` / `Popover` / `Menu` / `Overlay` / `Toast` / `Disclosure`                                                                                                                                                                                   | the tab cross-fade comes after A merges                                                    |
| F   | Multi-account                                             | `docs/plans/multi-account.md` first, then main's account scoping                                                                                                                                                                                                                     | A's per-account tab state                                                                  |

Order of merging: C, E (primitives), B, D, A, then E's shell transitions, then F in phases.

## Tests

- e2e (demo data): `tabs.spec` (open a page, an issue and a search in tabs, back and forward per tab, pin, close, reopen from Recently viewed, restart and find them); `search.spec` (each chip, Search Jira in demo returns its seeded remote issue, ↵ and ⌘↵); `sidebar-status.spec` (offline shows waiting, the popover opens upward, errors badge opens the Errors page); `appearance.spec` (a preset and a custom colour change `--desk`, and a restart keeps them); panel toggles per page kind. `reuse.spec` adds the search results and the Recently viewed rows.
- Unit: the transitions in `shared/tabs.ts`, the tab migration, the background ramp (contrast for every preset), the search ranking, `usePresence`.
- Budgets in `performance.spec`: tab switch time, memory with 20 tabs, search's first results.

## Later

- **Linear-style issue rows**: an Appearance switch (`Issue rows: Relay | Minimal`) read only by `IssueRowPresenter`, `IssueCardPresenter` and `StatusIcon`, giving Linear's ring statuses and lighter rows. A separate item, after this ships.
- Tab groups back as Chrome-style chips, if they're missed.
- Keep-alive above 1 by default, once the memory budget allows it.
