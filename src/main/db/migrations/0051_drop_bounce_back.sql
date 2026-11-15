-- Bounce-back is gone (docs/plans/product-knowledge.md › 10): its built-in
-- rule, and what it held in Inbox. A rule of the user's that used its
-- condition is turned off as it's read (normalize.ts, RETIRED_CONDITION).
DELETE FROM rule_matches WHERE rule_id = 'builtin-bounce-back';
DELETE FROM rules WHERE id = 'builtin-bounce-back';
