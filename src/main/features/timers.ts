// Timers (docs/plans/playbooks.md › Timers): the `timers` store (today's
// entries, for the sidebar's Timers section) and the `timer.*` commands,
// each taking explicit targets, over the local-only `timer*` mutations. A
// change from a window is the user's own action, an undo step; MCP and
// automation aren't recorded. Nothing reaches Jira. An entry still running
// past midnight is split there (at launch, then each minute).

import {
  addDays,
  clockHours,
  dayStart,
  HOUR_MS,
  roundToStep,
  startOfWeek,
  workingHoursPerDay,
  dayOf,
} from '../../shared/calendar';
import { daysOverWorkday } from '../../shared/timesheet';
import { formatClock } from '../../shared/format';
import { isEqual } from '../../shared/equal';
import {
  isRunning,
  newTimerId,
  suggestTimerEnd,
  type SuggestedEnd,
  type TimerEntry,
  type TimerEventKind,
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
    /** Calls back after each committed write to the timers or the issues. */
    written: (listener: () => void) => void;
    /** Timesheet drafts and the user's worklogs, for accepting's checks. */
    drafts: Pick<WorklogDraftRepository, 'byIds'>;
    worklogs: Pick<WorklogRepository, 'week'>;
    /**
     * The user's latest commit or Jira change on an issue since `since`
     * (Activity's signals), for when a timer was probably left on.
     */
    lastSignal?: (issueKey: string, since: number) => number | undefined;
    /**
     * The system's lock, sleep and idle (Electron's `powerMonitor`), marked
     * on the timers running then. None (tests): no marks.
     */
    power?: {
      on: (event: PowerEvent, listener: () => void) => void;
      idleSeconds: () => number;
    };
  },
) {
  const { commands, stores } = context;
  const { write, timers } = deps;

  /** A time as the user reads it, in their format. */
  const clock = (at: number) =>
    formatClock(at, stores.get('app.preferences').timeFormat);

  /** The working day's end on `day`, epoch ms. */
  const workdayEnd = (day: string) => {
    const { start, end } = stores.get('app.preferences').workingHours;
    const hours =
      clockHours(end) + (clockHours(end) < clockHours(start) ? 24 : 0);
    return dayStart(day) + hours * HOUR_MS;
  };

  /** Running entries that probably should have ended (`suggestTimerEnd`). */
  const suggestions = (entries: readonly TimerEntry[]) => {
    const now = Date.now();
    const found: Record<string, SuggestedEnd> = {};
    for (const entry of entries) {
      if (!isRunning(entry)) continue;
      const suggested = suggestTimerEnd(entry, {
        events: timers.events(entry.id),
        lastSignal:
          entry.runningSince === null
            ? undefined
            : deps.lastSignal?.(entry.issueKey, entry.runningSince),
        workdayEnd: workdayEnd(entry.day),
        now,
        clock,
      });
      if (suggested) found[entry.id] = suggested;
    }
    return found;
  };

  const state = (): TimersState => {
    const day = dayOf(Date.now());
    const today = timers.between(day, addDays(day, 1));
    // Running from an earlier day (before its split): shown too.
    const running = timers.running().filter((entry) => entry.day !== day);
    const entries = [...today, ...running];
    const summaries = deps.summaries([
      ...new Set(entries.map((entry) => entry.issueKey)),
    ]);
    const suggested = suggestions(entries);
    return {
      day,
      entries: entries.map((entry): ShownTimer => ({
        ...entry,
        summary: summaries.get(entry.issueKey) ?? '',
      })),
      ...(Object.keys(suggested).length > 0 ? { suggested } : {}),
    };
  };

  /**
   * Marks the running timers with what may have left them running
   * unattended (docs/plans/playbooks.md › Timers): kept as their events, so
   * a crash keeps them too.
   */
  const mark = (kind: TimerEventKind, at = Date.now()) => {
    const running = timers.running();
    if (running.length === 0) return;
    timers.log(
      running.map((entry) => ({
        entryId: entry.id,
        issueKey: entry.issueKey,
        kind,
        at,
      })),
    );
    refresh();
  };

  // Each suggestion is told once (a notification), never again for the same end.
  const told = new Set<string>(context.settings.get('timers.told') ?? []);
  const tell = (next: TimersState) => {
    for (const [id, suggested] of Object.entries(next.suggested ?? {})) {
      const once = `${id}@${suggested.at}`;
      if (told.has(once)) continue;
      told.add(once);
      context.settings.set('timers.told', [...told].slice(-50));
      const entry = next.entries.find((one) => one.id === id);
      if (!entry) continue;
      // It asks for something: its dialog, waiting until answered, and the
      // notification while Relay isn't in front.
      void context.commands.run(
        'notify.post',
        {
          key: `timer:${id}`,
          title: `Still working on ${entry.issueKey}?`,
          body: `Its timer runs on, but ${suggested.reason}. End it then, or keep it running.`,
          issueKey: entry.issueKey,
          open: { id: 'timers.show', params: { key: entry.issueKey } },
          // The sidebar's own answer: stop it where it probably ended.
          actions: [
            {
              label: `End at ${formatClock(suggested.at, stores.get('app.preferences').timeFormat)}`,
              call: {
                id: 'timers.stop',
                params: { ids: [id], at: suggested.at },
              },
            },
          ],
          when: 'always',
          sticky: true,
          attention: 'once',
        },
        null,
      );
    }
  };

  /** The store again, when what it says changed; new suggestions told. */
  const refresh = () => {
    const next = state();
    if (isEqual(next, stores.get('timers'))) return;
    stores.set('timers', next);
    tell(next);
  };

  /** Entries running past midnight, split there: crash-safe, so at launch too. */
  const rollOver = () => {
    const split = timers
      .running()
      .flatMap((entry) => rolledOver(entry, Date.now(), newTimerId) ?? []);
    if (split.length === 0) return false;
    timers.put(split);
    return true;
  };

  rollOver();
  stores.define('timers', state());
  // Timers change, or an issue's summary does: sent only when what the
  // store holds moved.
  deps.written(refresh);
  // Each minute: entries split at midnight (yesterday's leave the
  // sidebar), long idle marked, suggestions looked at again.
  let idle = false;
  context.scope.interval(() => {
    rollOver();
    const away = deps.power?.idleSeconds() ?? 0;
    if (away >= IDLE_SECONDS && !idle) {
      idle = true;
      mark('idle', Date.now() - away * 1000);
    } else if (away < 60) idle = false;
    refresh();
  }, 60_000);
  deps.power?.on('lock-screen', () => mark('lock'));
  deps.power?.on('unlock-screen', () => mark('unlock'));
  deps.power?.on('suspend', () => mark('sleep'));
  deps.power?.on('resume', () => mark('wake'));
  tell(stores.get('timers'));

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

  commands.handle(
    'timers.start',
    ({ key, startedAt, source, from }, origin) => {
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
    },
  );

  commands.handle('timers.switch', ({ key, source, from }, origin) => {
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

  commands.handle('timers.stop', ({ ids, key, keys, at }, origin) => {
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

  commands.handle('timers.stopAll', (_params, origin) => {
    const ids = timers.running().map((entry) => entry.id);
    if (ids.length) write('timerStop', { ids }, { record: !!origin.window });
    return { stopped: ids.length };
  });

  commands.handle('timers.adjust', (params, origin) => {
    write('timerAdjust', params, { record: !!origin.window });
  });

  commands.handle('timers.hide', ({ key }, origin) => {
    write('timerHide', { key }, { record: !!origin.window });
  });

  commands.handle('timers.add', ({ key, startedAt, seconds }, origin) => {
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
  commands.handle(
    'timesheet.acceptDrafts',
    ({ ids, change, overtime }, origin) => {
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
    },
  );
}

/** The system's events marked on running timers. */
export type PowerEvent = 'lock-screen' | 'unlock-screen' | 'suspend' | 'resume';

/** No input for this long: the running timers are marked idle from its start. */
const IDLE_SECONDS = 15 * 60;
