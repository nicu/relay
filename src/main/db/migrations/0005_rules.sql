-- Rules decide what reaches Needs me (docs/rules.md). Local only: never
-- synced from Jira, exported and imported as JSON.
CREATE TABLE rules (
  id         TEXT PRIMARY KEY,
  position   INTEGER NOT NULL,
  body       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

-- Each event's level, set when it arrived (or on a re-sort): `needs_me` or
-- `hidden`, and the rules that decided it.
CREATE TABLE event_levels (
  event_id   TEXT PRIMARY KEY REFERENCES inbox_events (id) ON DELETE CASCADE,
  level      TEXT NOT NULL,
  rule_ids   TEXT NOT NULL,
  decided_at INTEGER NOT NULL
) STRICT;

-- State and day rules: while a rule holds for a subject (an issue key or an
-- ISO day). `since` changes only when it stops holding and holds again, so a
-- cleared item comes back exactly then.
CREATE TABLE rule_matches (
  rule_id   TEXT NOT NULL,
  subject   TEXT NOT NULL,
  since     INTEGER NOT NULL,
  active    INTEGER NOT NULL,
  seen_at   INTEGER NOT NULL,
  PRIMARY KEY (rule_id, subject)
) STRICT;

-- Every run, whatever started it, with its JSON result.
CREATE TABLE rule_runs (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       INTEGER NOT NULL,
  trigger  TEXT NOT NULL,
  source   TEXT NOT NULL,
  dry_run  INTEGER NOT NULL,
  summary  TEXT NOT NULL,
  result   TEXT NOT NULL
) STRICT;

-- Each time a rule matched a subject in an applied run: the editor's
-- "Last 30 days" list and the list's match counts.
CREATE TABLE rule_hits (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id  TEXT NOT NULL,
  subject  TEXT NOT NULL,
  event_id TEXT,
  at       INTEGER NOT NULL,
  run_id   INTEGER NOT NULL
) STRICT;

CREATE INDEX rule_hits_rule ON rule_hits (rule_id, at);

-- Jira actions waiting for the user: shown in Needs me until the issue
-- reaches the target or the user clears them.
CREATE TABLE rule_asks (
  id          TEXT PRIMARY KEY,
  rule_id     TEXT NOT NULL,
  issue_key   TEXT NOT NULL,
  action      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER
) STRICT;

-- Desktop notifications shown, for Notification history.
CREATE TABLE notifications (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        INTEGER NOT NULL,
  batch     INTEGER NOT NULL,
  title     TEXT NOT NULL,
  body      TEXT,
  issue_key TEXT,
  event_id  TEXT,
  rule_id   TEXT
) STRICT;

CREATE INDEX notifications_at ON notifications (at);

-- Statuses per project, for the rule editor's status picker.
CREATE TABLE project_statuses (
  project_key TEXT NOT NULL,
  status_id   TEXT NOT NULL,
  name        TEXT NOT NULL,
  category    TEXT NOT NULL,
  position    INTEGER NOT NULL,
  PRIMARY KEY (project_key, status_id)
) STRICT;
