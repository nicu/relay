-- Triage suggestions the user dismissed (docs/plans/triage-suggestions.md):
-- that value never comes back for that issue. Local only; Clear data's
-- "Triage dismissals" forgets them.
CREATE TABLE triage_dismissed (
  issue_key TEXT NOT NULL,
  kind      TEXT NOT NULL,
  value     TEXT NOT NULL,
  label     TEXT NOT NULL DEFAULT '',
  at        INTEGER NOT NULL,
  PRIMARY KEY (issue_key, kind, value)
) STRICT;
