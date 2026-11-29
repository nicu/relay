-- Conversations with the Assistant (docs/assistant.md): per issue or
-- general, local only, kept until deleted. `scope`, `repos`, `context` and
-- `origin` are JSON (shared/conversations.ts).
CREATE TABLE conversations (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT,
  scope      TEXT,
  title      TEXT NOT NULL,
  repos      TEXT NOT NULL,
  context    TEXT NOT NULL,
  origin     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE INDEX conversations_issue ON conversations (issue_key, updated_at);

-- Their messages, oldest first by `created_at` then `seq`. `draft`,
-- `basis`, `steps` and `tool` are JSON.
CREATE TABLE conversation_messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,
  role            TEXT NOT NULL,
  text            TEXT NOT NULL,
  recipe_id       TEXT,
  draft           TEXT,
  basis           TEXT,
  steps           TEXT,
  tool            TEXT,
  error           TEXT,
  reason          TEXT,
  created_at      INTEGER NOT NULL
) STRICT;

CREATE INDEX conversation_messages_order
  ON conversation_messages (conversation_id, seq);
