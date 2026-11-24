# Releases page

Status: Built.

One page answering: what shipped last, what's in the current release, what's in the next one, so I see which issues make which cut and what was just deployed. Today a release is only seen one at a time (`release:<key>`, docs/plans/releases.md) or as an issue's group in My work (docs/plans/release-attention.md). This page replaces that plan's phase 4 (a sidebar group): the sidebar gets one **Releases** row that opens it.

Nothing new is drawn: it's My work's page (`IssuesPageContainer`) on the issues of those releases, grouped by release. Its List shows each release as a group of its issues, its Board a column per release.

## The three releases

Per project, from Jira's versions (`getProjectVersions` already returns them all; today only unreleased ones are kept):

- **Recent**: its last released version (latest release date): what was just deployed.
- **Current**: its first unreleased version (soonest date, late ones included): what's shipping now.
- **Next**: every unreleased version after it, lowest first.

Across projects they merge by `releaseKey`, as everywhere (4.2 and v4.2.0 are one). Two projects on different trains show both projects' releases, each tagged.

## Data

- Versions: the fetch keeps, beside `jira.versions` (unreleased, unchanged), each project's last released versions with their dates (`jira.releasedVersions`, the latest two per project, enough for Recent if one is released mid-day).
- Lists: `keepReleaseLists` keeps the Recent releases' lists too (`release:#4.1`), so their issues are stored and offline.
- Query `releasesPage` (worker): the three releases per project, merged, each with its role, date and progress (`epicProgress`), and the issues of their lists. A new `IssueListView` `releases` reads them as one list, so the page is the same machinery as a project's or a release's.

## Page `releases`

