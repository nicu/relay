-- Timesheet drafts (docs/plans/activity.md › Timesheet generation): worklogs
-- made from activity signals, local until the user accepts them. Never sent
-- to Jira as they are.
CREATE TABLE worklog_drafts (
  id         TEXT PRIMARY KEY,
  day        TEXT NOT NULL,
  issue_key  TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  seconds    INTEGER NOT NULL,
  carried    INTEGER NOT NULL,
  reason     TEXT NOT NULL
) STRICT;

CREATE INDEX worklog_drafts_day ON worklog_drafts (day);
