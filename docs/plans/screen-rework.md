# Screen rework

Status: Building. Phases 1 to 4 built (Dec 1) on branch `screen-rework`, to be tried and kept or dropped.

Make the screens Relay has more useful, without adding pages. Each screen keeps its job; what changes is where facts Relay already works out are shown, and how lists are grouped. The mocks are in the "Relay Screens, Reworked" artifact (Nov 30, 2026). The Timesheet's own changes are [timesheet-steps.md](timesheet-steps.md).

Out on purpose: a home screen that changes through the day, drafts that make themselves, gaps drawn on the Timesheet, Activity's signals on the Timesheet (Activity is a bird's-eye, debug view; the Timesheet stays light), meetings from the calendar feed, a weekly report.

## How it runs

- On a branch, one phase at a time: build, typecheck, lint, hand over; you use it for a few days on your own Jira; **keep or drop**, then the next. Each phase says what decides it.
- Each change starts as the cheapest form that can be tried: a View option, a grouping, a rail, a tool. New groupings and views are added beside the existing ones; none is removed and no default changes.
- Every list stays the shared issue list (or Inbox's), every action a command with a palette entry and a tool, every reason the same banner or pill it is elsewhere (docs/ui-structure.md).

## Phase 1: Standup's rail, and one issue view everywhere

### Standup gets Activity's rail

Standup (Activity's Standup view) has no rail today (`railKind` returns null for `standup`, `shared/pages.ts`); only a peek opens its right side, and a line's evidence is behind the reason bar's Signals menu.

- `railKind` gives Standup the `activity` rail: `ActivityBucketContainer`, the tree of signals by issue (`N Jira events · M commits`).
- With a row selected, the rail shows that issue's signals on its line's day: the previous working day for a Yesterday or Carried line, today for a Today line (`standupPlaces` says which). A Blockers row shows the issue's signals on the latest day it has any, headed with that day.
- With nothing selected, the rail shows the standup's previous working day, as Activity shows a picked day.
- **The peek stays.** Selecting a row moves the rail to it; Space peeks at it over the rail, with everything an issue panel has (description, comments, attachments, the reason bar), and follows the cursor until Space or Esc closes it, as on a release's page. The header's toggle becomes the rail's (⌘I), as every page with a rail has; Space keeps the peek.
- docs/ui-structure.md › Page layouts: Standup leaves "has none".

**Keep if** you stop opening Signals or Activity while writing a standup.

### The same issue facts at both sizes

- **Development and Connections in the peek and the split panel**: the rail's sections themselves (`IssueRailSectionsContainer`, without Details, which are the chips there) under the files, edge to edge (`IssuePanelSectionsLayout`), folded as the rail's are (`useRailFolds`). Linked work's panel-only look goes: it's the rail's section everywhere.
- **The who-waits banner wherever the issue is shown**: `HandoverReasonContainer` was My work's peek reason only (`PEEK_REASONS`, `IssuePeekContainer`). It is the issue panel's own, after the place's reason, in every peek, Inbox's and Triage's panels and the issue page: whom the issue blocks (`Blocks PAY-991 (Daniel Sabau)`). The other reasons someone waits (a review, a mention, a release) stay the row's pill, as before.
- `e2e/reuse.spec.ts` asserts the banner and sections are the same in a peek, a split panel and a page.

**Keep if** you stop opening an issue's page just to see its PR or who waits.

### Tests

`e2e/flows/standup.spec.ts`: the rail follows the selected row's day, a Blockers row's latest day, nothing selected; Space covers it. `e2e/reuse.spec.ts`: the banner and sections in each place. `src/shared/__tests__/pages.test.ts` for `railKind`.

## Phase 2: two groupings

Both are added to View's groupings: nothing is removed or replaced, and each page's default grouping stays as it is.

### My work: Next

A grouping My work alone offers (`OWN_GROUPINGS`, as `standup` is), from facts it already has:

1. **Others wait on you**: issues with a handover reason (`planHandover`: blocks someone's open issue, a review, a mention, a release), strongest first; the row's who-waits pill as today.
2. **In progress**: status category `indeterminate`.
3. **Up next**: To Do issues whose release is due within 14 days (`UP_NEXT_DAYS`), or whose release's day went by unreleased. Sprints aren't stored, so they don't count: reading them would be another Jira request.
4. **Later**: the rest, done ones too.

An issue is in the first group it fits (`nextSections`, `shared/next-up.ts`, from the handover, statuses and releases My work already reads); the groups are `nextGroups` (`view-models/handover.ts`), offered through My work's `ownGrouping` with `preferred: false`, so Status stays the default. Set like any grouping: View › Grouping › Next, or `issues.setDisplay { view: 'my-work', change: { grouping: 'next' } }` from ⌘K's commands, MCP or a plugin.

**Keep if** you don't switch back to grouping by status.

### Inbox: by issue

A View grouping, **Issue**, beside Type, Epic and None (`InboxGrouping`, `groupInboxItems`):

- One group per issue, headed by its key (`IssueKeyPresenter`, as Activity's groups are) and title, with its count; its items under it as Inbox's rows, unchanged. Issues holding an ask first, then by their newest item; items about no issue (the Assistant's, a summary's) last, under **Not about an issue**.
- Every row keeps its own actions (E, H, U, Not mine, ticking), so nothing about triage, rules, notifications or counts changes. Ticking a group's rows (X, ⇧-click) acts on all of them in one undo step, as any selection does.
- Set from View › Grouping › Issue, or `inbox.setDisplay { change: { grouping: 'issue' } }`.

Chosen over one merged row per issue: the same rows and group header as every other grouping, no new row to draw or keep in step with Inbox's actions.

**Keep if** a morning Inbox takes fewer keys and you don't miss seeing events apart.

### Tests

Unit: the Next grouping's order and edge cases; Inbox's grouping by issue (`shared/inbox-items.ts`). `e2e/flows/`: My work grouped by Next on demo data; `e2e/flows/inbox.spec.ts`: Inbox by issue, Done on a row clears its items, undo brings them back.

## Phase 3: the release page by why

The release page pins one "Still open" group above the projects' groups. A new grouping in its View, **Readiness**, is added beside it (the default and the pinned group stay as they are); grouped by Readiness, the release's issues are:

- **Blocked**: blocked by an open issue (`issue.blockedBy`) or in the workflow's Blocked column (`workflowColumns`), each naming its blocker.
- **Not started**: status category `new`.
- **In review or QA**: the workflow's review and QA columns.
- **In progress**: the rest not done.
- **Done**, folded.

As built: `readinessSection` (`shared/release-readiness.ts`, from stored statuses and links: no Jira request) and `readinessSectionGroups`, offered through the page's `ownGrouping` with `preferred: false` and `unpins` (while it's shown, Still open isn't pinned: its groups say the same). `issues.setDisplay { view: 'release:#4.2', change: { grouping: 'readiness' } }` sets it from anywhere.

**Move to next release** (⌥⌘V) is a button in the list's bar (`IssuesViewProps.tools`, a list's page tools, drawn before View), on the page's selection, undoable as the key is. Add to this release and Reopen stay keys, ⌘K and the row's menu: adding acts on issues the release's page doesn't list, and Reopen on one done issue, so neither is a list-wide action.

**Keep if** a release check runs top to bottom without filtering.

**Tests:** unit for the split (`shared/`, beside readiness); `e2e/flows/release-page.spec.ts`: a demo release's groups, Move to next from the header.

## Phase 4: sidebar counts

Only Inbox has a badge; My work shows its open count (`view-models/windowPage.ts`). Each work page shows the one count that asks for something, and nothing when it doesn't:

- **My work**: its open count as before, and as its badge the open issues that block someone's open issue (`issue.blocks`, from the list the sidebar already reads). Not the handover's every reason: that query reads each open issue's comments on main's thread, too much to keep running for a count always on screen; reviews and mentions stay the rows' pills and Next's first group.
- **Triage**: the issues nobody has (`untaken`), when there are any.
- **Timesheet**: this week's drafts (`2 drafts`), when there are any; timers' entries aren't drafts.
- **Releases**: a current release gone late (`4.2 late`: unreleased past its day, `isLate`, as the Releases rail marks it). Relay has no "at risk" for a release, and the sidebar doesn't invent one.

`sidebarPages` (My work's badge) and `withPageCounts` (the rest), pure, in `view-models/windowPage.ts`; the rest's data from `useSidebarCounts`, applied in `SidebarContainer` (it already ticks with the clock; the window's frame doesn't re-render for it). Every count is read quietly (`useDataQuery`'s `sync: false`): only what's stored, never a Jira request for the sidebar; each page refreshes its own data when opened, and the counts follow their tables as they change. The Triage list and release lanes are the read worker's.

**Keep if** you act on them; drop any you learn to ignore (Triage's is the likely one).

**Tests:** unit for `windowPage`; an e2e that a count appears and goes when its cause does.

## Open

- Up next's window (14 days) and whether a sprint alone counts.
