# Product overhaul (Nov 24, 2026)

Status: Phases 0–3 built (Nov 24–25), on branch `product-overhaul`. Phase 3 as built: the keys, ⇧⌫ / ⌘C / ⇧⌘G, the tab, Link and View options ids, the finders (Spotlight's window gone), the status moves folded where they're one thing (`issues.moveTo` into `issues.move`, next / previous column into `issues.moveToColumn { step }`; the batch, the read, the dialog and the column move stay, each its own), and three draft names (issue draft, reply draft, timesheet draft) in titles and the Assistant's ids. Phase 4 in progress: the preferences renamed (`allowJiraSearch`, `disabledTools`, old keys read), the MCP aliases gone, and `shouldAsk` (asking follows the change; customer-visible comments left out until it's known whether Service Management projects are in use, as Open says) built; one review built as one queue rather than a store (the review dialog and `N to review` read queries `changeSets`, `mcpRequests` and the new `ruleAsks`, as data is read; a plugin's asked write already waited as an MCP request), a rule's Jira ask out of Inbox into it with Approve and Dismiss (`rules.approveAsk`, `rules.dismissAsk`); same reach built (a write tool's effect derived from `TOOL_CALLS`, `writeOrAsk` asking by its call; a plugin reaches every query, mutation and command an MCP tool does, the rest left out with a stated reason, `LEFT_OUT_REASONS`; the Assistant gets every tool a client at its level gets but the rule writes, `ASSISTANT_LEFT_OUT`; commands outside what plugins and tools run still have no effect); ⌘J in progress: `assistant.open { chat?, subject?, size? }` and `assistant.new` replace eleven placement commands (`assistant.send` stays), never navigating back first; the status bar shows runs, not chat tabs; ⌘J opens on several ticked rows (a new chat tagging them) and a release's page (scope `release`); one list of outside apps (`OUTSIDE_APPS`), Open in… saying when an app can't read Relay; toolsets built (`src/shared/toolsets/`, MCP's groups; a turn starts with its subject's, `load_toolset` loads another, on Claude by `tool_addition` so the cache holds; `BUILTIN_TOOLS` gone, the Built-in model keeping to read and draft tools; the one no-widening rule in the prompt; a Timesheet subject left for when the Timesheet's chats have a scope). Phase 4 built. Phase 5 built (Nov 26–27): the action vocabulary (`src/shared/actions/`, docs/actions.md) and one executor (`createActionResolver`), which change sets, rules' Jira asks, playbook steps and `actions.run` go through; MCP's `run_playbook`; a rule's Run playbook action (asks first); one Automation page (Rules, Playbooks and Skills as views of one header switch) and its 24 duplicate list commands folded into one `automation.*` set that takes the kind (the main-host export and readImport stay per kind, each its feature's file). Left out on purpose: MCP's write tools keep naming their own writes (each already checks its input and makes one write; routing them through `actions.run` would add a second path to the same write), and rules, playbooks and change sets keep their stored shapes, read as actions when they run (most rule actions, Inbox, hide, notify, snooze, the Assistant, standup, are no action, so one format would become two). Phase 6 built (Nov 27): commands are tools (a manifest command's `effect` and `input`; each command of a plugin that's on an MCP and Assistant tool, `<plugin>_<command>`, asking by its effect; the plugin its own toolset from its `about`; `run_plugin` gone; `origin`; window-run writes undoable; `relay.toast { title, detail, tone }`). Left until a plugin needs them, Export CSV being the only one and needing none: a command's default `shortcut`, and items 2–5 (state and time, slots, reaching out, installing). Phase 7 in progress: see and act (`browser_snapshot`, an outline of the page's accessibility tree with refs; `browser_click`, `browser_type`, `browser_press_key`, `browser_scroll`, `browser_hover`, trusted input by ref), the `browser` effect (acting in a tab asks once per site: approving `browser.allowSite` adds it to `browserSites` and runs the call; Settings › Access lists the sites with Remove; `browser_open`, `browser_back` and the record and video starts moved to it, the page's own tool stays `external`); one site list for every AI assistant, since their level is one. Screenshots to the model: on Claude's API the picture goes beside the tool's result (up to 5 MB), any other model gets the page's outline instead; the instructions cover the snapshot and act tools. Captures on the issue: `captures.attach` (MCP `attach_capture`, the Captures page's Attach to issue…), each file through the outbox, a recording that kept its secrets refused; a change set's `attachCapture` op (and the action `attachCapture`), one write per file in the set's undo step. Reproduce: a shipped skill (`reproduce`) that starts with the browser's toolsets (`Skill.toolsets`), runs beside the chat in its own lane and chat (`Skill.beside`, `besideLanes`), and leaves its comment, captures and any move as one change set in the review. Phase 7 built. Phase 8 built (Nov 27): the sweep above. Follows [overhaul.md](overhaul.md), which fixed how the code is built; this one fixes what the app is. It decides overhaul.md's open "two sets of tabs" question (option D).

