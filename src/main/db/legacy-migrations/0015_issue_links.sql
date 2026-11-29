-- Jira's copies, fetched with an issue's details (topic `issue:KEY`) and
-- cleared with them: the remote links attached to it (Confluence pages,
-- Figma files, web links), in Jira's order, and its Development panel as
-- one JSON document (`IssueDevelopment`, or `null` when Jira reports none).
CREATE TABLE issue_remote_links (
  id        TEXT PRIMARY KEY,
  issue_key TEXT NOT NULL,
  url       TEXT NOT NULL,
  title     TEXT NOT NULL,
  position  INTEGER NOT NULL
) STRICT;

CREATE INDEX issue_remote_links_issue ON issue_remote_links (issue_key, position);

CREATE TABLE issue_development (
  key       TEXT PRIMARY KEY,
  json      TEXT NOT NULL,
  synced_at INTEGER NOT NULL
) STRICT;

-- Links the user added to an issue in the app: their own data, never sent
-- to Jira, and kept when Jira copies are cleared.
CREATE TABLE issue_local_links (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  url        TEXT NOT NULL,
  title      TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE INDEX issue_local_links_issue ON issue_local_links (issue_key, created_at);
