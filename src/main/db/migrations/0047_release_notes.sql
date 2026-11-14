-- A release's notes as the user edited them (the release readiness page's
-- Release notes): one line per issue, its own words instead of the issue's
-- summary. Local only, written by main; nothing reaches Jira. `release` is
-- the fix version's name as Jira writes it, in its project.
CREATE TABLE release_notes (
  project    TEXT NOT NULL,
  release    TEXT NOT NULL,
  issue_key  TEXT NOT NULL,
  text       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (project, release, issue_key)
) STRICT;
