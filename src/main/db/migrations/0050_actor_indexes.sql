-- Who did what last, by person (Inbox's Waiting on someone quiet reads it on
-- every rules run): without these, each read scanned every stored event.
CREATE INDEX IF NOT EXISTS inbox_events_actor ON inbox_events (actor_id, at);
CREATE INDEX IF NOT EXISTS activity_events_actor ON activity_events (actor_id, at);
CREATE INDEX IF NOT EXISTS issue_comments_author ON issue_comments (author_id, created_at);
