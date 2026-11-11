-- Change sets (docs/plans/change-sets.md): operations an agent, a skill or
-- an MCP client proposed, waiting for the user to review and apply them.
-- Local only. `source`, `ops`, `rejected` and `outcome` are JSON
-- (shared/change-sets/model.ts); `source_text` is what the ops quote.
CREATE TABLE change_sets (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL,
  source_text TEXT,
  ops         TEXT NOT NULL,
  rejected    TEXT NOT NULL,
  status      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER,
  outcome     TEXT
) STRICT;

CREATE INDEX change_sets_status ON change_sets (status, created_at);
