-- The search triggers (0011) marked issues with INSERT OR IGNORE, but an
-- upsert (INSERT … ON CONFLICT DO UPDATE) imposes its own conflict policy on
-- the triggers it fires, so re-marking an issue already marked failed with
-- "UNIQUE constraint failed: issue_search_dirty.key" and rolled back the
-- sync. They now add only keys not yet marked, so nothing can conflict.

DROP TRIGGER issue_search_issue_insert;
DROP TRIGGER issue_search_issue_update;
DROP TRIGGER issue_search_details_insert;
DROP TRIGGER issue_search_details_update;
DROP TRIGGER issue_search_details_delete;
DROP TRIGGER issue_search_comment_insert;
DROP TRIGGER issue_search_comment_update;
DROP TRIGGER issue_search_comment_delete;

CREATE TRIGGER issue_search_issue_insert AFTER INSERT ON issues BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_issue_update AFTER UPDATE OF id, key, summary ON issues
WHEN OLD.id IS NOT NEW.id OR OLD.key IS NOT NEW.key OR OLD.summary IS NOT NEW.summary
BEGIN
  DELETE FROM issue_search WHERE rowid = CAST(OLD.id AS INTEGER);
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_details_insert AFTER INSERT ON issue_details BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.key WHERE NEW.key NOT IN (SELECT key FROM issue_search_dirty);
END;

-- UNION drops the second key when it's the same as the first.
CREATE TRIGGER issue_search_details_update AFTER UPDATE ON issue_details
WHEN OLD.description_md IS NOT NEW.description_md OR OLD.key IS NOT NEW.key
BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT k FROM (SELECT OLD.key AS k UNION SELECT NEW.key)
   WHERE k NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_details_delete AFTER DELETE ON issue_details BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT OLD.key WHERE OLD.key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_comment_insert AFTER INSERT ON issue_comments BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT NEW.issue_key
   WHERE NEW.issue_key NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_comment_update AFTER UPDATE ON issue_comments
WHEN OLD.body_md IS NOT NEW.body_md
  OR OLD.author_name IS NOT NEW.author_name
  OR OLD.issue_key IS NOT NEW.issue_key
BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT k FROM (SELECT OLD.issue_key AS k UNION SELECT NEW.issue_key)
   WHERE k NOT IN (SELECT key FROM issue_search_dirty);
END;

CREATE TRIGGER issue_search_comment_delete AFTER DELETE ON issue_comments BEGIN
  INSERT INTO issue_search_dirty (key)
  SELECT OLD.issue_key
   WHERE OLD.issue_key NOT IN (SELECT key FROM issue_search_dirty);
END;
