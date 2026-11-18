-- Where a timer's stretch was started from (the sidebar, an issue's header,
-- a menu, ⌘K, MCP…), so a start nobody meant can be traced
-- (docs/plans/playbooks.md › Timers).
ALTER TABLE timers ADD COLUMN started_from TEXT;
