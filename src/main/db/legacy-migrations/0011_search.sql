-- Full-text search over stored issues (docs/data-layer.md › Search): one row
-- per issue, keyed by its Jira id, with its key, summary, description and
-- comments. Porter stemming: "locations" finds "location".
CREATE VIRTUAL TABLE issue_search USING fts5 (
  key,
  summary,
  description,
  comments,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

-- What one issue's search row holds, built from the stored tables. Comments
-- read "Author: body", oldest first.
CREATE VIEW issue_search_source AS
SELECT
  CAST(i.id AS INTEGER) AS rowid,
  i.key AS key,
  i.summary AS summary,
  coalesce(d.description_md, '') AS description,
  coalesce(
    (
      SELECT group_concat(line, char(10, 10))
        FROM (
          SELECT coalesce(c.author_name || ': ', '') || c.body_md AS line
            FROM issue_comments c
           WHERE c.issue_key = i.key
           ORDER BY c.created_at, c.id
        )
    ),
    ''
  ) AS comments
FROM issues i
LEFT JOIN issue_details d ON d.key = i.key;

-- Issues whose row is out of date. Triggers only mark them, so replacing a
-- long thread rebuilds the row once; the next search catches up first.
CREATE TABLE issue_search_dirty (
  key TEXT PRIMARY KEY
) STRICT;

CREATE TRIGGER issue_search_issue_insert AFTER INSERT ON issues BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (NEW.key);
END;

CREATE TRIGGER issue_search_issue_update AFTER UPDATE OF id, key, summary ON issues
WHEN OLD.id IS NOT NEW.id OR OLD.key IS NOT NEW.key OR OLD.summary IS NOT NEW.summary
BEGIN
  DELETE FROM issue_search WHERE rowid = CAST(OLD.id AS INTEGER);
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (NEW.key);
END;

-- A dropped issue leaves at once: nothing is left to rebuild it from.
CREATE TRIGGER issue_search_issue_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_search WHERE rowid = CAST(OLD.id AS INTEGER);
END;

CREATE TRIGGER issue_search_details_insert AFTER INSERT ON issue_details BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (NEW.key);
END;

CREATE TRIGGER issue_search_details_update AFTER UPDATE ON issue_details
WHEN OLD.description_md IS NOT NEW.description_md OR OLD.key IS NOT NEW.key
BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (OLD.key), (NEW.key);
END;

CREATE TRIGGER issue_search_details_delete AFTER DELETE ON issue_details BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (OLD.key);
END;

CREATE TRIGGER issue_search_comment_insert AFTER INSERT ON issue_comments BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (NEW.issue_key);
END;

CREATE TRIGGER issue_search_comment_update AFTER UPDATE ON issue_comments
WHEN OLD.body_md IS NOT NEW.body_md
  OR OLD.author_name IS NOT NEW.author_name
  OR OLD.issue_key IS NOT NEW.issue_key
BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key)
  VALUES (OLD.issue_key), (NEW.issue_key);
END;

CREATE TRIGGER issue_search_comment_delete AFTER DELETE ON issue_comments BEGIN
  INSERT OR IGNORE INTO issue_search_dirty (key) VALUES (OLD.issue_key);
END;

-- Issues stored before this migration.
INSERT INTO issue_search (rowid, key, summary, description, comments)
SELECT rowid, key, summary, description, comments FROM issue_search_source;
