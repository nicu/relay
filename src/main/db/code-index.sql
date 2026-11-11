-- The code index (docs/plans/code-index.md), in its own file beside the
-- app's database (db/code-index.ts): facts parsed from the linked
-- repositories at HEAD and the graph built from them. Rebuildable from git,
-- so a schema it doesn't match is dropped and made again. Only the code
-- index's utility processes write it; the Assistant's reads it read-only.

-- Each file's facts, by git blob: a file that didn't change isn't parsed again.
CREATE TABLE code_blobs (
  blob     TEXT NOT NULL,
  grammar  TEXT NOT NULL,
  -- The detectors' hash when it was parsed: new detectors parse again.
  version  TEXT NOT NULL,
  facts    TEXT NOT NULL,
  PRIMARY KEY (blob, grammar)
) STRICT;

-- The repositories indexed, and the commit each was read at.
CREATE TABLE code_repos (
  name  TEXT PRIMARY KEY,
  path  TEXT NOT NULL,
  head  TEXT NOT NULL
) STRICT;

-- Each indexed file at HEAD.
CREATE TABLE code_files (
  repo  TEXT NOT NULL,
  path  TEXT NOT NULL,
  blob  TEXT NOT NULL,
  PRIMARY KEY (repo, path)
) STRICT;

-- The graph (src/shared/code/types.ts › CodeNode, CodeEdge).
CREATE TABLE code_nodes (
  id           TEXT PRIMARY KEY,
  kind         TEXT NOT NULL,
  label        TEXT NOT NULL,
  name         TEXT,
  repo         TEXT,
  path         TEXT,
  line         INTEGER,
  end_line     INTEGER,
  symbol_kind  TEXT,
  signature    TEXT,
  doc          TEXT,
  exported     INTEGER
) STRICT;

CREATE INDEX code_nodes_name ON code_nodes (name);
CREATE INDEX code_nodes_kind ON code_nodes (kind, repo);

CREATE TABLE code_edges (
  from_id  TEXT NOT NULL,
  to_id    TEXT NOT NULL,
  kind     TEXT NOT NULL,
  method   TEXT NOT NULL,
  at_file  TEXT,
  at_line  INTEGER
) STRICT;

CREATE INDEX code_edges_from ON code_edges (from_id, kind);
CREATE INDEX code_edges_to ON code_edges (to_id, kind);

-- Symbols for search: names split into words (`orderTotal` → `order total`),
-- signatures and doc comments.
CREATE VIRTUAL TABLE code_search USING fts5 (
  node_id UNINDEXED,
  words,
  signature,
  doc,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

-- Each index run.
CREATE TABLE code_runs (
  id           INTEGER PRIMARY KEY,
  -- The repositories and heads it read, and the detectors: unchanged, nothing runs.
  inputs       TEXT NOT NULL,
  started_at   INTEGER NOT NULL,
  finished_at  INTEGER NOT NULL,
  files        INTEGER NOT NULL,
  parsed       INTEGER NOT NULL,
  symbols      INTEGER NOT NULL,
  edges        INTEGER NOT NULL,
  routes       INTEGER NOT NULL
) STRICT;
