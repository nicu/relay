-- relay.db as of the split (docs/plans/foundations.md › Phase 5): what the
-- user made, and the history only Relay keeps (Inbox's events, Activity's).
-- The 61 steps before it are legacy-migrations/, which an account made
-- before the split ran; its Jira tables are cache-schema.sql's now.

CREATE TABLE activity_events (
  id           TEXT PRIMARY KEY,
  issue_key    TEXT NOT NULL,
  type         TEXT NOT NULL,
  actor_id     TEXT,
  actor_name   TEXT,
  actor_avatar TEXT,
  at           INTEGER NOT NULL,
  payload      TEXT NOT NULL
) STRICT;

CREATE TABLE change_sets (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL,
  source_text TEXT,
  ops         TEXT NOT NULL,
  rejected    TEXT NOT NULL,
  status      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  decided_at  INTEGER,
  outcome     TEXT
) STRICT;

CREATE TABLE conversation_messages (
  id              TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
  seq             INTEGER NOT NULL,
  role            TEXT NOT NULL,
  text            TEXT NOT NULL,
  skill_id       TEXT,
  draft           TEXT,
  basis           TEXT,
  steps           TEXT,
  tool            TEXT,
  error           TEXT,
  reason          TEXT,
  created_at      INTEGER NOT NULL
, repo_question TEXT, rule TEXT, handoff TEXT, target_question TEXT) STRICT;

CREATE TABLE conversations (
  id         TEXT PRIMARY KEY,
  scope      TEXT,
  title      TEXT NOT NULL,
  repos      TEXT NOT NULL,
  context    TEXT NOT NULL,
  origin     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
, tags TEXT NOT NULL DEFAULT '[]', target TEXT) STRICT;

CREATE TABLE decisions (
  id             TEXT PRIMARY KEY,
  epic_key       TEXT NOT NULL,
  text           TEXT NOT NULL,
  decided_at     INTEGER NOT NULL,
  decided_by     TEXT,
  -- 'comment' | 'issue' | null
  source_kind    TEXT,
  source_issue   TEXT,
  source_comment TEXT,
  created_at     INTEGER NOT NULL
) STRICT;

CREATE TABLE draft_runs (
  from_day TEXT NOT NULL,
  to_day   TEXT NOT NULL,
  made_at  INTEGER NOT NULL,
  signals  TEXT NOT NULL,
  logged   TEXT NOT NULL,
  PRIMARY KEY (from_day, to_day)
) STRICT;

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

CREATE TABLE event_levels (
  event_id   TEXT PRIMARY KEY REFERENCES inbox_events (id) ON DELETE CASCADE,
  level      TEXT NOT NULL,
  rule_ids   TEXT NOT NULL,
  decided_at INTEGER NOT NULL
) STRICT;

CREATE TABLE inbox_events (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  type       TEXT NOT NULL,
  actor_id   TEXT,
  actor_name TEXT,
  actor_avatar TEXT,
  at         INTEGER NOT NULL,
  payload    TEXT NOT NULL
) STRICT;

CREATE TABLE inbox_state (
  item_id          TEXT PRIMARY KEY,
  read_through     INTEGER,
  cleared_through  INTEGER,
  cleared_at       INTEGER,
  cleared_how      TEXT,
  cleared_label    TEXT,
  cleared_text     TEXT,
  snoozed_at       INTEGER,
  snooze_until     INTEGER,
  snooze_condition TEXT
) STRICT;

