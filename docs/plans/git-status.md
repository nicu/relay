# Git → status

Status: Building. The watcher and offering playbooks are built; git events as rule events are not.

An issue's status follows the user's own git work, as in Linear: starting a branch for `PAY-123` moves it to In Progress, merging it moves it on. Relay reads the linked repositories; it never writes to them and never talks to GitHub.

> Built so far (docs/plans/playbooks.md › Triggers): the watcher, Copy Branch Name, Check Repositories Now, and offering a playbook on a new or merged branch in its own prompt. Not yet: git events as rule and Inbox events, an issue's branches on the issue (the rail's Code section, where they were to go, went with product knowledge on 19 Nov 2026).
>
> The moves themselves are now playbooks (docs/plans/playbooks.md): the starter rules run _Start work_ and _Ready for review_ (a route to the status, a timer, the Assistant's drafts) through the rule action _Run playbook_, instead of a bare Move to. Without asking applies to that action.

## Why

The status is what other people read, and it lags because moving it is a chore separate from the work. The work already says it: Activity finds which issue each commit and branch is for (docs/plans/activity.md). Relay should turn that into the move, through the rules the user already has, instead of a second automation system.

## Decisions

- **Git events are rule events.** Two new event types beside Jira's, stored in `inbox_events` like the rest (`self: true`, the user as actor, `from` the repository's name, `to` the branch), so change rules, Inbox, an issue's Activity tab and MCP `get_activity` see them with nothing new to learn:
  - `branch`: **Work started on a branch**: a local branch whose name holds the issue's key appeared, or was checked out for the first time.
  - `merged`: **Branch merged**: that branch's work reached a base branch (below).
    `ChangeKind` gains `branch` and `merged` (_The change is_ menu: Branch started, Branch merged); placeholders `{branch}`, `{repo}`. _Changed by_ is the user, so built-in rules that look at others' changes never see them, and nothing reaches Inbox unless a rule says so.
- **Which issue**: the key in the branch name (`issueKeysIn`), held to this site's issues as Activity's drafts are (`siteIssue`), so a repository shared with another Jira site moves nothing here. A branch naming several keys is an event per key.
- **Watching, not scanning** (`features/git-watch.ts`, `registerGitWatch`): per linked repository, `fs.watch` on `.git/HEAD`, `.git/refs/heads`, `.git/refs/remotes`, `packed-refs` and `FETCH_HEAD` (a worktree's own git dir too), debounced to a second, then one `git for-each-ref` (name, sha, upstream, `upstream:track`) through the Assistant's safe `git` runner. The result is compared with the last snapshot (`git_branches`: repo, branch, keys, sha, first seen, merged at), and only what changed becomes an event. Runs whenever repositories are linked, Activity's page or not. Offline is fine: events wait in the store, the moves in the outbox.
- **The first look is a baseline.** Linking a repository, or the first run after this ships, records its branches and emits nothing, so nobody's backlog jumps columns.
- **Merged, three ways** (whichever comes first, once per branch):
  - its tip is an ancestor of a base branch, local or `origin/` (`main`, `master`, `develop`, as Activity's `BASE_BRANCHES`);
  - a base branch gained a commit naming the key since the branch was first seen (squash and rebase merges, `PAY-123 Fix refunds (#42)`);
  - its upstream is `[gone]` after a fetch while its last commit had been pushed (the remote deleted it on merge). Relay never fetches itself: merges are seen when the user pulls or fetches.
- **Moves go through rules, asked first by default.** A rule's Jira action already makes an _asks first_ item (Approve runs `issue.move` through the outbox, undoable). For git events the rule's Move to gets an option, **Without asking** (`transition.ask: false`, change rules on `branch` / `merged` only): the move runs at once through the same `issue.move`, recorded in the undo stack and as a toast with Undo, and a move Jira wants more for (a field, a worklog) falls back to an ask. It is the user's own work, so asking every time would be the chore again.
- **Two starter rules, off** (Rules › New › From a template, not built-ins: built-ins name no statuses). The editor opens them to pick the target statuses:
  - _Started a branch_: What happened `Branch started`, On issues where `Status category is To Do` and `Assignee is me` → Move to (pick), Without asking.
  - _Merged_: What happened `Branch merged`, On issues where `Status category is In Progress` → Move to (pick).
    The setup's Repositories step offers them once a repository is linked.
- **Copy branch name** (`issue.copyBranchName`, ⇧⌘., ⌘K, an issue's and a row's menu; acts on explicit targets, the selection resolves to them): `PAY-123-fix-refund-rounding`, by the setting **Branch name** (Settings › Repositories: `{key}-{title}`, `{type}/{key}-{title}`; `{title}` lower-case, ASCII, dashes, at most 40 characters; `branchName` in `src/shared/`, pure). Copying assigns nothing and moves nothing: the branch does, once it exists. Creating the branch stays the user's (Relay never writes git).
- **Headless**: `git.rescan` (main; ⌘K _Check Repositories Now_) runs the watcher's read now; query `gitBranches { issueKey? }` (worker-safe) lists the stored branches with their state for the issue panel and MCP `get_issue` (`branches`). Demo mode seeds `git_branches` and events, and its watcher is off.
- **On the issue**: its branches, `PAY-123-fix-refunds · relay · merged 2h ago`, a click opening one as `activity.openBranch` does. Where in the rail is open: the Code section it was planned for is gone.

## Phases

1. `branchName`, Copy Branch Name and its setting. Small, useful alone.
2. The watcher, `git_branches`, baseline, `branch` events, the change kind in the rule editor, Move to on asks first.
3. `merged` (all three ways), the starter rules and the setup offer.
4. Without asking, the issue's branches, MCP.

## Tests

- Unit: `branchName` (accents, length, `{type}`); snapshot diffing on a temp repository (`git init` in a temp folder, as `features/__tests__/git-watch.test.ts` does): baseline emits nothing, a new branch one `branch` event, a checkout of an old one none, a fast-forward merge, a squash commit and a gone upstream one `merged` each, never twice; a key of another site nothing.
- Rules: a `branch` event matched by the starter rule makes an ask; with Without asking, `issue.move` runs and undo restores the status; a move that wants a field becomes an ask.
- e2e (`RELAY_DEMO`, seeded events): Copy Branch Name from ⌘K and the row menu; a seeded `branch` event with the starter rule on moves the issue on My work's board, and Undo puts it back.

## Open questions

- Without asking for Jira actions is new to rules (docs/rules.md says every Jira action asks first). Limited here to the user's own git events; should it stay that narrow?
- Pull requests (opened, review requested) need the forge's API and a token: out of scope until there's a reason beyond Jira's own development panel.

## Out of scope

Creating or checking out branches, fetching, pushing, or any write to a repository; GitHub, GitLab or Bitbucket APIs; other people's branches.
