-- Non-secret app settings (client ID, connected site, account, theme).
-- Values are JSON. Secrets live in the OS credential store, never here.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
