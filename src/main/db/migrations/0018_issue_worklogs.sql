-- Everyone's time on an issue, for its Worklogs tab: read with the issue's
-- details (topic `issue:KEY`), replaced on each read. The user's own time by
-- week, for the Week page, stays in `worklogs`.
CREATE TABLE issue_worklogs (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  author_id     TEXT,
  author_name   TEXT,
  author_avatar TEXT,
  started_at    INTEGER NOT NULL,
  seconds       INTEGER NOT NULL,
  comment       TEXT
) STRICT;

CREATE INDEX issue_worklogs_issue ON issue_worklogs (issue_key, started_at);
