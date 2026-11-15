# Triage suggestions

Triage lists unassigned issues in no epic (docs/plans/projects.md). Picking one up means deciding three things: is it already reported, which epic does it belong to, who should have it. Relay should show what its stored data says about each, with the evidence, so the decision is one key instead of a search.

## Why

Linear suggests an assignee, labels, project and duplicates for incoming issues. Relay holds what those suggestions need (issues, links, comments, commits and the files they changed), but on Triage the user still opens Jira's search to check.

## The constraint: evidence, not guesses

Product knowledge dropped inference because it wasn't reliable on real data: shared words grouped unrelated issues (docs/plans/product-knowledge.md › 8). Suggestions keep to the same line:

- **Every suggestion is a count over records**, shown with its sources: `Epic Refunds · PAY-88 and PAY-91, which it links, are in it`. Each source opens with one click.
- **Weak evidence shows nothing.** A suggestion needs a direct link or at least two separate sources agreeing, or it isn't drawn. An empty block is fine; a wrong guess teaches the user to ignore the block.
- **Word matches are a search, and named as one.** _Same words_ lists issues found by Relay's issue search with the matched words, never "duplicate". Only the user marks a duplicate.
- **Judgement goes to the Assistant**, on request: a skill reads the same candidates and answers in the chat with its sources, like any other skill. Nothing it says is applied without the user.

## Decisions

