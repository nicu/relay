# Playbooks, timers and status routes

Several agents now work in parallel, each on its own branch or worktree, so one stopwatch per person no longer says what happened. Starting and finishing work is also more than a status change: a team may need five Jira statuses before In Progress ("Construction"), a timer, a comment, test instructions, release notes. This plan adds three pieces, each usable on its own, that fit together:

- **Timers**: time captured as rows with a start and no end while running, any number at once, started and stopped by hand, by commands, by agents or by playbooks.
- **Status routes**: a recorded path of Jira moves that takes an issue to a status it can't reach in one move.
- **Playbooks**: named lists of steps, each a command, that the user runs on issues (_Start work_, _Ready for review_) and that rules can run on events (a branch started, a branch merged).

Rules stay the _when_; playbooks are the _what_. Nothing here writes to git.

## Timers

The model from the Raycast `jira-worklogs-2` extension (its `timers` table): a timer is a row with `started_at` and a null `ended_at` while it runs. Nothing ticks in memory, so a crash, a quit or a restart loses nothing.

- **Table `timers`**: id, target (an issue key, or a draft issue's `D-` key for work no issue exists for yet: a POC, testing, answering another team; docs/data-layer.md › Draft issues), `started_at`, `ended_at` (null while running), source (`manual`, `playbook`, `agent`, `mcp`, `rule`), an optional note. Written by main only.
- **Several run at once.** Parallel agents mean parallel timers; Relay never stops one because another started. `timer.switch` exists for those who want one at a time.
- **Commands** (`features/timers.ts`, `registerTimers`), all `main`, each with a palette entry: `timer.start { key }`, `timer.stop { keys?, ids? }` (the given timers, or every running timer on the given keys), `timer.stopAll`, `timer.switch { key }` (stops the others, starts this), `timer.adjust { id, startedAt?, endedAt? }`, `timer.discard { ids }`. Undoable. The window's _Start Timer_ / _Stop Timer_ on an issue and a row (menus, ⌘K, a shortcut) resolve the selection to keys and run these.
- **Store `timers`**: the running timers with their targets, read by every window and the app menu (a Timers menu listing the running ones, each with Stop; the Dock menu the same on macOS). Relay has no tray yet (`features/settings.ts`); a menu-bar item showing the running time is its own later piece.
- **The sidebar's Timers section**, shown only while a timer runs (`sidebarTimers`, in `SidebarContainer`'s tree after the pages, above Projects, so it never moves with the projects' folds), drawn with `SideRow` like every other row:
  - its heading: _Timers_, and today's tracked time against the day's hours (`Today 2:07 of 8h`, counted as the overlap setting says, so parallel timers show when they add up past the clock); Stop All among its hover actions, as Projects' heading has its fold toggle;
  - a row per running timer: its issue's key and summary (a draft issue's title), its elapsed time where counts go; a click opens the issue; hover actions Stop and Switch to This; its menu (right-click, the Menu key) Stop, Switch to This, Adjust Start…, Discard, Open;
  - a timer past its suggested end draws a warning mark, its tooltip why (`No commits or Jira changes since 14:10`); clicking it offers that end;
  - on the rail, one timer icon with the count; with the sidebar hidden, the app menu's Timers menu.
