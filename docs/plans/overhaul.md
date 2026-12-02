# Overhaul plan (Nov 23, 2026)

Status: Built (merged into main, Nov 24). The side panel tabs question is decided in [product-overhaul.md](product-overhaul.md) (option D). Turns [consistency-audit.md](consistency-audit.md) (findings, referenced below as §N) and [settings-overhaul.md](settings-overhaul.md) (agreed) into phases.

## How it runs

- **Phase 0 goes straight to main.** Its fixes are small and independent, and they shouldn't wait on a branch.
- **Phases 1–10 go on branch `overhaul`.** One phase at a time: build, typecheck, lint, hand over, you test in the app, then the next phase. Merge to main after any phase you're happy with, so the branch never drifts far.
- **Each phase updates the docs it touches** (ui-structure, commands, data-layer, mcp-server, …) in the same change, so §9 doesn't regrow. Phase 10 is only the leftover sweep.
- **Tests.** Each phase writes or updates tests for what it changes. Suites run at the end of a phase, not after every edit.
- **Order.** Guards come first, so later phases can't regress quietly. Vocabulary comes next, because every later phase touches labels. Mass renames of command ids come last, because they touch everything.

## Phase 0: bugs and risks (on main)

Fix §0, except 0.5 and 0.6, which need Phase 1's cleanup.

- **Plugins:**
  - Plugins can no longer run `mcpRequestApprove`, `changeSetApply`, `rulesImport` or deletes; mutations go through an allow-list.
  - Plugin reads go through a query allow-list.
  - `plugins.setAccess` asks before widening, like MCP (0.1–0.3). Phase 4 replaces all of this with the Access model.
- **Single fixes:**
  - `WindowFrameContainer` deps (0.4)
  - ⌥M (0.7)
  - undoable Errors deletes (0.8)
  - seed skills at account open (0.9)
  - MCP approval topics (0.10)
  - `checkLink` in `browser.open` (0.11)
  - `redact:false` only for write clients (0.12)
  - redact persisted and broadcast errors (0.13)
  - `release_readiness` group and doc (0.17)
  - delete `STORE_SCOPE` (0.18)
- **Specs:**
  - Performance and privacy specs use `Mod+N`, walk real pages and wait for them (0.14, 0.15).
  - Privacy iterates every store and seeds a model key (0.16).
- **Left for later:** browser bridge auth (0.19) moves to Phase 4.

**You test:** plugins page, ⌥M on an epic, deleting and undoing errors, Skills after a fresh account, approving an MCP local write.

## Phase 1: guards and test harness

Nothing visible. Makes the rules checked instead of remembered (§1, §10).

- **oxlint:**
  - Add the `react` plugin with the hooks rules set to error, then fix each of the 10 disables.
  - Make warnings fail lint.
- **Import rules:**
  - `hooks/` never imports containers.
  - `data/` never imports hooks or anything above.
  - Overrides for `src/plugins/**` and the top-level `src/*.ts`.
  - Presenters and primitives import only types from `view-models/`. Turn this on as a warning; Phase 7 makes it an error.
- **`check-boundaries`:**
  - any `window.relay.` outside `hooks/` and `data/`
  - `autoUpdater`, `netGet`, `execFile`/`spawn`, `dialog.` and `writeFile` outside `outbound/`
- **Catalog tests (vitest):**
  - every main command has a trigger (palette, menu, key, MCP or setting) or is listed as internal
  - every non-Mod binding is in a view-key list
  - shared bindings are declared
  - every query marked pure is in `WORKER_QUERIES`
  - every MCP tool has a group and a doc line
- **Docs check:** a script that greps backticked identifiers in `docs/` against the code, run by `npm run lint`.
- **Test harness:**
  - one `relaunch()` and one `resize()` helper
  - specs seed data through a demo-only command, never by writing SQLite
  - `run` and `outbound` exported from helpers, and `ready()` everywhere
  - `MockIssueRow` builder, plus other main DB rows added to typemockr
  - `trim-mocks` prunes stale mocks and writes its header once
  - `@vitest-environment node` on every main test; one style of electron mock
  - drop the fixed sleeps and the duplicate `settle` helpers

**You test:** nothing in the app. `npm run lint` and the suites pass on the new rules.

## Phase 2: vocabulary and formatting

One glossary and style guide, applied everywhere text is drawn (§8, §3d).

- **Write `docs/copy.md`:**
  - the glossary (decisions below)
  - casing: Title Case for commands and menus, sentence case in the window
  - ellipsis, quotes, apostrophes
  - empty-state, error, toast and loading patterns
  - command naming: suffixes for selection vs targets, delete/remove/discard, singular/plural namespaces. New code follows the naming from here on; existing ids are renamed in Phase 9.
