-- Timers (docs/plans/playbooks.md › Timers): a row per timer, with a start
-- and, while it runs, no end, so a crash or a quit loses nothing. Any number
-- run at once. Local only: time reaches Jira as accepted timesheet drafts.
CREATE TABLE timers (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at   INTEGER,
  source     TEXT NOT NULL
) STRICT;

CREATE INDEX timers_running ON timers (ended_at) WHERE ended_at IS NULL;
CREATE INDEX timers_started ON timers (started_at);
