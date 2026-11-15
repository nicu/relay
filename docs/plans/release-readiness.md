# Release readiness

A release (a Jira fix version) against its git tag, with the evidence for each line (the evidence mocks' board 2). Pure functions over what's stored: `src/shared/release-readiness.ts` and `src/shared/git-branches.ts`. Nothing is inferred from wording; weak evidence shows nothing.

## Where it shows

On the existing release surface: a project's page filtered to one release (a Release row in its rail, `issues.showRelease`). In the list, pinned over the status groups (`IssuesPageContainer`'s `pinned`, its `also` for issues the filter leaves out), as Unclaimed and Gone quiet are:

- **Still open**: in the release, not done; the group says the working days left (`releaseDaysLeft`, the user's calendar); each row's pill `open`, its tooltip the status and last commit.
- **Done in Jira, not in the tag**: done, some commit names it, none in the tag. Where its commits are on a branch that isn't merged, the pill says `not merged` and names the branch; Reopen moves it back to work. An issue no commit names anywhere is only counted (`noCode`).
- **In the tag, not in the release**: a commit in the tag names it, its fix version is another or none (pill `in 4.3`, `no release`).

The head's line is the release, its date and days left, the tags read, and the counts (`readinessHead`). The rail adds **Release notes** (`ReleaseNotesContainer`): the release's issues and the tag's strays, grouped by epic, each line the summary or the words edited here (↵ edits; table `release_notes`, mutation `releaseNoteEdit`, an undo step; never Jira), Copy as Markdown.

## The tag

Per linked repository: the release tag (`v4.2.0`: commits whose `firstTag` is it), else the newest pre-release tag of it (`v4.2.0-rc1`) with the commits it holds that no release tag does. Release names match however they're written (`4.2` is `v4.2.0`, `sameRelease`). With no tag, the two tag groups stay empty.

## Branches

Git ingest writes one `git:<repo>#refs` item per repository (`knowledge/sources/git-refs.ts`): each branch but the base ones, local or remote-only, its own commits (not on the default branch, at most 50) and whether its tip is merged; the release candidates. `branchMerged` (docs/plans/git-status.md's three ways): tip on main and a commit there names its issue (`ancestor`), main gained a commit naming it after the branch's first commit (`squash`), its upstream is gone with work on it (`gone`). `diffBranches` is the watcher's snapshot diff (baseline emits nothing), not wired yet: no automatic moves.

## Commands, MCP, rules

- `release.moveToNext { keys, project, release }`, `release.addIssues { keys, release }` (both through `issue.editListMany`), `release.reopen { key }` (`reopenTarget`, then `issue.move`; a move that asks opens the dialog), `release.copyNotes`, `release.editNote`. The page's window commands resolve the selection: ⌥⌘V Move to Next Release, ⇧⌥⌘V Add to This Release, ⇧⌥⌘R Reopen, ⇧⌥⌘N Copy Release Notes (⌘K too).
- Query `releaseReadiness { project, release }` (read worker); MCP `release_readiness` adds `workingDaysLeft`.
- Rule conditions (issue fields, state rules): **Release at risk within** N working days (flagged in a dated unreleased release that near), **Merged, not moved**, **Done, not merged** (`issuesEvidence`, `rules/evidence.ts`). Three built-ins, off by default. Rules runs on main's thread, so they're read only while an enabled rule has one of these conditions (`readsGit`; a draft's check always reads them), the release log is cached by the knowledge log's newest row (`logStamp`, not hashing the log), and a release none of the issues, tags or candidates names is skipped: on the workspace, a rules run after sync went from 1.6 s to 56 ms.

## Not done

- Mark as checked (the mock's NW-207, done with no commit): such issues are only counted.
- ✦ Rewrite for customers and Open in Claude on the notes.