- **One pure function** (`suggestTriage` in `src/shared/triage/`) over the stored issue, its links and the product-knowledge links. It returns `TriageSuggestion[]`: `{ kind: 'epic' | 'assignee' | 'sameWords', value, evidence: Evidence[] }`, each `Evidence` `{ kind, keys | commits | person, text }`. Main, the read worker, MCP and tests compute it the same way. Query `triageSuggestions { key }` is a function of what's stored, so it joins `WORKER_QUERIES`.
- **Epic**, from:
  - issues it names or that name it (description, comments, Jira links), and issues related by code (`buildLinkIndex`'s related): the epic most of them are in;
  - the reporter's issues in the same project with the same component or labels, created in the last 90 days: the epic at least 3 of them, and more than half, went to.
    Only open epics of the followed projects.
- **Assignee**, from:
  - the assignee of linked issues that are open or done in the last 30 days;
  - who committed to the files of related issues (product knowledge's file → commits, authors matched to Jira people by their commit email or display name, exact matches only);
  - who resolved the reporter's issues with the same component (the same 3-of-5 bar).
    Only people assignable in the issue's project (`issues.createOptions`' assignable list). Never the user's own suggestion when they're the only evidence.
- **Similar issues** (was _Same words_; docs/plans/duplicates.md replaces this): up to 3 issues from `issue_search` (BM25) over the summary's terms, same project, open or done in the last 90 days, above a score bar relative to the best hit, each with its matched words highlighted (`highlight()`). The action is **Link as duplicate** (`issue.addRelation`, Jira's _Duplicate_ type); closing it stays the user's (Move…).
- **Where it shows**: the right panel of Triage, over the issue (the place Inbox's reason bar sits, `IssueReasonPresenter`), as one **Suggested** block in the suggestion style the rule card and field suggestions already use (`SuggestionBlock`): a row per suggestion, `✦ Epic · Refunds`, its evidence sentence, **Accept**, **Dismiss**, and `Ask the Assistant` at the foot. Rows on Triage's list carry a small ✦ when the issue has any suggestion (`IssueRowPresenter`'s existing marks), so `e2e/reuse.spec.ts` still sees one row component. The project page's Unclaimed group shows the same block.
- **Commands** (`triage.*`, all with explicit targets; the selection resolves to them):
  - `triage.accept { key, kind }`: runs the real verb with the suggested value (`issue.changeEpic`, `issue.changeAssignee`, `issue.addRelation`), so outbox, offline and undo are what they are today.
  - `triage.acceptAll { keys }`: every suggestion of each issue, one undo step. Bulk bar and row menu.
  - `triage.dismiss { key, kind }`: kept locally (`triage_dismissed`: key, kind, value), so the same value doesn't return for that issue; undoable; Settings › Data › Clear data forgets them.
  - Palette entries for each; shortcuts on the ⌥ prefix as every list key (no bare keys), chosen with the keymap. Row menu: _Suggestions ▸_.
- **The Assistant**: a default skill, _Triage this issue_ (docs/skills.md › Adding a default), whose context is the issue, its suggestions with their evidence and the _Same words_ issues. It answers in the chat with sources. Run from the block's `Ask the Assistant`, ⌘K or a rule (_Ask the Assistant_ on a change rule: issue created in a followed project).
- **MCP**: `get_issue` gains `suggestions` (read), and a `triage_suggestions` tool for a list of keys, so an outside LLM app can do the judgement with the same evidence.
- **Recomputed on read**, never stored: suggestions follow the data as it syncs. Only dismissals are kept.

## Status (Nov 14)

Phases 1–3 are built, and phase 4's MCP part. Where the code differs from the decisions above:

- **Not a worker query.** `triageSuggestions { keys }` is answered by main (`main/data/triage-queries.ts`), later: what relates issues by code and who wrote it lives in product knowledge's own process, which the read worker can't reach. Knowledge answers in one trip for all the keys (`knowledgeRelated`, `knowledgeFileAuthors { groups }`), and the rest is SQL in `db/triage.ts`.
- **Assignable** is everyone seen as an assignee of the project's stored issues: `issues.createOptions` has no assignable list.
- **Evidence** is the shared `Evidence` (`shared/evidence.ts`: `text`, `keys`, `commits`, `files`, `people`).
- **Code authors → people** (`shared/code-authors.ts`): exact email (any case), else exact display name (any case, spaces collapsed) when one person has it. Jira people carry no email in the stored record yet, so names match today.
- **Resolver** of the reporter's issues is their assignee once done: the stored record has no resolver.
- **Open epics** are the `epics` list's and any stored open epic of a followed project.
- **The user** is suggested only on two sources or more.
- **Commands**: `triage.accept { key, kind, value? }`, `triage.acceptAll { keys }`, `triage.dismiss { key, kind, value? }` (main, explicit targets); for rows and ⌘K, `triage.acceptEpic` (⇧⌥E), `triage.acceptAssignee` (⇧⌥O), `triage.acceptSuggestions` (⌥Y, the selection's at once), `triage.dismissSuggestions` (⇧⌥D) and the page's `triage.acceptAllShown` (⇧⌥Y), Triage's view keys (`TRIAGE_KEYS`); the row menu's Suggestions ▸.
- **Dismissals**: `triage_dismissed` (migration 0047), mutation `triageDismiss`, undoable; Clear data › Triage dismissals.
- **Left**: the _Triage this issue_ skill and Ask the Assistant, the Unclaimed group's block, the New issue form's Same words, the header's Accept all button (⇧⌥Y and ⌘K have it), and the performance budget for 500 issues.

## Phases

1. `suggestTriage` with Epic from links only, the query, the Suggested block on Triage, Accept and Dismiss. Small, and right by construction.
2. Assignee (links, then code authors), the reporter's-history evidence for both, the row mark, Accept All.
3. Same words and Link as duplicate.
4. The _Triage this issue_ skill, MCP, the Unclaimed group, the New issue form (Same words under the summary as it's typed, after a 150 ms pause as ⌘K's search).

## Tests

- Unit (`suggestTriage`, built with `MockIssue`): a link into an epic suggests it; one weak source suggests nothing; two disagreeing sources suggest nothing; a closed epic or an unassignable person is never suggested; a dismissed value doesn't return.
- Unit (Same words): the bar drops a weak tail; other projects and old done issues are left out.
- e2e (`RELAY_DEMO`, seeded Triage issues with links): select an issue on Triage, see `✦ Epic · …` with its evidence, Accept, the issue leaves Triage; Undo brings it back with no epic. Dismiss hides it and it stays hidden after reload. Accept All on two selected issues is one undo step.
- `e2e/performance.spec.ts`: Triage with 500 issues stays in budget (suggestions computed for the selected issue and visible rows only, in the worker).

## Open questions

- Is _Same words_ worth showing at all, given what happened with word matching in product knowledge? The plan keeps it as a labelled search with an action only the user takes; the alternative is leaving duplicates to the Assistant skill alone.
- Labels and components: Linear suggests them too. Left out until Epic and Assignee prove useful.

## Out of scope

Applying anything without the user; a model running in the background over every new issue; suggestions outside Triage, Unclaimed and New issue (an assigned issue has been triaged).
