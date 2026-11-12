-- Data that was written and never read. Rule hits (each rule match, kept for
-- a Runs tab that was never built) are no longer stored. Product knowledge's
-- log keeps an item's latest version only, but every version of a doc (what
-- it said before): the earlier versions it had kept go.
DROP INDEX IF EXISTS rule_hits_rule;
DROP TABLE IF EXISTS rule_hits;
DELETE FROM knowledge_items
WHERE kind != 'doc.page'
  AND version < (
    SELECT MAX(version) FROM knowledge_items AS latest
    WHERE latest.id = knowledge_items.id
  );
