-- One issue's long-form content, fetched when it is opened (topic `issue:KEY`):
-- the description and the full comment thread, as Markdown converted from ADF.
CREATE TABLE issue_details (
  key            TEXT PRIMARY KEY,
  description_md TEXT NOT NULL,
  synced_at      INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_comments (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  author_id     TEXT,
  author_name   TEXT,
  author_avatar TEXT,
  body_md       TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
) STRICT;

CREATE INDEX issue_comments_issue ON issue_comments (issue_key, created_at);
