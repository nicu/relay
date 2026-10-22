-- Timesheet drafts are made from issues only: drafts of commits naming no
-- issue (an earlier build made them) go.
DELETE FROM worklog_drafts WHERE issue_key = '';
