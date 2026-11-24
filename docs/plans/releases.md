# Release page

Status: Built.

One release with every issue in it, across every project the user can browse and their epics: what ships, what's still open in each project, and the notes. Today a release is only seen from one project's page, through its Release filter (docs/plans/release-readiness.md).

This reverses part of docs/plans/projects.md › Out of scope ("releases pages"). The reason it was left out still holds for boards and sprints. A release is different: it's the one Jira grouping that cuts across projects and epics, and nothing else in Relay shows it whole. The page is the project page's machinery on a different list, not a new kind of page.

## Decisions (proposed)

- **What a release is**: a name, matched across projects however it's written (`4.2`, `v4.2.0`: `sameRelease`). Its id is `releaseKey(name)`, so the page is `release:4.2` and every project's `4.2` is the same page. It's titled with the spelling most of its issues use.
- **Scope**: every project the user can browse (`jira.projects`; there are no followed projects any more, docs/plans/projects.md). A project with no version of that name simply has no issues in it.
- **Issues**: a new list `release:4.2` (`IssueListView`), a family topic `list:release:4.2` (`sync/topics/release-lists.ts`, as `project-lists.ts`). `fetchReleaseIssues`: `fixVersion in ("4.2", "v4.2.0") ORDER BY updated DESC`, at most 1000 (no project clause: Jira already limits it to what the user can browse). The names come from every project's versions that match (`jira.versions`) plus the names stored issues carry, so a name Jira doesn't know never reaches the JQL (Jira refuses unknown fixVersion values). No keep-window cutoff: a release is bounded, and its done issues are what ships. The list is read when the page reads it and kept while its page or tab is open (as an epic's list is), then forgotten with the issues no other list holds.
- **Read**: query `releasePage { release }`, a function of what's stored alone, so it joins `WORKER_QUERIES`. It returns the issues, the progress by status kind (`epicProgress`), the epics involved, and one readiness per project (`releaseReadiness` per project over the release list's issues, unchanged). Each project keeps its own date and next release. A pure `releaseAcross(...)` in `shared/release-readiness.ts` puts them together: the earliest and latest dates, the counts and the projects behind.

## Page

`ReleasePageContainer` is My work's page (`IssuesPageContainer`) on the `release:4.2` list, the same way `ProjectPageContainer` is. Nothing new is drawn.

- **Head**: `EpicHeadPresenter` with the release mark, and `EpicProgressPresenter`. The line is `readinessHead`, extended for several projects: `4.2 · 3 projects · NW Fri 20 Nov, PAY Tue 24 Nov · 18 done · 3 still open`. With one project it's the line the project page shows today.
- **List and board**: grouped by **Project** by default whenever the issues are in more than one project (`byProject`, already built for Triage), with Status and Epic as the other groupings. Filter bar with Project, Epic, Assignee (`withPeople`) and the rest. The release's own Release filter is left out (`without`).
- **Still open**: the readiness group pinned over the list (`readinessGroups`), each row's pill `open`, its header naming the working days left to the earliest project's date.
- **Right panel**: the epic page's panel, `Release | KEY | ✦ Assistant`. The Release pane lists **Projects** (each with its version's spelling, date and `done/total`; a click filters the page to that project, `issues.setFilter`), **Release notes** (`ReleaseNotesContainer`, grouped by project, then by epic), and **Details**.
- **Timeline** (phase 3): the Roadmap's rows (`ProjectRoadmapContainer`'s machinery) for the epics holding the release's issues, drawn from those issues alone, as `filterRoadmapEpics` already does for a filter. The burn-up shows the release's issues against the earliest date.

## Commands

- `release.open { name }` (window: navigation) opens or shows the page. Entry points:
  - a click on a release wherever one is drawn opens its tab: the Releases rows of the project and epic rails (↵ on a row too), an issue's fix version pill. These rows stop running `issues.showRelease`: narrowing a page to a release stays the filter bar's Release field, and the project page's pinned Still open group moves to the release page;
  - ⌘K › **Go to Release…**, choosing from every project's open versions, merged by `releaseKey`.
- Release commands work across projects:
  - `release.moveToNext` already takes `project`. The page's window command (`release.moveSelectedToNext`) splits the selection by project and runs one per project, so each issue moves to its own project's next release. It's one undo step.
  - `release.addIssues` and `release.reopen` are unchanged.
  - `release.copyNotes` gains an optional `project`: none means the whole release, grouped by project.
