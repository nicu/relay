// Timesheet drafts (docs/plans/activity.md › Timesheet generation): made
// from the activity signals, local only, undoable by putting back the
// drafts the range had.

import { randomUUID } from 'node:crypto';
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
import { generateDrafts } from '../../shared/timesheet';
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
  preferences: () => Preferences;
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
      signals,
      logged,
      isDone: (key) =>
        deps.issues.byKeys([key]).get(key)?.status.category === 'done',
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

  return {
    worklogDraftsGenerate: {
      run: (params) =>
        deps.drafts.replaceRange(params.from, params.to, generated(params)),
      undoable: plan,
    },
  };
}
