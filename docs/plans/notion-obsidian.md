# Ideas from Notion and Obsidian

Status: Building. §1 (backlinks) and §7 (calendar view, hidden) are built. §2 (macros) is superseded by playbooks (docs/plans/playbooks.md), and §4's Standup recipe by docs/plans/standup.md (built in, no model). §8 continues in docs/plans/plugins.md.

Nine features borrowed from Notion and Obsidian, adapted to how Relay already works. The epic is tracked in Jira (project APP); each section below is one issue, and the sections are in build order.

Every feature here follows CLAUDE.md:

- **Headless first.** Behaviour is a named query, mutation or `main` command, and decisions are pure functions in `src/shared`, so MCP and plugins can call them unchanged.
- **Reuse first.** Lists use the shared virtual rows, actions are commands with ⌘K entries and shortcuts, and writes go through `useMutation`, undo and the outbox.
- **Offline.** Everything reads local SQLite. Nothing waits for Jira.
- **Nothing inferred.** A link or mention is shown only when the text literally contains it.

Already covered, so not part of this plan: ⌘K / quick open, `issue.peek`, rebindable shortcuts (`shortcut-editor.ts`), the Assistant and its skills, and Rules.

---

## 1. Backlinks and unlinked mentions (Obsidian)

**What.** An issue's rail gets a **Mentioned in** section: every stored place that names the issue's key, grouped by source (another issue's description, a comment, a rich-text field). Each row shows an excerpt with the key in bold and opens its source.

**Unlinked mentions.** A mention from an issue that has no Jira link to this one is marked _not linked_, with **Link** next to it. Link runs `issue.addLink` ("Relates to" by default, with a menu for the other link types), so it gets undo and the outbox.

**How.**

- A `mentions` table maps (key, source kind, source id, offset) and is filled at ingest from the same text the search index reads. It is rebuilt whenever an issue's text changes.
- Query `issue.mentions { key }` returns rows with `linked: boolean`. MCP tool `get_mentions`.
- A search operator `mentioned:KEY` in `issue-search.ts`, so ⌘K, MCP and offline JQL (§5) get it for free.

**Done when.** The rail shows mentions offline. Link turns a row into _linked_, and undo reverses it. There is an e2e flow on demo data, and `reuse.spec` covers the new rows.

**Built**: the `mentions` table (`main/db/mentions.ts`, migration `0037_issue_mentions.sql`), query `issueMentions { key }` and MCP `get_mentions`. The search operator is `mentions:person` (who a text @mentions), not `mentioned:KEY`.

## 2. Macros (Notion buttons)

**Superseded** by playbooks (docs/plans/playbooks.md): a named list of steps run on issues, from ⌘K, menus and rules, with a run dialog. The rest of this section is kept as it was planned.

**What.** A macro is a named list of steps, where each step is a command id plus its arguments. Example: _Start work_ runs `issue.assignToMe` → `issue.changeStatus { status: "In Progress" }` → `issue.openInClaudeCode`.

**How.**

- Model `src/shared/macros.ts`: name, icon, scope (`issue` / `selection` / `general`) and steps. Arguments may use `{{issue.key}}`, `{{selection}}` and `{{today}}`; anything else is literal.
- Stored in SQLite like skills, with export and import as JSON, and a Settings › Macros list that copies the Skills page.
- `macros.run { id, targets }` is a `main` command. It runs the steps in order through `context.commands.run` and stops at the first failure, reporting which step failed. The whole run is **one undo entry**.
- A step that returns `asks` (for example `issue.move` needing fields) pauses the macro, the window shows the dialog, and the macro continues after it.
- Each macro gets a ⌘K entry, an optional shortcut, and appears in the issue and selection menus. Rules may run a macro as an action (later).
- Allowed steps are listed by command `host` and kind: `window` commands are allowed only in a macro run from a window, and MCP and plugins may run only macros made entirely of `main` steps.

**Done when.** A macro created in Settings runs from ⌘K and from its shortcut on the selection, a single undo reverts it, and it round-trips through export and import.

## 3. Issue templates (Notion templates / Templater)

**What.** _New bug from template_ creates a draft with the type, labels, components, priority, epic and a Markdown description outline already set.

**How.**

- Model `src/shared/issue-templates.ts`, stored in SQLite and exported as JSON like skills. A template belongs to a project or to any project.
- `issue.createFromTemplate { template, project?, epic? }` builds the draft through the existing draft path (`issues.newDraftKey`, then `issue.publishDraft`), so a template never writes to Jira directly.
- The description supports the same placeholders as macros (`{{today}}`, `{{me}}`, `{{epic}}`).
- **Save as template** turns an existing issue's fields into a template.
- It appears in the New issue menu, ⌘K (_New <template name>_) and MCP (`create_issue_draft { template }`).

**Done when.** A template creates a draft with every field filled, and the draft publishes. Save as template round-trips.

## 4. Today page (Obsidian daily notes)

**What.** A page (`nav.today`) for one day, with these sections:

- today's calendar events (calendar feed)
- the day's worklogs and drafts (Timesheet)
- what changed on my issues since yesterday (Activity)
- issues due today or overdue
- the Inbox items that still need me
- a private scratch note for the day (local only, Markdown)

A day picker moves between days, and every section is the existing presenter for that data.

**How.**

- Query `today.get { date }` composes existing queries. It has no storage of its own except `day_notes(date, markdown)`.
- **Standup** is built in, from stored activity with no model (docs/plans/standup.md), not a recipe or skill.
- A plugin slot `today.section` (§8) lets a plugin add a section.

**Done when.** Today opens from the sidebar and ⌘K, every section shows demo data offline, and the note persists.

## 5. Offline JQL (Dataview)

**What.** JQL runs against local SQLite, so `project = APP AND status != Done ORDER BY updated DESC` answers instantly and works offline. Builds on APP-27 (Add JQL search) and APP-16 (AND / OR filters).

**How.**

- A parser in `src/shared/jql/` turns JQL into an AST: fields, `= != ~ IN NOT IN IS EMPTY > <`, `AND OR NOT`, parentheses, `ORDER BY`, and functions `currentUser()`, `now()`, `startOfDay()`, `openSprints()`, `membersOf()` (stubbed).
- A planner in `main/db/` turns the AST into the same SQL `planSearch` uses, so the operator search and JQL share one engine. Each `issue-search.ts` operator maps to a JQL field.
- Clauses the local copy cannot answer (an unknown custom field, `issueHistory()`, `was`) return `partial: true` and the clause names. `issues.jqlSearch` then asks Jira when online, and the local results show first.
- Shown as a JQL mode in the filter bar with syntax errors pointed out, and in MCP (`jql_search` prefers local).

**Done when.** A tested corpus of JQL strings gives the same keys locally as Jira returns on the demo seed. Partial queries say why. The filter bar accepts JQL offline.

## 6. Rollups and formula columns (Notion)

**What.** Computed values shown as columns in lists and as numbers on the epic page. Built in: _% done_ (by count or by points), _points left_, _time logged vs estimate_, _days to due_, _children open_. User formulas over an issue's fields and its children, for example `sum(children.points where status != Done)`.

**How.**

- A small expression language in `src/shared/formulas/`: a parser and an evaluator, pure, with no I/O. It takes field references, `children.*` and `links.<type>.*` aggregates (`sum count min max avg`), `where`, arithmetic, comparisons, `if`, and date math. Errors carry their position.
- Formulas are stored per project (or globally) in SQLite and exported as JSON.
- A list display option adds a formula column, sortable and filterable. The epic page's progress uses the same built-ins (`epic.ts`), so there is one source of numbers.
- MCP: `get_issue` includes computed values when asked.

**Done when.** The built-ins match the epic page's existing numbers, a user formula shows as a list column and sorts, and bad formulas show an inline error.

## 7. Calendar view (Notion)

**What.** A fourth display next to List, Board and Timeline: a month or week grid placing issues on their due date (or their start-to-due span). Calendar-feed events can be shown on top. Dragging an issue to another day changes its due date through `issue.changeDueDate`, with undo.

**How.**

- `issues.showCalendar` and display state persist like the other views.
- The grid reuses the Timesheet's calendar primitives (`calendar.ts`, `week-view.ts`) and the shared issue chip. A day with too many issues folds into "+N" and opens a day list using the shared virtual rows.
- Keyboard: arrows move the selected day, ⏎ opens the issue, ⌥←/→ moves its due date.

**Done when.** My work and a project show the calendar, drag and the keyboard move a due date with undo, and `reuse.spec` covers the chips.

**Hidden** (2026-11-06): built, then judged not useful enough yet, so nothing in the app offers it (`CALENDAR_LAYOUT_SHOWN` is false); the code and tests stay to bring it back.

**Built** (APP-50, branch `claude/calendar-view-b2aa7c`; docs/ui-structure.md › Calendar). As planned, with these choices: the calendar's range and events are view options in `issues.display`; it steps with the Timesheet's `week.*` commands and stepper; ⌥← ⌥→ are main commands (`issue.dueDateEarlier`, `issue.dueDateLater`), and a drop runs `issue.changeDueDate { key, day }`. Calendar-feed events are the feed's days out of office, the only events it reads; showing every event would need the feed to keep them. An epic's page has it too (APP-61), and Calendar By places issues by their start date, or when they were created or updated (Notion's "Show calendar by"). Not yet: multi-day bars drawn as one bar across days (a span is a chip on each day), and dragging a span's start date with it.

## 8. Plugins: more UI, plugin views, and a plugin browser

Plugins keep their rule: **Relay draws every pixel**. A plugin describes UI as data (rows, sections, form fields), and Relay renders it with its own components, so a plugin gets more places and richer, declarative UI, never its own React or HTML. This extends phases 2–4 of [plugins.md](plugins.md).

**8a. More slots** (phase 2):

- `issue.menu` and `selection.menu`: context is the issue keys.
- `issue.rail`: a section on the issue rail. The plugin returns rows or key/value pairs and Relay draws them.
- `list.rowBadge`: a short badge on issue rows (text plus tone, from a query that is cached and batched for the visible rows).
- `statusBar`: an item with text, an icon and a command.
- `today.section`: see §4.
- `settings.page`: a plugin's settings described as fields (text, toggle, choice, secret through the system keychain), stored per plugin.
- `copy.transform`: offered when copying issues (Markdown, a CSV row, custom formats).
- `read-write` access with _Ask before writing_.

**8b. Declarative UI** (phases 2–3):

- **Forms.** A command may return `asks: { fields }`. Relay shows its own dialog and calls the command again with the answers, the same way `issue.move` asks.
- **Plugin views.** A page or panel filled from a plugin query: lists of issues or plain rows, groups, key hints and actions, using the shared virtual list (Raycast's `List`), plus a detail pane made of Markdown and key/value pairs.
- **Toasts with actions** and progress for long commands.

**8c. Installing and the plugin browser** (phase 4):

- Install from a folder or a `.relay-plugin` zip. The hash is pinned per version and the manifest shows what access it asks for before anything runs.
- **Plugin browser** (Settings › Plugins › Browse): a catalog read from a public index repository (like `nicu/relay-releases`, fetched by main through `context.outbound`). It shows each plugin's name, description, author, access asked, version and changelog. Install, update and remove are commands. Updates are checked like the app's own.
- Each plugin has a page with its README, granted access, its commands with their shortcuts, and its error log.

**Done when.** Each slot has an example plugin and an e2e flow. A form round-trips. A plugin view lists rows with the keyboard. A plugin installs from the catalog in demo mode (recorded, not fetched) and updates.

## 9. Checkboxes across issues (Obsidian Tasks) — low priority, still being thought through

**What.** Every unchecked `- [ ]` (ADF task item) in my issues' descriptions, collected in one list grouped by issue. Ticking one edits the description through the outbox.

**Open questions:**

- Descriptions only, or comments too?
- Do checked items stay visible?
- How should a conflict be handled when the description changed in Jira meanwhile? The outbox's keep-mine flow is one answer.
- Do these become rows in My work or a page of their own?

Decide these before building.

---

## Order and dependencies

1. Backlinks → (its `mentioned:` operator is used by) Offline JQL.
2. Templates are independent. A template can be a playbook step.
3. Today page depends on nothing. Its plugin section waits for §8a.
4. Offline JQL comes before Rollups, since formula `where` clauses reuse the JQL planner's field model.
5. Calendar view depends on nothing.
6. Plugins: 8a → 8b → 8c.
7. Checkboxes come last, after its open questions are answered.
