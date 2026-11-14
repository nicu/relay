-- Evidence the user turned down (docs/plans/product-knowledge.md › 10): a
-- possible regression marked Not related, so it isn't suggested again. Local
-- only, written by main; nothing reaches Jira. `kind` names the evidence
-- ('regression'), `issue_key` the issue it was shown on, `other_key` the issue
-- it named.
CREATE TABLE evidence_dismissals (
  kind         TEXT NOT NULL,
  issue_key    TEXT NOT NULL,
  other_key    TEXT NOT NULL,
  dismissed_at INTEGER NOT NULL,
  PRIMARY KEY (kind, issue_key, other_key)
) STRICT;
