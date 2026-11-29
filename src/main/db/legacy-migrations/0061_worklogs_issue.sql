-- Whether the user logged time on an issue (search ranks their issues first
-- among equals, db/search.ts › WORKED_ON) read every worklog without this.
CREATE INDEX IF NOT EXISTS worklogs_issue ON worklogs (issue_key);
