-- Doc sources (product knowledge, removed Nov 19). `project_docs`: the docs a
-- project lists, in Relay only (an issue's and an epic's are its web
-- links). `doc_fetches`: each doc's last fetch, by its address; the
-- snapshots themselves are in the knowledge log (`doc:<url>` items).

CREATE TABLE project_docs (
  id          TEXT PRIMARY KEY,
  project_key TEXT NOT NULL,
  url         TEXT NOT NULL,
  title       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  UNIQUE (project_key, url)
) STRICT;

CREATE TABLE doc_fetches (
  url      TEXT PRIMARY KEY,
  -- 'ok' | 'failed' | 'unsupported' | 'recorded'
  status   TEXT NOT NULL,
  tried_at INTEGER NOT NULL,
  error    TEXT
) STRICT;
