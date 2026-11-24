-- Lookups by project, epic and parent (a project's or an epic's page, an
-- issue's subtasks, pruning) and by issue in the lists (which lists hold
-- an issue, what a dropped issue cascades to) read every row without these.
CREATE INDEX IF NOT EXISTS issues_project_key ON issues (project_key);
CREATE INDEX IF NOT EXISTS issues_epic_key ON issues (epic_key);
CREATE INDEX IF NOT EXISTS issues_parent_key ON issues (parent_key);
CREATE INDEX IF NOT EXISTS issue_lists_issue_key ON issue_lists (issue_key);
