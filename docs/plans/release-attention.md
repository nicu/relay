# Release attention

Status: Built (phase 4 as docs/plans/releases-page.md).

When someone puts an issue of mine on a release, Inbox says so, and the work that ships soonest comes first wherever I look at my issues. No new page: each part extends a piece that already exists (rules, the shared groupings, the filter bar's Release field, the sidebar's rows). Built on its own branch, one phase at a time, each tried in the app before the next.

Releases already have their page (`release:<key>`, docs/plans/releases.md), Go to Release in ⌘K, the rails' Releases rows and fix version pills. What's missing is time (how soon a release ships) and a view across releases.

## Phases

### 1. Inbox: added to a release

- Two change kinds, derived like _Unassigned from me_ (no new stored type; the sync is unchanged): a `field` change of Fix Version (`fieldId` `fixVersions`) that adds a version is **Added to a release** (`release`), one that only removes one is **Taken out of a release** (`releaseRemoved`). Both are also `field` changes, so rules on _Field is Fix Version_ still see them. `releaseChange(event)` (shared/inbox-text.ts) says which and the version's name; `changeKinds` (main/rules/evaluate.ts) uses it.
- Placeholder `{release}`: the version's name, on change rules.
- Built-in **Added to a release by someone else** (`builtin-release`), after _Unassigned from me_: _The change is Added to a release · Changed by is not me_, _On issues where My role is Assignee, Reporter_ → Inbox, reason "Added to {release}". Older installs get it from `ensureBuiltIns`.
- An event item's "Here because" fills its headline event's placeholders, so the reason reads "Added to 4.2".
- Inbox group **Releases** (`release`), after _Assigned to you_: an item whose headline is a release change. A release change headlines like an assignment (stronger than other field changes).
- Row text: "added this to release 4.2", "took this out of release 4.2".
- Fix: a changelog entry that adds two versions at once gave both items one event id (`h:<history>:<field>`); the second and later get the value appended, so the first keeps its id.

### 2. My work: Release grouping and relative filter values (built)

- Grouping **Release** in `ISSUE_GROUPINGS` (My work, project and release pages; an epic's page keeps its status groupings): each issue in its soonest upcoming fix version (`issueRelease`, shared/release-schedule.ts, over query `releases`, merged by `releaseKey`), late first, then by date, undated, released ones by name, _No release_ last. A header's detail: `Tue 24 Nov · 4 working days left`, `Fri 13 · 3 working days late`, `due today`, `no release date`, `released` (`releaseDueText`, Settings › Region's working days, `useReleaseSchedule`). Late ones get a red dot, upcoming ones blue.
- The filter bar's Release field offers, before the names: **Upcoming** (unreleased, not late), **Next release** (in each line, BE or FE, the project's lowest semantic version from that line's Current up, late or not: `isNextToShip`, so never an old one nobody marked released) and **Late** (a line's Current with its date passed; one it left behind was never marked released, and isn't late) (`RELEASE_WHEN`, `matchesReleaseWhen`), beside _No release_. They read the releases through `FilterContext` (`{ workedOn, releases, lanes }`, `useFilterContext`; `lanes` from query `releaseLanes`), which replaced the bare `workedOn` argument of `filterIssues` and `filterChoices`, so every page that filters (lists, Timelines, roadmaps) reads them the same.
- A release group's header opens its page (↗, built with docs/plans/releases-page.md).

### 3. Rules: Release in N working days (built)

- Issue field **Release in** (`releaseDays`, kind `days`, _less than_ / _more than_): working days until the issue's soonest unreleased fix version ships (`releaseWorkingDays`), 0 on its day, below 0 once late; no value without a dated upcoming release. Rules read the releases through `WorkContext.releases` (`standingReleases` over `jira.versions` and `jira.releasedVersions`, `GatherDeps.releases`).
- Built-in **Release in under 3 working days, not done** (`releaseSoon`), shipped **off**: a suggestion in the Rules list, turned on with its switch. _Status category is not Done · Assignee is me · Release in less than 3_ → Inbox "{release} · {release.when}" ("4.2 · Fri 13 · 2 working days left", late ones too). A state rule reading _Release in_ puts its items under Releases.
- `{release}` and `{release.when}` on change and state rules (`releasePlaceholders`); the Added-to reason is "Added to {release} · {release.when}". A `·` left by an empty placeholder goes. Inbox items' issues now carry their fix versions (`gather.inboxInputs`).

### 4. Releases page (replaces a sidebar group)

- Built as its own page instead: docs/plans/releases-page.md (each project's shipped, current and next release, a sidebar row and ⌘9). A release group's header opens its page (↗), which was phase 2's open item.

## Open points

- Several fix versions on one issue: `issueRelease` decides grouping, _Release in_, `{release}` and the rule preview: the soonest unreleased one, skipping those left behind (`UpcomingRelease.leftBehind`, set by `standingReleases` in query `releases` and the rules' `WorkContext.releases`: under its line's Current, its day gone or none), else a released one, else the highest left behind, which has no day count and says `not marked released`. An older version's hotfix with its day to come isn't left behind.
- A released version isn't upcoming: an issue left open on a shipped release reads as late.