- **Elsewhere**: the Timesheet draws each running timer as a live block on today; an issue's header and its rows show a running mark, with Start Timer / Stop Timer in their menus and a key hint. One `data-testid` per thing wherever it's drawn, joining `e2e/reuse.spec.ts`. No Timers page: the section watches, the Timesheet reviews.
- **MCP** (`local`, they never reach Jira): `timers_list`, `timer_start`, `timer_stop`. An agent starts and stops its own timer, from a chat or from a hook (a documented Claude Code hook calling them through the stdio bridge, docs/mcp-server.md).
- **No silent edits.** Relay never closes or shortens a timer on its own. Lock, unlock, sleep, wake and long idle (`powerMonitor`) are recorded as rows of their own (`timer_marks`), so they survive a crash too. A pure `suggestTimerEnd(timer, signals, marks, workday)` (`src/shared/timers.ts`) proposes an end from the earliest of: the last signal on its issue after which nothing followed (a commit or a Jira change: Activity's `ActivitySignal`, the same evidence timesheet drafts weigh; agents leave commits and Jira changes like anyone, so nothing about their sessions is read), a lock or sleep, the end of the working day, its branch merged. It is offered, never applied:
  - at launch after a crash and on waking or unlocking, for a timer running past its suggested end: "PAY-123 has run since 09:10; last signal a commit at 16:40. End it at 16:40, or keep it running?"
  - on its draft in the Timesheet review (below), as _End at last signal_.
  - once per timer, as a notification when it passes its suggested end (`PAY-130 has had no commits or Jira changes for 2h`; quiet hours apply), its click opening the offer; never repeated for the same timer and end.
- **To the Timesheet as drafts.** Ended timers become timesheet drafts (`worklog_drafts`) of their own source (`source: 'timer'`, the timer's id, the signals inside it as evidence), reviewed and accepted as every draft is (docs/plans/activity.md › Timesheet generation): no second review. Not `pinned`: pinning means the user changed a generated draft, and Unpin would let regenerating drop tracked time. Instead:
  - the timer is the truth: regenerating rebuilds timer drafts from timers and never drops them; moving or resizing a timer draft runs `timer.adjust`, discarding one `timer.discard`, so the two never disagree;
  - a timer running across midnight becomes one draft per local day;
  - a running timer draws as a live block, not a draft, and can't be accepted until it ends;
  - generating drafts gives no time to hours a timer already covers on that issue.
- **Overlap is decided when drafts are made, not while tracking.** Relay can't know whether two agents were on two issues, a POC, or the same thing twice. Setting **Overlapping timers** (Settings › Timesheet): _Split the time_ (default), _Count each in full_, _Ask_. The review shows an overlap on the drafts it touches and lets the day be changed: split, each in full, leave one out.
- **A draft on a draft issue** can't be logged: accepting it asks for the issue (Log time's Issue field), or waits until the draft issue is published.

## Status routes

Jira lists only the moves from the current status. Reaching Construction from Backlog can take five moves.

- **A route** is a recorded chain of statuses to a target, per project and issue type: `Backlog → Refined → Ready → Planned → Construction`. Kept in `status_routes` (project, issue type, target status, the chain, and the fields each move asked for the last time).
- **`issue.moveTo { keys, status }`** (main): when the status is one move away it is `issue.move`; when it isn't, it walks the route from wherever the issue is in the chain. With no route it returns an ask to record one. A board drag into a column `planColumnMove` says is `none` offers the route ("Move through 4 statuses to Construction?") rather than walking it silently.
- **Fields first.** Before the first move the window collects, in one dialog, every field the route's moves asked for before (the chain remembers them) and the first move asks for now. A move that asks for something new mid-route stops there and asks; the answer is remembered for next time.
- **Moves go through the outbox** as `issue.move` ops in order, each after the one before; offline they wait. If Jira refuses one, the walk stops there and says so (the changes list, as any refused op). Undo is best effort: Jira may have no way back, and the toast says so.
- **Recording** (`route.record { key, status }`, ⌘K _Record Route to…_, and the ask above): the user moves the issue by hand (in Relay or Jira) until it reaches the target; Relay keeps the chain of the user's own status changes on it and asks to save it. A route can also be suggested from the project's changelogs (`planStatusRoute(graph, from, to)`, pure, the shortest chain of moves seen, ties broken by `stageRank`), always confirmed, never used unconfirmed.
- **Settings › Routes** lists them (project, type, chain) to rename a target, re-record or delete.

## Playbooks

A playbook is a named list of steps. Each step is a command: a playbook adds no action of its own, so anything Relay or a plugin can do is a step.

- **Model** (`src/shared/playbooks/`): `Playbook { id, name, description?, steps }`. `Step { id, run: { command, args } | { playbook: id }, when?: Condition[], optional?: boolean, on?: boolean }`.
  - `args` may hold placeholders: `{key}`, `{summary}`, `{branch}`, `{repo}`, `{me}`.
  - `when` uses the rules' issue conditions (_On issues where_ rows: `Assignee is empty`, `Fix Version is set`); a step whose conditions don't hold is skipped with the reason.
  - `optional` steps are ticks in the run dialog, `on` their default; required steps always run.
  - Not tied to projects or issue types; a move step's route is looked up per issue.
  - **One playbook can run another** (`{ playbook: id }`), as part of the same run: one dialog, one undo group. A playbook that would end up running itself is refused when saved and when run.
  - No branching for now: a list with conditions.
- **Which commands are steps**: a command's spec in `src/shared/commands.ts` opts in with `step: { args, title }` (the editor's form for its arguments). `main` commands only, taking explicit targets: a `window` command (`issue.comment` opens the composer, `issue.askAssistant` a picker) is never a step. The first ones:
  - existing: `issue.assignToMe`, `issue.assignMany` (someone), `issue.setFieldMany` (priority, epic, sprint…), `issue.editListMany` (labels, fix versions), `agents.open` (Claude Code, Codex…)
  - new: `issue.moveTo` (status, by route), `timer.start`, `timer.stop`
  - new, `main` twins of what only the window can do now: `issue.addComment { key, text }` (runs `issueCommentAdd`; a template), `assistant.runSkill { key, skillId }` (what the rules' Ask the Assistant action does, as a command: it drafts test instructions or release notes for the user to review and post, never posts; docs/rules.md › Ask the Assistant)
  - a plugin's commands, when it declares them as steps and has the grant they need
- **Plan, then run.**
  - `planPlaybook(playbook, issues, context)` (pure, `src/shared/playbooks/plan.ts`) says per issue which steps will run, which are skipped and why, and what they need (fields for a route's moves, a choice, a skill's scope).
  - `playbook.run { id, keys, answers?, untick? }` (main) runs it, or returns the plan as `asks` when something is needed or a step is optional (as `issue.move` returns `asks`). The window shows the **run dialog**: the steps as a checklist with their ticks, every field any step needs in one form, then Run.
  - The run is a row (`playbook_runs`: playbook, keys, answers, the step reached, state), so a run cut by a crash resumes or is abandoned on the next launch, as a timer is.
  - A step that fails stops the run there; the dialog or a toast shows what ran and what didn't, with _Run the rest_.
  - The run is one undo group where its steps allow it (routes are best effort).
- **Everywhere commands are**: ⌘K _Run Playbook: Start work_ for each playbook, a shortcut per playbook (assignable), an issue's and a row's menu (_Playbooks ›_), on the selection (the window resolves it to keys). MCP: `playbooks_list`, `playbook_plan` (read), `playbook_run` (read-write, approval when on).
- **Editor**: a Playbooks page beside Rules, built from the rule editor's pieces (segmented rows, condition rows, `+ Add step` grouped as the actions menu is), with _Record_: steps the user runs on one issue between Start and Stop Recording become a draft playbook (every action is a command, so recording is listening to `runCommand` for that issue's key). Import and export as JSON files, as rules are.
- **Starters** (New › From a template; off until saved, statuses picked in the editor):
  - _Start work_: Move to (pick, by route; optional), Assign to me (when unassigned), Start timer, Open in Claude Code (optional, off).
  - _Ready for review_: Stop timer, Move to (pick), Ask the Assistant: test instructions.
  - _Hand back_: runs _Ready for review_, then Assign to (pick: the reviewer or the reporter), Add comment (a template).
  - _Done_: Stop timer (when one runs), Ask the Assistant: release notes (when Fix Version is set).