- **Menus take their labels from `COMMANDS[id].title`.** In-app menus and the menu bar stop retyping them.
- **Platform text is computed:**
  - every shown key goes through `bindingLabel` (no literal ⌘, Esc or Enter)
  - `revealLabel(platform)` replaces "Show in Finder"
- **`shared/format.ts` is the one home for:**
  - `plural`, `listed`, `ago`, dates, clock (respecting 12h/24h), durations and units
  - `errorMessage`, `issueKeyProject`, `dayOf`, `initials`
  - delete the copies (58 inline error messages, 6 `plural`s, the calendar formatters, …)
- **Test ids:** shared actions get explicit test ids from the command id, not from the label; `-head` becomes `-header`.
- **Shapes:** issue and person shapes are built from `IssueRef`/`IssueSummary`/`Person`; `pending` gets distinct names.

**You test:** menus, palette, toasts, empty states and dates read consistently; nothing says Finder on another OS.

## Phase 3: errors and the data path

One way in for errors and for reads (§7). Mostly invisible; the Errors page shows more.

- **Errors:**
  - `errors.record` replaces every `console.warn` path
  - failed queries and mutations are recorded at `data:read`/`data:mutate`, in the worker host and in `Write`
  - MCP listener and Assistant tool failures are recorded
  - one `errorRefs` table; background refreshes record instead of `.catch(() => {})`
- **Jira calls:** `userSearch` and the attachment range move into `jira/`.
- **Reads:**
  - The 12 pure queries join `WORKER_QUERIES`.
  - Renderer reads go only through `renderer/data/`; `people.search`, `issues.lookup` and `search.jira` get data hooks.
  - Every data hook returns `ReadResult`; `useAttachFiles` uses `useMutation`.
- **Main-side structure:**
  - One `parseJson`.
  - SQL moves into `db/` (MCP clients).
  - `db/` stops importing `jira/`.
  - One `*-queries.ts` per area with injected repositories.
  - One `queryDepsFrom` shared by main and the worker.
- **Query conventions:**
  - one meaning of `syncedAt`
  - shared params checks and `clampLimit`
  - one `NO_PARAMS`
  - one pagination shape
  - `dependsOn` only, so `sync.relate` goes
- **Schema:**
  - indexes on `issues.project_key`, `epic_key`, `parent_key` and `issue_lists.issue_key`
  - a migration for the numbering collisions, if they cause trouble

**You test:** go offline and online, open a missing issue, break the model endpoint: each failure shows on the Errors page once, with redacted text.

## Phase 4: Settings and Access

Build [settings-overhaul.md](settings-overhaul.md) as agreed, together with the permission rework it depends on (§6).

- **One capability table in `shared/`:** for each level (Off, Read, Read & write), the queries, mutations, commands and tools allowed. MCP, the Assistant and plugins all check against it, replacing Phase 0's stopgap allow-lists.
- **Tool modes describe the effect:** Jira write, local, or external action. Ask-first and listing follow the mode; "propose for review" has one rule.
- **The Access section:** one list (Assistant, each MCP client, each plugin) with Off / Read / Read & write. The server is On/Off plus port. One "Ask before changes" opens the review dialog. One "Allow Jira searches" applies to all. The tool list applies to the Assistant too. A migration maps today's server level, client levels and Assistant access onto per-row levels, never widening any.
- **Plugins get `relay.run`** for commands their level allows; MCP gets `plugins_run`.
- **One rule-tools definition** shared by MCP and the Assistant. The Assistant's prompts are built from the tools it is actually offered.
- **Browser bridge:** a per-launch key handed to the native host (0.19).
- **The rest of the settings doc:**
  - new sections and nav groups
  - drops: signal weights, Tabs kept ready (fixed at 1), Answer times, coming-soon rows, duplicates
  - moves: rules, testing instructions, playbook triggers, quick actions
  - Model rows shown per provider

**You test:** the whole Settings window, and an MCP client, a plugin and the Assistant each at Read and at Read & write, with and without Ask.

## Phase 5: one way to build a list page

Rules, Skills, Playbooks, Errors and Captures stop hand-wiring (§2b–2f).

- **One `useEntityListPage` plus a list container,** generalised from Errors and Captures. It owns cursor, selection, keys (through the keymap, with no hard-coded Enter, ⌘C or Space), the row menu (`useCommandEntry`), delete-with-undo (no confirm dialogs) and restore-on-relaunch.
- **One header-over-list layout:** `RulesPageLayout` folds into the issues view layout, which gets a generic name; Inbox's header becomes `ListPageHeaderPresenter`.
- **Actions move into toolbars:**
  - Errors detail, Search preview and the Activity notice go to `tools`.
  - Rule, Skill and Playbook editors lose their footer.
  - Search's panel toggle moves to the header's end.
