-- Issues the user worked on (was assigned, moved, edited or logged time on),
-- by Jira's issue id: a fact about the past, so it's kept, never read again
-- (docs/plans/sync-budget.md). `worked_at` is the latest work seen (0 when
-- only Jira's search said so). `issue_worked_on_check` keeps when Jira was
-- last asked, and how the marks were worked out (`version`).
CREATE TABLE issue_worked_on (
  issue_id  TEXT PRIMARY KEY,
  worked_at INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_worked_on_check (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  checked_at INTEGER,
  version    INTEGER NOT NULL
) STRICT;
