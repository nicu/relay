-- App-wide settings (docs/plans/multi-account.md › Preferences): the theme,
-- the preferences that are the same whichever account is shown, update
-- notices. Values are JSON, as in an account's own settings table.
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;
