-- An epic's decision record (docs/plans/decision-record.md): what was
-- decided, when, by whom, and where. Local only, written by main; nothing
-- reaches Jira. `decided_by` is a person as JSON ({ id, name, avatarUrl? }),
-- null when unknown; the source is a comment (issue and comment id), an
-- issue, or none.
CREATE TABLE decisions (
  id             TEXT PRIMARY KEY,
  epic_key       TEXT NOT NULL,
  text           TEXT NOT NULL,
  decided_at     INTEGER NOT NULL,
  decided_by     TEXT,
  -- 'comment' | 'issue' | null
  source_kind    TEXT,
  source_issue   TEXT,
  source_comment TEXT,
  created_at     INTEGER NOT NULL
) STRICT;

CREATE INDEX decisions_epic ON decisions (epic_key, decided_at);
