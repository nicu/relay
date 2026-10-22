# Activity

A page that shows what the user did, from Jira and from their linked repositories, as heatmaps (visual spec `reference/heatmap/`). The same signals later fill timesheets, so they are kept by time, issue and source, not only drawn.

## Decisions

- **Its own page for now**: Activity in the sidebar, under Timesheet (⌘7, `nav.activity`). Later the two may sit together under one Activity heading.
- **One signal shape for every source** (`ActivitySignal`, `shared/activity.ts`): when, which source and lane (Jira, or one repository), the issue key when known, what kind (commit, comment, status, created, field, worklog), a one-line label, and seconds for a worklog. Timesheet generation reads the same list.
- **Jira events are never deleted by retention.** What Inbox's _Keep history for_ lets go moves to `activity_events`, a table Activity reads, cleared only by Settings › Data › Clear data › Kept activity. The user's own activity is also read for Activity directly (topic `activity`: `issue in updatedBy("<account id>")` and watched issues; the function refuses `currentUser()`): at least the last 62 days on first sync, then incrementally, stored in the same table. Its rows never reach the rules or Inbox.
- **Git is cached in SQLite** (`git_commits`). The repositories are the Assistant's linked ones. A scan runs in the background only while the Activity page is shown (each visit runs `activity.refresh`, which scans when the last scan is older than two minutes, on its own clock, not the Jira read's) or on ⌘R / ⌘K; the page shows what is stored, the title bar's sync status meanwhile. A scan rereads the last 92 days of every local branch.
- **Whose commits**: an exact match of the author email against the repository's `user.email` (as git resolves it there, local or global). No name or substring matching.
- **Which issue a commit is for**: keys in its message first; else the key in the name of a local branch the commit is only on (not reachable from main, master or develop). A key of a project the user can browse wins; failing that, one whose project names a branch or several issues in the repository's commits (so `UTF-8` is no issue). Commits without a key still count for their repository's lane. Each commit keeps the branch it was found on (`git log --source`).
- **The page** has no range switch of its own:
  - _Weeks_: per source (Jira, then each repository, empty ones too), a calendar of the 13 weeks up to today's: a row per week, Mon→Sun across, 16px squares; weekends dim unless something happened. Clicking a day selects it and the grid stays put; stepping before its first week moves it.
  - _Day_: the selected day as lanes (Jira, Git summing its repositories, each repository), a dot per half hour from 08:00 to 21:00, wider for activity outside.
  - ‹ Today › and ⌥← ⌥→ T step the selected day; the side panel lists its signals by issue (a picked half hour narrows it).

## Timesheet generation (next)

- **Drafts, never straight to Jira**: `timesheet.generate` (⇧⌘G for this month; ⌘K: This Month, Last Month; Generate Drafts on the Timesheet, for the day, week or month it shows) runs `worklogDraftsGenerate { from, to }`, which makes draft worklogs kept locally (`worklog_drafts`, replacing the range's; undoable), shown on the Timesheet as dashed blocks beside the worklogs; the day's total counts only logged time. Accepting one is a `worklogAdd` through the outbox, so undo and offline work as for any worklog.
- **Each working day filled to its hours** (working hours less the break), less what is already logged; days off and non-working days skipped.
- **Shares by signal weight**: commit 1, comment 1, status move 1, created 1, assigned to you 0.5, other field change 0.5; a hand-off (assigning it to someone else) 0.5 but only alongside other work on the issue that day, never on its own; time fields that logging changes aren't signals; existing worklogs are subtracted, not weighed. _Revisit once tried on real months._
- **15-minute steps, at least 30 minutes per issue a day**: the smallest issues fold into the larger ones.
- **Stacked from the start of the work day**, issues in the order of their first signal that day.
- **Only issues make time**: a signal naming no issue (a commit without a key) counts toward no draft; it still shows on the Activity page. One-click timesheets over asking where each commit belongs.
- **Review on the Timesheet**: drafts are selected and walked like worklogs. ↵ or double-click opens one in the Log time dialog with an Issue field (`timesheet.editDraft`; Accept logs it as changed, Discard drops it); A accepts the selected (`timesheet.acceptDrafts`), ⌫ discards them, ⇧A and ⇧⌫ accept or discard every draft in view (a day in the Day range). Accepting is `worklogDraftsAccept`: each draft's `worklogAdd` plan, undone together.
- **Drafts on the Timesheet, everywhere**: the header's Drafts menu (`timesheet.draftsMenu`: Generate Drafts for what it shows, Accept All, Discard All in view); the summary panel's line (`12 drafts · 46h → 128h 30m of 176h if accepted`, Accept All, Discard All); a draft's own menu (right-click, the Menu key, ⇧F10: Accept, Edit…, Discard, then the day's); View › Timesheet's Accept / Discard All Drafts in View; Settings › Data › Clear data › Timesheet drafts; MCP `get_timesheet_drafts`, `generate_timesheet_drafts`, `discard_timesheet_drafts` (local, at once) and `accept_timesheet_drafts` (approval when on).
- **Drafts say when they're out of date**: each generation records the signals it weighed and the time logged per day (`draft_runs`; accepting a draft adds its time); `worklogDraftsStatus` compares that with now, and the summary panel says why they no longer hold (`2 new signals and logged time changed on 1 day since these drafts were made. Regenerate`).
- **Working days without signals carry over** the latest earlier day (within 14 days) that has issues still assigned to the user and not Done: its weighed issues and those time was logged on (weighed by the hours), marked as carried.
- **Why a draft is there**: selecting one shows, over its issue in the side panel, `Here because: Draft · 4h on Fri, Oct 9 · <reason>` with Accept, Edit… and Discard, then the signals it was made from with their weights (a carried one's from the day it was carried from), a commit's with its branch, repository and short sha under it (the branch gives way first), kept with the draft (`worklog_drafts.evidence`).

## Later

- Local timers that sync, as in the Raycast `jira-worklogs-2` extension.
- The mockup's floating tooltip, the inline strip on an issue, other sources (calendar).
