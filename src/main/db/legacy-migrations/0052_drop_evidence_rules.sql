-- Possible regression, Waiting on someone quiet, Blocker done and Waiting on
-- another team are gone (docs/rules.md): their built-in rules, what they
-- held in Inbox, and the regressions marked Not related. A rule of the
-- user's that used one of their conditions is turned off as it's read
-- (normalize.ts, RETIRED_CONDITION).
DELETE FROM rule_matches
 WHERE rule_id IN ('builtin-blocker-done', 'builtin-other-team', 'builtin-quiet-reviewer');
DELETE FROM rules
 WHERE id IN ('builtin-blocker-done', 'builtin-other-team', 'builtin-quiet-reviewer');
DROP TABLE IF EXISTS evidence_dismissals;
-- Who did what last, by person: only Waiting on someone quiet read it.
DROP INDEX IF EXISTS inbox_events_actor;
DROP INDEX IF EXISTS activity_events_actor;
DROP INDEX IF EXISTS issue_comments_author;
