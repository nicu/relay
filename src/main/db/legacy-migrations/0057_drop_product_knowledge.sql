-- Product knowledge is gone (Nov 19): its source log, doc sources and the
-- git rule conditions' built-ins. A rule of the user's that used one of
-- those conditions is turned off as it's read (normalize.ts,
-- RETIRED_CONDITION). knowledge.db and embeddings.db beside the database
-- are deleted on open (accounts.ts).
DELETE FROM rule_matches
 WHERE rule_id IN ('builtin-release-at-risk', 'builtin-merged-not-moved', 'builtin-done-not-merged');
DELETE FROM rules
 WHERE id IN ('builtin-release-at-risk', 'builtin-merged-not-moved', 'builtin-done-not-merged');
DROP INDEX IF EXISTS knowledge_items_kind;
DROP TABLE IF EXISTS knowledge_items;
DROP TABLE IF EXISTS knowledge_corrections;
DROP TABLE IF EXISTS doc_fetches;
DROP TABLE IF EXISTS project_docs;
