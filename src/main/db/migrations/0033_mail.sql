-- Mail as a source beside Jira (docs/plans/email.md): one Gmail account,
-- read through its API, keyed by account so a second one needs no rewrite.
-- Read-only: nothing here goes back to the server. The refresh token is in
-- the keychain, never here. `history_id` is the mailbox's, where the next
-- poll reads changes from.
CREATE TABLE mail_accounts (
  id            TEXT PRIMARY KEY,
  address       TEXT NOT NULL,
  history_id    TEXT,
  created_at    INTEGER NOT NULL,
  -- When the first read of the days back ended: until then nothing
  -- proposes or notifies.
  backfilled_at INTEGER
) STRICT;

-- A Gmail label. `path` is its name (what intake rules compare), `label_id`
-- Gmail's id for it (null once the label is gone). `role`: watch (read as
-- mail), sent (the user's replies, envelopes only) or off (no longer
-- watched: kept while its messages are a linked thread's stub).
CREATE TABLE mail_folders (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE,
  path       TEXT NOT NULL,
  role       TEXT NOT NULL,
  label_id   TEXT,
  synced_at  INTEGER,
  UNIQUE (account_id, path)
) STRICT;

-- One row per conversation. `subject_key` is the subject without `Re:`,
-- `Fwd:` and tags, lower case; `provider_id` Gmail's thread id. The roll-up columns from `open_action` on are the analyzer's
-- (docs/plans/text-analysis.md), null until it fills them; `gist` and
-- `refs` are JSON.
CREATE TABLE mail_threads (
  id           TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE,
  subject      TEXT NOT NULL,
  subject_key  TEXT NOT NULL,
  provider_id  TEXT,
  participants TEXT NOT NULL,
  last_at      INTEGER NOT NULL,
  open_action  TEXT,
  urgency      TEXT,
  tone         TEXT,
  due          TEXT,
  gist         TEXT,
  refs         TEXT,
  answered_at  INTEGER
) STRICT;

CREATE INDEX mail_threads_last ON mail_threads (account_id, last_at);
CREATE INDEX mail_threads_subject ON mail_threads (account_id, subject_key);
CREATE INDEX mail_threads_provider ON mail_threads (account_id, provider_id);

-- Every envelope read from a watched label, and the user's Sent replies
-- that answer a thread Relay tracks: one row per Gmail message
-- (`provider_id`), in the folder it's read from. `refs` (References),
-- `to_addrs` and `cc_addrs` are JSON; `intake` is pending, picked or
-- skipped (only picked ones get a body). `level` is where message rules
-- (`when.kind` message) put it, decided once when it is analysed:
-- `needs_me` or `hidden`, null until decided; `level_rules` the rules that
-- did (JSON). `removed_at`: gone from Gmail (or its label no longer
-- watched); such a row stays only as a linked thread's stub.
CREATE TABLE mail_messages (
  id           TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES mail_accounts (id) ON DELETE CASCADE,
  folder_id    TEXT NOT NULL REFERENCES mail_folders (id) ON DELETE CASCADE,
  provider_id  TEXT NOT NULL,
  thread_id    TEXT NOT NULL REFERENCES mail_threads (id) ON DELETE CASCADE,
  message_id   TEXT,
  in_reply_to  TEXT,
  refs         TEXT NOT NULL,
  from_name    TEXT,
  from_address TEXT,
  to_addrs     TEXT NOT NULL,
  cc_addrs     TEXT NOT NULL,
  subject      TEXT NOT NULL,
  sent_at      INTEGER NOT NULL,
  size         INTEGER,
  intake       TEXT NOT NULL,
  picked_by    TEXT,
  level        TEXT,
  level_rules  TEXT,
  removed_at   INTEGER,
  UNIQUE (account_id, provider_id)
) STRICT;

CREATE INDEX mail_messages_thread ON mail_messages (thread_id);
CREATE INDEX mail_messages_message_id ON mail_messages (message_id);
CREATE INDEX mail_messages_reply_to ON mail_messages (in_reply_to);
CREATE INDEX mail_messages_sent_at ON mail_messages (account_id, sent_at);

-- A picked message's text (plain, HTML reduced to it in main) and its
-- attachments' list (JSON: name, size, part); never their content.
CREATE TABLE mail_bodies (
  message_id  TEXT PRIMARY KEY REFERENCES mail_messages (id) ON DELETE CASCADE,
  text        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  attachments TEXT NOT NULL,
  fetched_at  INTEGER NOT NULL
) STRICT;

-- A thread's links to Jira, local only. `target_kind`: issue, epic,
-- component…; `tier` 1 links at once (`auto`), 2 and 3 wait as suggestions
-- (`confirmed` or `dismissed` by the user; dismissed ones don't come back).
-- `evidence` is JSON.
CREATE TABLE mail_links (
  thread_id   TEXT NOT NULL REFERENCES mail_threads (id) ON DELETE CASCADE,
  target_kind TEXT NOT NULL,
  target_id   TEXT NOT NULL,
  tier        INTEGER NOT NULL,
  state       TEXT NOT NULL,
  evidence    TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (thread_id, target_kind, target_id)
) STRICT;

CREATE INDEX mail_links_target ON mail_links (target_kind, target_id);
