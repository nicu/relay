-- MCP clients (docs/mcp-server.md), the app's: one token each in the OS
-- credential store, whichever account is shown. `access` is what the client
-- may do in each account, a JSON object by account key
-- (docs/plans/multi-account.md › MCP): an account it isn't in is `off`.
CREATE TABLE mcp_clients (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL,
  label            TEXT NOT NULL,
  access           TEXT NOT NULL DEFAULT '{}',
  created_at       INTEGER NOT NULL,
  last_used_at     INTEGER,
  reported_name    TEXT,
  reported_version TEXT
) STRICT;
