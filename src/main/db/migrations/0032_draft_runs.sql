-- What each timesheet draft generation used, so the Timesheet can say when
-- its drafts are out of date: the range, the signals it weighed (ids, JSON)
-- and the time logged per day (JSON `{ "2026-10-05": seconds }`), which
-- accepting a draft adds to.
CREATE TABLE draft_runs (
  from_day TEXT NOT NULL,
  to_day   TEXT NOT NULL,
  made_at  INTEGER NOT NULL,
  signals  TEXT NOT NULL,
  logged   TEXT NOT NULL,
  PRIMARY KEY (from_day, to_day)
) STRICT;
