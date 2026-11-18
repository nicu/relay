// Timers (docs/plans/playbooks.md › Timers): the `timers` store (today's
// entries, for the sidebar's Timers section) and the `timer.*` commands,
// each taking explicit targets, over the local-only `timer*` mutations. A
// change from a window is the user's own action, an undo step; MCP and
// automation aren't recorded. Nothing reaches Jira. An entry still running
// past midnight is split there (at launch, then each minute).

import {
  addDays,
  roundToStep,
  startOfWeek,
  workingHoursPerDay,
} from '../../shared/calendar';
import { daysOverWorkday } from '../../shared/timesheet';
import { topics, type Topic } from '../../shared/data/topics';
import {
  dayOf,
  isRunning,
  newTimerId,
  rolledOver,
  type ShownTimer,
  type TimerOrigin,
  type TimerSource,
  type TimersState,
} from '../../shared/timers';
import type { AppContext } from '../core/context';
import type { TimerRepository } from '../db/timers';
import type { WorklogDraftRepository } from '../db/worklog-drafts';
import type { WorklogRepository } from '../db/worklogs';
import type { Write } from '../data/mutations';

export function registerTimers(
  context: AppContext,
  deps: {
    write: Write;
    timers: TimerRepository;
    /** Stored issues' summaries by key (missing: not stored). */
    summaries: (keys: string[]) => Map<string, string>;
    onChanged: (listener: (topics: Topic[]) => void) => void;
    /** Announces timers changed outside a mutation (a split at midnight). */
    changed: (topics: Topic[]) => void;
    /** Timesheet drafts and the user's worklogs, for accepting's checks. */
    drafts: Pick<WorklogDraftRepository, 'byIds'>;
    worklogs: Pick<WorklogRepository, 'week'>;
  },
) {
  const { commands, stores } = context;
  const { write, timers } = deps;

  const state = (): TimersState => {
    const day = dayOf(Date.now());
    const today = timers.between(day, addDays(day, 1));
    // Running from an earlier day (before its split): shown too.
    const running = timers.running().filter((entry) => entry.day !== day);
    const entries = [...today, ...running];
    const summaries = deps.summaries([
      ...new Set(entries.map((entry) => entry.issueKey)),
    ]);
    return {
      day,
      entries: entries.map((entry): ShownTimer => ({
        ...entry,
        summary: summaries.get(entry.issueKey) ?? '',
      })),
    };
  };

  /** Entries running past midnight, split there: crash-safe, so at launch too. */
  const rollOver = () => {
    const split = timers
      .running()
      .flatMap((entry) => rolledOver(entry, Date.now(), newTimerId) ?? []);
    if (split.length === 0) return false;
    timers.put(split);
    deps.changed([topics.timers(), topics.drafts()]);
    return true;
  };

  rollOver();
  stores.define('timers', state());
  // Timers change, or an issue's summary does.
  deps.onChanged((changed) => {
    const shown = new Set(
      stores.get('timers').entries.map((entry) => `issue:${entry.issueKey}`),
    );
    if (changed.some((topic) => topic === 'timers' || shown.has(topic))) {
      stores.set('timers', state());
    }
  });
  // A new day: entries split at midnight, yesterday's leave the sidebar.
  context.scope.interval(() => {
    const split = rollOver();
    if (split || stores.get('timers').day !== dayOf(Date.now())) {
      stores.set('timers', state());
    }
  }, 60_000);

  const sourceOf = (
    source: TimerSource | undefined,
    origin: { window?: unknown },
  ): TimerSource => source ?? (origin.window ? 'manual' : 'agent');

  /** Where a start came from: as said, else a window's, else unknown. */
  const fromOf = (
    from: TimerOrigin | undefined,
    origin: { window?: unknown },
  ): TimerOrigin | undefined => from ?? (origin.window ? 'window' : undefined);

  const runningOn = (keys: readonly string[]) => {
    const wanted = new Set(keys.map((key) => key.toUpperCase()));
    return timers.running().filter((entry) => wanted.has(entry.issueKey));
  };

  /** The issue's running entry after a start, or its entry for today. */
  const entryOf = (key: string) =>
    runningOn([key])[0] ??
    timers.onDay(key.toUpperCase(), dayOf(Date.now())).at(-1);

  commands.handle('timer.start', ({ key, startedAt, source, from }, origin) => {
    const already = runningOn([key])[0];
    if (already) return { id: already.id, started: false };
    write(
      'timerStart',
      {
        id: newTimerId(),
        key,
        at: startedAt,
        source: sourceOf(source, origin),
        from: fromOf(from, origin),
      },
      { record: !!origin.window },
    );
    return { id: entryOf(key)?.id ?? '', started: true };
  });

  commands.handle('timer.switch', ({ key, source, from }, origin) => {
    write(
      'timerStart',
      {
        id: newTimerId(),
        key,
        source: sourceOf(source, origin),
        from: fromOf(from, origin),
        stopOthers: true,
      },
      { record: !!origin.window },
    );
    return { id: entryOf(key)?.id ?? '' };
  });

  commands.handle('timer.stop', ({ ids, key, keys, at }, origin) => {
    const stopping = [
      ...(ids ?? []),
      ...runningOn([...(key ? [key] : []), ...(keys ?? [])]).map(
        (entry) => entry.id,
      ),
    ];
    if (!stopping.length) return { stopped: 0 };
    write(
      'timerStop',
      { ids: [...new Set(stopping)], at },
      { record: !!origin.window },
    );
    return { stopped: new Set(stopping).size };
  });

  commands.handle('timer.stopAll', (_params, origin) => {
    const ids = timers.running().map((entry) => entry.id);
    if (ids.length) write('timerStop', { ids }, { record: !!origin.window });
    return { stopped: ids.length };
  });

  commands.handle('timer.adjust', (params, origin) => {
    write('timerAdjust', params, { record: !!origin.window });
  });

  commands.handle('timer.discard', ({ ids }, origin) => {
    write('timerDiscard', { ids }, { record: !!origin.window });
  });

  commands.handle('timer.hide', ({ key }, origin) => {
    write('timerHide', { key }, { record: !!origin.window });
  });

  commands.handle('timer.add', ({ key, startedAt, seconds }, origin) => {
    const id = newTimerId();
    write(
      'timerAdd',
      { id, key, startedAt, seconds },
      { record: !!origin.window },
    );
    return { id: entryOf(key)?.id ?? id };
  });

  // Accepting (drafts and timers' entries), in two steps: rounded and
  // checked against each day's working hours, then logged, or the days it
  // would take past them returned, nothing logged, for the window to show.
  commands.handle('timesheet.accept', ({ ids, change, overtime }, origin) => {
    const prefs = stores.get('app.preferences');
    const step = prefs.worklogStepMinutes;
    const logs = change
      ? [change]
      : [
          ...deps.drafts.byIds(ids),
          ...timers
            .byIds(ids)
            .filter((entry) => !isRunning(entry) && entry.seconds > 0)
            .map((entry) => ({
              startedAt: entry.startedAt,
              seconds: roundToStep(entry.seconds, step),
            })),
        ];
    if (logs.length === 0) return { state: 'nothing' as const };
    if (!overtime) {
      const loggedOn = (day: string) =>
        deps.worklogs
          .week(startOfWeek(day))
          .filter((worklog) => dayOf(worklog.startedAt) === day)
          .reduce((sum, worklog) => sum + worklog.seconds, 0);
      const days = daysOverWorkday(
        logs,
        loggedOn,
        workingHoursPerDay(prefs) * 3600,
      );
      if (days.length > 0) return { state: 'over' as const, days };
    }
    write(
      'worklogDraftsAccept',
      { ids, ...(change ? { change } : {}) },
      { record: !!origin.window },
    );
    return { state: 'done' as const, count: logs.length };
  });
}
