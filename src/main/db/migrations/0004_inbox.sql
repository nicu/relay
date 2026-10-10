-- What other people did on issues the user is involved in, as fetched from
-- Jira. `type` = 'self' rows record the user's own activity, which hides
-- everything that happened before it.
CREATE TABLE inbox_events (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  type       TEXT NOT NULL,
  actor_id   TEXT,
  actor_name TEXT,
  actor_avatar TEXT,
  at         INTEGER NOT NULL,
  payload    TEXT NOT NULL
) STRICT;

CREATE INDEX inbox_events_issue ON inbox_events (issue_key, at);

-- Local only, never touched by sync: what the user did with each inbox item.
-- Watermarks are the item's signature (newest event time) when it was read
-- or cleared, so anything newer brings it back.
CREATE TABLE inbox_state (
  item_id          TEXT PRIMARY KEY,
  read_through     INTEGER,
  cleared_through  INTEGER,
  cleared_at       INTEGER,
  cleared_how      TEXT,
  cleared_label    TEXT,
  cleared_text     TEXT,
  snoozed_at       INTEGER,
  snooze_until     INTEGER,
  snooze_condition TEXT
) STRICT;
