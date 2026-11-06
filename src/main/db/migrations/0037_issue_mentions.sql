-- Backlinks (docs/data-layer.md › Mentions): every stored place whose text
-- names an issue's key. One row per key a place names: `source_key` the
-- issue whose text it is, `source_kind` where in it (`description`,
-- `comment`, `field`), `source_id` which one (the comment's id, the field's
-- id; '' for the description), `offset` where the key first appears in that
-- text (its Markdown, as search reads it).
CREATE TABLE issue_mentions (
  key TEXT NOT NULL,
  source_key TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  source_id TEXT NOT NULL,
  offset INTEGER NOT NULL,
  PRIMARY KEY (key, source_key, source_kind, source_id)
) STRICT;

CREATE INDEX issue_mentions_source ON issue_mentions (source_key);

-- Issues whose text changed since their rows were made, as search's
-- (0011, 0012): triggers only mark them, and the next read rebuilds them.
CREATE TABLE issue_mentions_dirty (
  key TEXT PRIMARY KEY
) STRICT;

CREATE TRIGGER issue_mentions_issue_insert AFTER INSERT ON issues BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

-- A renamed issue (a new issue Jira created) names its places anew.
CREATE TRIGGER issue_mentions_issue_rename AFTER UPDATE OF key ON issues
WHEN OLD.key IS NOT NEW.key
BEGIN
  DELETE FROM issue_mentions WHERE source_key = OLD.key;
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

-- A dropped issue's places go at once: nothing is left to read them from.
CREATE TRIGGER issue_mentions_issue_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_mentions WHERE source_key = OLD.key;
END;

CREATE TRIGGER issue_mentions_details_insert AFTER INSERT ON issue_details BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_details_update AFTER UPDATE ON issue_details
WHEN OLD.description_md IS NOT NEW.description_md
  OR OLD.rich_fields IS NOT NEW.rich_fields
  OR OLD.key IS NOT NEW.key
BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT k FROM (SELECT OLD.key AS k UNION SELECT NEW.key)
   WHERE k NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_details_delete AFTER DELETE ON issue_details BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT OLD.key WHERE OLD.key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_comment_insert AFTER INSERT ON issue_comments BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT NEW.issue_key
   WHERE NEW.issue_key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_comment_update AFTER UPDATE ON issue_comments
WHEN OLD.body_md IS NOT NEW.body_md
  OR OLD.issue_key IS NOT NEW.issue_key
  OR OLD.id IS NOT NEW.id
BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT k FROM (SELECT OLD.issue_key AS k UNION SELECT NEW.issue_key)
   WHERE k NOT IN (SELECT key FROM issue_mentions_dirty);
END;

CREATE TRIGGER issue_mentions_comment_delete AFTER DELETE ON issue_comments BEGIN
  INSERT INTO issue_mentions_dirty (key)
  SELECT OLD.issue_key
   WHERE OLD.issue_key NOT IN (SELECT key FROM issue_mentions_dirty);
END;

-- Issues stored before this migration.
INSERT INTO issue_mentions_dirty (key) SELECT key FROM issues;
