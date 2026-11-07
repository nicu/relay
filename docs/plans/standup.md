# Standup

Standup notes made from the user's activity, the same way every time: no model, no skill. They replace the shipped **Standup notes** skill. The signals, weights, exclusions, working days and carry-over are the timesheet drafts' (docs/plans/activity.md › Timesheet generation), so a standup and the day's drafts never disagree.

## Decisions

- **Built in, not a plugin.** It needs `timesheet.ts`'s carry-over and weighing (a plugin may import only `shared/plugins/api`, so it would copy them) and a view to read it in (a plugin draws none). It's a query of stored data, so the UI, ⌘K, MCP and plugins all call it the same way. Plugins come after, as destinations: _Post standup to Slack_, _Export as Markdown_, calling `relay.query('standup', …)`.
- **A pure function of stored data and a date.** `planStandup(input)` in `src/shared/standup.ts` never reads the clock: the query passes `date` (default today in the window). Same data, same date, same notes.
- **Computed on read, never stored.** No table, no undo: nothing changes. It stays current through the topics the Activity page and drafts already listen to.
- **Says outcomes, keeps the signals.** A line reads as a standup does: where the issue moved (`Moved to In Review`, or Done), then commits, comments, Created, and the time logged; hand-offs, assignments and field changes stay in its signals unless they're all there is. Every line keeps its signals (`DraftEvidence`, with ids), which the pane lists under the issue.

## What it says

For `date` (YYYY-MM-DD), with `previous` the latest working day before it (`isWorkingDay`: Settings › Region's working days and the calendar feed's days off; Monday's is Friday):

- **Yesterday** (titled with the day when it isn't the day before: `Friday`): the issues weighed on `previous` (`issuesOn`, the drafts' weights, repeats fading, Never draft time for and Ignore changes to applied), heaviest first. Each: key, summary, what was done (`draftKindLabel`s joined), time logged that day. Issues that moved to a Done status that day first, marked Done.
- **Carried**: when `previous` has no signals, the drafts' carry-over (`carryTo`, 14 days, only issues still the user's and not Done), with `Carried from <day>`. Nothing else stands in Yesterday then.
- **Today**: the user's issues not Done that are in progress (status category `indeterminate`), Yesterday's (and Carried) not Done first in their order, then the rest by last update. When `date` is today, today's own signals so far add their lines (`2 comments`). All of them, never cut.
- **Where each issue shows** when drawn once (the views): Blockers, else Yesterday, else Today (`standupPlaces`); the Copy text keeps every section's lines.
- **Blockers**: the user's open issues blocked by an open issue (`issue.blockedBy`, as the filter's _Blocked by an open issue_), naming the blocker (`PAY-12 is blocked by PAY-40 (Anna)`), then those in a status of the workflow's Blocked column (`workflowColumns`, as the epic progress bar). Oldest first. None: `None`.
- **Empty**: no signals in 14 days and nothing in progress → `Nothing to report` and the reason (`No activity since Thu 25 Jun`).

Only this site's issues count (`siteIssue`), as for drafts. A commit with no key shows nowhere (it makes no line).

## One activity

However many signals a day put on an issue, they mean one thing, and a standup says that one thing (`activityOf`, the first that fits):

| Activity    | When                                                                                |
| ----------- | ----------------------------------------------------------------------------------- |
| Finished    | moved to Done, with commits or time logged                                          |
| Closed      | moved to Done without work: won't do, no longer valid, done elsewhere               |
| Worked on   | commits or time logged; or status moves that leave it past plain In progress        |
| Raised      | created it (edits and a hand-off with it: a ticket for someone else to unblock you) |
| Handed off  | assigned it to someone else                                                         |
| Started     | moved into plain In progress, or assigned to you                                    |
| Discussed   | comments                                                                            |
| Updated     | field changes alone                                                                 |
| In progress | Today's issue with nothing done on it yet                                           |
| Blocked     | a Blocker                                                                           |

Each row in the list wears it as a pill (`IssueRowPresenter` `tag`, its tone: Finished green, work the accent, Raised and Handed off the review hue, Blocked red, the rest quiet); the reason bar leads with it (`Worked on: 2 commits, 7 status moves · 4h 30m`); the Copy text leads each line with it (`- Worked on: PAY-12 Fix login · 2h`); `get_standup` gives it per line. Whether a pull request is open isn't known from these signals; Jira's development info could say so later.

## Pieces

