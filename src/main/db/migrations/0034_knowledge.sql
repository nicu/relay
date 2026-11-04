-- Product knowledge (docs/plans/product-knowledge.md). `knowledge_items`
-- is the log: every version of every item a source gave, appended when its
-- content changes, never edited. `knowledge_corrections` is what the user
-- changed. Every other table is a projection of those two, replaced whole
-- by each index run, so it can always be rebuilt.

CREATE TABLE knowledge_items (
  id          TEXT NOT NULL,
  version     INTEGER NOT NULL,
  source      TEXT NOT NULL,
  kind        TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  ingested_at INTEGER NOT NULL,
  hash        TEXT NOT NULL,
  -- The whole SourceItem as JSON.
  item        TEXT NOT NULL,
  PRIMARY KEY (id, version)
) STRICT;

CREATE INDEX knowledge_items_kind ON knowledge_items (kind);

CREATE TABLE knowledge_corrections (
  id   TEXT PRIMARY KEY,
  at   INTEGER NOT NULL,
  by   TEXT NOT NULL,
  body TEXT NOT NULL
) STRICT;

CREATE TABLE knowledge_concepts (
  id      TEXT PRIMARY KEY,
  name    TEXT NOT NULL,
  state   TEXT NOT NULL,
  concept TEXT NOT NULL
) STRICT;

-- Every name and alias of a concept, folded (`conceptKey`), for lookups.
CREATE TABLE knowledge_concept_terms (
  term       TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  PRIMARY KEY (term, concept_id)
) STRICT;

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

CREATE TABLE knowledge_mentions (
  passage_id TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  start      INTEGER NOT NULL,
  end        INTEGER NOT NULL,
  PRIMARY KEY (passage_id, start, end, concept_id)
) STRICT;

CREATE INDEX knowledge_mentions_concept ON knowledge_mentions (concept_id);

CREATE TABLE knowledge_statements (
  id         TEXT PRIMARY KEY,
  passage_id TEXT NOT NULL,
  statement  TEXT NOT NULL
) STRICT;

CREATE INDEX knowledge_statements_passage ON knowledge_statements (passage_id);

CREATE TABLE knowledge_statement_concepts (
  statement_id TEXT NOT NULL,
  concept_id   TEXT NOT NULL,
  role         TEXT NOT NULL,
  PRIMARY KEY (statement_id, concept_id, role)
) STRICT;

CREATE INDEX knowledge_statement_concepts_concept ON knowledge_statement_concepts (concept_id);

CREATE TABLE knowledge_code (
  id       TEXT PRIMARY KEY,
  item_id  TEXT NOT NULL,
  repo     TEXT NOT NULL,
  rev      TEXT NOT NULL,
  path     TEXT NOT NULL,
  kind     TEXT NOT NULL,
  evidence TEXT NOT NULL
) STRICT;

CREATE TABLE knowledge_code_concepts (
  code_id    TEXT NOT NULL,
  concept_id TEXT NOT NULL,
  PRIMARY KEY (code_id, concept_id)
) STRICT;

CREATE INDEX knowledge_code_concepts_concept ON knowledge_code_concepts (concept_id);

-- Each index run: what it was made from, and the hash of what it made.
CREATE TABLE knowledge_runs (
  id               INTEGER PRIMARY KEY,
  log_hash         TEXT NOT NULL,
  extractors_hash  TEXT NOT NULL,
  corrections_hash TEXT NOT NULL,
  knowledge_hash   TEXT NOT NULL,
  started_at       INTEGER NOT NULL,
  finished_at      INTEGER NOT NULL,
  counts           TEXT NOT NULL
) STRICT;
