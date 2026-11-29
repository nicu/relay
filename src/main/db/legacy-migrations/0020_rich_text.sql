-- Jira's rich text (ADF, JSON) beside its Markdown, so the editor edits
-- what Jira has and nothing is lost on the way back (docs/data-layer.md ›
-- Rich text). Null until the issue or comment is read again.
ALTER TABLE issue_details ADD COLUMN description_adf TEXT;
ALTER TABLE issue_comments ADD COLUMN body_adf TEXT;
