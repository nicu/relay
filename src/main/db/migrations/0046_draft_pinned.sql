-- A timesheet draft the user moved or resized: generating again keeps it,
-- and Auto-fit Drafts works the day's other drafts around it
-- (shared/timesheet.ts › fitDay).
ALTER TABLE worklog_drafts ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