- No sidebar row in v1: the page opens as a tab in the main window's tab strip (pinnable, in Recent), from a click on any release (rail rows, fix version pills) and ⌘K › Go to Release…. Later, if wanted: a Releases group in the sidebar's Projects section listing upcoming releases.

## MCP

`release_readiness { project?, release }`: without `project`, it answers across every project (each project's readiness, the totals, `workingDaysLeft` to the earliest date). Reads `releasePage`, so it works offline.

## Tests

- Demo data: a second project in `src/main/demo/seed.ts` (and `jira.projects`) whose version is spelled `v4.2.0`, with a few issues in it, one still open, so the page shows two projects matched by name.
- e2e flow (`e2e/flows/release-page.spec.ts`, extended): open 4.2 from a project's rail. The page lists both projects' issues grouped by project, with Still open pinned. Move to Next Release on the second project's row moves it within its own project, and undo brings it back.
- `e2e/reuse.spec.ts`: the release page's rows join the issue-row list.
- Unit: `releaseAcross`, the version-name merge for the JQL, and the list topic's JQL.

## Phases

1. Data (built): the `release:#4.2` list (`releaseList`), its topic (`sync/topics/release-lists.ts`) and fetch (`fetchReleaseIssues`), kept while a tab shows it or it's an upcoming version (`keepReleaseLists`); the `releasePage { release }` query in the worker (`releaseAcross`, `releaseNames` in `shared/release-readiness.ts`); `release_readiness` without `project`; the demo's Shipping project (SHIP-31 done, SHIP-34 open, both `v4.2.0`, its date two days after Northwind's), with `release:#4.2` seeded. Progress by status kind and the notes across projects come with the page.
2. Page (built): `ReleasePageContainer` (My work's page on the release's list, grouped by project, `withPeople`; head `EpicHeadPresenter` with the release mark, `acrossHead`, progress by issue count; Still open pinned, `acrossReadiness` and `readinessGroups`), `ReleasePanelContainer` / `ReleaseRailContainer` (`Release | KEY | ✦ Assistant`: Projects, a click toggles the page's Project filter; Release notes across projects, groups `SHIP · Other changes`; Details), `release.open { name, tab? }` (window), from the rails' Releases rows, an epic head's fix version chips and ⌘K's Go to Release rows (query `releases`, `upcomingReleases`). `release.moveToNext` without `project` moves each issue to its own project's next release, one `issue.editListMany` (one undo step) per next release, and refuses issues whose project has none; `issue.editListMany` now finds a project's version however it's spelled (`sameRelease`). `release.copyNotes` without `project` copies the notes across projects. The project page no longer pins Still open or shows a release's head and notes: `issues.showRelease` and `useShownRelease` are gone. e2e: `e2e/flows/release-page.spec.ts`, the rails in `epic.spec.ts`, the release page in `reuse.spec.ts`.
3. Timeline (built): the page's third view (`ReleaseRoadmapContainer`, `useReleaseRoadmap`), the project Roadmap's own drawing (`RoadmapContainer`, shared with `ProjectRoadmapContainer`): a row per stored epic holding the release's issues, each from those alone and folding out those issues (open by default), and the issues in no epic under **No epic** (`roadmapLoose`; query `releaseRoadmap`; the filters narrow them with `filterRoadmapEpics`), under the burn-up of every issue in the release against its earliest date (`epicTimeline`'s target); View › Burn-up Line reads the release list's changelogs (`status-history:release:#4.2`). Issues in no epic, or in one the app hasn't stored, count in the burn-up only; with no epic at all, `No epics hold 4.2's issues`. Not done: a row for issues in no epic, each project's date on the burn-up.

## Open questions

- Should a shipped release open too? `jira.versions` keeps only unreleased versions, so ⌘K offers only those. A released one opens from an issue's pill or a rail row, by the names its stored issues carry.
- Should there be a sidebar entry (a Releases group under Projects), or only tabs (proposed)?
- Versions are now read for every project (one request each, `registerReleaseTopic`). On a site with hundreds of projects, ⌘K's list may want only projects that have open versions, or a lazier read.
