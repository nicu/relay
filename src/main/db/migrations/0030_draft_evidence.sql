-- The signals each timesheet draft was made from, as JSON
-- (`DraftEvidence[]`, shared/timesheet.ts), for the side panel's "why".
ALTER TABLE worklog_drafts ADD COLUMN evidence TEXT NOT NULL DEFAULT '[]';
