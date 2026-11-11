-- Captures (docs/plans/capture.md): fragments of an email or a chat the user
-- sent to Relay (the global shortcut, paste, drop, an .eml file). Local only,
-- never sent to Jira as they are: an action (a comment, a draft issue) makes
-- what Jira gets. `text` is plain text only (HTML is read to text in main
-- and never kept); `meta` what the text says of itself (an email's headers,
-- a chat's speakers); `keys` the issue keys it names; `issue_key`,
-- `epic_key`, `project_key` its context, the issue one linked locally;
-- `actions` what was made of it.
CREATE TABLE captures (
  id          TEXT PRIMARY KEY,
  text        TEXT NOT NULL,
  source      TEXT NOT NULL,
  meta        TEXT NOT NULL DEFAULT '{}',
  keys        TEXT NOT NULL DEFAULT '[]',
  issue_key   TEXT,
  epic_key    TEXT,
  project_key TEXT,
  actions     TEXT NOT NULL DEFAULT '[]',
  created_at  INTEGER NOT NULL
) STRICT;

CREATE INDEX captures_created ON captures (created_at);
CREATE INDEX captures_issue ON captures (issue_key) WHERE issue_key IS NOT NULL;
