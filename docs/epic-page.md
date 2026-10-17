# Epic page

An epic's own page (visual spec: `reference/epic/epic-page/`: Issues, Board, Timeline, in both themes): its header, progress, its issues and a rail. Opened as a tab from the epic's key and from a child's breadcrumb; a sidebar Epics row shows it in place (page `epic:KEY`, no tab), with the same rail.

## v1 (decided)

- **Issues**: every issue in the epic, fetched from Jira (`parent = KEY`) and stored locally, so the page works offline once read. Not only the user's.
- **Views**: list and board (the existing grouped list and board, grouped by status kind in workflow order, Blocked after In progress), switched by the header's list / board switch as on My work, with My work's Display menu and sort direction (view `epic`). No sticky tabs. No Activity tab: the epic's own history isn't read (users are rarely involved in epics), and the epic's issues' activity is planned below.
- **Selected issue** (`reference/epic/sidebar/`, design B): selecting an issue in the list or board (click, J/K) shows it in the right panel as My work does, with `■ Epic | ◐ KEY` in the panel's header (a switched panel, docs/ui-structure.md) to switch to the epic's sections. Epic is always there; one issue tab, following the selection. Every new selection shows the issue; Epic lasts until the selection changes; no selection (Esc) leaves Epic alone. The header's actions are the shown pane's.
- **First load**: the issue page's one loader (docs/ui-structure.md › Loading), whatever the issue's type: under the breadcrumb until the issue's own row is in and, for an epic, until its issues are in too (the epic page carries the same loader on, `useLoaderVisible` subject `issue:KEY`). Then the page renders whole. Not here and not coming (offline, not connected) or a failed fetch: `IssueUnavailablePresenter` in its place.
- **Trial, may be reverted:** skeletons shimmer while loading (`Skeleton`, tokens `--skel-hi`, `--skel-shimmer-period`; off with reduced motion). To go back to static skeletons, `git revert 859cb0b` and delete this line.
- **Scrolling**: the head (title, two lines at most; summary; labels; progress) scrolls away under the breadcrumb. The list scrolls with the page (it stays virtual, `outerScroll`); the board is the scroll box's height, its columns scroll on their own.
- **Progress bar**: points per status kind (done, review, in progress, blocked, to do); issue counts when no issue has points.
- **Rail**: Releases (each fix version of its issues, done / total), Details (Lead = the epic's assignee, Labels, Start = "Start date", Target = "Due date"), the epic's own Development and Links.
- **New issue** in the header creates an issue in the epic (docs/data-layer.md › New issues).
- It follows [CLAUDE.md › Reuse first](../CLAUDE.md): the same list, board, rows, rail sections, keys, commands and undo as My work. Its Issues and Board take every list's keys and key strip (`useIssueListKeys`); Space peeks in its own right panel. The panel is My work's detail width.

## Next (plan right after v1)

- **Timeline**: a burn-up (done vs scope vs target, with "at this pace") and a Gantt of the issues by week.

## Out of scope

- **Overview**: the board and the progress bar already give it.
- **Activity across the epic** and **Development across the epic**.
- **Latest update, Write update and health** ("At risk").
- **Team**: later, a filter by team member over the epic's issues.