| piece                   | where                                                                                                                     | what                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared pieces of drafts | `src/shared/timesheet.ts`                                                                                                 | export `issuesOn`, `carriableOn`, `carryTo` (and `IssueDay`) as they are, so drafts and standup weigh and carry the same. `generateDrafts` unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The decision            | `src/shared/standup.ts`                                                                                                   | Done. `previousWorkingDay(date, isWorkingDay)`; `planStandup({ date, isWorkingDay, signals, issues, me, rules? }) → Standup` (`{ date, previous, yesterday, carriedFrom?, today, more, blockers, empty? }`, each line `{ issueKey, summary, said, done?, seconds?, evidence }`); `yesterdayTitle`, `standupLineText`, `standupMarkdown(standup)`: the text copied, posted by MCP and plugins (`**Friday**` / `- PAY-12 Summary: 2 commits on feature/PAY-12, 1 status move → In Review · 2h`). `timesheet.ts` exports `carriableOn`, `carryTo`, `IssueDay`, `CARRY_DAYS` and `evidenceKinds`; a kind's label reads one signal in the singular (`1 commit`). |
| The query               | `src/main/data/activity-queries.ts`, `src/shared/data/queries.ts`                                                         | Done. `standup { date }`: reads `activity` from `date − 2 × CARRY_DAYS` to `date + 1`, keeps this site's issues (`siteIssue`), reads the issues the signals name and the `assigned` list, then `planStandup` with the working days (the calendar feed's days off too) and Settings › Timesheet's rules. Answered by main, not the read worker: like `activity` and drafts it needs preferences, the account and the linked repositories. Topic `standup`, related to `activity`, `inbox`, `worklogs:*`, `list:*` and `issue:*` (`features/activity.ts`), and announced when `app.preferences` or `calendar.feed` change.                                    |
| Commands                | `src/shared/commands.ts`, `src/main/features/standup.ts`, `hooks/useWindowPage.ts`                                        | Done. `standup.show { date? }` (window, window-wide: the Activity page at the day, its panel on Standup; `showStandup` in `useActivityCursor.ts`) and `standup.copy { date? }` (main, `features/standup.ts`, which reads the query registry like `agents.ts`: `standupMarkdown`, `app.copyText`, toast `Copied standup for Mon 9 Nov`; returns `{ text }`). ⌘K › Calendar: _Show Standup_, _Copy Standup Notes_; ⇧⌘S copies (`Mod+Shift+S`: a ⌥ key without ⌘ would be a view key, not window-wide).                                                                                                                                                        |
| Data hook               | `src/renderer/data/useStandup.ts`                                                                                         | Done. `useStandup(date)`, like `useActivity`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| UI                      | `ActivityPageContainer`, `StandupViewContainer`, `IssuesViewContainer`, `StandupPanelContainer`, `view-models/standup.ts` | Done. The Activity page's header has `Activity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Standup` (`WeekHeaderPresenter` `views`, `activity.setView`, ⌘K › View; kept while the window lives, `useActivityView`). Standup is the day's issues drawn as My work draws them: `IssuesPageContainer`is now a thin wrapper over`IssuesViewContainer`, which takes any read (query `standupIssues`, each issue once, `standupPlaces`: Blockers, else Yesterday, else Today), the page's own header (the view controls then go in the filter bar), a grouping only it offers (View › Grouping › Standup: Yesterday, Today, Blockers, first and default; `OWN_GROUPINGS`, never offered elsewhere), and a pill per row and card (`tag`: the activity). So List, Board and Calendar, the filter bar (no Assignee, as My work; Epic, a field every issue view now has but an epic's own page) and View's groupings (Epic, Status, …) all work. Picking an issue shows it in the side panel as on My work (issue cursor view `activity`, `StandupPanelContainer`), nothing before; over it the reason bar a timesheet draft has: `Worked on: 2 commits, 7 status moves · 4h 30m` (`standupReason`), and Signals (`standup.signals`, the drafts' menu, `useSignalEntries`). Copy is `standup.copy`(⇧⌘S, ⌘K). Inbox's standup item draws the same groups with`IssueListContainer`. |
| MCP                     | `src/main/mcp/tools/drafts.ts`                                                                                            | Done. `get_standup { date? }` (read, Timesheet group): refreshes activity, then the lines (`key`, `summary`, `said`, `done?`, `seconds?`), `carriedFrom?`, `moreToday?`, `empty?` and `markdown`.                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Plugin API              | `shared/plugins/api.ts`                                                                                                   | nothing new: `standup` is a query, so `relay.query` reaches it at `read`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## In Inbox each morning: a rule action

Done; docs/rules.md › Standup in Inbox is the reference.

- **`{ do: 'standup' }`** (_Standup in Inbox_), summary rules only (`KIND_ACTIONS`); `normalizeRule` drops it from other kinds. Its row in the editor is a note; the sentence says _Standup in Inbox_.
- **The engine** reads the slot day's standup through the work context (`WorkContext.standup`, which `inbox-data.ts` gives from the one `createActivityQueries` it shares with drafts), skips a day not worked and one with nothing to report, and emits `{ kind: 'standup', ruleId, date }`. `apply.ts` holds it as a match `standup:<date>` (`holdStandup`); the slot's summary effect already ended the day before's.
- **The item**: `rule:<ruleId>:standup:<date>`, Checks, `check: { rule: 'standup', day }`, titled `Standup for Mon 9 Nov`, labelled _Standup_. Its panel draws `StandupContainer` for that day (live, scrolling with the panel; a line peeks its issue), Copy, Open in Activity and Done as its actions.
- **Built-in `standup`**: _Standup in Inbox_, weekdays at 09:00 (`DEFAULT_SUMMARY`), no If rows, on. Days off are the action's to skip, so the slot needs no per-user time. A rule seen for the first time waits for its next slot, so installing it puts nothing in Inbox at once.
- **Rules that asked for the skill**: a summary rule's becomes the action (once); a day rule's keeps the skill's name, as for any skill that's gone, rather than being turned off.

