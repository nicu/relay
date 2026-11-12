-- Captures (fragments of emails and chats sent to Relay) were dropped. A
-- database that ran 0041_captures keeps that record; this removes its table,
-- the captures saved to product knowledge's log and the errors they logged.
DROP INDEX IF EXISTS captures_created;
DROP INDEX IF EXISTS captures_issue;
DROP TABLE IF EXISTS captures;
DELETE FROM knowledge_items WHERE kind = 'capture';
DELETE FROM error_log WHERE source = 'capture';
