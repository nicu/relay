-- A rule the Assistant proposed, on its answer (docs/assistant.md › Rules):
-- JSON (shared/conversations.ts › MessageRule).
ALTER TABLE conversation_messages ADD COLUMN rule TEXT;
