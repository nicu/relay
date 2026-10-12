-- When an entry joined its list, or was last opened: the `searched` list
-- (issues looked up in Jira from ⌘K) orders and expires by it. Other lists
-- leave it null and keep their position order.
ALTER TABLE issue_lists ADD COLUMN at INTEGER;