- **Side-panel states:**
  - one empty-panel presenter, always under the switch header
  - the issue panel gets the issue page's lookup and unavailable state
  - Search gets an error branch; Timesheet a loader
- **Stragglers:**
  - the Standup list in Inbox and the Activity tree get the issue-list keys, menus and ⌘K selection
  - Triage keys write once per selection
  - Inbox "Mark unread from here" becomes a command
- **Written rules (in ui-structure.md), then applied:**
  - what Esc does
  - whether a list selects its first row on arrival
  - how widely view state is shared: per view, decided once
- **Where view state lives:** per-view state moves to main stores (layout mode, folds, page filters), so `issues.showList` and its siblings work headless.

**You test:** Rules, Skills, Playbooks, Errors, Captures, Search and Activity each against Inbox and My work: keys, menus, undo, empty panel, relaunch.

## Phase 6: one issue-view pipeline

(§2a)

- **`IssuesPageContainer` is split:**
  - grouping, pinning and folding go into hooks such as `useIssueViewGroups`
  - the body choice becomes a pure view-model
  - the timeline types move to `view-models/`
  - the container lands under ~200 lines
- **The epic page becomes a `head` caller** like Project and Release; `EpicPageContainer`, `EpicIssuesContainer` and `useEpicViewMode` go. The epic page gains the Sync submenu and the shared loading and error states.
- **One `PageSidePanelContainer`** for Project, Release, Releases, Epic, Week, Errors, Captures and Search.
- **Decide** whether Search's issue section becomes `IssueListContainer` (ticking, bulk bar), or record the exception.

**You test:** epic, project and release pages side by side (identical controls, View menu, states), and every page's side panel.

## Phase 7: shared components and roles

(§3a–3c)

- **Issue keys:** every key goes through `IssueKeyPresenter`/`IssueLink` (Outbox rows, rail related rows, errors, activity, inbox detail, cleared rows, conversation header, markdown); `RailItem.prefix` and `ChangeRow`'s key slot stop taking strings.
- **Merges and deletions:**
  - `PaletteItem`/`PaletteHeading` replace `PickerItem`/`PickerHeading`
  - `StatusPill` deleted
  - `RailGroup` becomes `GroupHeaderPresenter`
  - one release mark; status groups use `StatusIcon`
  - one rail-section presenter and one release row
  - one fact list (pick `Facts` or `RailField`)
  - the Assistant's issue card uses `IssueLabelsPresenter`
  - one month-calendar header; `ConfirmPresenter` takes children
- **Roles:**
  - `*View` types move into view-models
  - hooks stop drawing presenters
  - menu leads are built in view-models only, and `hooks/` holds hooks only
  - presenters stop calling view-models or parsing (Markdown, LinkedText and RichText get pre-built blocks)
  - calendar layouts keep only the grid
  - primitives stop deciding shown keys
  - the lint warning from Phase 1 becomes an error
- **Splits:** `IssueRailPresenter` and the Settings row container files become one component per file.
- **Renames:** `Rule*`/`Epic*`/`Issues*` pieces used generically get generic names (`Tag`, `ListPageLayout`, `PageHeadPresenter`, …); `MonthCalendarContainer` becomes `WorklogMonthContainer`.
- **Deletions:** dead exports.
- **`reuse.spec` covers the edges:**
  - every issue-key place, status icons in rails, tabs and timeline
  - group headers in Search, Releases and MCP tools
  - both empty states, `ChangeRow`, `EntryRow`, `SideRow`
  - the test-id sweep covers every page and dialog, and `expectEveryControlHasTestId` runs in `renderApp`

**You test:** a visual pass over rails, Inbox detail, Outbox, Errors, Activity and the Assistant card; keys now preview, open and menu everywhere.

## Phase 8: design tokens

(§4) Visible but subtle; compare before and after screenshots per page.

- **`tokens.css` becomes three layers:**
  - scales: space, control size 16/20/24/28/32, radius 5 steps, type ~6 sizes, opacity, elevation 1–4
  - semantic state: hover-row, hover-control, selected-row, on-segment, disabled, dim, dragging, focus-ring inset/outset, hairline/edge
  - component aliases onto those
  - target: well under half of today's 689 tokens, all in one `:root` block per theme
- **Primitives:**
  - one focus-ring and one hover rule
  - one `Chip` (size, variant, shape) replacing five
  - `CheckboxBox`, `Kbd`, `Divider` and `tones.module.css` used everywhere they're copied
  - one field radius and height per size
  - `ToolButton` sizes collapse (no 16px target)
  - `StatusButton` renders `Spinner`, with one keyframes file
