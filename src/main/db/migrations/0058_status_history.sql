-- Each issue's status changes from Jira's changelog, for the epic burn-up's
-- status line (docs/epic-page.md › Timeline): read only while that line is
-- drawn. `read_for` is the issue's `updated_at` when its changelog was read,
-- so one unchanged since isn't read again. A Jira copy: goes with its issue.
CREATE TABLE issue_status_history (
  key      TEXT PRIMARY KEY REFERENCES issues (key) ON DELETE CASCADE ON UPDATE CASCADE,
  read_for INTEGER NOT NULL,
  json     TEXT NOT NULL
) STRICT;
