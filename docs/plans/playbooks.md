# Playbooks, timers and status routes

Several agents now work in parallel, each on its own branch or worktree, so one stopwatch per person no longer says what happened. Starting and finishing work is also more than a status change: a team may need five Jira statuses before In Progress ("Construction"), a timer, a comment, test instructions, release notes. This plan adds three pieces, each usable on its own, that fit together:

- **Timers**: time captured as rows with a start and no end while running, any number at once, started and stopped by hand, by commands, by agents or by playbooks.
- **Status routes**: a recorded path of Jira moves that takes an issue to a status it can't reach in one move.
- **Playbooks**: named lists of steps, each a command, that the user runs on issues (_Start work_, _Ready for review_) and that rules can run on events (a branch started, a branch merged).

Rules stay the _when_; playbooks are the _what_. Nothing here writes to git.

## Timers

The model from the Raycast `jira-worklogs-2` extension (its `timers` table): a timer is a row with `started_at` and a null `ended_at` while it runs. Nothing ticks in memory, so a crash, a quit or a restart loses nothing.

- **One entry per issue per day**, as it will be logged: `timer_entries` (issue, day, `started_at` the first start that day, `seconds` the time it holds, `running_since` while it runs, so nothing ticks and a crash loses nothing; `source`, `started_from`, `hidden` for ×, `draft_id` once Prepare worklogs used it). Each start and stop is kept behind it in `timer_events`, with where a start came from, never edited: what answers "why did it start?". Only issues are timed (work with no issue yet gets a draft issue, `D-1`). Written by main only. Stretches kept before collapsed into their issue's entry (`0056_timer_entries`).
- **Start and Stop, no pause.** Stopping adds what ran to the entry; starting the issue again the same day **resumes** it (same start, its time goes on). Several issues run at once (parallel agents); an issue never runs twice. `timer.switch` stops the others. An entry running past midnight is split there (`rolledOver`: at launch, then each minute): the day before stops at midnight, the new day's starts there.
- **Commands** (`features/timers.ts`), all `main`, undoable from a window: `timer.start { key, from? }`, `timer.stop { key? | keys? | ids? }`, `timer.stopAll`, `timer.switch { key }`, `timer.adjust { id, startedAt?, seconds? }` (a running one runs on from there), `timer.discard { ids }`, `timer.hide { key }` (× in the sidebar), `timer.add { key, startedAt, seconds }` (time you forgot: added to the day's entry). The window's `timer.addTime` opens Log time in its timer mode. The issue's menus, its page's and side panels' headers and the hover preview have Start timer / Stop timer, first among their buttons; ⌘K too. Each start says where it came from (`TimerOrigin`).
- **Store `timers`**: today's entries (and any still running from before its split), with their issues' summaries.
- **The sidebar's Timers section**, after the pages and above Projects, folding and pinning as Projects does, while any issue has visible time today:
  - a row per issue timed today (`sidebar-timer`): key, summary, the day's real total (`1:42`, ticking while it runs), running ones first; a click opens the issue's page;
  - hover: a running one's Stop (and Switch to This when several run), a stopped one's Start (resumes) and × (off the sidebar until it runs again); its menu the same, with Open and Discard Today's Time;
  - the heading's Stop All on hover; no totals: the Timesheet has them;
  - stopped rows stay until the day ends.
- **MCP** (`local`, they never reach Jira): `timers_list`, `timer_start`, `timer_stop`.
- **On the Timesheet, one block per entry**: from its first start, as long as the time it holds (`22m`; under a minute in seconds), as its own kind beside Jira's worklogs (solid) and drafts (dashed): a clock, its own edge, never rounded, no Accept; a running one grows with the clock. Blocks lay out by their drawn size, so short ones sit side by side. Drag it to move its start, resize it to set its time, in one-minute steps and never past now (`timer.adjust`); open it to edit both, delete it from its menu (`timer.discard`); Add Time… (`timer.add`). Its menu says where it was last started from. Its menu: Accept, Edit Timer…, Add Time…, Open Issue, Delete Timer.
- **Accepting a timer's entry** (its menu, A, Accept All, the summary panel) logs it as it is, no draft in between: its time rounded up to the worklog step (15 minutes by default). Accepting runs in two steps (`timesheet.accept`, `daysOverWorkday`): everything accepted is rounded and each day checked against its working hours, logged time included; when a day would go past them, nothing is logged: the Timesheet shows (its range kept, on that day) and a toast says by how much, offering **Log Overtime**; else the user resizes and accepts again. Within the hours, it logs and nothing else happens. A running entry waits until it stops. Accepted, the entry leaves the timers; undo puts it back.
- **Create Drafts** (the Drafts menu, ⇧⌘G) fills the working days' gaps from activity, as Generate Drafts did, around the drafts the user set and the timers' entries (at their rounded length): never on top of them, never turning them into drafts.
- **Accept and Discard say what they apply to** (`acceptScope`): with something selected, the selection (`Accept 3 Selected`, `Discard 2 Selected Drafts`; ⇧A and ⇧⌫ too); else everything in view (`Accept All 12 in Week of Nov 9`). Accept takes drafts and stopped timers' entries, Discard only drafts.
- **Show in Timesheet** (`timer.show`, a timer row's menu, ⌘K): the Timesheet on the timer's day, its range kept, the entry selected. **Stop Other Timers** (`timer.switch`) only while another timer runs. A running timer's clock in the sidebar is the accent's.
- **Every saved worklog** is a whole number of steps: durations round up, never past the working day (`roundToStep`).
- **No silent edits.** Relay never ends or shortens a timer by itself. While one runs, the screen locking, the computer sleeping and 15 minutes without input are marked on it (`timer_events`: `lock`, `sleep`, `idle`, and `unlock`, `wake`), so a crash keeps them. `suggestTimerEnd` (pure) proposes an end from the earliest of: such a mark; its issue quiet for two hours (no commit or Jira change of the user's since the last one, Activity's signals); the working day's end. Offered, never applied: the sidebar's row turns to a warning (`End at 16:40`, why in its tooltip and menu; one click stops it there, `timer.stop { at }`), and a notification says it once per timer and end (`Still working on PAY-123?`, opening Show in Timesheet). The app menu's **Timers** lists the running ones to stop, Stop All and Show in Timesheet.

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

- **Rule action _Run playbook_** (`playbook { id }`) on change and state rules. It asks first, in its own prompt rather than Inbox (Inbox is for Jira): a notification and a toast that open the run dialog.
- **Git events** (docs/plans/git-status.md): the starter rules _Started a branch_ and _Merged_ run _Start work_ and _Ready for review_ instead of a bare Move to. A `branch` event on the user's own branch makes one ask: "PAY-123: start work? ☑ Move to Construction ☑ Start timer", the playbook's optional steps as its ticks.
- **Without asking** (`ask: false`) stays limited to the user's own git events, as git-status proposes; a run that needs a field or choice still asks.

## Phases

1. **Timers**, in two steps:
   - **1a** (done): timers, commands, store, the sidebar's Timers section, Start / Stop timer in every issue toolbar and menu, ⌘K, MCP.
   - **1b** (built, being tried): one entry per issue per day with resume, its start log and where each start came from; stopped rows and ×; entries on the Timesheet (real time, edited there, ⌥/⇧ snaps to the step); accepting them rounded and checked against the working day; Create Drafts around them; selection-aware Accept and Discard; Show in Timesheet; worklogs in whole steps.
   - **1c** (built, being tried): marks (lock, sleep, idle), `suggestTimerEnd`, the sidebar's warning with End at…, its one notification; the app menu's Timers menu.
2. **Status routes**: `issue.moveTo`, `status_routes`, recording, fields first, boards using routes; suggested routes from changelogs.
3. **Playbooks**: model, `step` specs, `planPlaybook`, `playbook.run`, run dialog, `playbook_runs`, palette and menus, MCP, nested playbooks, editor, import and export, starters.
4. **Triggers**: _Run playbook_ in rules; git-status phases 2–4 on top of it.
5. **Recording playbooks** from what the user runs.

## Tests

- Unit: `suggestTimerEnd` (last signal, lock, end of day, merge, whichever is first); overlap splitting (split, full, one left out; never more than wall-clock under _Split_); `planStatusRoute` on a learned graph; `planPlaybook` (conditions skip with reasons, unticked steps, nested playbooks, a cycle refused, a route's fields gathered up front).
- Main: a timer survives a restart running; a crash with a timer past its last signal offers its end; `issue.moveTo` queues the route's moves in order and stops at a refused one; a `playbook_runs` row resumes after a restart.
- e2e (`RELAY_DEMO`, seeded routes, playbooks and timers): start and stop a timer from ⌘K, a row's menu and the sidebar's Timers section (it appears with the first and goes with the last); two running timers become drafts split on the Timesheet; run _Start work_ on a Backlog issue: one dialog, the issue reaches Construction on My work's board, a timer runs, Undo puts it back; a seeded `branch` event with the starter rule asks and runs it.

## Settled

- **Only issues are timed.** Work with no issue yet gets a draft issue (`D-1`), which the user creates and times like any other.
- **Agents reach timers through MCP** (the stdio bridge for hooks); no CLI.
- **A rule's _Run playbook_ asks in its own prompt** (a notification opening the run dialog), not Inbox: Inbox is for Jira.
- **The git watcher** (docs/plans/git-status.md phases 1–4) is built as part of phase 4.
- **Delivery**: on branch `playbooks`, one phase at a time, each tried by the user before the next.

## Later

- Branching steps, and creating branches or worktrees from a step (git writes are out of scope for now).

## Out of scope

Writing to git (branches, worktrees, fetch, push); forge APIs; Jira's own workflow configuration (Relay walks moves Jira offers, never changes the workflow); sharing playbooks other than as files.
