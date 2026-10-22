// Timesheet drafts (docs/plans/activity.md › Timesheet generation): made
// from the activity signals, local only, undoable by putting back the
// drafts the range had.

import { randomUUID } from 'node:crypto';
import { isIssueKey } from '../../shared/issue-key';
import type { Preferences } from '../../shared/settings';
import {
  addDays,
  clockHours,
  isoDate,
  isWorkingDay,
  parseIsoDate,
  startOfWeek,
  workingHoursPerDay,
} from '../../shared/calendar';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import { generateDrafts, UNASSIGNED } from '../../shared/timesheet';
import type { IssueRepository } from '../db/issues';
import type { WorklogDraftRepository } from '../db/worklog-drafts';
import type { WorklogRepository } from '../db/worklogs';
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
}): DraftMutations {
  /** The range's new drafts; days to come are left out. */
  const generated = ({ from, to }: MutationParams<'worklogDraftsGenerate'>) => {
    const today = isoDate(new Date());
    const last = to <= today ? to : addDays(today, 1);
    const days: string[] = [];
    for (let day = from; day < last; day = addDays(day, 1)) days.push(day);
    if (days.length === 0) return [];
    const prefs = deps.preferences();
    const { signals } = deps.activity({
      from: addDays(from, -LOOKBACK),
      to: last,
    }).data;
    const logged = [];
    // Worklogs are kept by Monday week.
    for (let week = startOfWeek(from); week < last; week = addDays(week, 7))
      logged.push(...deps.worklogs.week(week));
    const plans = generateDrafts({
      days,
      isWorkingDay: (day) => isWorkingDay(day, prefs),
      dayHours: workingHoursPerDay({
        workingHours: prefs.workingHours,
        breakMinutes: prefs.breakMinutes,
      }),
      workFrom: clockHours(prefs.workingHours.start),
      stepMinutes: prefs.worklogStepMinutes,
      signals,
      logged,
      canCarry: (key) => {
        const issue = deps.issues.byKeys([key]).get(key);
        return (
          !!issue &&
          issue.assigneeId === deps.me() &&
          issue.status.category !== 'done'
        );
      },
    });
    return plans.map((plan) => ({ ...plan, id: `draft-${randomUUID()}` }));
  };

  const plan = (
    params: MutationParams<'worklogDraftsGenerate'>,
  ): UndoPlan | null => {
    const rows = generated(params);
    const month = monthYear.format(parseIsoDate(params.from));
    return {
      label: `Generate Timesheet Drafts for ${month}`,
      done: `Made ${rows.length} timesheet ${rows.length === 1 ? 'draft' : 'drafts'} for ${month}`,
      capture: () => {
        const before = deps.drafts.range(params.from, params.to);
        return () => deps.drafts.replaceRange(params.from, params.to, before);
      },
      apply: () => deps.drafts.replaceRange(params.from, params.to, rows),
    };
  };

  /** What accepting logs: each draft with an issue, or the one changed. */
  const toLog = ({ ids, change }: MutationParams<'worklogDraftsAccept'>) => {
    const rows = deps.drafts.byIds(ids);
    if (change && rows.length === 1) {
      const key = change.key.trim().toUpperCase();
      if (!isIssueKey(key)) throw new Error('Pick the issue, like PAY-12.');
      return { rows, logs: [{ ...change, key }] };
    }
    const assigned = rows.filter((row) => row.issueKey !== UNASSIGNED);
    return {
      rows: assigned,
      logs: assigned.map((row) => ({
        key: row.issueKey,
        startedAt: row.startedAt,
        seconds: row.seconds,
      })),
    };
  };
  const counted = (n: number) => `${n} ${n === 1 ? 'draft' : 'drafts'}`;

  return {
    worklogDraftsAccept: {
      run: (params) => {
        const { rows, logs } = toLog(params);
        for (const log of logs) deps.logTime.run(log);
        deps.drafts.remove(rows.map((row) => row.id));
      },
      undoable: (params) => {
        const { rows, logs } = toLog(params);
        if (rows.length === 0) return null;
        const plans = logs.flatMap((log) => {
          const plan = deps.logTime.undoable?.(log);
          return plan ? [plan] : [];
        });
        const what =
          rows.length === 1 && plans.length === 1
            ? plans[0].label.replace(/^Log /, '')
            : counted(rows.length);
        return {
          label: `Accept ${what}`,
          done: `Logged ${what}`,
          capture: () => {
            const reverts = plans.map((plan) => plan.capture());
            return () => {
              for (const revert of reverts.reverse()) revert();
              deps.drafts.put(rows);
            };
          },
          apply: () => {
            for (const plan of plans) plan.apply();
            deps.drafts.remove(rows.map((row) => row.id));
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
    worklogDraftsGenerate: {
      run: (params) =>
        deps.drafts.replaceRange(params.from, params.to, generated(params)),
      undoable: plan,
    },
  };
}
