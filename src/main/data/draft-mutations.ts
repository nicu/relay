// Timesheet drafts (docs/plans/activity.md › Timesheet generation): made
// from the activity signals, local only, undoable by putting back the
// drafts the range had.

import { randomUUID } from 'node:crypto';
import { isIssueKey, issueKeyProject } from '../../shared/issue-key';
import type { Preferences } from '../../shared/settings';
import {
  addDays,
  addMonths,
  clockHours,
  isoDate,
  isWorkingDay,
  parseIsoDate,
  roundToStep,
  startOfWeek,
  workingHoursPerDay,
} from '../../shared/calendar';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  draftRules,
  fitDay,
  generateDrafts,
  loggedByDay,
  weighedSignalIds,
} from '../../shared/timesheet';
import type { IssueRepository } from '../db/issues';
import type {
  DraftRow,
  DraftRun,
  WorklogDraftRepository,
} from '../db/worklog-drafts';
import type { WorklogRepository } from '../db/worklogs';
import type { TimerRepository } from '../db/timers';
import { entrySeconds } from '../../shared/timers';
import type { Queries } from './queries';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';

type DraftMutationName = Extract<MutationName, `worklogDrafts${string}`>;

export type DraftMutations = {
  [M in DraftMutationName]: MutationImpl<MutationParams<M>>;
};

/** Days a day without signals looks back for issues to carry. */
const LOOKBACK = 14;

const monthYear = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
});
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

/** `October 2026` for a whole month, else `Oct 19 – Oct 25` (`Oct 22` for a day). */
function rangeLabel(from: string, to: string) {
  if (from.endsWith('-01') && addMonths(from, 1) === to)
    return monthYear.format(parseIsoDate(from));
  const last = addDays(to, -1);
  return last === from
    ? dayMonth.format(parseIsoDate(from))
    : `${dayMonth.format(parseIsoDate(from))} – ${dayMonth.format(parseIsoDate(last))}`;
}

/**
 * Whether a key is an issue of this site: its project is one the user can
 * browse here, or the issue is stored. Unlike Activity's looser reading, a
 * key of a project not yet known counts only once stored.
 */
export function siteIssue(
  projects: () => readonly string[],
  issues: Pick<IssueRepository, 'has'>,
) {
  return (key: string) =>
    projects().includes(issueKeyProject(key)) || issues.has(key);
}

/**
 * Drops drafts of other sites' issues (made before drafts kept to this
 * site's); returns how many went.
 */
export function dropForeignDrafts(
  drafts: Pick<WorklogDraftRepository, 'range' | 'remove'>,
  ours: (key: string) => boolean,
) {
  const foreign = drafts
    .range('0000-01-01', '9999-12-31')
    .filter((draft) => !ours(draft.issueKey));
  if (foreign.length > 0) drafts.remove(foreign.map((draft) => draft.id));
  return foreign.length;
}

