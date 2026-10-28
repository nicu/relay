-- The analyzer's results (docs/plans/text-analysis.md › Caching), one per
-- source: a mail message (`mail`, its id), a Jira comment event (`comment`,
-- the event id) or an issue's description (`description`, the key).
-- `content_hash` is of the cleaned input and subject; `version` is
-- ANALYZER_VERSION; `vocabulary_hash` the vocabulary the references were
-- found with. Redone when the content or version changes; only the
-- references when just the vocabulary did. `analysis` is the JSON.
CREATE TABLE text_analyses (
  source_kind     TEXT NOT NULL,
  source_id       TEXT NOT NULL,
  content_hash    TEXT NOT NULL,
  version         INTEGER NOT NULL,
  vocabulary_hash TEXT NOT NULL,
  analysis        TEXT NOT NULL,
  made_at         INTEGER NOT NULL,
  PRIMARY KEY (source_kind, source_id)
) STRICT;

-- Where mail Inbox rules (`when.kind` message) put each analysed message,
-- decided once when it is analysed, as an event's level is when it arrives:
-- `needs_me` or `hidden`, and the rules that decided it (JSON). Null until
-- decided.
ALTER TABLE mail_messages ADD COLUMN level TEXT;
ALTER TABLE mail_messages ADD COLUMN level_rules TEXT;