## What Relay is

A local-first Jira assistant. Three jobs, in this order:

1. **Tell me what needs me** (Inbox, through rules).
2. **Let me work issues fast** (lists, an issue, the keyboard).
3. **Do the work I hand over** (the agent: drafts, bulk changes, release notes, test instructions, reproducing a bug in the browser).

Everything else (Timesheet, Releases, Activity, Standup, Handover, git) is a tool beside those, and the small ones are what plugins are for.

## The lines

Each phase below makes one of these true. A change that breaks one is a bug.

1. **The right side has one rule.** It shows the peek while one is open, else the page's own details, else it is closed. Never a switch, never an empty frame.
2. **An issue is one view at two sizes**: peek and full. Same header, same actions, same data.
3. **The sidebar is the map.** Work pages are in it, ⌘1–9 follow its order, and automation and diagnostics each have one door.
4. **Keys are Linear's.** Bare letters act on the focused row or the shown issue; `G` then a letter goes somewhere; ⌘K does everything else.
5. **One agent, one entry, one review.** ⌘J opens it on what's selected, holding only the tools that subject needs. What it wants to change waits in one review, when the change is one the user would want to see first.
6. **Access means the same for every actor.** Off / Read / Read & write and Ask before changes reach the same things for the Assistant, an MCP client and a plugin.
7. **One action vocabulary.** A rule's action, a playbook's step, a change set's op and a write tool are the same thing, run by one executor.
8. **Plugins extend the registries the app itself uses.** A plugin's command is a ⌘K row, an agent tool and an MCP tool at once.
9. **The browser bridge acts, not only observes.**

## How it runs

- **Phase 0 goes straight to main**: small, independent fixes.
- **Phases 1–8 go on branch `product-overhaul`**, one at a time: build, typecheck, lint, hand over, you test in the app, then the next. Merge to main after any phase you're happy with.
- **Each phase updates the docs it touches** in the same change, and its plan's status line.
- **Tests** are written with each phase and run at its end.
- **Order.** The shell first, because every later phase draws in it. The agent and access before plugins, because plugins join what those two define. The browser last, because it needs the review and the grant.

## Phase 0: bugs and stale facts (on main)

- **Ask before changes covers plugins.** `main/plugins/bridge.ts` `mutate` and `run` call straight through; a change whose effect asks (`EFFECT_ASKS`) goes to the review like an MCP client's. docs/security.md already says so.
- **One Jira-write list.** Delete `JIRA_MUTATIONS` (`main/mcp/tools/shared.ts`); derive it from `MUTATION_ACCESS`.
- **One access type.** `McpClientAccess` and `PluginAccess` become `AccessLevel`.
- **`propose_rule`** leaves `TOOL_EFFECTS` or joins a group; one or the other.
- **Docs that lie:**
  - CLAUDE.md › MCP server: the server is on/off, levels are per client.
  - docs/assistant.md and docs/plans/browser-bridge.md: `browser_page_call` asks.
  - "Settings › Assistant", "› MCP & integrations", "› Plugins" → the sections that exist.
  - docs/ui-structure.md lines on the panel switch, the title bar's badges and Captures.
  - `extension/public/manifest.json` describes more than WebMCP.