export function createDraftMutations(deps: {
  drafts: WorklogDraftRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  /** The Activity page's read: the signals drafts are made from. */
  activity: Queries['activity'];
  /** Logging time, through the outbox (worklog-mutations.ts). */
  logTime: MutationImpl<MutationParams<'worklogAdd'>>;
  preferences: () => Preferences;
  /** The signed-in user's account id: only their issues carry. */
  me: () => string | null;
  /** The projects the user can browse on this site (`jira.projects`). */
  projects: () => readonly string[];
  /** Timers' entries (docs/plans/playbooks.md › Timers): accepted as they are, drafts made around them. */
  timers?: TimerRepository;
}): DraftMutations {
  const ours = siteIssue(deps.projects, deps.issues);

  /**
   * Timers' entries in the range (docs/plans/playbooks.md › Timers) as the
   * time they take, rounded as accepting will log it: drafts are made only
   * around them, never on top. Not stored as drafts.
   */
  const timerTaken = (from: string, to: string): DraftRow[] => {
    if (!deps.timers) return [];
    const now = Date.now();
    const step = deps.preferences().worklogStepMinutes;
    return deps.timers
      .between(from, to)
      .filter((entry) => !entry.draftId)
      .map((entry) => ({
        id: entry.id,
        day: entry.day,
        issueKey: entry.issueKey,
        startedAt: entry.startedAt,
        seconds: roundToStep(entrySeconds(entry, now), step),
        carried: false,
        reason: 'Timer',
        evidence: [],
        pinned: true,
      }));
  };

  /**
   * The range's new drafts (days to come are left out), around the drafts
   * the user set and the timers' entries, and what they were made from, for
   * telling later whether they still hold.
   */
  const generated = ({ from, to }: MutationParams<'worklogDraftsGenerate'>) => {
    const timed = timerTaken(from, to);
    const made = generatedFrom({ from, to }, [
      ...deps.drafts.range(from, to).filter((row) => row.pinned),
      ...timed,
    ]);
    // The timers' entries stay theirs: only drafts are stored.
    const timers = new Set(timed.map((row) => row.id));
    return { ...made, rows: made.rows.filter((row) => !timers.has(row.id)) };
  };

  const generatedFrom = (
    { from, to }: { from: string; to: string },
    kept: DraftRow[],
  ) => {
    const today = isoDate(new Date());
    const last = to <= today ? to : addDays(today, 1);
    const days: string[] = [];
    for (let day = from; day < last; day = addDays(day, 1)) days.push(day);
    const run: DraftRun = {
      from,
      to,
      madeAt: Date.now(),
      signals: [],
      logged: {},
    };
    // Drafts the user set, and those made from timers, stay as they are;
    // the rest of each day is shared out around them.
    if (days.length === 0) return { rows: kept, made: 0, run };
    const prefs = deps.preferences();
    // Only this site's issues make time: a commit in a repository shared
    // with another site names its keys (PAY-995), which Activity still shows.
    const signals = deps
      .activity({
        from: addDays(from, -LOOKBACK),
        to: last,
      })
      .data.signals.filter(
        (signal) => !signal.issueKey || ours(signal.issueKey),
      );
    const logged = [];
    // Worklogs are kept by Monday week.
    for (let week = startOfWeek(from); week < last; week = addDays(week, 7))
      logged.push(...deps.worklogs.week(week));
    const rules = draftRules(prefs);
    const plans = generateDrafts({
      days,
      rules,
      isWorkingDay: (day) => isWorkingDay(day, prefs),
      dayHours: workingHoursPerDay({
        workingHours: prefs.workingHours,
        breakMinutes: prefs.breakMinutes,
      }),
      workFrom: clockHours(prefs.workingHours.start),
      stepMinutes: prefs.worklogStepMinutes,
      signals,
      logged,
      kept,
      canCarry: (key) => {
        const issue = deps.issues.byKeys([key]).get(key);
        return (
          !!issue &&
          issue.assigneeId === deps.me() &&
          issue.status.category !== 'done'
        );
      },
    });
    run.signals = weighedSignalIds(signals, from, last, rules);
    run.logged = loggedByDay(logged, from, last);
    return {
      rows: [
        ...kept,
        ...plans.map((plan) => ({ ...plan, id: `draft-${randomUUID()}` })),
      ],
      made: plans.length,
      run,
    };
  };

  /** Stores what generating made: the drafts and its record. */
  const store = (
    params: MutationParams<'worklogDraftsGenerate'>,
    made: ReturnType<typeof generated>,
  ) => {
    deps.drafts.replaceRange(params.from, params.to, made.rows);
    deps.drafts.putRun(made.run);
  };

  const plan = (
    params: MutationParams<'worklogDraftsGenerate'>,
  ): UndoPlan | null => {
    const made = generated(params);
    const what = rangeLabel(params.from, params.to);
    const count = made.made;
    return {
      label: `Create Drafts for ${what}`,
      done: `Made ${count} timesheet ${count === 1 ? 'draft' : 'drafts'} for ${what}`,
      capture: () => {
        const before = deps.drafts.range(params.from, params.to);
        const runs = deps.drafts.runs(params.from, params.to);
        return () => {
          deps.drafts.replaceRange(params.from, params.to, before);
          deps.drafts.replaceRuns(params.from, params.to, runs);
        };
      },
      apply: () => store(params, made),
    };
  };

  /** What accepting logs: each draft, or the one changed. */
  const toLog = ({ ids, change }: MutationParams<'worklogDraftsAccept'>) => {
    const rows = deps.drafts.byIds(ids);
    // Timers' entries (docs/plans/playbooks.md › Timers) are accepted as
    // they are, rounded up to the worklog step; a running one waits.
    const step = deps.preferences().worklogStepMinutes;
    const entries = (deps.timers?.byIds(ids) ?? []).filter(
      (entry) => entry.runningSince === null && entry.seconds > 0,
    );
    const timed = entries.map((entry) => ({
      key: entry.issueKey,
      startedAt: entry.startedAt,
      seconds: roundToStep(entry.seconds, step),
    }));
    if (change && rows.length + entries.length === 1) {
      const key = change.key.trim().toUpperCase();
      if (!isIssueKey(key)) throw new Error('Pick the issue, like PAY-12.');
      return { rows, entries, logs: [{ ...change, key }] };
    }
    return {
      rows,
      entries,
      logs: [
        ...rows.map((row) => ({
          key: row.issueKey,
          startedAt: row.startedAt,
          seconds: row.seconds,
        })),
        ...timed,
      ],
    };
  };
  /**
   * Accepted time is what the generations expected to be logged: added to
   * their record, so it doesn't read as a change (`draftsStale`).
   */
  const credit = (logs: { startedAt: number; seconds: number }[]) => {
    const step = deps.preferences().worklogStepMinutes;
    for (const log of logs) {
      const day = isoDate(new Date(log.startedAt));
      for (const run of deps.drafts.runs(day, addDays(day, 1))) {
        run.logged[day] =
          (run.logged[day] ?? 0) + roundToStep(log.seconds, step);
        deps.drafts.putRun(run);
      }
    }
  };
  /** The days `logs` fall on, as a range (for snapshotting their runs). */
  const daysOf = (logs: { startedAt: number }[]) => {
    const days = logs.map((log) => isoDate(new Date(log.startedAt))).sort();
    return { from: days[0], to: addDays(days[days.length - 1], 1) };
  };

  /** `3 drafts`, `2 timers`, `3 drafts and 2 timers`. */
  const acceptedWords = (drafts: number, timers: number) =>
    [
      drafts > 0 ? counted(drafts) : '',
      timers > 0 ? `${timers} ${timers === 1 ? 'timer' : 'timers'}` : '',
    ]
      .filter(Boolean)
      .join(' and ');

  const counted = (n: number) => `${n} ${n === 1 ? 'draft' : 'drafts'}`;

  /** Drafts given as they are (an agent's), as rows to store. */
  const added = ({ drafts }: MutationParams<'worklogDraftsAdd'>) => {
    const step = deps.preferences().worklogStepMinutes;
    return drafts
      .filter((draft) => isIssueKey(draft.key) && draft.seconds > 0)
      .map((draft) => ({
        id: `draft-${randomUUID()}`,
        day: isoDate(new Date(draft.startedAt)),
        issueKey: draft.key,
        startedAt: draft.startedAt,
        seconds: roundToStep(draft.seconds, step),
        carried: false,
        reason: draft.reason?.trim() || 'Added by the Assistant',
        evidence: [],
      }));
  };

  /** A draft at its new start (on that day) or length; none when it's gone. */
  const moved = ({
    id,
    startedAt,
    seconds,
  }: MutationParams<'worklogDraftsMove'>) =>
    deps.drafts.byIds([id]).map((row) => {
      const start = startedAt ?? row.startedAt;
      if (!Number.isFinite(start)) throw new Error('When did you start?');
      return {
        ...row,
        day: isoDate(new Date(start)),
        startedAt: start,
        seconds:
          seconds === undefined
            ? row.seconds
            : roundToStep(seconds, deps.preferences().worklogStepMinutes),
        // The user set it: Auto-fit and generating again leave it be.
        pinned: true,
      };
    });

  /** The drafts among `ids` whose pin changes, as they'd be stored. */
  const pinnedAs = (ids: readonly string[], pinned: boolean) =>
    deps.drafts
      .byIds(ids)
      .filter((row) => !!row.pinned !== pinned)
      .map((row) => {
        const { pinned: _was, ...rest } = row;
        return pinned ? { ...rest, pinned: true } : rest;
      });

  /**
   * With Auto-fit Drafts on, what `after` (drafts the user just moved or
   * resized, `before` as they were) does to the other drafts of the days
   * they leave and reach: those not set by the user fitted again (`fitDay`),
   * stored as they'd be, and those left no time.
   */
  const refitted = (before: DraftRow[], after: DraftRow[]) => {
    const prefs = deps.preferences();
    const put: DraftRow[] = [];
    const gone: DraftRow[] = [];
    if (!prefs.autoFitDrafts) return { put, gone };
    const changed = new Set(after.map((row) => row.id));
    const days = [...new Set([...before, ...after].map((row) => row.day))];
    for (const day of days) {
      const others = deps.drafts
        .range(day, addDays(day, 1))
        .filter((row) => !changed.has(row.id));
      const fits = fitDay({
        day,
        drafts: [...others, ...after.filter((row) => row.day === day)],
        logged: deps.worklogs.week(startOfWeek(day)),
        dayHours: workingHoursPerDay({
          workingHours: prefs.workingHours,
          breakMinutes: prefs.breakMinutes,
        }),
        stepMinutes: prefs.worklogStepMinutes,
        workFrom: clockHours(prefs.workingHours.start),
      });
      for (const fit of fits) {
        const row = others.find((one) => one.id === fit.id);
        if (!row) continue;
        if (fit.seconds === 0) gone.push(row);
        else
          put.push({ ...row, startedAt: fit.startedAt, seconds: fit.seconds });
      }
    }
    return { put, gone };
  };
  /** Stores a move and what it fits. */
  const storeMove = (
    after: DraftRow[],
    fit: { put: DraftRow[]; gone: DraftRow[] },
  ) => {
    deps.drafts.put([...after, ...fit.put]);
    deps.drafts.remove(fit.gone.map((row) => row.id));
  };

  return {
    worklogDraftsAccept: {
      run: (params) => {
        const { rows, entries, logs } = toLog(params);
        for (const log of logs) deps.logTime.run(log);
        deps.drafts.remove(rows.map((row) => row.id));
        deps.timers?.remove(entries.map((entry) => entry.id));
        credit(logs);
      },
      undoable: (params) => {
        const { rows, entries, logs } = toLog(params);
        const count = rows.length + entries.length;
        if (count === 0) return null;
        const plans = logs.flatMap((log) => {
          const plan = deps.logTime.undoable?.(log);
          return plan ? [plan] : [];
        });
        const what =
          count === 1 && plans.length === 1
            ? plans[0].label.replace(/^Log /, '')
            : acceptedWords(rows.length, entries.length);
        return {
          label: `Accept ${what}`,
          done: `Logged ${what}`,
          capture: () => {
            const reverts = plans.map((plan) => plan.capture());
            const span = daysOf(logs);
            const runs = deps.drafts.runs(span.from, span.to);
            return () => {
              for (const revert of reverts.reverse()) revert();
              deps.drafts.put(rows);
              deps.timers?.put(entries);
              deps.drafts.replaceRuns(span.from, span.to, runs);
            };
          },
          apply: () => {
            for (const plan of plans) plan.apply();
            deps.drafts.remove(rows.map((row) => row.id));
            deps.timers?.remove(entries.map((entry) => entry.id));
            credit(logs);
          },
        };
      },
    },
    worklogDraftsDiscard: {
      run: ({ ids }) => deps.drafts.remove(ids),
      undoable: ({ ids }) => {
        const rows = deps.drafts.byIds(ids);
        if (rows.length === 0) return null;
        return {
          label: `Discard ${counted(rows.length)}`,
          done: `Discarded ${counted(rows.length)}`,
          capture: () => () => deps.drafts.put(rows),
          apply: () => deps.drafts.remove(rows.map((row) => row.id)),
        };
      },
    },
    worklogDraftsMove: {
      run: (params) => {
        const before = deps.drafts.byIds([params.id]);
        const after = moved(params);
        storeMove(after, refitted(before, after));
      },
      undoable: (params) => {
        const before = deps.drafts.byIds([params.id]);
        const after = moved(params);
        if (after.length === 0) return null;
        const fit = refitted(before, after);
        const others = fit.put.length + fit.gone.length;
        const what = params.seconds === undefined ? 'Move' : 'Resize';
        const fitted =
          others > 0
            ? `; fitted ${others} other ${others === 1 ? 'draft' : 'drafts'}`
            : '';
        return {
          label: `${what} draft on ${after[0].issueKey}`,
          done: `${what === 'Move' ? 'Moved' : 'Resized'} draft on ${after[0].issueKey}${fitted}`,
          capture: () => {
            const was = deps.drafts.byIds(
              [...fit.put, ...fit.gone].map((row) => row.id),
            );
            return () => deps.drafts.put([...before, ...was]);
          },
          apply: () => storeMove(after, fit),
        };
      },
    },
    worklogDraftsPin: {
      run: ({ ids, pinned }) => deps.drafts.put(pinnedAs(ids, pinned)),
      undoable: ({ ids, pinned }) => {
        const before = deps.drafts.byIds(ids);
        const after = pinnedAs(ids, pinned);
        if (after.length === 0) return null;
        const what =
          after.length === 1
            ? `draft on ${after[0].issueKey}`
            : counted(after.length);
        return {
          label: `${pinned ? 'Pin' : 'Unpin'} ${what}`,
          done: `${pinned ? 'Pinned' : 'Unpinned'} ${what}`,
          capture: () => () => deps.drafts.put(before),
          apply: () => deps.drafts.put(after),
        };
      },
    },
    worklogDraftsAdd: {
      run: (params) => deps.drafts.put(added(params)),
      undoable: (params) => {
        const rows = added(params);
        if (rows.length === 0) return null;
        return {
          label: `Add ${counted(rows.length)}`,
          done: `Added ${counted(rows.length)}`,
          capture: () => () => deps.drafts.remove(rows.map((row) => row.id)),
          apply: () => deps.drafts.put(rows),
        };
      },
    },
    worklogDraftsGenerate: {
      run: (params) => store(params, generated(params)),
      undoable: plan,
    },
  };
}
