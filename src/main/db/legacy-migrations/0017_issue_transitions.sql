-- The statuses each issue can move to from where it is (its workflow's
-- transitions), read with the issue so the status picker works offline. A
-- Jira copy: replaced on each `issue:KEY` refresh, pruned with its issue.
CREATE TABLE issue_transitions (
  key       TEXT PRIMARY KEY,
  json      TEXT NOT NULL,
  synced_at INTEGER NOT NULL
) STRICT;
