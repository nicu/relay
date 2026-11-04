-- One chat per window, about what it tags (docs/assistant.md › Conversations):
-- a conversation has no issue of its own any more. The prototype's chats go
-- (nobody kept them), and with them `issue_key`.
-- `tags`: the issue keys its user messages name, first named first (JSON
-- array, kept up to date on each user message: `ConversationFilter.mentions`).
-- `target`: the issue a recipe, a draft or the code search is for, once
-- picked among several tags. `target_question`: "Which issue is this for?"
-- on a `system` message (JSON, shared/conversations.ts › TargetQuestion).
DELETE FROM conversation_messages;
DELETE FROM conversations;

DROP INDEX conversations_issue;
ALTER TABLE conversations DROP COLUMN issue_key;
ALTER TABLE conversations ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE conversations ADD COLUMN target TEXT;

ALTER TABLE conversation_messages ADD COLUMN target_question TEXT;