## Retiring the skill

Done.

- `src/shared/skills.ts`: Standup notes left `DEFAULT_SKILLS`, the general starters and `STARTER_DETAILS`; `RETIRED_SKILLS` keeps it as last shipped, and `withoutRetired` says what a stored copy becomes.
- `src/main/db/skills.ts`: seeding first drops a stored copy still as shipped (`skillContent`); one the user changed stays as their own skill, its `builtIn` cleared, so nobody loses their words. It's never seeded again.
- Rules that asked for it: see above (`STANDUP_SKILL` in `normalize.ts`).
- `builtinPrefetch` was already generic over general skills; only its words named Standup notes.
- Docs and the Guide: `docs/skills.md`, `docs/rules.md`, the Guide's Skills and Assistant pages (Weekly summary and What's blocked? in its place), and a Standup notes section in Time tracking › Signals. The guide scripts take `skills/weekly-summary` in place of `skills/standup-notes`, and the rule shot asks for What's blocked?: `npm run docs:refresh` makes the new images and drops the old.

## Standup's Timeline

Standup's layout switch offers Timeline as My work's does (docs/epic-page.md › My work's Timeline): `StandupViewContainer` gives `IssuesViewContainer` the same `timeline` (`IssueTimesTimelineContainer`), so each standup issue is a row in its section (Yesterday, Today, Blockers, or View's grouping), with a bar from when it became the user's to now (or done, or handed off), a tick where it went into progress, and `Assigned 12 days ago · in progress for 5 days` on hover. One handed to someone else ends its bar there; one never the user's (Raised for someone else) has no bar, only its start, and reads `Not assigned to you`. The choice is kept in `relay.standup.mode`. e2e: `e2e/flows/issue-times.spec.ts`.

## Tests

- Unit, `src/shared/__tests__/standup.test.ts` with `MockIssue` and signal builders: Monday reads Friday; a day off is skipped; a day without signals carries; Never draft time for drops an issue; repeats fade in the order; Done first; blockers by link and by column; the same input twice gives the same output; `standupMarkdown`'s text.
- `timesheet.test.ts` keeps passing unchanged (the export is all that moves).
- Rules, `src/main/rules/__tests__/service.test.ts` and `shared/rules/__tests__/`: a timer with the action on a working day makes `standup:<ruleId>` for that date; a weekend or day off skips (`Not a working day`); nothing to report skips; the next slot replaces the item; a dry run says `would_run` and makes nothing; `normalizeRule` turns the old skill action into `standup` on a summary rule and drops it with the problem on a day rule; the action is dropped from change, state and day rules; `ensureBuiltIns` adds the built-in after _Workday under its hours_.
- e2e `e2e/flows/rules.spec.ts`: the built-in is listed and on; its slot run (as the summary rules' flow runs one) puts _Standup for …_ in Inbox; opening it shows the same rows as the Activity panel (`e2e/reuse.spec.ts`); Copy; Done clears it; turned off, the next slot adds nothing.
- e2e `e2e/flows/standup.spec.ts` on `RELAY_DEMO`: ⌘K _Show Standup_ opens the Activity panel on Standup with its three sections; a line opens its issue, the switch brings Standup back; ⇧⌘S from My work toasts the copy (the clipboard is the system's, shared by parallel runs: `standup.copy`'s text is unit-tested); the panel keeps the pane last chosen. Its rows join `e2e/reuse.spec.ts`'s issue row.
- Demo data (`RELAY_DEMO`): check it has signals on the previous working day, an in-progress issue and a blocked one; add them to the seed if not.

## Order

1. Export the drafts' helpers; `standup.ts` and its tests. Done.
2. The `standup` query, its topic; `get_standup`. Done.
3. Commands, palette, shortcut, `useStandup`, the panel; e2e. Done.
4. The `standup` rule action, its Inbox item and the built-in rule; docs/rules.md. Done.
5. Retire the skill (skills, seeding, the rules' conversion, prefetch, docs, guides). Done.

## Open

- **Waiting on a reply** (a question to someone, unanswered) as a blocker: needs a reading of comments Relay doesn't make yet. Later.
- **Where else it shows**: a Standup button on My work's header, or the menu bar. Later; `standup.show` is the one way in.
