-- The error log (docs/data-layer.md › Error log): every error the app met,
-- newest first on the Errors page, kept for `keepDays`. Written by
-- `context.errors.record` only, with secrets redacted before they get here.
-- `ref` names what it's about (`outbox:12`, `sync:inbox`, `plugin:csv`) so the
-- same error again bumps `count` and a later success sets `resolution`.
CREATE TABLE error_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  at          INTEGER NOT NULL,
  last_at     INTEGER NOT NULL,
  count       INTEGER NOT NULL DEFAULT 1,
  source      TEXT NOT NULL,
  issue_key   TEXT,
  command     TEXT,
  ref         TEXT,
  message     TEXT NOT NULL,
  details     TEXT NOT NULL DEFAULT '{}',
  resolution  TEXT,
  resolved_at INTEGER,
  seen        INTEGER NOT NULL DEFAULT 0
) STRICT;

CREATE INDEX error_log_last_at ON error_log (last_at);
CREATE INDEX error_log_ref ON error_log (ref) WHERE ref IS NOT NULL;
CREATE INDEX error_log_issue ON error_log (issue_key) WHERE issue_key IS NOT NULL;
