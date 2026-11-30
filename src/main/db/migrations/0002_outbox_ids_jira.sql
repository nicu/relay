-- A comment's thread reads the local id it was written under by its Jira id
-- (issue-details.ts), so a window still holding that id finds it.
CREATE INDEX outbox_ids_jira ON outbox_ids (jira_id);
