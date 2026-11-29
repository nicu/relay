-- Timers as one entry per issue per day (docs/plans/playbooks.md › Timers):
-- when it was first started that day, the time it holds, and since when it
-- runs (nothing ticks: crash-safe). Starts and stops are kept behind them
-- (`timer_events`), with where each start came from. The stretches kept
-- before collapse into their issue's entry for the day they started.
CREATE TABLE timer_entries (
  id            TEXT PRIMARY KEY,
  issue_key     TEXT NOT NULL,
  day           TEXT NOT NULL,
  started_at    INTEGER NOT NULL,
  seconds       INTEGER NOT NULL,
  running_since INTEGER,
  source        TEXT NOT NULL,
  started_from  TEXT,
  hidden        INTEGER NOT NULL DEFAULT 0,
  draft_id      TEXT
) STRICT;

CREATE INDEX timer_entries_day ON timer_entries (day);
CREATE INDEX timer_entries_running ON timer_entries (running_since)
  WHERE running_since IS NOT NULL;

CREATE TABLE timer_events (
  entry_id     TEXT NOT NULL,
  issue_key    TEXT NOT NULL,
  kind         TEXT NOT NULL,
  at           INTEGER NOT NULL,
  started_from TEXT
) STRICT;

CREATE INDEX timer_events_entry ON timer_events (entry_id, at);

INSERT INTO timer_entries
  (id, issue_key, day, started_at, seconds, running_since, source, started_from, hidden, draft_id)
SELECT
  'timer-' || lower(hex(randomblob(16))),
  issue_key,
  date(started_at / 1000, 'unixepoch', 'localtime') AS on_day,
  min(started_at),
  coalesce(sum((ended_at - started_at) / 1000), 0),
  max(CASE WHEN ended_at IS NULL THEN started_at END),
  'manual',
  NULL,
  min(hidden),
  max(draft_id)
FROM timers
GROUP BY issue_key, on_day;

INSERT INTO timer_events (entry_id, issue_key, kind, at, started_from)
SELECT e.id, t.issue_key, 'start', t.started_at, t.started_from
FROM timers t
JOIN timer_entries e
  ON e.issue_key = t.issue_key
  AND e.day = date(t.started_at / 1000, 'unixepoch', 'localtime');

INSERT INTO timer_events (entry_id, issue_key, kind, at, started_from)
SELECT e.id, t.issue_key, 'stop', t.ended_at, NULL
FROM timers t
JOIN timer_entries e
  ON e.issue_key = t.issue_key
  AND e.day = date(t.started_at / 1000, 'unixepoch', 'localtime')
WHERE t.ended_at IS NOT NULL;

DROP TABLE timers;
