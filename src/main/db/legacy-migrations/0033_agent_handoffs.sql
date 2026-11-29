-- A conversation handed to an outside AI app, on a `system` message
-- (docs/open-in-apps.md): JSON (shared/conversations.ts › AgentHandoff).
ALTER TABLE conversation_messages ADD COLUMN handoff TEXT;
