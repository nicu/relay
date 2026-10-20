-- Rich-text custom fields (Jira "Paragraph" fields such as Testing
-- Instructions) kept with each issue's details (docs/data-layer.md ›
-- Rich-text fields), so they move, prune and clear with them.
-- rich_fields: JSON `{ "customfield_…": { "md": …, "adf": … } }`, the values
-- of the site's rich-text fields as last read (local edits applied over them).
-- field_screen: JSON `[{ "id", "name" }]`, those on the issue's edit screen
-- (editmeta), in its order; NULL until read.
ALTER TABLE issue_details ADD COLUMN rich_fields TEXT;
ALTER TABLE issue_details ADD COLUMN field_screen TEXT;