## Triggers: rules run playbooks

- **Rule action _Run playbook_** (`playbook { id }`) on change and state rules. Like the rules' Jira actions it asks first: an _Asks first_ item whose Approve opens the run dialog.
- **Git events** (docs/plans/git-status.md): the starter rules _Started a branch_ and _Merged_ run _Start work_ and _Ready for review_ instead of a bare Move to. A `branch` event on the user's own branch makes one ask: "PAY-123: start work? ☑ Move to Construction ☑ Start timer", the playbook's optional steps as its ticks.
- **Without asking** (`ask: false`) stays limited to the user's own git events, as git-status proposes; a run that needs a field or choice still asks.

## Phases

1. **Timers**: table, marks, commands, store, menus and palette, the sidebar's Timers section and the app menu, MCP; `suggestTimerEnd`, its prompts and its one notification; timer drafts; overlap setting and review.
2. **Status routes**: `issue.moveTo`, `status_routes`, recording, fields first, boards using routes; suggested routes from changelogs.
3. **Playbooks**: model, `step` specs, `planPlaybook`, `playbook.run`, run dialog, `playbook_runs`, palette and menus, MCP, nested playbooks, editor, import and export, starters.
4. **Triggers**: _Run playbook_ in rules; git-status phases 2–4 on top of it.
5. **Recording playbooks** from what the user runs.

## Tests

- Unit: `suggestTimerEnd` (last signal, lock, end of day, merge, whichever is first); overlap splitting (split, full, one left out; never more than wall-clock under _Split_); `planStatusRoute` on a learned graph; `planPlaybook` (conditions skip with reasons, unticked steps, nested playbooks, a cycle refused, a route's fields gathered up front).
- Main: a timer survives a restart running; a crash with a timer past its last signal offers its end; `issue.moveTo` queues the route's moves in order and stops at a refused one; a `playbook_runs` row resumes after a restart.
- e2e (`RELAY_DEMO`, seeded routes, playbooks and timers): start and stop a timer from ⌘K, a row's menu and the sidebar's Timers section (it appears with the first and goes with the last); two running timers become drafts split on the Timesheet; run _Start work_ on a Backlog issue: one dialog, the issue reaches Construction on My work's board, a timer runs, Undo puts it back; a seeded `branch` event with the starter rule asks and runs it.

## Open questions

- Agent hooks: a documented Claude Code hook calling MCP through the stdio bridge, or a small `relay` CLI for `timer start PAY-123`?
- Should a rule's _Run playbook_ ask in Inbox (_Asks first_) or in its own prompt (a notification opening the run dialog), since a git event is not a Jira change? Leaning to its own prompt: Inbox is for Jira.
- Timing work that has no issue on a draft issue (`D-1`) reuses what exists, but puts POCs and "answered the data team" in My work's Drafts group, as things to publish. The alternative is a timer with a free-text label and no issue, given one when its draft is accepted.
- Branching steps, and creating branches or worktrees from a step: later, if needed (git writes are out of scope for now).

## Out of scope

Writing to git (branches, worktrees, fetch, push); forge APIs; Jira's own workflow configuration (Relay walks moves Jira offers, never changes the workflow); sharing playbooks other than as files.
