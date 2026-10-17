# Epic page

An epic's own page (visual spec: `reference/epic/epic-page/`: Issues, Board, Timeline, in both themes): its header, progress, its issues and a rail. Opened as a tab from the epic's key and from a child's breadcrumb; a sidebar Epics row shows it in place (page `epic:KEY`, no tab), with the same rail.

## v1 (decided)

- **Issues**: every issue in the epic, fetched from Jira (`parent = KEY`) and stored locally, so the page works offline once read. Not only the user's.
- **Views**: list, board and timeline (the existing grouped list and board, grouped by status kind in workflow order, Blocked after In progress; the timeline below), switched by the header's list / board / timeline switch as on My work (`issues.showList`, `issues.showBoard`, `issues.showTimeline`; the choice is kept, `jiraAssistant.epic.mode`), with My work's Display menu and sort direction (view `epic`). No sticky tabs. No Activity tab: the epic's own history isn't read (users are rarely involved in epics), and the epic's issues' activity is planned below.
- **Selected issue** (`reference/epic/sidebar/`, design B): selecting an issue in the list or board (click, J/K) shows it in the right panel as My work does, with `■ Epic | ◐ KEY` in the panel's header (a switched panel, docs/ui-structure.md) to switch to the epic's sections. Epic is always there; one issue tab, following the selection. Every new selection shows the issue; Epic lasts until the selection changes; no selection (Esc) leaves Epic alone. The header's actions are the shown pane's.
- **First load**: the issue page's one loader (docs/ui-structure.md › Loading), whatever the issue's type: under the breadcrumb until the issue's own row is in and, for an epic, until its issues are in too (the epic page carries the same loader on, `useLoaderVisible` subject `issue:KEY`). Then the page renders whole. Not here and not coming (offline, not connected) or a failed fetch: `IssueUnavailablePresenter` in its place.
- **Trial, may be reverted:** skeletons shimmer while loading (`Skeleton`, tokens `--skel-hi`, `--skel-shimmer-period`; off with reduced motion). To go back to static skeletons, `git revert 859cb0b` and delete this line.
- **Scrolling**: the head (title, two lines at most; summary; labels; progress) scrolls away under the breadcrumb. The list scrolls with the page (it stays virtual, `outerScroll`); the board is the scroll box's height, its columns scroll on their own.
- **Timeline** (`shared/epic-timeline.ts`, from the stored issues, so offline too): one axis of weeks (starting on the user's first weekday) from the first issue's start or creation to the last of today, the target, the bars' ends and the projection (unless it lands more than 12 weeks past the rest).
  - **Burn-up** (`EpicBurnupPresenter`, `LineChart`): scope = the epic's issues by creation date, done = by resolution date (`resolutiondate`, only while the issue is still done), in points when any issue has points, else issue counts (the progress bar's rule). Today is a faded vertical line; the target is the epic's due date, a dashed red line. "At this pace": done's average weekly rate over the last 4 weeks, projected from today (dotted) to where it meets scope, with that day as text; "nothing done in the last 4 weeks" when the rate is zero, "All done" when done has reached scope.
  - **Gantt**: one row per issue in the list's order and grouping (`IssueListContainer` drawing `TimelineRowPresenter` rows, so selection, J/K, keys, menus and the right panel are the list's), weeks as columns (every few labelled once there are more than 12), today marked. A bar runs from the issue's "Start date", else its open sprint's start, else its creation; to its due date, else its sprint's end, else its resolution date, else today; coloured by status kind as the board's columns.
- **Progress bar**: points per status kind (done, review, in progress, blocked, to do); issue counts when no issue has points.
- **Rail**: Releases (each fix version of its issues, done / total), Details (Lead = the epic's assignee, Labels, Start = "Start date", Target = "Due date"), the epic's own Development and Links.
- **Left out**: New issue and Write update (no Jira writes yet), Latest update, Team, Overview.
- It follows [CLAUDE.md › Reuse first](../CLAUDE.md): the same list, board, rows, rail sections, keys, commands and undo as My work. Its Issues and Board take every list's keys and key strip (`useIssueListKeys`); Space peeks in its own right panel. The panel is My work's detail width.

## Next (plan right after v1)

- **Overview**: needs a mockup first.
- **Activity across the epic**: the issues' activity merged with the epic's.
- **Development across the epic**: open PRs and checks summed over its issues.
- **Latest update and health** ("At risk"): Jira's REST API has no epic status updates; decide on a source (a comment convention, a field, or the app's own).
- **Team**: which Jira field.
