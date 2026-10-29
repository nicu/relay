# Projects

Projects become a concept of their own, the parent of epics: the projects the user follows decide what Relay shows beyond their own issues. The first use is finding new work: unassigned issues that belong to no epic.

## Why

Everything in the sidebar today grows out of the user's own issues: My work, Inbox, even Epics (epics with My work's issues in them). On a new Jira site where nobody is assigned yet, Relay shows nothing. Followed projects give it a scope that doesn't depend on being assigned.

## Decisions

- **Followed projects** (store `projects.followed`, main, saved in settings; `features/projects.ts`): project keys, changed only by commands (`projects.follow`, `projects.unfollow`, `projects.setFollowed`). On first connect it is the projects of the user's own issues. When those are none, the Projects setup step lets the user pick all, none or some (docs/plans/setup.md). Empty is a valid choice: Relay then shows the user's own issues only.
- **Found from the user's issues** (built, `features/projects.ts`): while the `projects.followed` setting is absent, each connection reads the projects of the user's newest 100 assigned, reported or watched issues (`fetchInvolvedProjectKeys`) and follows them. None found leaves it absent, so the setup step asks. Disconnect forgets it.
- **Project details** (built): the project search that gives `jira.projects` its keys also keeps their names (setting `jira.projects.projects`, store `jira.projectList`, null until read; a list kept by an earlier version without names is read again). Avatars later.
- **Sidebar**: the Epics section becomes **Projects**. Each followed project is a row that folds open to show Triage (with its count) and every open epic of the project, not only those with the user's work (the same epic rows as today). With one followed project, the project level is left out: Triage and its epics sit directly under the heading.
- **Triage across projects** (built): the last page in the sidebar (`triage`, ⌘8, ⌘K › Go to › Triage, Go menu; `nav.triage`). It is My work's page (`IssuesPageContainer`, now given its list, empty text and storage key) on the `triage` list, view `triage`: the same list and board, grouping, View menu, filter bar and kept filters, keys and key strip, row menu, and the right panel showing the selected issue. No drafts group. Grouped by **Project** (View › Grouping, any issue list but an epic's page: a group, or a board column, per project, named from `jira.projectList`, else its key; `groupIssues`' `project`) while its view has no options of its own and its issues are in more than one project (`IssuesPageContainer`'s `byProject`, `useIssueDisplay`'s `preferred`; the first View change keeps it). The filter bar's **Project** field (`shared/issue-filters.ts`) lists the projects of the view's issues, by name, with counts; projects the user doesn't follow aren't read into Triage, so they aren't offered.
- **Project page** (`project:PAY`), opened from a project row, on the epic page's skeleton: the project's name and key, New issue in that project, and views. v1 has one view, Triage: the same list for this project alone (filters kept as `triage:PAY`). Later views (All epics, Backlog) are more views on this page, not new pages.
- **Fetching** (built, `fetchTriage` in `jira/jql.ts`, topic `list:triage` in `features/issues.ts`): `project in (…) AND assignee is EMPTY AND parent is EMPTY AND type != Epic AND statusCategory != Done ORDER BY created DESC`, at most 500 issues, stored as the `triage` list, so the page works offline once read and refreshes in the background like any list. Read again whenever `projects.followed` changes; no followed projects, an empty list. Subtasks always have a parent, so they're left out by the query.
- **Picking work up** (built, with what every issue list has): ⌥A or the row menu's Assignee ▸ and Epic ▸, ⌘K's Assign to me (`issue.assignToMe`) and Change epic (`issue.changeEpic`), each through the outbox and undo. An issue leaves Triage as soon as it's assigned or in an epic, locally first (the page keeps only rows with no assignee, epic or parent), before the list's next read.

## Phases

1. Followed projects and the Projects setup step, project names. Done, but no Follow / Unfollow commands yet: they come with the sidebar's project rows.
2. The sidebar's Projects section with every open epic per project.
3. Triage: the page, grouping by project and the Project filter are built (ahead of 2); the project page's view is left.
4. Settings › Projects (the followed list), project as a scope for the Assistant and rules.

## Out of scope

Project boards, sprints and releases pages: they would duplicate the epic page and turn Relay into a full Jira client.
