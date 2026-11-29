-- MCP clients (docs/mcp-server.md). Each client's token lives in the OS
-- credential store (`mcp.client.<id>`), never here.
CREATE TABLE mcp_clients (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL,
  label            TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  last_used_at     INTEGER,
  reported_name    TEXT,
  reported_version TEXT
) STRICT;
