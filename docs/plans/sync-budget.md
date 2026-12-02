# Sync budget

Status: all four phases built, their tests passing; on branch `sync-budget`, not yet tried in the app.

Fewer Jira requests for a team rollout, and no events quietly missed. Decided Dec 2, 2026.

## Rule: keep forever only what can't change

A fact about the past (creator, a changelog entry, "I worked on it") is stored once and never asked again: by issue id, add-only, with a version so a fix in how it's worked out recomputes it. Everything else (comments, worklogs, keys, names) keeps its cache window.

## Phases

1. **Worked on, stored locally** (`issue_worked_on`, by issue id): marked from the changelog the inbox sync reads and, on a full pass, from Jira's search (all once, then what changed); never removed by sync; Not mine sets it aside until newer work. `rolesOf`'s fallback is gone. **The involved set shrinks again**: the full pass pages keys up to 5000, and involved issues done and not updated within Keep history for are dropped locally after every inbox sync.
2. **Whole changelogs**: a changelog Jira cut short (`total` over what came) is read through `POST /changelog/bulkfetch`, so a first sync, a rebuild or a long offline stretch misses no events.
3. **Fewer reads per issue opened**: its moves aren't read on open (the Move menu already asks when it opens); the edit screen's rich-text fields once a day per project and issue type. Links and Development stay read on open: they show at once (a fold-based skip was declined).
4. **Slower while away**: after 10 minutes without input the background syncs every 30 minutes; the first input after that reads what's stale.

Kept as is: the mentions search and the full pass, hourly. Request counts stay in the terminal's `[jira]` lines (no UI, no DevTools forwarding).
