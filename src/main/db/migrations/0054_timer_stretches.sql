-- Timers' stretches (docs/plans/playbooks.md › Timers): taken off the
-- sidebar with × (`hidden`), and the timesheet draft their time went into
-- (`draft_id`), so Prepare worklogs never counts a stretch twice.
ALTER TABLE timers ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE timers ADD COLUMN draft_id TEXT;
