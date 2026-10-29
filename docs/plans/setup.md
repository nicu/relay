# Setup steps

Setup that appears only when something is missing: after connecting to Jira, and later wherever a missing piece stops a feature from working. Nothing is asked when Relay can work it out alone.

## Decisions

- **One list of steps, each with its own check** (`shared/setup.ts`, `SETUP_STEPS`; checks in `features/setup.ts`, `registerSetup`): `applies` (Run Setup… offers it) and `needed` (shown after connecting), decided in main from what Relay knows.
- **Built (phase 1)**: `jira-connection` runs `setup.afterConnect` once connected instead of opening the app. It sets the `setup.flow` store (`checking`, then the queue of needed steps, not skipped); the setup window (`SetupContainer`) shows the queue's first step, else waits; `setup.complete` / `setup.skip` take it off, and an empty queue opens the app (`app.openMainWindow`). `setup.run` (⌘K › Run Setup…) queues every step that applies. Skipped steps are the `setup.skipped` setting; Disconnect forgets them.
- **Next**: a `setup.steps` store (each step: needed, why, its subject such as a repository), checked again on the changes that matter (first sync done, a repository linked, settings changed), for the quiet Set up lines below.
- **Never a blocker**: every step has Skip. A skipped step is remembered (`setup.skipped`; later with the subject it was skipped for) and isn't offered again on its own until its subject changes (a new repository has no `user.email`, not the one skipped before).
- **Right after connecting**: once `jira.connection` is `connected`, the setup window doesn't close while a step is needed. It shows the needed steps one after another in the same window (`SetupLayout`, 720×500), each with Continue and Skip, then opens the main window. While main finds out which steps are needed the window says Setting up; a step whose data isn't read yet (Projects' list) shows the shared loader ("Finding your projects").
- **Later, where it matters**: a step that becomes needed later never opens a window by itself. The page it affects shows one quiet line with a Set up action (a `Banner`-style row, the same everywhere): the Activity page's repository lane, the sidebar's Projects section when it's empty. Set up runs `setup.open { step }`, which opens that step in the setup window.
- **On demand**: ⌘K _Run Setup…_ (`setup.run`) shows every step whose check applies, needed or not, so a skipped step can be done later. Each step's result is also an ordinary setting, changed in Settings without the setup window.
- **Commands only**: each step's Continue runs that feature's own command (`projects.setFollowed`, `repos.setCommitEmails`…), so MCP, ⌘K and Settings change the same thing. Setup holds no state besides what was skipped.

## Steps (first)

- **Projects** (`projects`, built: `SetupProjectsContainer`): needed when connected and no project was found from the user's own issues (`ProjectsService.find`, docs/plans/projects.md). Lists every project the user can browse (`jira.projectList`; the shared loader until it's read): name and key, the followed ones checked, in the shared picker list (`PickerListContainer` `fill`). A search field (↑ ↓ into the list, a letter back), All / None on what it shows, `3 of 24 projects`, Skip and Continue (`projects.setFollowed`, then `setup.complete`). Later: avatars, and how many open unassigned issues each has. Continue with none checked is fine: Relay then shows the user's own issues only. Sets `projects.followed`.
- **Your commit email** (`gitEmail`, built: `SetupGitEmailContainer`): applies when a repository is linked; needed when no commit email is set and git resolves no `user.email` in a linked repository that is a git folder (`gitUserEmail`; a missing folder is Settings › Repositories' to show), so Activity and timesheet drafts would find none of its commits. Asks for the email(s) the user commits with, comma-separated, prefilled with the commit emails already set, else the Jira account's email (`JiraAccount.email`: Atlassian's `/me`, Jira's `emailAddress` when shared, or the API token's sign-in email). Skip and Continue (needs one address: `repos.setCommitEmails`, then `setup.complete`). Stored in Relay as the user's commit emails (preference `commitEmails`, Settings › Repositories › Your commit emails), matched as well as `user.email`, so git's own config is never changed. Also handles a work and a personal email. Later, with `setup.steps`: one per repository that needs it, naming it.

## Later candidates

Only if they meet the same bar (a feature silently does nothing without them):

- The Assistant's model isn't reachable (Settings › Model).
- A calendar feed URL that keeps failing.
- No working days or hours set when timesheet drafts are generated.