- **Stale comments:** `Issue | ✦ Assistant` (8 places), `keymap.ts:66` (Search kinds), `pages.ts:189` (`product:`), `InboxPageContainer.tsx:36`.

**You test:** a read & write plugin's write with Ask on lands in the review.

## Phase 1: the shell

Line 1 and line 3.

### Two layouts, declared per page

`shared/pages.ts` says each page's layout in one table, replacing `DETAIL_PAGES`, `panelVariant`, `panelKind` and `hasSwitchedPanel`:

| Layout    | Pages                                                                | Right side                                                                                              |
| --------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Split** | Inbox, Triage, Timesheet, Errors, Captures, Rules, Skills, Playbooks | The selected item. It is the content: no toggle. Nothing selected draws `EmptyPanelPresenter`, one way. |
| **Page**  | issue, epic, project, release, Releases, Activity, Assistant         | The page's details rail, toggled (⌘I). Closed when the page has nothing to say.                         |
| **List**  | My work, Search                                                      | Nothing, until a peek.                                                                                  |

- **Peek** (Space, as now): the issue beside the list, following the cursor, closed with Space or Esc. On a Page layout it covers the rail while open, under a header `← Release 4.2 › KEY`. Enter opens the issue in the tab.
- **The pane switch goes**: `SidePanelSwitchContainer`, `SidePanelSwitchPresenter`, `useSwitchedPane`, `PageSidePanelContainer`'s panes, `SwitchedPanelHeaderPresenter`'s `Segmented`, `panel.showPage`, `panel.showIssue`.
- **Timesheet's week summary** moves into the page's header strip, so its right side is only the worklog's or draft's issue.
- **Whether a peek is open** is in the tab's snapshot, with the cursor and scroll.
- **Standup has one owner**: a view of Activity (it already shares Activity's list and panel). My work's header loses the switch. Reversed Dec 7 (UX review, phase 1): Activity left the sidebar as a debug view, so Standup is My work's view again (`myWork.setView`).
- **Dead code out**: `keptAlive` and the `<Activity>` branch in `WindowMainContainer`, the unreachable branch in `IssueRailContainer`.

### Sidebar and tabs

- **Work pages**: Inbox, My work, Triage, Timesheet, Activity, Releases, Assistant. ⌘1–9 are these, in this order.
- **Automation** has no sidebar row (tried as a footer row, dropped on Nov 25): Rules, Skills and Playbooks open from ⌘K, Go and their links until phase 5 makes them one page. **Errors** stays the footer badge. **Captures** stays a page reached from ⌘K and the Go menu, until it has a home.
- ~~**The tab strip hides while a window has one tab** (View › Always show tabs).~~ Reversed Dec 2: closing down to one tab hid the strip with the tab still open, which read as every tab gone. The strip always shows, and a window always keeps a tab: its only one has no ×, and closing it (⌘W, Close all tabs with none pinned, `tabs.close`) leaves it. The preference and View › Always Show Tabs are gone.

**You test:** every page with nothing selected, with a row selected, peeking and opening; switching tabs and back; ⌘1–9.

## Phase 2: one issue view

Line 2.

- `IssuePanelContainer` takes `size: 'peek' | 'full'` and nothing else about where it is. `view="needs-me"` becomes Inbox filling two slots (reason, triage actions), not a variant.
- **One header** for both sizes: status and assignee chips, Pin, Timer, Log time, Attach, Copy link, Open in tab (peek) or panel toggle (full), Open in browser, Ask (⌘J). `InboxDetailHeaderPresenter` and the `bare` variant go.
- **Fields**: full shows the rail, peek shows chips, both from one view-model.
- **The hover preview** (`IssuePreviewContainer`) draws the peek's top (title, chips, description, latest comment) from the same presenters.
- The missing and failed states are the page's in both sizes (consistency-audit §2c).
- `e2e/reuse.spec.ts` asserts the header and its actions are the same in a peek, a split and a page.

**You test:** the same issue in Inbox, My work's peek, a release's peek and its own tab.

## Phase 3: keyboard and the command catalog

Line 4. This reverses `keymap.ts`'s rule that no binding is a bare letter.

- **The new rule**: a bare letter acts only while a list or an issue has focus and no field does, and only opens a picker or moves; anything that changes or removes at once keeps a modifier.
- **Defaults** (the ⌥ versions stay bound for one release, then go):

| Key                          | Does                                          |
| ---------------------------- | --------------------------------------------- |
| `C`                          | New issue                                     |
| `S` `A` `P` `L`              | Status, assignee, priority, labels            |
| `I`                          | Assign to me                                  |
| `X`                          | Select row                                    |
| `E`                          | Done (Inbox)                                  |
| `H`                          | Snooze                                        |
| `U`                          | Read / unread                                 |
| `/`                          | Search                                        |
| `G` then `I` `M` `T` `A` `R` | Inbox, My work, Timesheet, Activity, Releases |
| Space, Enter, Esc            | Peek, open, close                             |

- **One meaning per key.** ⇧⌫ no longer clears Inbox and discards drafts; both get their own Mod binding. ⌘C copies text unless rows are selected. `page.findPrevious` gets ⇧⌘G; Generate drafts moves.
- **Three finders**: ⌘K (commands and issues; ⌘P opens it on issues), Search (`/`, ⇧⌘K), find in page (⌘F). The Spotlight window goes; its global key opens the main window's ⌘K.
- **Ids that are one thing become one** (through `command-moves.ts`):
  - the eight status moves → `issues.move` with params
  - `tabs.close` / `closeActive`, `tabs.reopen` / `reopenClosed`
  - "Link to issue" (`addRelation`, `addRelationToRow`)
  - the three "View" toggles → one `view.displayOptions` the page answers
- **"Draft" is three things with three names**: issue draft, reply draft, timesheet draft, in titles and ids.

**You test:** a day of work on the new keys; the Shortcuts editor shows no conflicts.

## Phase 4: the agent, the review and access

Lines 5 and 6.

### One entry

- **⌘J** opens the composer on what's selected or shown (an issue, rows, a release, a rule), or nothing.
- **Three commands** replace the thirteen: `assistant.open { subject?, chat? }`, `assistant.new`, `assistant.send`. The page is the same chat, full size, with history; `assistant.open` never navigates back first.
- **The status bar shows runs**, not chat tabs: what the agent is doing now and what's waiting for review.
- `AgentTarget` and `McpClientKind` become one list of outside apps; Open in… says when no MCP client is set up for that app.

### Toolsets: what the agent holds

After Linear's system skills ([How we built Linear Agent](https://linear.app/now/how-we-built-linear-agent)). Called toolsets here, since Skills are the user's prompts.

- **A toolset** (`shared/toolsets/`) is three things for one part of the app: its tools, what its data means (its slice of CONTEXT.md: what Inbox is, what a rule's Stop does), and a few opinions on using it well. Today's `MCP_TOOL_GROUPS` become the first toolsets; a tool belongs to exactly one.
- **A turn starts with few.** The subject picks them: an issue loads issues and comments; a release loads releases; the Timesheet loads worklogs and timers. The agent loads another by name when the task needs it (`load_toolset`), and the list of names with one line each is all it holds of the rest.
- **Loading mid-run keeps the provider's prompt cache**: new tools and their text are appended, never spliced into what was already sent.
- **The built-in model's `BUILTIN_TOOLS`** goes: it is a small set of toolsets, like any turn's start.
- **MCP clients** still list every tool their level allows; the toolset's text is the tool group's description (docs/mcp-server.md).
- **One rule in the Assistant's own prompt**: nothing that widens what was asked without asking first (asked to fix one issue's labels, it doesn't relabel the epic).

### One review

- One store, `review.items`: MCP requests, change sets, a rule's ask-first Jira action, a plugin's asked write. One dialog (the existing review), one sidebar count.
- A rule's ask-first action leaves Inbox for the review (Inbox is for Jira).
- Posting a draft, accepting a suggestion and the playbook's run plan stay where they are: they are the user's own act, not an approval.
- **Asking follows the change, not the tool's name.** `shouldAsk(action, target, run)` is a pure function in `src/shared`, replacing the lookup in `EFFECT_ASKS`:
  - what this run made itself (a draft, a comment or worklog still in the outbox) it may change or remove without asking;
  - what exists in Jira asks, as now;
  - many targets at once ask whatever the action (today's `ask: true` for bulk triage, generalised);
  - a comment on an issue someone outside the team can read asks even when comments don't (Jira Service Management's customer-visible comments).
- Ask before changes stays the one switch: off means nothing asks.

### Same reach

- **Every mutation and command has an `Effect`** (`shared/access.ts`); a tool's effect is derived from what it calls, not typed beside it. `TOOL_EFFECTS` shrinks to tools that call nothing typed.
- **Read & write reaches the same set for all three actors.** The Assistant's left-out lists (`DATA_TOOLS_LEFT_OUT`, `RULE_TOOLS_TAKEN`, `CHANGES_LEFT_OUT`) and the plugin `null`s each become a stated reason in the table (`window only`, `needs a model`), or go.
- **Preferences named for what they do**: `mcpAllowJql` → `allowJiraSearch`, `mcpDisabledTools` → `disabledTools`, migrated.
- **The 49 MCP aliases go** (they were kept for one release).

**You test:** ⌘J on an issue, on three rows, on a release; an MCP client, the Assistant and a plugin each attempting the same Jira write with Ask on and off.

## Phase 5: one action vocabulary

Line 7.

- `shared/actions/`: `Action = { kind, params }` with a schema per kind (move, assign, comment, set field, link, log time, start timer, create issue, run skill, open in app, run playbook) and its `Effect`. One executor in main, through the outbox and undo.
- **The schema holds the constraint, not the prompt.** Parameters name explicit targets (keys, never "the selection"); a value is one the target allows (a move takes a transition that issue has, a field one of its choices), and a refusal says which are allowed. No action takes raw JQL or a REST path; `search_jira` stays the one gated read.
- Rule `Action`, `PlaybookAction`, `ChangeOpKind` and the write tools map onto it; the three old shapes are read by a migration, then go.
- **A rule can run a playbook.** MCP gets `run_playbook` beside `plan_playbook`.
- **One Automation page**: Rules, Playbooks and Skills as its views, one list and one editor frame (`EntityListContainer`, the editor's header). Three sets of near-identical commands (51 ids) become one set that takes the kind.
- The data models stay three. Merging rules and playbooks into "trigger and steps" is Later.

**You test:** the same move as a rule action, a playbook step, a change set op and an MCP call: one undo, one outbox row, one review line each.

## Phase 6: plugins

Line 8. Replaces [plugins.md](plugins.md)'s phases 2–4. A plugin still draws nothing of its own.

1. **Commands are tools, and a plugin is a toolset.** A manifest command gains `input` (JSON schema) and `effect`. The app registers it as a ⌘K row, an Assistant tool and an MCP tool (`<plugin>_<name>`); `run_plugin` goes. The manifest's `about` (what its data means, how to use it well) makes the plugin one toolset (phase 4), loaded when its slot is shown or the agent asks for it. Ask and the review apply by effect. `relay.toast` takes `{ title, detail, tone }`; `origin` says window, palette, shortcut, tool or automation; a manifest command may name a default `shortcut`; window-origin writes are undoable.
2. **State and time.** `relay.store` (a key-value space per plugin, in main's SQLite), `relay.on(topic)` for the sync topics table, `schedule` in the manifest. The process wakes for an event as it does for a command.
3. **Slots.** In this order, each with a first-party plugin that needs it:
   - an issue's menu and the selection's menu (context: keys)
   - a section in the issue view (fields or markdown the plugin returns)
   - a page: rows from a plugin query in the shared virtual list, with a sidebar row
   - settings rows; an action kind (phase 5) usable in rules and playbooks; skills a plugin ships
4. **Reaching out.** `hosts` in the manifest, through `context.outbound`, shown in Settings › Access. No exec: git comes as `relay.git` reads the core provides.
5. **Installing.** A folder the user picks, hash pinned per version; binary file contents.

**No first-party feature moves into a plugin.** Export CSV stays the one plugin; Handover, Standup (built in, maybe merged with Activity later), release notes and git status stay in the app (decided 2026-11-26).

**You test:** Export CSV's command runs from a click, ⌘K, the Assistant and an MCP client; turning the plugin off removes all four.

## Phase 7: the browser

Line 9. Continues [browser-bridge.md](browser-bridge.md)'s phases 4 and 5.

- **See**: an accessibility snapshot of the page (`browser_snapshot`), page text, and live console and network reads while recording (not only at stop).
- **Act**: click, type, key, scroll, hover through the debugger's trusted input (`browser_click`, `browser_type`, …), on allowed sites only.
- **The model sees screenshots** on providers that take images; the others get the snapshot.
- **A `browser` effect** of its own: acting in a tab is a per-actor grant in Settings › Access, limited by the extension's site list, asked once per site rather than per call. `browser_open`, `browser_back` and the record and video starts move from `read` to it.
- **Evidence on the issue**: a capture (screenshot, video, HAR, console) attaches to an issue through the outbox.
- **Reproduce** (a skill): reads the issue, drives the tab, and leaves steps taken, what it saw and the captures as a change set in the review (a comment with attachments; a status move if it asks for one).
- **Captures stays a page** while this is built.
- **Reproduce runs beside the chat**: its own run in the status bar, the chat free meanwhile, its result arriving as one message. The only sub-run in the app; no general sub-agents.

**You test:** Reproduce on a seeded bug in the extension's demo site, from the Assistant and from Claude Code through MCP.

## Phase 8: sweep

- Settings: the Clay style and the colour and frame tuning rows stay (decided Nov 27: Appearance keeps everything).
- The Calendar layout stays as it is: hidden, offered on the Releases page (`CALENDAR_LAYOUT_SHOWN`; decided Nov 27).
- Product-knowledge leftovers: the retired files' and embedding model's cleanup are gone (`accounts.ts`, `account/open.ts`, `builtin-models.ts`), and the `handover` redirect (a stored Handover page opens Inbox, as any page no window draws). The rules' retired conditions (`rules/normalize.ts`) stay: without them a stored rule naming one would match more than it did.
- Plans whose status this changed; a docs pass against the nine lines.

## Open

- **Triage in the sidebar** (phase 1) assumes it stays a work page. If it is rarely used, it becomes a My work view instead.
- **`E` for Done and `H` for Snooze** are Linear's; say if Relay's should differ.
- **Rules and playbooks as one model** (phase 5's Later).
- **Where Captures lives** once phase 7's attach-to-issue is in.
- **Which toolsets each subject starts with** (phase 4): a first table from the tool groups, then tuned by use.
- **Customer-visible comments** (phase 4's ask): only if the Jira sites in use have Service Management projects; otherwise drop the case.
- **The built-in model** stays (some colleagues have no Claude); whether its reduced tool set gets the browser tools is undecided.
