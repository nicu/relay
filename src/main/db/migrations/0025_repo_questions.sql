-- A repository question on a `system` message (docs/assistant.md ›
-- Repositories): JSON (shared/conversations.ts › RepoQuestion).
ALTER TABLE conversation_messages ADD COLUMN repo_question TEXT;
