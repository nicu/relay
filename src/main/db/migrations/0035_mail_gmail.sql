-- Gmail through its API (docs/plans/email.md › As built: Gmail). An
-- account says which provider reads it and, for Gmail, the mailbox's
-- `historyId` the next poll reads changes from. A folder is a label: its
-- `path` the label's name (what intake rules compare), `label_id` Gmail's
-- id for it. A message keeps Gmail's id in `provider_id`; its `uid` is a
-- number the folder hands out (`last_uid`), since Gmail has no UIDs.
ALTER TABLE mail_accounts ADD COLUMN provider TEXT NOT NULL DEFAULT 'imap';
ALTER TABLE mail_accounts ADD COLUMN history_id TEXT;
ALTER TABLE mail_folders ADD COLUMN label_id TEXT;
ALTER TABLE mail_messages ADD COLUMN provider_id TEXT;

CREATE INDEX mail_messages_provider ON mail_messages (account_id, provider_id);
