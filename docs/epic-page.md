# Epic page

An epic's own page (visual spec: `reference/epic/epic-page/`: Issues, Board, Timeline, in both themes): its header, progress, its issues and a rail. Opened as a tab from the epic's key and from a child's breadcrumb; a sidebar Epics row shows it in place (page `epic:KEY`, no tab), with the same rail.

## v1 (decided)

- **Issues**: every issue in the epic, fetched from Jira (`parent = KEY`) and stored locally, so the page works offline once read. Not only the user's.
- **Tabs**: Issues and Board (the existing grouped list and board, grouped by status kind). No Activity tab: the epic's own history isn't read (users are rarely involved in epics), and the epic's issues' activity is planned below.
- **Selected issue** (`reference/epic/sidebar/`, design B): selecting an issue in the list or board (click, J/K) shows it in the right panel as My work does, with `■ Epic | ◐ KEY` in the panel's header (a switched panel, docs/ui-structure.md) to switch to the epic's sections. Epic is always there; one issue tab, following the selection. Every new selection shows the issue; Epic lasts until the selection changes; no selection (Esc) leaves Epic alone. The header's actions are the shown pane's.
- **First load** (`reference/epic-load/`): one loading screen until the epic's own row and its issues are both in. A key is an epic from the first frame when issues the window holds roll up to it (`useKnownEpic`: My work and the open and recent tabs; this covers the sidebar's Epics and a child's breadcrumb), named as they know it; only a key nothing points at starts as a generic issue page. Until then, what's known stays (breadcrumb, title, the epic's own chips and rail sections) and the rest are `Skeleton` placeholders (its size chip, the progress bar's figure and legend, Releases). The body is the empty-panel note (`EmptyPanelPresenter`, `EmptyArt` `fetch`): "Loading the epic's issues" while a fetch runs; offline or not connected, "The epic's issues aren't here yet / They load from Jira once you're online"; a failed fetch shows Jira's error. Once stored, the page opens from local data and refreshes quietly.
- **Trial, may be reverted:** skeletons shimmer while loading (`Skeleton`, tokens `--skel-hi`, `--skel-shimmer-period`; off with reduced motion). To go back to static skeletons, `git revert 859cb0b` and delete this line.
- **Scrolling**: the head (title, two lines at most; summary; labels; progress) scrolls away and the tab bar sticks under the breadcrumb. Issues scrolls with the page (the list stays virtual, `outerScroll`); the Board tab is the scroll box's height, its columns scroll on their own.
- **Progress bar**: points per status kind (done, review, in progress, blocked, to do); issue counts when no issue has points.
- **Rail**: Releases (each fix version of its issues, done / total), Details (Lead = the epic's assignee, Labels, Start = "Start date", Target = "Due date"), the epic's own Development and Links.
- **Left out**: New issue and Write update (no Jira writes yet), Latest update, Team, Timeline, Overview.
- It follows [CLAUDE.md › Reuse first](../CLAUDE.md): the same list, board, rows, rail sections, keys, commands and undo as My work.

## Next (plan right after v1)

- **Timeline**: a burn-up (done vs scope vs target, with "at this pace") and a Gantt of the issues by week. Needs a decision on which Jira dates drive it (Start date, Due date, sprint dates).
- **Overview**: needs a mockup first.
- **Activity across the epic**: the issues' activity merged with the epic's.
- **Development across the epic**: open PRs and checks summed over its issues.
- **Latest update and health** ("At risk"): Jira's REST API has no epic status updates; decide on a source (a comment convention, a field, or the app's own).
- **Team**: which Jira field.
