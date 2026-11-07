-- Who each stored issue's assignee and reporter are, out of its payload
-- (docs/data-layer.md › Mentions): the people queries read these instead of
-- parsing every issue's `raw` JSON on each read, which took hundreds of ms
-- with thousands of issues and held up main while a sync re-read them.
-- Kept by triggers, so every path that writes `raw` keeps them current.
CREATE TABLE issue_people (
  key             TEXT PRIMARY KEY,
  assignee_id     TEXT,
  assignee_name   TEXT,
  assignee_avatar TEXT,
  reporter_id     TEXT,
  reporter_name   TEXT,
  reporter_avatar TEXT
) STRICT;

-- DELETE then INSERT, not INSERT OR REPLACE: an upsert on `issues` imposes
-- its own conflict policy on the triggers it fires (0012). A payload that
-- isn't JSON is stored as it is elsewhere; here it names nobody (json_extract
-- would throw and fail the write).
CREATE TRIGGER issue_people_insert AFTER INSERT ON issues BEGIN
  DELETE FROM issue_people WHERE key = NEW.key;
  INSERT INTO issue_people VALUES (
    NEW.key,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.avatarUrls."48x48"') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.avatarUrls."48x48"') END
  );
END;

CREATE TRIGGER issue_people_update AFTER UPDATE OF key, raw ON issues BEGIN
  DELETE FROM issue_people WHERE key = OLD.key OR key = NEW.key;
  INSERT INTO issue_people VALUES (
    NEW.key,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.assignee.avatarUrls."48x48"') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.accountId') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.displayName') END,
    CASE WHEN json_valid(NEW.raw) THEN json_extract(NEW.raw, '$.fields.reporter.avatarUrls."48x48"') END
  );
END;

CREATE TRIGGER issue_people_delete AFTER DELETE ON issues BEGIN
  DELETE FROM issue_people WHERE key = OLD.key;
END;

INSERT INTO issue_people
SELECT key,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.assignee.accountId') END,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.assignee.displayName') END,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.assignee.avatarUrls."48x48"') END,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.reporter.accountId') END,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.reporter.displayName') END,
       CASE WHEN json_valid(raw) THEN json_extract(raw, '$.fields.reporter.avatarUrls."48x48"') END
  FROM issues;
