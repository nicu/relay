# Playbooks, timers and status routes

Status: Building. Phases 1–4 are built and being tried; recording playbooks is next.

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
- **Accepting a timer's entry** (its menu, A, Accept All, the summary panel) logs it as it is, no draft in between: its time rounded up to the worklog step (15 minutes by default). Accepting runs in two steps (`timesheet.acceptDrafts`, `daysOverWorkday`): everything accepted is rounded and each day checked against its working hours, logged time included; when a day would go past them, nothing is logged: the Timesheet shows (its range kept, on that day) and a dialog (a sticky notice) says by how much, offering **Log overtime**; else the user resizes and accepts again. Within the hours, it logs and nothing else happens. A running entry waits until it stops. Accepted, the entry leaves the timers; undo puts it back.
- **Create Drafts** (the Drafts menu, ⇧⌘G) fills the working days' gaps from activity, as Generate Drafts did, around the drafts the user set and the timers' entries (at their rounded length): never on top of them, never turning them into drafts.
- **Accept and Discard say what they apply to** (`acceptScope`): with something selected, the selection (`Accept 3 Selected`, `Discard 2 Selected Drafts`; ⇧A and ⇧⌫ too); else everything in view (`Accept All 12 in Week of Nov 9`). Accept takes drafts and stopped timers' entries, Discard only drafts.
- **Show in Timesheet** (`timer.show`, a timer row's menu, ⌘K): the Timesheet on the timer's day, its range kept, the entry selected. **Stop Other Timers** (`timer.switch`) only while another timer runs. A running timer's clock in the sidebar is the accent's.
- **Every saved worklog** is a whole number of steps: durations round up, never past the working day (`roundToStep`).
- **No silent edits.** Relay never ends or shortens a timer by itself. While one runs, the screen locking, the computer sleeping and 15 minutes without input are marked on it (`timer_events`: `lock`, `sleep`, `idle`, and `unlock`, `wake`), so a crash keeps them. `suggestTimerEnd` (pure) proposes an end from the earliest of: such a mark; its issue quiet for two hours (no commit or Jira change of the user's since the last one, Activity's signals); the working day's end. Offered, never applied: the sidebar's row turns to a warning (`End at 16:40`, why in its tooltip and menu; one click stops it there, `timer.stop { at }`), and a notification says it once per timer and end (`Still working on PAY-123?`, opening Show in Timesheet). The app menu's **Timers** lists the running ones to stop, Stop All and Show in Timesheet.

## Status routes

Jira lists only the moves from the current status. Reaching Construction from Backlog can take several moves.

- **Learned, not configured.** Which moves exist comes from what Relay has seen, per project (`status-graph.ts`): the moves Jira listed for each issue it read (`issue_transitions`) and every status change in the history (`inbox_events`, `activity_events`). No workflow admin rights needed; it grows as Relay reads more.
- **A route** is the shortest walk through those moves (`statusRoutes`, pure): the issue type's own moves first, the project's others only where they lead further; at most 8 moves.
- **`issue.routes { key }`** (main) lists the statuses a route reaches beyond the direct moves, each with what it passes through. **`issue.moveTo { key, statusId }`** (main): a direct move runs `issue.move`; a routed one queues one change (`issueTransition` with `via`), which the outbox walks in Jira when pushed (`walkTo`): from wherever the issue is then, move by move, what the move asks for going with the last. Jira refusing a move stops the walk there, and the change says where it got to (`PAY-1 stopped at Ready, on its way to Construction: …`). No route seen: as `issue.move`.
- **Where it shows:** the Status menu lists, after Jira's moves, **Further, along its route** (each status with `2 moves · via …`, fewest first); a board drop into a column no move reaches offers the route's statuses in that column (**No direct move to In progress · pick a route**), the column's namesake first, then the fewest moves, and the drag highlights those columns. A route's row keeps the status whole; beside it `3 moves · via Approved`, the whole walk in its tooltip.
- **Later:** remembering fields an intermediate move asked for, to ask them before the first move; recording a route by hand; Settings › Routes.

## Playbooks

A playbook is a named list of steps run on an issue. Each step is one of the app's own commands.

- **Model** (`src/shared/playbooks.ts`): `Playbook { id, name, description?, steps }`; a step's action is one of: **move** to a status by name (along its route when several moves away; `byProject` keeps the status picked for a project that names it otherwise), **assign to me**, **start** or **stop the timer**, **comment** (`{key}`, `{summary}` filled in), **ask the Assistant** a skill (it drafts, the user posts), **open in** an outside AI app, or **another playbook** (its steps run as part of this one; one that would run itself is refused). A step may have a condition (unassigned, assigned to me, timer running, timer stopped) and be **optional** (a tick in the run dialog, on or off to start with).
- **Plan, then run** (`features/playbooks.ts`): `planPlaybook` (pure) says what a run would do on an issue: each step to run or skipped with why (its condition, or nothing to do: already there, already running). `playbook.plan { id, key }` adds each move's status, found by name among the issue's moves and routes, else the statuses to pick from. `playbook.run { id, keys, skip?, statuses?, remember? }` runs each step as its command (`issue.moveTo`, `issue.assignToMe`, `timer.start`, `timer.stop`, `issueCommentAdd`, `assistant.runSkill`, `agents.open`), in order, and says how each went; a step that fails says why and the rest go on. From a window each step is an undo step of its own.
- **Run dialog** (`playbook.open`): the steps as ticks (optional ones toggle; skipped ones say why), a picker for each move whose status the project names otherwise, with **Remember for PROJECT**; then Run. With nothing to choose it runs at once. How it went is a toast.
- **Where it runs from:** every issue menu's **Run Playbook ▸**, ⌘K (**Run a playbook on KEY…**, and a row per playbook), and `playbook.pick` (a menu of them).
- **Kept** per account (setting `playbooks`, store `playbooks`); the starters until changed: **Start work** (move to In Progress, optional; assign to me when unassigned; start timer), **Ready for review** (stop timer; move to In Review, optional), **Done** (stop timer; move to Done, optional). `playbooks.save` replaces them, checked.
- **MCP:** `playbooks_list` and `playbook_plan` (read). Running one from MCP waits for its approval flow (3b).
- **The Playbooks page** (`playbooks`, ⌘K _Playbooks_, Go menu, _Edit Playbooks…_ in every Run Playbook menu): works as the Skills page. The list (drag to reorder, a row's menu Duplicate, Export… and Delete; the header's **Playbooks** menu New, Import…, Export ▸ All playbooks… / This playbook…), the editor in the right panel: name, _What it's for_, and **Steps**, each a rule-action row (`[icon] Move to ⌄ | Construction · when unassigned · optional ×`): its kind from the first part's menu, its value (a status, a skill, an app, another playbook), _When it runs_ and _In the run dialog_ (always runs, optional ticked or unticked) from the rest's, a comment's text under its row, dragged to reorder. Edits stay a draft until Save (⌘S); ⌘N, ⌘D, ⌘⌫ as on Rules and Skills; Save, Delete and reorder are undo steps (`playbookSave`, `playbookDelete`, `playbookReorder`); deleting a playbook takes it out of those that ran it, undo puts both back.
- **Import and export** (`src/shared/playbooks-file.ts`, `features/playbook-files.ts`), as skills' (docs/skills.md › Export and import): `playbooks.export { ids? }` (main) writes a `PlaybooksFile` (`{ app: 'relay', kind: 'playbooks', version: 1, exportedAt, playbooks }`) to a file the user picks, through `outbound.writeFiles` (demo mode records it); without `ids`, every playbook. `playbooks.readImport` (main) reads one (at most 200 playbooks of 50 steps; steps the app can't run, bad ids and repeats dropped, `normalizePlaybook`) and marks each **new**, **replaces** (same id) or **unchanged** (the same content under any id, `playbookContent`). The page's `playbooks.import` (⌘K, the ⋯ menu) shows the checklist (`ImportChecklistPresenter`), and `playbooksImport { playbooks, ids }` adds the ticked ones at the end or replaces by id, checked as a save is (none may run itself), one undo step. `playbooks.exportSelected` (⌘K on the open playbook, its row menu) runs `playbooks.export` with its id.
- **Later:** recording a playbook from what the user runs, `playbook_run` over MCP with approval, a run kept as a row so a crash resumes it, one undo step for a whole run.

