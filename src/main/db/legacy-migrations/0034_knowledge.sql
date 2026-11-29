-- Product knowledge (removed Nov 19; 0057 drops these). `knowledge_items`
-- is the log: every version of every item a source gave, appended when its
-- content changes, never edited. `knowledge_corrections` is what the user
-- changed. The index made of those two was kept in a file of its own.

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

