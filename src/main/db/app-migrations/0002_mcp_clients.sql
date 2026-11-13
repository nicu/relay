-- MCP clients (docs/mcp-server.md › Accounts), kept by the app: one token
-- each in the OS credential store. A client belongs to one Jira account, the
-- one shown when it was added (`account`, its key): it reaches that account
-- only, with its own `access`, `read` or `read-write`.
CREATE TABLE mcp_clients (
  id               TEXT PRIMARY KEY,
  account          TEXT NOT NULL,
  kind             TEXT NOT NULL,
  label            TEXT NOT NULL,
  access           TEXT NOT NULL DEFAULT 'read',
  created_at       INTEGER NOT NULL,
  last_used_at     INTEGER,
  reported_name    TEXT,
  reported_version TEXT
) STRICT;

CREATE INDEX mcp_clients_account ON mcp_clients (account, created_at);