- **Rows:** pick-list rows follow `--row-h` at every font size.
- **Clay** overrides the radius scale only; soft tints derive with `oklch(from …)`; priority colours follow the theme fixes.
- **Structure over compensation:** negative-margin bleeds become parent gutters; the key column becomes a shared track; `SidebarLayout` stops remapping tokens (a density prop on `SideRow`).
- **Docs:** ui-structure.md's design-values paragraph is rewritten from the new scales.

**You test:** every page in light, dark, Clay and font size 14; focus with the keyboard; hover rows.

## Phase 9: command catalog and MCP surface

(§5, §6 names)

- **Rename command ids to the Phase 2 naming table** through `movedCommandId`, so saved keymaps and settings follow:
  - selection/targets suffix pairs
  - delete/remove/discard
  - singular/plural namespaces
  - `week.*`/`timesheet.*` merged
  - page ids matching page names
- **Variants become params:** `accounts.switchTo { n }`, `issue.openInAgent { target }`.
- **Commands:**
  - Main commands for `inbox.done`/`dismiss`/`snooze`.
  - The four dead commands are deleted.
  - Single-issue writes return an outcome.
  - `many` is added to the four field changes.
  - "Search Jira" and "Clear Filters" duplicates are merged.
- **Raw IPC goes:** refresh and sync status become a command and a store; title-bar close runs `window.close`.
- **MCP runs commands instead of rebuilding them:** `transition_issue` runs `issue.move`, the timer tools run `timer.*`. The Log time dialog uses `worklog.delete` for all three cases.
- **Menus:** one "open main window, then run" helper for the menu, notifications and Settings; the Timers menu uses command entries; the origin is always explicit.
- **Composition matches the docs:** account switching moves out of `main.ts`; handlers move into `features/`; stores move into `stores.ts`.
- **MCP tool names follow one grammar,** with the old names kept as aliases for a release. Parameter names, time units and `.describe()` are made uniform; validation happens once.
- **Shortcuts:** the grammar is fixed (views ⌥⌘, verbs ⌥), the Go-menu order matches ⌘1–9, and shared keys are declared.

**You test:** palette, menus and shortcuts across pages; an existing custom keymap still works; MCP clients with old and new tool names.

## Phase 10: sweep

(§9)

- **Leftover docs:** whatever earlier phases didn't already fix.
- **Plans:**
  - mark built plans (change-sets, decision-record, releases)
  - mark superseded ones (assistant-v2/v3, parts of notion-obsidian)
  - fix plugins, playbooks and shell-redesign
  - add a status line convention: Planned / Building / Built / Superseded
- **Product-knowledge leftovers:**
  - delete `knowledge-index.sql`, the stale comments and the orphan doc comments
  - decide on `shared/analysis`: trim it to `keywordsOf` unless Email needs it
- **Coverage gaps:**
  - Assistant e2e on the fake model
  - calendar feed and `.ics` unit tests
  - Open in…, Spotlight, Playbooks e2e
- **Splits:** `jira.spec.ts` is split, and the confusing spec names are renamed.

**You test:** nothing new in the app.

## Decisions (Nov 24)

1. "chat", not "conversation", everywhere: UI, commands, MCP, test ids.
2. "Fix version" for the Jira field. The Releases page keeps its name.
3. Sentence case everywhere: commands, ⌘K rows, menus (the menu bar included), buttons and page names ("My work").
4. Spelling: -ize (matches the OS window captions).
5. Command namespaces are plural (`issues.*`, `rules.*`, `skills.*`, `playbooks.*`, `timers.*`, `decisions.*`).

## Open (deferred)

- **Two sets of tabs.** The side panel's switch (`Release | KEY`, `Timesheet | KEY`) reads as a second tab strip under the title bar's tabs. Options mocked on Nov 23:
  - A: no switch, selection-driven panel with a "← page › KEY" header
  - B: quiet segmented control
  - C: page details in the page head, panel shows only issues

  - D (what Linear does): Linear also has window tabs (pinned, drag, ⌘T, since May 2023). Its project sidebar (⌘I) is a toggle that only ever shows the project's details. An issue is either peeked (Space, a transient preview) or opened, which takes over the tab. Split view (list beside issue) is only in Inbox and Triage, with no switch inside the detail. For Relay: a page's panel shows the page's details only, issues are peeked or opened, and Inbox and Timesheet keep their issue pane.

  - Linear's desktop shell (1.32.8, read from its app.asar) hides the tab bar while a window has one tab. View › "Always Show Navigation Tabs" is the only tab setting. It also has Reopen Closed Tab (⇧⌘T), Close Tab (⌘W) and Close Window (⇧⌘W). Relay could adopt the same: no strip until a second tab exists. (Adopted in product-overhaul.md phase 1, reversed Dec 2: the strip always shows and a window keeps one tab, since hiding it read as every tab gone.)

  No choice yet. It affects Phase 6 (`PageSidePanelContainer`), so decide before that phase. The status bar's chat tabs stay.
