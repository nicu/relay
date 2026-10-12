-- Writes an MCP client asked for while "Ask before write tools" is on
-- (docs/mcp-server.md › Modes and approval). Local only. `args` is the tool's
-- validated input; `call` is the mutation or main command it resolved to, run
-- as is when the user approves. `result` is JSON once approved.
CREATE TABLE mcp_requests (
  id           TEXT PRIMARY KEY,
  client_id    TEXT NOT NULL,
  client_label TEXT NOT NULL,
  tool         TEXT NOT NULL,
  args         TEXT NOT NULL,
  call         TEXT NOT NULL,
  summary      TEXT NOT NULL,
  status       TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  decided_at   INTEGER,
  result       TEXT,
  error        TEXT
) STRICT;

CREATE INDEX mcp_requests_status ON mcp_requests (status, created_at);
