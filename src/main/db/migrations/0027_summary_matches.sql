-- A summary rule's item (docs/rules.md › Engine): the issues its slot
-- matched, as a JSON array of keys. Null on state and day rules' matches.
ALTER TABLE rule_matches ADD COLUMN keys TEXT;
