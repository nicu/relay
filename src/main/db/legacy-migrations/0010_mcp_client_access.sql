-- What each MCP client may do, within the server's mode (docs/mcp-server.md):
-- `read` or `read-write`. Existing clients start read-only; the user widens
-- them one by one in Settings.
ALTER TABLE mcp_clients ADD COLUMN access TEXT NOT NULL DEFAULT 'read';