CREATE TABLE issue_local_links (
  id         TEXT PRIMARY KEY,
  issue_key  TEXT NOT NULL,
  url        TEXT NOT NULL,
  title      TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE issue_seen (
  key     TEXT PRIMARY KEY,
  seen_at INTEGER NOT NULL
) STRICT;

CREATE TABLE mcp_clients (
  id               TEXT PRIMARY KEY,
  kind             TEXT NOT NULL,
  label            TEXT NOT NULL,
  created_at       INTEGER NOT NULL,
  last_used_at     INTEGER,
  reported_name    TEXT,
  reported_version TEXT
, access TEXT NOT NULL DEFAULT 'read') STRICT;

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

CREATE TABLE outbox (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  issue_key  TEXT NOT NULL,
  kind       TEXT NOT NULL,
  target     TEXT NOT NULL,
  payload    TEXT NOT NULL,
  base       TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT 'queued',
  attempts   INTEGER NOT NULL DEFAULT 0,
  next_at    INTEGER NOT NULL DEFAULT 0,
  error      TEXT,
  origin     TEXT NOT NULL,
  created_at INTEGER NOT NULL
, theirs TEXT) STRICT;

CREATE TABLE outbox_ids (
  local_id TEXT PRIMARY KEY,
  jira_id  TEXT NOT NULL
) STRICT;

CREATE TABLE release_notes (
  project    TEXT NOT NULL,
  release    TEXT NOT NULL,
  issue_key  TEXT NOT NULL,
  text       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (project, release, issue_key)
) STRICT;

CREATE TABLE rule_asks (
  id          TEXT PRIMARY KEY,
  rule_id     TEXT NOT NULL,
  issue_key   TEXT NOT NULL,
  action      TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  resolved_at INTEGER
) STRICT;

CREATE TABLE rule_matches (
  rule_id   TEXT NOT NULL,
  subject   TEXT NOT NULL,
  since     INTEGER NOT NULL,
  active    INTEGER NOT NULL,
  seen_at   INTEGER NOT NULL, keys TEXT,
  PRIMARY KEY (rule_id, subject)
) STRICT;

CREATE TABLE rule_runs (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  at       INTEGER NOT NULL,
  trigger  TEXT NOT NULL,
  source   TEXT NOT NULL,
  dry_run  INTEGER NOT NULL,
  summary  TEXT NOT NULL,
  result   TEXT NOT NULL
) STRICT;

CREATE TABLE rules (
  id         TEXT PRIMARY KEY,
  position   INTEGER NOT NULL,
  body       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
) STRICT;

CREATE TABLE "skill_defaults_removed" (
  built_in TEXT PRIMARY KEY
) STRICT;

CREATE TABLE "skills" (
  id         TEXT PRIMARY KEY,
  position   INTEGER NOT NULL,
  built_in   TEXT,
  body       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

CREATE TABLE timer_entries (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  day           TEXT NOT NULL,
  started_at    INTEGER NOT NULL,
  seconds       INTEGER NOT NULL,
  running_since INTEGER,
  source        TEXT NOT NULL,
  started_from  TEXT,
  hidden        INTEGER NOT NULL DEFAULT 0,
  draft_id      TEXT
) STRICT;

CREATE TABLE timer_events (
  entry_id     TEXT NOT NULL,
  issue_key    TEXT NOT NULL,
  kind         TEXT NOT NULL,
  at           INTEGER NOT NULL,
  started_from TEXT
) STRICT;

CREATE TABLE triage_dismissed (
  issue_key TEXT NOT NULL,
  kind      TEXT NOT NULL,
  value     TEXT NOT NULL,
  label     TEXT NOT NULL DEFAULT '',
  at        INTEGER NOT NULL,
  PRIMARY KEY (issue_key, kind, value)
) STRICT;

CREATE TABLE worklog_drafts (
  id         TEXT PRIMARY KEY,
  day        TEXT NOT NULL,
  issue_key  TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  seconds    INTEGER NOT NULL,
  carried    INTEGER NOT NULL,
  reason     TEXT NOT NULL
, evidence TEXT NOT NULL DEFAULT '[]', pinned INTEGER NOT NULL DEFAULT 0) STRICT;

CREATE INDEX activity_events_at ON activity_events (at);

CREATE INDEX change_sets_status ON change_sets (status, created_at);

CREATE INDEX conversation_messages_order
  ON conversation_messages (conversation_id, seq);

CREATE INDEX decisions_epic ON decisions (epic_key, decided_at);

CREATE INDEX error_log_issue ON error_log (issue_key) WHERE issue_key IS NOT NULL;

CREATE INDEX error_log_last_at ON error_log (last_at);

CREATE INDEX error_log_ref ON error_log (ref) WHERE ref IS NOT NULL;

CREATE INDEX inbox_events_issue ON inbox_events (issue_key, at);

CREATE INDEX issue_local_links_issue ON issue_local_links (issue_key, created_at);

CREATE INDEX mcp_requests_status ON mcp_requests (status, created_at);

CREATE INDEX notifications_at ON notifications (at);

CREATE INDEX outbox_issue ON outbox (issue_key, id);

CREATE INDEX timer_entries_day ON timer_entries (day);

CREATE INDEX timer_entries_running ON timer_entries (running_since)
  WHERE running_since IS NOT NULL;

CREATE INDEX timer_events_entry ON timer_events (entry_id, at);

CREATE INDEX worklog_drafts_day ON worklog_drafts (day);
