-- Field edits (docs/data-layer.md › Outbox): Jira's value when an op was
-- found in conflict, kept so "Keep mine" can push over exactly that; and
-- what a description holds that the app's Markdown can't write back.
ALTER TABLE outbox ADD COLUMN theirs TEXT;
ALTER TABLE issue_details ADD COLUMN description_lossy TEXT;
