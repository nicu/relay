# Consistency audit (Nov 23, 2026)

Status: Building: findings only, worked through by [overhaul.md](overhaul.md). Ten read-only audits (styling, duplication, page behaviour, commands, data, copy, architecture, docs, headless/security, tests) merged and deduplicated. Every item was checked in the code; line numbers are approximate (±2). Severity: **H** high, **M** medium, **L** low. Paths are under `src/` unless they start with `docs/`, `e2e/` or `scripts/`.

The groups are the likely overhaul workstreams. Group 0 is what's broken or risky today and doesn't need to wait for the plan.

---

## 0. Bugs and risks to fix first

| #    | Sev | Finding                                                                                                                                                                     | Evidence                                                                                                             |
| ---- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 0.1  | H   | A read-write plugin can run **any** mutation, including `mcpRequestApprove`, `changeSetApply`, `rulesImport`, `captureDelete` — it can approve waiting MCP/Assistant writes | `main/plugins/bridge.ts:98-106`, `main/features/plugins.ts:93`                                                       |
| 0.2  | H   | Plugin `read` sees every query (all MCP clients' requests, chats, errors, captures, settings); MCP shows a client only its own                                              | `main/plugins/bridge.ts:89-96` vs `main/mcp/tools/app-reads.ts:210`                                                  |
| 0.3  | M   | `plugins.setAccess` widens access with no native confirmation (MCP and Assistant access both ask)                                                                           | `main/features/plugins.ts:170-184`, `main/core/ipc-params.ts:167-187`                                                |
| 0.4  | H   | `useMemo` deps array changes length (`[panelKey, ...selectedItems]`), so page keys go stale when selection grows                                                            | `renderer/containers/WindowFrameContainer.tsx:66-78`                                                                 |
| 0.5  | H   | React hook rules never run: oxlint has no `react` plugin, so the 10 `exhaustive-deps` disables silence nothing                                                              | `.oxlintrc.json`; disables in `useRuleForm:55`, `useIssueLinks:388`, `useVirtualList:296`, `SidebarContainer:127`, … |
| 0.6  | M   | Lint warnings never fail (`correctness: warn`, no `--deny-warnings`); 6 ship today                                                                                          | `.oxlintrc.json:4`                                                                                                   |
| 0.7  | H   | ⌥M (`epic.onlyMine`) is dead: no Mod, not in any view-key list; also clashes with `week.showMonth`                                                                          | `shared/keymap.ts:74,488,535`                                                                                        |
| 0.8  | H   | Errors page deletes are permanent: no undo, no confirm                                                                                                                      | `main/features/errors.ts:42-48`                                                                                      |
| 0.9  | H   | Reading `skills` writes SQLite (seeds on first read) and never announces it                                                                                                 | `main/db/skills.ts:69-105`                                                                                           |
| 0.10 | H   | Approving an MCP request announces fixed topics, not the approved call's; async outcomes announce nothing → stale windows                                                   | `shared/data/mutations.ts:548`, `main/data/mcp-mutations.ts:96-123`                                                  |
| 0.11 | M   | `browser.open` hands a URL to Chrome without `checkLink`                                                                                                                    | `main/features/browser.ts:292-298`                                                                                   |
| 0.12 | M   | Browser tools marked `read` drive Chrome and write files; `browser_record_stop { redact:false }` works for read-only clients and returns unredacted URLs                    | `main/mcp/tools/browser.ts:44-332,276`, `main/features/browser.ts:452`                                               |
| 0.13 | M   | Errors stored and broadcast unredacted outside `error_log` (outbox, sync-state, mcp-requests, change-sets, read-cache, `sync:status`)                                       | `main/db/outbox.ts:130,141`, `main/features/issues.ts:48`                                                            |
| 0.14 | H   | Performance and privacy specs switch pages with `Control+N`, which does nothing on macOS: budgets and the leak/privacy walks never leave page 1                             | `e2e/performance.spec.ts:19`, `e2e/privacy.spec.ts:98`                                                               |
| 0.15 | H   | Perf walk includes pages that need a model; `PAGE_SWITCH` times one animation frame, not the page                                                                           | `e2e/performance.spec.ts:17,35-39`                                                                                   |
| 0.16 | M   | Privacy "no secrets in renderer" checks 5 of 28 stores; no model API key in `SECRETS`                                                                                       | `e2e/privacy.spec.ts:10,22-28`                                                                                       |
| 0.17 | M   | `release_readiness` MCP tool is in no group (shows under "Other") and undocumented                                                                                          | `main/mcp/tools/releases.ts:40`, `shared/mcp.ts:49-206`                                                              |
| 0.18 | L   | `STORE_SCOPE` is unused and already wrong (`app.theme` is per account)                                                                                                      | `shared/stores.ts:176`                                                                                               |
| 0.19 | L–M | Browser bridge socket has no auth handshake (MCP bridge has HMAC proof)                                                                                                     | `main/browser/bridge.ts:90-104`                                                                                      |

---

## 1. Rules that aren't enforced

The four-role rules mostly hold, but several stated rules rely on discipline only.

- **M** No import rule for `hooks/` or `data/`: hooks import container types (`useWindowDialogs.ts:9-18`, `useRuleCommands:3`, `useListPageCursor:2`); data hooks import `runCommand`/`useNow` from hooks (`useRuleCheck:6`, `useSaveImpact:7`, `useWorklogs:10`).
- **M** Lint overrides miss `src/main.ts`, `preload.ts`, `mcp-bridge.ts`, `browser-host.ts` and all of `src/plugins/**`.
- **L** Presenter and primitive rules don't ban runtime `view-models/` imports (see 3.6).
- **M** `check-boundaries` only watches `window.relay.data` (a container reads `window.relay.frame`, `SettingsRowContainer.tsx:98`); its outbound regex misses `autoUpdater.quitAndInstall`, direct `netGet`, `execFile`/`spawn`, dialogs, file writes.
- **M** No coherence checks on the catalog: nothing asserts every main command has a trigger, every non-Mod binding is in a view list, every pure query is in `WORKER_QUERIES`, or that docs' backticked identifiers exist.

---

## 2. One way to build a page

Issue lists go through `IssuesViewContainer` + `useIssueListKeys`; Rules, Skills, Playbooks, Errors and Captures each hand-wire selection, keys, menus and deletes; the epic page is a third copy.

### 2a. Page structure

- **H** Epic page re-implements the "page with a head" pipeline (layout, filter bar, list/board/calendar/timeline switch) that Project and Release get from `IssuesPageContainer`'s `head`; its View menu lacks Sync, its loading/error branches differ. `EpicPageContainer.tsx:100-185`, `EpicIssuesContainer.tsx:58-111` vs `IssuesPageContainer.tsx:580-700,790-800`.
- **H** Four page side-panel containers are the same 30 lines (Project, Release, Releases, Epic), plus Week, Errors, Captures, Search repeating the wiring. `ProjectPanelContainer.tsx:15-47` etc.
- **M** Captures and Errors are copy-paste siblings across hook, list container, row presenter and view-model. `useCapturesPage.ts`/`useErrorsPage.ts`, `capturesPage.ts:68-78`/`errorsPage.ts:50-60`.
- **M** Two page frames for "header over a list": `RulesPageLayout` (Rules/Skills/Playbooks) and `IssuesViewLayout` + `KeyedListLayout`.
- **M** `InboxHeaderPresenter` ≈ `ListPageHeaderPresenter` + one segmented control; `IssuesViewHeader`'s day/range overlaps `WeekHeaderPresenter`.
- **H** `IssuesPageContainer.tsx` is 811 lines with a whole merge/sort/filter/group/pin/fold pipeline (313-560) and an if/else body chooser (564-700); it also defines Timeline types five containers import.

### 2b. Lists and keyboard

- **M** Standup list inside an Inbox item: local selection, no row menu, no ⌥ keys/X/Space, no ⌘K, Enter peeks instead of opening, renders `null` while loading. `StandupContainer.tsx:21,40-47`.
- **M** Activity signals tree: no row menu, no ⌘K selection, selection not kept. `ActivityBucketContainer.tsx:41,62-129`.
- **M** Search draws issue rows outside the shared issue list (no ticking, bulk bar, View options). `SearchListContainer.tsx`.
- **M** Outbox popover and @-mention list are plain `.map` lists. `OutboxPopoverPresenter.tsx:217,259`, `MentionListPresenter.tsx:14`.
- **M** Row keys hard-coded instead of `onActivate`/keymap: Enter in Captures, Errors, Skills, Playbooks, Rules; ⌘C in Errors (and `errors.copySelected` has no binding, yet the panel shows its shortcut). `useErrorsPage.ts:228-250`, `useRulesPage.ts:185`, …
- **L–M** Rules: bare Space toggles a rule outside the keymap (Space is `issue.peek` elsewhere). `useRulesPage.ts:180-183`.
- **L** Errors row menu and Playbooks page menu are hand-written entries, not `useCommandEntry`; Inbox's "Mark unread from here" calls a mutation with no command. `useErrorsPage.ts:158-198`, `PlaybooksPageContainer.tsx:33-40`, `InboxItemDetailContainer.tsx:45-48`.
- **L** Esc means three things (clear open issue / return to open item / keep). **L** Some lists select the first row on arrival, issue lists select nothing. **L** Only Inbox and the issue cursor come back after relaunch. `useIssueSelection.ts:19-29`, `useListPageCursor`, `useRememberSelection.ts:15-23`.

### 2c. Side panels and states

- **M** Empty side panel drawn three ways: `EmptyPanelPresenter`; `MessagePresenter` under the header (Errors, Captures); `MessagePresenter` with no header (Rules, Skills, Playbooks). Plus `SettingsEmpty`.
- **M** Issue panel's missing/failed state differs from the issue page (no Jira lookup, header disappears, error status unhandled). `IssueInspectorContainer.tsx:85-96` vs `IssuePageContainer.tsx:65-110`.
- **M** Search shows read errors as "Nothing found". `useSearchFound.ts:49-51`.
- **L** Timesheet has no loader (`WeekPageContainer.tsx:63-69`); Activity's empty state is plain text (`ActivityBucketPresenter.tsx:36`).

### 2d. Actions in toolbars

- **M** Button rows in panel bodies: Errors detail, Search preview (no test ids either), Activity notice ("Link Repositories…"). `ErrorDetailPresenter.tsx:46-58`, `SearchPreviewPresenter.tsx:50`, `ActivityPageContainer.tsx:119`. Captures' `tools` is the right pattern.
- **M** Rule/Skill/Playbook editors put Delete/Save/Restore in a footer. `RuleEditorPanelContainer.tsx:51-69`.
- **L** Search's panel toggle sits in its chips row. `SearchChipsPresenter.tsx:36`.

### 2e. Undo

- **M** Rules, Skills, Playbooks confirm a delete that is already undoable ("Undo puts both back"). `useRulesPage.ts:45,125`, `useSkillsPage.ts:46,89`, `usePlaybooksPage.ts:30,70`.
- **M** Triage keys on a multi-selection make one undo step per issue. `TriagePageContainer.tsx:71`.
- (Errors permanent delete: 0.8.)

### 2f. View state

- **M** No rule for how widely view state is shared: Project/Release share layout + folds across every project/release but keep View options per page; Epic is the reverse. `ProjectPageContainer.tsx:84`, `useEpicViewMode.ts:8`, `useEpicIssues.ts:37`.
- **M** View state is split between main stores (`issues.display`, `issues.filters`) and renderer `usePersistentState` (layout mode, folds, Inbox/Rules/Skills/Errors/Captures filters), so `issues.showList` etc. can't run headless. `IssuesPageContainer.tsx:280-292`.

---

## 3. Shared components and roles

### 3a. Near-duplicate components

- **H** Two status pills; `StatusPill` is dead, `StatePill` (`primitives/Rail.tsx:449`) is the one used.
- **H** Assistant's issue card redraws title and labels and reuses `issue-title`/`issue-status`/`issue-assignee` test ids. `AssistantContextPresenter.tsx:93-140`.
- **H** Two checklist rows/headings: `PickerItem`/`PickerHeading` vs `PaletteItem`/`PaletteHeading menu` (docs say the latter).
- **H** Issue keys drawn as plain text or hand-assembled instead of `IssueKeyPresenter`/`IssueLink`: `ChangeRow.tsx:54`, `RailItem.prefix` (`IssueRailPresenter.tsx:622`), `ErrorRowPresenter:54`, `ActivityBucketContainer.tsx:101`, `InboxDetailHeaderPresenter.tsx:202-221`, `InboxEmptyPresenter` cleared rows, `ConversationHeaderPresenter.tsx:113`, `MarkdownPresenter.tsx:94`.
- **M** Second group header in rails (`RailGroup`) vs `GroupHeaderPresenter`.
- **M** Two release marks side by side (`ReleaseMark` diamond vs `GroupMarkerPresenter` icons); three release-row presenters and four identical rail-section wrappers in `IssueRailPresenter.tsx`.
- **M** Status groups drawn as a dot, not `StatusIcon` (docs say always the icon). `shared/workflow.ts:629`.
- **M** Two "label: value" lists in the right panel: `Facts` vs `IssueFieldsPresenter`/`RailField`.
- **M** Two month calendars with copied formatters and weekday header. `IssueCalendarContainer.tsx:32-36`, `MonthCalendarContainer.tsx:33-37`.
- **L** `ClearDataConfirmPresenter` ≈ `ConfirmPresenter` + list.

### 3b. Names that hide reuse

- **L** Rule-named pieces used everywhere (`RuleTag`, `RulesPageLayout`, `--rule-row-min-h`, `--rule-check`, `RuleValuePickerPresenter`); `IssuesViewLayout` hosts Errors/Captures/History; `EpicHeadPresenter` heads project/release pages; `StandupContainer` is Inbox's standup item; `MonthCalendarContainer` is the Timesheet month.

### 3c. Role drift

- **H** Two hooks draw presenters (`useMentions.ts:15`, `useIssueAttachments.ts:50`).
- **M** ~25 hooks and ~15 view-models import `*View` types from presenter files (types on the wrong side).
- **M** Presenters call view-model functions while rendering (`IssueUnavailablePresenter:15`, `IssuePageHeaderPresenter:112`, `SettingsRowPresenter:27`, `IssueRailPresenter:34-38`, +4).
- **M** Presenters parse content: `MarkdownPresenter` (`useMemo(parseMarkdown)`), `LinkedTextPresenter` tokenizer, `RichTextPresenter` (408 lines). **L** small decisions in `ImportChecklistPresenter`, `TabStripPresenter`, `ViewModeSwitchPresenter`.
- **M** Calendar layouts hold data and behaviour (`MonthCalendarLayout.tsx`, `WeekCalendarLayout.tsx`).
- **M** `hooks/` holds non-hooks (`fieldMenus/*`, `filterChoiceLead`, `textFieldKeys`, `paletteCalls`); ~15 hooks `createElement` menu leads while `view-models/menuRows.ts` does the same job.
- **M** Multi-component files: `IssueRailPresenter.tsx` (18 presenters, 816 lines), `AssistantContextPresenter.tsx` (6), Settings row container files (6–10 each, rendering primitives directly).
- **L** Primitives decide a draft's shown key (`IssueLink.tsx:148`, `SideRow.tsx:221`).
- **L** Dead exports: `CommandSearchPresenter.tsx`, `useDefaultAgent`, `SYNC_STATUS_LABELS`, `MAX_VIDEO_SECONDS`, `referencesOf`, `MEDIA_HOST`.

### 3d. Shapes and helpers re-typed

- **M** Issue shapes re-declare `key/summary/status` (`RelatedIssue`, `HandoverIssue`, `ReadinessIssue`, `CandidateIssue`, `EpicRef`); person shapes (`PersonRef`, `HandoverPerson`, `UserRef`) instead of `Pick<Person>`.
- **M** Error-message helper inlined 58× plus 7 `messageOf` copies.
- **M** `plural` re-implemented 6×; "1 rules"/"1 keys" bugs (`settingsPage.ts:64`, `useInboxRowMenu.ts:69`).
- **M** Project-of-key: `issueKeyProject` and `projectOfKey` both exported, ~7 inline copies.
- **L** `listed`, `ago`, `dayOf` (×6), `initials` (×2), duration formatters (×3), site-host parsing duplicated.
- **L** `pending` means three different shapes (`SyncMarkers`, `Issue.pending`, `IssueFields.pending`).

---

## 4. Design tokens and primitives

Presenter/layout CSS is clean (no colours, fonts, radii, shadows). The drift is in `tokens.css` (689 tokens, 7 `:root` blocks) and in primitives re-solving the same thing.

- **H** Feature tokens instead of scales: only 10 `--sp-*`; 16px under 27 names, 24px under 25, 28px under 23, 20px under 18.
- **H** Rows pinned to 28px instead of `--row-h`, so they drift at font size 14 (`--mention-row-h`, `--rail-item-h`, `--picker-heading-h`).
- **H** Focus rings drawn ≥6 ways (inset/outer outline, inset/outer shadow, 1px `--sel` hairline, own `--shortcut-ring`).
- **H** Hover fill split randomly between `--hover` (22) and `--widget` (21); `ToolButton` uses both.
- **H** Radius scale: 21 tokens, 11 values; `--radius-pill` is 10px but 999 under Clay; Clay misses six radii.
- **M** Five chip primitives (`Chip`, `ScopeChip`, `PropChip`, `FilterChip`, `Label`) plus seven more pill/tag variants.
- **M** Checkbox box drawn in 4 primitives; key caps in 5; vertical dividers in 5; epic tone classes in 5 despite `tones.module.css`.
- **M** Text fields: two radii, five height tokens.
- **M** No elevation scale (~15 ad-hoc shadows; `Dialog` and `Popover` differ; `Sheet` borrows `--settings-shadow`).
- **M** Hairlines written three ways (`--edge` used 3×, its literal inlined 7×, raw 1px and 0.5px).
- **M** Colour notation mixed (141 oklch / 86 rgba / 65 hex; doc says OKLCH); soft tints literal, not derived; priority colours miss the light-theme contrast fix.
- **M** Opacity values duplicated (0.45 ×4, 0.4 ×2) plus raw dims 0.6/0.75/0.8 and drag 0.5 ×3.
- **M** Type scale: 12 sizes, 8 below 13px in half-pixel steps, duplicate pairs.
- **M** `ToolButton` has six size sets; `sm` is 16px tall (under `--target-min` 24).
- **M** ~55 spacing tokens restate raw px; `--sp-2/3` used as real gaps 55× (docs say nudges only).
- **M** ~25 negative-margin `calc()` bleeds; presenters rebuild geometry in `calc()` (`InboxEmptyPresenter.module.css:26` copies the key column); `SidebarLayout` remaps size tokens.
- **L** Spinners at four speeds, keyframes defined 3× each; raw `z-index: 1` ×3 and inline `STICKY_DEPTH = 100`; 9 unused tokens; undeclared cross-primitive props (`--glyph-ink`, `--key-ink`, `--cap-face`); selected-state fill uses four tokens; dialog title bar ignores platform heights.
- **M** `docs/ui-structure.md:44` (radii 4/5/6/8, rows 32, base 13, multiples of 4) matches none of the tokens.

---

## 5. Commands, stores, shortcuts

- **M** Five conventions for "act on selection" vs "act on targets" (`toggleRead`/`toggleReadOf`, `moveSelectedToNext`/`moveToNext`, `copySelected`/`copy`, `acceptAllShown`, `runOnShown`); `inbox.done`/`dismiss`/`snooze` have no main command, they go straight to mutations.
- **M** Naming: singular/plural namespaces (`issue`/`issues`, `playbook.*`/`playbooks.*`, `timer.*`/`timers` store); delete/remove/discard mixed (and `errors.delete` ≠ `errors.discard`); "edit" means open-editor in some namespaces and change-data in others; Timesheet split across `week.*` and `timesheet.*`; page ids `needs-me`/`week` vs names Inbox/Timesheet.
- **M** Variants as separate ids: `accounts.switch1…9`, `issue.openInClaudeCode/Claude/Codex/ChatGPT`.
- **M** Two commands both titled "Search Jira" (`issues.textSearch`, `search.jira`); two titled "Clear Filters" (`issues.resetFilters` main, `issues.clearFilters` window).
- **M** Dead main commands: `playbooks.save` (bypasses undo), `handover.post`, `mcp.revealToken`, `timer.discard`.
- **M** Raw IPC where commands exist: ⌘R refresh (`DATA_IPC.refresh` vs `sync.retry`), sync status channel instead of a store, title-bar close bypasses `window.close`.
- **M** Log time dialog deletes three ways though `worklog.delete` routes all three. `LogTimeContainer.tsx:101-118`.
- **M** `changeDueDate`, `changeStartDate`, `changePoints`, `changeReporter` single-issue only though `issue.setFieldMany` supports them.
- **M** Result shapes: single-issue writes return nothing; batch/move return outcomes; `issue.refresh` returns a boolean, its siblings nothing.
- **M** Opening pages from the menu: `settings.open` (window) needs a hand-written opener; `search.open` (main) does it right; `nav.*` warns and does nothing with no window; notification clicks run window commands before the window loads.
- **M** Composition differs from docs: `main.ts` holds account switching logic, most features register in `account/open.ts`, handlers live in `assistant/*` and `rules/agent.ts`, stores defined in `sync/` and `data/`, three `register*` without `context`.
- **L–M** Shortcut grammar broken: Timesheet views on ⌥+letter, issue views on ⌥⌘+letter; `timeline.today` ⌥⌘N vs `week.today` ⌥T; 5 shared bindings not declared in `SHARED_KEYS`.
- **L–M** Implicit origin: `CommandBus.run` defaults to the focused window; two MCP calls and nested runs omit `null`.
- **L** Bound commands with no ⌘K row (`window.close`, `worklog.delete`, `view.focusSearch`); palette sections uneven (`rules.new` under Rules, `skills.new` under Assistant, `playbooks.new` under App); Playbooks lacks import/export; `issue.addLink`/`openLinks` take no key; `worklog.edit`/`timesheet.editDraft` take whole objects; Timers menu has hand-written click handlers; menu enabling uneven; Go menu order breaks the ⌘ numbering.
- **L** Stores: bare vs namespaced ids; entity data in stores (playbooks, timers, tabs rows, outbox); playbooks in both a setting and a store.
- **L** People filter (`epic.togglePerson`, `onlyMine`, …) duplicates the assignee filter.

---

## 6. Headless parity: MCP, Assistant, plugins

- **M** Plugins can't run commands (no `relay.run`); docs say MCP runs `plugins.run`, but no MCP tool does. (Security side: 0.1–0.3.)
- **H** MCP `transition_issue` rebuilds `issue.move` (already-there check, asks, write) instead of running it; misses `logFirst`/`approves`. `mcp/tools/issue-changes.ts:66-135`.
- **M–H** MCP `timer_start`/`timer_stop` re-decide what `timer.start/switch/stop` decide. `mcp/tools/timers.ts:57-130`.
- **M** `rules_find_status`, `rules_draft`, `rules_check` exist twice (Assistant and MCP) with different behaviour (`needs_me` vs `inbox`, errors, ids).
- **M** Assistant prompts rely on `jql_search`, which is off by default; the Assistant honours `mcpAllowJql` but not `mcpDisabledTools`.
- **M** Tool `mode` doesn't describe the effect: `local` tools (add comment, assign, set field, link) listed to read-only clients then refused on non-drafts; `edit_comment` is `write`; `tabs_*` are `write` with no approval while timers are `local`; `browser_page_call` and inbox triage skip approval and the Assistant's ask-first.
- **M–L** "Propose for review" needs `write` in MCP (`changes_propose`), `read` in the Assistant (`rules_propose`), nothing for skills.
- **M–L** Plugin reads don't refresh stale topics (MCP and IPC do).
- **L** Arguments validated three times with three error formats; parameter names drift (`key`/`issueKey`/`issue`, `epic`/`epicKey`); time units drift (`since` ms vs ISO, `timeoutSeconds` vs `timeoutMs`); fields missing `.describe()`; `rules_save` promises an undo step MCP doesn't record; dialogs say "Inbox" for the review.
- **M** MCP tool names: verb_noun vs noun_verb, singular/plural, near-duplicates (`get_comments`/`list_comments`; `search`/`search_issues`/`jql_search`); UI verbs differ from tools (Not mine = `inbox_dismiss`, Bring back = `inbox_wake`).
- **L–M** Outbound gaps: update downloads use `netGet` directly; `quitAndInstall` relaunches outside outbound (`outbound.relaunch` has no callers); child processes in `windows/frame.ts:65` (sync, on main), `updates/quarantine.ts:15`, `demo/seed.ts:670`; six ad-hoc dialog sites, plugin `saveFile` uses `getFocusedWindow` + `writeFileSync` unrecorded in demo.
- **L** Toasts two paths (`features/mcp.ts:291` sets the store directly); IPC sender checks in four styles, `isLeftBehind` skipped for refresh/syncStatus/storeGet; `git_log` path check looser than other code tools; no `will-frame-navigate` handler.

---

## 7. Data layer

- **H** No single error path: many failures go to `console.warn` (site data, issue-detail extras, statuses, list changes, user search, `jira/inbox.ts` ×4, undo); failed queries and mutations are never logged (`ipc/data.ts`, `reads/serve.ts`, `write.all`, MCP approvals); MCP listener and Assistant tool failures unlogged; background refreshes `.catch(() => {})`. Error refs are ad-hoc literals (`'search:jira'` recorded as source `sync`).
- **H/M** Two Jira calls bypass `jira/`: `data/issue-reads.ts:369` (`userSearch`), `attachments/videos.ts:194` (hand-written URL).
- **M** 12 pure queries missing from `WORKER_QUERIES` (rules, ruleRuns, notifications, changeSets, mcpRequests, conversations, conversation, turnTimings, issueMentions, issueRichFields, richTextFields, errors).
- **M** Renderer reads via `runCommand` outside `renderer/data/` (`people.search`, `issues.lookup`, `search.jira`; `useRuleCheck`/`useSaveImpact` raw `useQuery`); `useAttachFiles` calls the bridge directly and `console.warn`s.
- **M** Data hooks return four shapes (`ReadResult`, bare data, `{data,status,running,error}`, `T|null|undefined`).
- **M** JSON columns parsed guarded (five different fallbacks) or unguarded (`db/issues.ts`, `rules.ts`, `inbox.ts`).
- **M** SQL outside `main/db/` (`mcp/clients.ts:101-121`, `features/mcp.ts:432,436`); `db/` imports types from `jira/`, `data/` from `features/`, `derive/` from `jira/`.
- **M** Query registration inconsistent (injected vs self-built repos, inline `captures`, queries in non-`*-queries` files); repositories constructed ad hoc 4–5× each; release-lane wiring duplicated in main and worker.
- **M** `syncedAt` means different things per query; params validation and limit clamping vary; three no-params shapes, `NO_PARAMS` redeclared 10×; pagination differs per query.
- **M–L** Jira reference data split between the settings KV table and own tables.
- **L** Odd topics (`issueActivity` on `inbox`, `person`/`people` on `search`); `dependsOn` and `sync.relate` both express relations; `ruleReorder`/`ruleDuplicate` topics differ from other rule mutations; `issues.keep('needs-me')` writes without announcing.
- **L** Mutation names: Remove/Delete/Discard, plural/singular prefixes, `{id}` vs `{ids}`.
- **L** Schema: no index on `issues.project_key/epic_key/parent_key` or `issue_lists.issue_key`; JSON column names follow no pattern; migration numbers collide at 0034 and 0037.

---

## 8. Copy and naming

No written style guide exists. De facto: Title Case for commands and the menu bar, sentence case in-window.

- **H** In-app menus retype labels instead of using `COMMANDS[id].title`: same action in two casings and wordings ("Start timer" vs "Start Timer"; "Run Playbook" inside a sentence-case menu). The menu bar retypes titles too ("Timesheet: Day" vs "Show Day").
- **H** One concept, several names:
  - Mark read / Mark as read / Mark as Read
  - Fix version / Release / Versions
  - chat / conversation (and three test-id prefixes)
  - side panel / right panel / Inspector
  - worklog / Log time / `log_work`
  - Toggle / Show / Hide / Turn On / Off (six patterns)
- **H** "Link" means both a web link and an issue relation ("Add Link to Issue…" vs "Link to Issue…").
- **H** "My work" vs "My Work".
- **H** Mac-only words and glyphs on every platform: "Show in Finder" (×10+, including the non-mac menu branch), ⌘ hard-coded in copy, "Esc" and "Enter" hard-coded on buttons, shortcut options shown as ⌥/⌃/⇧⌘.
- **H** Palette titles mix Title Case and sentence case.
- **M** Times ignore the 12h/24h preference (`errorsPage.ts`, `capturesPage.ts` use `toLocale*`); 8 local day/month formatters bypass `shared/format.ts`; duration units differ ("1h 05m", "5 min", "6h", "2 days").
- **M** Straight vs curly apostrophes (~120 vs ~316); "Couldn't reach" vs "Can’t reach".
- **M** "Fetching Everything…" vs "Fetching everything ·"; progress "40 / 120" vs "3 of 8"; "Refresh Everything" vs "Fetch Everything".
- **M** Commands mix me/my and you/your.
- **M** Toast punctuation and tense vary; empty-state wording varies (period or not, "No X open" vs "No X selected", five no-match phrasings); loading copy has no pattern.
- **L** Minimise/Minimize, Summarise; casing mixed inside one list; ellipsis rule uneven ("Delete Playbook…" vs "Delete Rule"); em dashes vs ':'/'·'; "Recently Viewed" vs "Recently open".
- **L** Test ids: `-head` vs `-header`; test ids derived from labels (77 uses in e2e), so a copy fix breaks tests and two wordings give two ids.

---

## 9. Docs, plans and leftovers

- **H** `docs/settings.md:7,37` sections don't match `SETTINGS_NAV` (Search removed; Advanced and Plugins missing).
- **H** `net:status` IPC doesn't exist (`docs/data-layer.md:11,141,373`); `sync:status:get`, `data:port-ask` and the `'offline'` state are undocumented; `data:mutate` returns `undefined`, not a Snapshot.
- **H** Docs still place the Assistant in the side panel (`ui-structure.md:183-184`, `epic-page.md:10`, `skills.md:68`, `commands.md:32,35`); ⌘J is the floating chat.
- **M** Removed things still documented: key-hint bars (`commands.md:31,35`); tab cross-fade (`ui-structure.md:209`); Captures in the sidebar; followed projects; `useTimelineZoomControls`; "suggestion card" (CLAUDE.md:90); "commands.md › Hosts" heading (CLAUDE.md:31).
- **M** Wrong identifiers: page shortcuts (`commands.md:32`, `assistant.md:7,34`), `ruleHits`, `createJiraClient`/`fetchConnectionSummary`, `0021_skills.sql`, `jira.connect`, `issue.new`, commit `859cb0b`.
- **M** Hand-copied lists drifted: MCP tool groups, `SHARED_KEYS`, `appliesTo`, AppContext fields, outbound kinds (testing.md and CLAUDE.md), Clear data choices, sidebar pages, data-layer "Undoable today".
- **L** `assistant.md:5` says a local model is the default (it's off); `test:e2e` also builds the extension; `smoke.spec` isn't listed; `it.fails` markers described but none exist; budget values undocumented.
- **M** Plans without a lifecycle: change-sets and decision-record still "on a branch"; assistant-v2/v3 superseded; notion-obsidian, playbooks, plugins, shell-redesign, releases cite removed or renamed things.
- **M** Product-knowledge leftovers: `main/db/knowledge-index.sql` (orphaned), `shared/analysis/**` (only `keywordsOf` used), stale mocks for `shared/knowledge` and `shared/docs`, comments in `useIssueMentions.ts:7`, `RulesPageLayout.tsx:12`, `ListPageHeaderPresenter.tsx:23`, migration comments citing deleted plans; `shared/data/queries.ts:180-181` orphan doc comments.

---

## 10. Tests

- **H** Specs write straight into the live SQLite file while main has it open, skipping broadcasts (`e2e/helpers.ts:156-164,255-270,349-363`, `triage-suggestions.spec.ts:13-29`, `account-upgrade.spec.ts:35-42`).
- **H** App relaunch copy-pasted 7× and drifted from the fixture (no reduced-motion, missing env).
- **H** No builder for the DB `IssueRow`; 6+ tests hand-build it with different defaults. `typemockr.json` covers only three files.
- **H** No Assistant e2e flow although `e2e/fake-model` exists (guides only); calendar feed and `.ics` parser have no tests at all.
- **M** Generated mocks never pruned; `@ts-nocheck` header piles up (180 lines in one file). `scripts/trim-mocks.mjs:11-15`.
- **M** Seven `src/main` tests run in jsdom; six `vi.mock('electron')` use an empty stub instead of the throwing form.
- **M** `reuse.spec` gaps: issue-key places (related rows, cleared, snoozed, inbox detail, errors, outbox, activity, conversations); status icon in rails/tabs/timeline; group headers in Search/Releases/MCP tools; `EmptyPanelPresenter`/`SettingsEmpty`; `ChangeRow`, `EntryRow`, `SideRow`; Assistant card vs issue labels. Test-id sweep skips 13 pages and dialogs; `expectEveryControlHasTestId` runs in 3 of 15 container tests; readable text often has no test id.
- **M** Fixed sleeps in e2e (8 places) and unit tests (`settle` defined 3× at 5–10 ms); data-dependent or flag-gated `test.skip`.
- **L** Duplicated spec helpers (`run` ×3, outbound reader ×3, `failedSync`, `group`, resize block ×5); readiness via `getByText('My work')` in 11 places vs `ready()`; text/role selectors where test ids exist; `as never` ×158; `smoke.spec` asserts nothing; mixed test placement; confusing spec names; `jira.spec` at 1089 lines.
- **Coverage:** 12 of 42 main feature modules have a direct test; renderer hooks 8/235, data hooks 1/42, presenters 1/175, containers 15/182. No tests: calendar feed, updates (e2e), Spotlight, Open in…, Playbooks e2e.

---

## Cross-cutting themes

1. **Second instances get copied, not generalised.** Epic page, side-panel containers, Errors/Captures, month calendars, list pages, MCP versions of `issue.move` and timers, Assistant versions of rule tools. Each copy has since drifted.
2. **Conventions aren't checked.** Lint misses hooks, `hooks/` and `data/` boundaries, warnings and parts of `src`. The command catalog, worker queries, test ids, docs identifiers and outbound seam rely on review only.
3. **No single home for cross-cutting pieces.** Errors, toasts, dialogs, IPC guards, formatting, plural, JSON parsing, error messages, menu-entry building and view state each have several paths.
4. **Names follow their first user.** `Rule*`, `Epic*`, `Issues*`, `week`, `needs-me` and "sidebar" now mean broader things, which hides reuse and invites a third copy.
5. **Vocabulary has no glossary.** The same concept has 2–4 names across UI copy, commands, mutations, MCP tools and test ids.
6. **Removals don't sweep.** Floating Assistant, key hints, Settings › Search, followed projects and product knowledge each left docs, mocks, comments, files and plan text behind.
7. **Tokens name components, not scales.** 689 tokens and 6 focus-ring styles come from per-component values instead of a small scale with semantic aliases.