- **Right panel**: the releases, a section per role (Shipped, Current, Next), each with its day and progress; the selected issue while there is one. (First built as a head line over the list, `Shipped 4.1 Tue 17 Nov · Current 4.2 …`; moved to the panel.)
- **Grouping Release**, chronological here: Recent, Current, Next (left to right on the Board). A header reads `4.2 · Current · Fri 27 Nov · 5 working days left`, `4.1 · Shipped Tue 17 Nov`, with `done/total`; a click on it opens the release's tab (also the missing bit of release-attention phase 2). Status and Epic stay as other groupings.
- **Filter bar**: Project (pick your team's), Epic, Assignee, Status, as My work.
- **Board**: a column per release, cards as everywhere. Dragging a card to another release's column moves its fix version (`issue.editList`, undo), the same as `release.moveToNext`.
- **Right panel**: the selected issue, as everywhere.
- Commands: `releases.open` (sidebar row, ⌘K Go to Releases).
- MCP: `release_readiness` without `release` answers the three per project.

## As built

- Versions: `fetchProjectVersions` (main/jira/issue-edits.ts) splits Jira's list into `jira.versions` (unreleased, unchanged) and `jira.releasedVersions` (the latest `RELEASED_KEPT` = 2 released, newest first). `releaseLanes` (shared/release-lanes.ts) works per release line (`releaseLine`: the name without its number, `BE - 2.85.0` → `BE`), across every project, a release shipped in any project being shipped: semantic versions decide what comes before what (`compareVersions`, shared/release-names.ts), days only what's due: Recent the line's highest shipped version; Current, of the unreleased ones above it, the highest whose day has come (late: nobody marked it released, or it's going out), else the lowest; Next every one above Current, lowest first. Lower ones are left behind, whatever their day: a hotfix of an older version isn't Next, though the calendar shows it. `jira.releasedVersions` also keeps each open line's highest released version, whatever its day. One set per line however many projects carry it; in date order, undated last.
- List: `releases` (`RELEASES_LIST`) is no stored list: query `issueList` reads it as its releases' lists together (`releaseLaneKeys`), each issue once, and depends on topic `releases`. Topic `list:releases` refreshes each release's list; any `list:release:…` or `releases` change announces it. `keepReleaseLists` keeps the released ones' lists too. Query `releaseLanes` (worker) gives the page its releases.
- Page `releases` (`ReleasesPageContainer`): `IssuesPageContainer` with `defaultGrouping` Release and `lanes`; `groupIssues` with `ReleaseSchedule.lanes` makes a group per release in their order, empty ones too, each issue in its first, header detail `laneDetail` plus `· 1/2 done`; the groups start folded (`foldedByDefault`: the opened ones are kept, `relay.releases.opened`). No head: its right panel names the releases (`ReleasesPanelContainer`, as a release page's `ReleasePanelContainer`): pane `Releases` (`ReleasesRailContainer`, `releaseLaneViews`), a rail section per role, Shipped, Current, Next, each release a row with its role's mark, its day and `done/total`, a click opening it; while an issue is selected, that issue.
- A release's group header (on every page grouped by Release) has ↗ (`GroupHeaderPresenter` `open`, `releaseGroupOpen`): `release.open`. The board's column headers now show the group's detail too.
- Board: `useBoardMoves(columns, selection, releases)`: on a board grouped by release, dragging a card (or the selection) to another release's column, or ⇧→ / ⇧←, runs `issue.editListMany` on Fix versions (add the target, remove the board's other releases), one undo step.
- Marks: each release's group header and board column shows its role (`GroupMarker` `release`, `GroupMarkerPresenter`): shipped ✓ green, current the release arrow in blue, late ⚠ red, next a calendar in grey. My work's Release groups use them too (`upcomingRole`: per line, by semantic version, each line's current being the page's (`ReleaseSchedule.known`, from `releaseLanes`, which knows what shipped): those above it next, those under it have no role: a plain dot, its header `not marked released` once its day is gone; only a Current is late).
- Timeline (`issues.showTimeline`, ⌥⌘T; `ReleasesTimelineContainer`, `releaseTimeline` in shared/release-timeline.ts): a Gantt of the page's rows on the epic Timeline's weeks, zoomed and scrolled as an epic's. Grouped by release, each release's header carries its bar (`GroupHeaderPresenter` `track`, `IssueListContainer` `groupTrack`) from the release before it in its line (else its first issue's start, else two weeks before) to its day, filled by its share done, in its role's colour (`releaseTone`), its day marked; its issues each a bar from their start date (else created) to their due date, else their release's day while open, else when done.
- Calendar: the Calendar layout, hidden app-wide (`CALENDAR_LAYOUT_SHOWN`), is offered here to try (`IssuesPageContainer` `calendarLayout`): Day, Week, Month, stepped from the header as the Timesheet is (`IssuesViewHeaderPresenter` `day`: Today ‹ ›, the period, `CalendarRangePresenter`; on every issue calendar), placed by default by Release (`CalendarBy` `release`, the issue's `releaseDate` from `withReleaseDates`; no drag), every dated release on its day as a chip above the issues (`releasesByDay`: the page's shipped, current and next, then every other upcoming one, next when above current, else with no role: a grey dot, `Not marked released` once its day is gone, as only a Current is ever late; `ReleaseChipPresenter`, its role's mark and name on the calendar's chip, hover `4.2 · Current · NW, SHIP`), a click opening it (`release.open`). A day on its own (Day) groups its issues by the releases shipping that day (`calendarDayGroups` with the day's releases), each open with ↗; a day with nothing says so (`calendar-day-empty`). Calendar By › Release works on any page with the calendar, from the soonest upcoming of an issue's fix versions.
- The calendar's filter is of releases, not issues (`useReleaseCalendar`, shared/release-filters.ts): the shared bar with a `subject` (`FilterSubject`), kept as view `releases:calendar` (`issues.setFilter` and the rest work on it), so the page's issue filters and it don't touch each other. Fields: Project (every project with a dated release) and Release (Current, Next, Late, then the lines BE, FE… when several; standings within the lines chosen: Current and BE is BE's current). Both narrow the chips and the issues under them; no Assignee. The count and the menus' counts are the releases dated in the period shown; with none matching the grid stays.
- `nav.releases` (⌘9, Go menu, ⌘K Go to Releases), a sidebar row after Activity.
- MCP `release_readiness` with neither `project` nor `release`: each release's role, date, projects, `open` / `done` / `total` and working days left.
- Tests: shared/**tests**/release-lanes.test.ts (lanes, roles, release days, the Timeline), the MCP tool, `releaseGroupOpen`; e2e `e2e/flows/releases-page.spec.ts` (demo: 4.1 shipped five days ago, 4.2 current, 4.3 next) its Timeline and Calendar, and the page in `e2e/reuse.spec.ts`.
