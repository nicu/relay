-- Product knowledge's index (docs/plans/product-knowledge.md §3), in its own
-- file beside the app's database (db/knowledge-index.ts): the passages of
-- issues, comments, commits and docs, for search, made again from the log by
-- each index run (only what changed is written), so it can always be rebuilt.
-- Only product knowledge's utility processes open it, so a run's long write
-- never holds the app's database.

CREATE TABLE knowledge_passages (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  written_at INTEGER NOT NULL,
  passage    TEXT NOT NULL
) STRICT;

CREATE INDEX knowledge_passages_item ON knowledge_passages (item_id);

CREATE VIRTUAL TABLE knowledge_passage_search USING fts5 (
  passage_id UNINDEXED,
  text,
  heading,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

-- Each index run: what it was made from, and the hash of what it made.
CREATE TABLE knowledge_runs (
  id               INTEGER PRIMARY KEY,
  log_hash         TEXT NOT NULL,
  extractors_hash  TEXT NOT NULL,
  knowledge_hash   TEXT NOT NULL,
  started_at       INTEGER NOT NULL,
  finished_at      INTEGER NOT NULL,
  counts           TEXT NOT NULL
) STRICT;
