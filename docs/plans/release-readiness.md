# Release readiness

A release (a Jira fix version): what's still open in it, its date, and the notes drafted from it (the evidence mocks' board 2). Jira only: pure functions over stored issues and versions, `src/shared/release-readiness.ts`. Nothing is inferred from wording; weak evidence shows nothing.

Status (19 Nov 2026): the git side (the release's tag, done-not-in-the-tag, in-the-tag-not-in-the-release, branches not merged) went with product knowledge.

## Where it shows

On the existing release surface: a project's page filtered to one release (a Release row in its rail, `issues.showRelease`). In the list, one group pinned over the status groups (`IssuesPageContainer`'s `pinned`, its `also` for issues the filter leaves out), as Unclaimed and Gone quiet are:

- **Still open**: in the release, not done; the group says the working days left (`releaseDaysLeft`, the user's calendar); each row's pill `open`, its tooltip the status.

The head's line is the release, its date and days left, and the counts (`readinessHead`: `4.2 · releases Fri 20 Nov, in 4 working days · 18 done · 3 still open`). The rail adds **Release notes** (`ReleaseNotesContainer`): the release's issues, grouped by epic, each line the summary or the words edited here (↵ edits; table `release_notes`, mutation `releaseNoteEdit`, an undo step; never Jira), lines still open marked (`open`), Copy as Markdown.

## Versions and dates

`ReleaseReadiness` is `open`, `done`, `total`, `date`, `released` and `next`. The versions and their release dates are the project's open versions as Jira lists them (`jira.versions`, with `releaseDate`), plus the fix versions only its issues name (no date), so there's still a next release (`versionsOf`, `nextRelease`: by date, then number). Release names match however they're written (`4.2` is `v4.2.0`, `sameRelease`). The `releases` sync topic (`registerReleaseTopic`, `src/main/sync/topics/site.ts`) refreshes the followed projects' versions, and again when the followed projects change.

## Commands, MCP

- `release.moveToNext { keys, project, release }`, `release.addIssues { keys, release }` (both through `issue.editListMany`), `release.reopen { key }` (`reopenTarget`, then `issue.move`; a move that asks opens the dialog), `release.copyNotes`, `release.editNote`. The page's window commands resolve the selection: ⌥⌘V Move to Next Release, ⇧⌥⌘V Add to This Release, ⇧⌥⌘R Reopen, ⇧⌥⌘N Copy Release Notes (⌘K too).
- Query `releaseReadiness { project, release }` (read worker); MCP `release_readiness` adds `workingDaysLeft`.

## Not done

- ✦ Rewrite for customers and Open in Claude on the notes.