## Triggers: git offers a playbook

- **The git watcher** (`features/git-watch.ts`): each linked repository's local branches, read again when git changes them (its refs and HEAD, in the shared git folder, so worktrees count; a fetch) and every two minutes besides, through the read-only `git` runner. `readBranches` reads them in a few calls: name, tip, upstream gone, and merged (its upstream deleted, or its tip, a commit naming its issue, on the default branch with a commit there naming it too; a branch just cut from main holds no work and never counts). Each read is kept (setting `git.branches`); `diffBranches` (pure) says what changed. The first read of a repository is a baseline: nothing is offered for branches already there.
- **What it offers** (on each playbook, the Playbooks page): **On a new branch** a branch naming an issue of this site offers its playbook (default Start work); **On a merge** (seen after a pull or fetch) its own (default Ready for review); or nothing. One playbook per trigger (preferences `branchPlaybook`, `mergePlaybook`; '' none), one may have both. The playbook's editor ticks them under _Offered when_, its row menu and ⌘K (on the open playbook) have Offer on a New Branch / Offer on a Merge, ticked while on (`playbooks.toggleBranchTrigger`, `playbooks.toggleMergeTrigger`, window); each runs `playbooks.setTrigger { trigger: 'branch' | 'merge', id | null }` (main), which any caller can run: ticking another playbook moves the trigger to it. Pure: `triggersOf`, `toggledTrigger` (shared/playbooks.ts). Asking first, in its own prompt, not Inbox: its dialog (`Start work on INS-7?`, `INS-7 has a new branch, ins-7-refunds.`) in front, a notification and the dialog waiting while away, through `notify.post` (sticky); a click opens the run dialog, Run runs it as it stands when there's no status to pick (`playbooks.runOffered`, docs/plans/notifications.md › Start work from the notification). Each change is offered once.
- **Copy Branch Name** (`issue.copyBranchName`, every issue menu, ⌘K): `PAY-123-fix-refund-rounding` by Settings › Repositories › Branch name (`{key}-{title}`, `{type}/{key}-{title}`, `{key}`). Relay never creates branches: the branch does the rest once it exists.
- **Check Repositories Now** (`git.rescan`, ⌘K): every repository read at once.
- **Later:** git events in Inbox's and the rules' history (a rule's _Run playbook_ action), and an issue's branches on the issue (docs/plans/git-status.md; the rail's Code section, where they were to go, was removed with product knowledge on 19 Nov 2026).

## Phases

1. **Timers**, in two steps:
   - **1a** (done): timers, commands, store, the sidebar's Timers section, Start / Stop timer in every issue toolbar and menu, ⌘K, MCP.
   - **1b** (built, being tried): one entry per issue per day with resume, its start log and where each start came from; stopped rows and ×; entries on the Timesheet (real time, edited there, ⌥/⇧ snaps to the step); accepting them rounded and checked against the working day; Create Drafts around them; selection-aware Accept and Discard; Show in Timesheet; worklogs in whole steps.
   - **1c** (built, being tried): marks (lock, sleep, idle), `suggestTimerEnd`, the sidebar's warning with End at…, its one notification; the app menu's Timers menu.
2. **Status routes** (built, being tried): learned from seen moves, `issue.routes`, `issue.moveTo` walking in Jira, the Status menu and board drops. Later: fields first, recording, Settings › Routes.
3. **Playbooks**: 3a (built, being tried): model, `planPlaybook`, `playbook.plan` / `playbook.run`, run dialog with picks remembered per project, issue menus and ⌘K, starters, MCP reading. 3b (built, being tried): the Playbooks page and editor. Later: recording, import and export, MCP running, resumable runs.
4. **Triggers** (built, being tried): the git watcher, offering a playbook on a new or merged branch, Copy Branch Name, Check Repositories Now. Later: git events as rule events, an issue's branches on the issue (the Code section was removed on 19 Nov 2026).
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
