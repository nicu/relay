-- Jira events kept for Activity (docs/plans/activity.md), shaped as
-- `inbox_events`: what Inbox's keep window lets go (moved here, never
-- deleted), and the user's own activity read for Activity. Rules and Inbox
-- never read it; only Clear data › Kept activity empties it.
CREATE TABLE activity_events (
  id           TEXT PRIMARY KEY,
  issue_key    TEXT NOT NULL,
  type         TEXT NOT NULL,
  actor_id     TEXT,
  actor_name   TEXT,
  actor_avatar TEXT,
  at           INTEGER NOT NULL,
  payload      TEXT NOT NULL
) STRICT;

CREATE INDEX activity_events_at ON activity_events (at);

-- The user's commits in linked repositories, as the last scan found them.
-- `issue_keys`: a JSON array, from the message or else the branch.
CREATE TABLE git_commits (
  repo_id    TEXT NOT NULL,
  sha        TEXT NOT NULL,
  at         INTEGER NOT NULL,
  subject    TEXT NOT NULL,
  issue_keys TEXT NOT NULL,
  branch     TEXT,
  PRIMARY KEY (repo_id, sha)
) STRICT;

CREATE INDEX git_commits_at ON git_commits (at);
