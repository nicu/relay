// Timesheet draft tools (docs/plans/activity.md › Timesheet generation):
// read, generate, add and discard change only local drafts (`local` mode:
// read-only callers get them too); accepting logs time in Jira, so it's a
// write and goes through approval when that's on, like add_worklog.

import { z } from 'zod';
import {
  addDays,
  addMonths,
  isoDate,
  isWorkingDay,
  roundToStep,
  startOfMonth,
  startOfWeek,
  withFeedDaysOff,
  workingHoursPerDay,
} from '../../../shared/calendar';
import type { ActivityKind } from '../../../shared/activity';
import {
  ACTIVITY_LABELS,
  standupMarkdown,
  type StandupLine,
} from '../../../shared/standup';
import type { McpToolDef } from '../types';
import { WORKLOG_MUTATIONS } from '../../../shared/features/worklogs/operations';
import {
  fail,
  fieldsOf,
  issueKey,
  ok,
  read,
  runLocal,
  tool,
  writeOrAsk,
  type McpToolDeps,
} from './shared';
import { formatDuration } from '../../../shared/format';

/** Ids per call, as for Inbox's triage. */
const MAX_IDS = 50;
/** Signals per call, newest kept: a busy month has thousands. */
const MAX_SIGNALS = 300;
/** Days a range's day list goes to at most (a month and a bit). */
const MAX_DAYS = 42;

const KINDS = [
  'commit',
  'comment',
  'status',
  'created',
  'assigned',
  'handoff',
  'field',
  'worklog',
] as const satisfies readonly ActivityKind[];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a date as YYYY-MM-DD');

const range = {
  from: day
    .optional()
    .describe('First day, as YYYY-MM-DD (default: the 1st of this month).'),
  to: day
    .optional()
    .describe(
      'The day after the last, as YYYY-MM-DD (default: a month after `from`).',
    ),
};

const ids = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_IDS)
  .describe(
    `Draft ids, as get_timesheet_drafts returns them (\`draft-…\`); at most ${MAX_IDS}.`,
  );

export function draftTools(deps: McpToolDeps): McpToolDef[] {
  const now = () => (deps.now ?? Date.now)();
  /** The range asked for, this month by default. */
  const span = (args: { from?: string; to?: string }) => {
    const from = args.from ?? startOfMonth(isoDate(new Date(now())));
    return { from, to: args.to ?? addMonths(from, 1) };
  };
  /**
   * The Activity page's sources brought up to date (git scanned, the
   * user's Jira activity read; skipped while fresh). Offline or failing,
   * what's stored answers.
   */
  const refreshActivity = async () => {
    try {
      await deps.commands.run('activity.refresh', { ifStale: true }, null);
    } catch {
      // What's stored is still an answer.
    }
  };
  /**
   * A day's budget: its working hours less the break on a working day
   * (Settings › Schedule, days off and the calendar feed's out of
   * office counted), what's logged and drafted on it, and the room left.
   */
  const budget = (day: string) => {
    const prefs = deps.stores.get('app.preferences');
    const calendar = withFeedDaysOff(
      prefs,
      deps.stores.get('calendar.feed').daysOff,
    );
    const working = isWorkingDay(day, calendar);
    const target = working ? Math.round(workingHoursPerDay(prefs) * 3600) : 0;
    const onDay = (at: number) => isoDate(new Date(at)) === day;
    const logged = read(deps, 'worklogs', { week: startOfWeek(day) })
      .data.filter((log) => onDay(log.startedAt))
      .reduce((sum, log) => sum + log.seconds, 0);
    const drafted = read(deps, 'worklogDrafts', {
      from: day,
      to: addDays(day, 1),
    }).data.reduce((sum, draft) => sum + draft.seconds, 0);
    return {
      day,
      workingDay: working,
      targetSeconds: target,
      loggedSeconds: logged,
      draftedSeconds: drafted,
      roomSeconds: Math.max(0, target - logged - drafted),
    };
  };
  /** Each day of a range's budget (at most MAX_DAYS). */
  const days = ({ from, to }: { from: string; to: string }) => {
    const list = [];
    for (
      let day = from;
      day < to && list.length < MAX_DAYS;
      day = addDays(day, 1)
    ) {
      list.push(budget(day));
    }
    return list;
  };
  const drafts = (params: { from: string; to: string }) => {
    const { data } = read(deps, 'worklogDrafts', params);
    return {
      ...params,
      days: days(params),
      totalSeconds: data.reduce((sum, d) => sum + d.seconds, 0),
      drafts: data.map((d) => ({
        id: d.id,
        key: d.issueKey,
        summary: d.issueSummary,
        startedAt: new Date(d.startedAt).toISOString(),
        seconds: d.seconds,
        carried: d.carried,
        // Set by the user: generating again keeps it as it is.
        ...(d.pinned ? { pinned: true } : {}),
        reason: d.reason,
        signals: d.evidence.length,
      })),
    };
  };

  return [
    tool({
      name: 'get_activity',
      calls: ['activity.refresh'],
      description:
        'What the user did, as the Activity page shows it and timesheet drafts are made from: their Jira changes (status moves, comments, assignments, hand-offs, field edits, issues created), their worklogs and their commits in every linked repository, oldest first, each with its issue. Today by default. Use it to see what they worked on, or why a draft is there.',
      input: {
        from: day
          .optional()
          .describe('First day, as YYYY-MM-DD (default: today).'),
        to: day
          .optional()
          .describe(
            'The day after the last, as YYYY-MM-DD (default: the day after `from`).',
          ),
        kinds: z
          .array(z.enum(KINDS))
          .optional()
          .describe('Only these kinds of signal (default: all).'),
        key: issueKey.optional().describe('Only this issue key, e.g. PAY-12.'),
      },
      aliases: { issue: 'key' },
      run: async (args) => {
        const from = args.from ?? isoDate(new Date(now()));
        const to = args.to ?? addDays(from, 1);
        await refreshActivity();
        const { data } = read(deps, 'activity', { from, to });
        const key = args.key?.trim().toUpperCase();
        const kinds = args.kinds?.length ? new Set(args.kinds) : null;
        const signals = data.signals.filter(
          (signal) =>
            (!kinds || kinds.has(signal.kind)) &&
            (!key || signal.issueKey === key),
        );
        const kept = signals.slice(-MAX_SIGNALS);
        return ok({
          from,
          to,
          count: signals.length,
          ...(kept.length < signals.length
            ? { shown: kept.length, note: 'Only the newest are shown.' }
            : {}),
          signals: kept.map((signal) => ({
            at: new Date(signal.at).toISOString(),
            kind: signal.kind,
            source: signal.source,
            ...(signal.issueKey
              ? {
                  key: signal.issueKey,
                  summary: data.summaries[signal.issueKey],
                }
              : {}),
            label: signal.label,
            ...(signal.seconds ? { seconds: signal.seconds } : {}),
            ...(signal.commit
              ? {
                  repo: signal.commit.repo,
                  ...(signal.commit.branch
                    ? { branch: signal.commit.branch }
                    : {}),
                  sha: signal.commit.sha.slice(0, 7),
                }
              : {}),
          })),
        });
      },
    }),

    tool({
      name: 'get_standup',
      effect: 'read',
      description:
        "The user's standup notes for a day (today by default), made from their activity the same way every time, no model. `yesterday`: the last working day before it (Friday on a Monday, days off skipped), each issue with its one `activity` (Finished, Closed, Worked on, Raised, Handed off, Started, Discussed, Updated), what was said of it and the time logged, Done ones first; when that day had no activity, an earlier day's carried (`carriedFrom`). `today`: everything that goes on (yesterday's open issues, today's, their other work in progress). `blockers`: their open issues blocked by an open issue or in a Blocked status. `markdown` is the notes ready to paste; `empty` says why there's nothing to report.",
      input: {
        date: day
          .optional()
          .describe("The standup's day, as YYYY-MM-DD (default: today)."),
      },
      run: async (args) => {
        const date = args.date ?? isoDate(new Date(now()));
        // Made from the activity, so from up-to-date activity.
        await refreshActivity();
        const { data } = read(deps, 'standup', { date });
        const lines = (list: StandupLine[]) =>
          list.map((line) => ({
            key: line.issueKey,
            summary: line.summary,
            activity: ACTIVITY_LABELS[line.activity],
            said: line.said,
            ...(line.done ? { done: true } : {}),
            ...(line.seconds ? { seconds: line.seconds } : {}),
          }));
        return ok({
          date,
          previous: data.previous,
          ...(data.carriedFrom ? { carriedFrom: data.carriedFrom } : {}),
          yesterday: lines(data.yesterday),
          today: lines(data.today),
          blockers: lines(data.blockers),
          ...(data.empty ? { empty: data.empty } : {}),
          markdown: standupMarkdown(data),
        });
      },
    }),

    tool({
      name: 'get_timesheet_drafts',
      effect: 'read',
      description:
        "The user's timesheet drafts in a range (this month by default), by start: worklogs the app proposes from their activity (commits, comments, status moves), not logged yet. Each has its issue, start, seconds and why it's there. `days` gives each day's budget: whether it's a working day, its target (working hours less the break), what's logged and drafted, and the room left.",
      input: range,
      run: (args) => ok(drafts(span(args))),
    }),

    tool({
      name: 'generate_timesheet_drafts',
      calls: ['worklogDraftsGenerate'],
      description:
        "Makes timesheet drafts from the user's activity for the working days in a range (this month by default; days to come left out), replacing the drafts there: each day filled to its working hours less what's logged. Local only: nothing reaches Jira until drafts are accepted. Returns the drafts.",
      input: range,
      run: async (args) => {
        const params = span(args);
        // Made from the activity, so from up-to-date activity.
        await refreshActivity();
        await runLocal(
          deps,
          { mutation: 'worklogDraftsGenerate', params },
          `make timesheet drafts from ${params.from} to ${params.to}`,
        );
        return ok(drafts(params));
      },
    }),

    tool({
      name: 'add_timesheet_drafts',
      calls: ['worklogDraftsAdd'],
      description:
        "Adds timesheet drafts as given, for time no activity shows (the user says what they worked on): each on an issue, from a local start time, for some minutes (rounded to the user's worklog step), with why. A day holds its working hours less the break, less what's logged and drafted: drafts past that room, or on a day not worked (a weekend, a day off), are refused with each day's room, so check `days` first and fit in it, or ask the user. Local only, like generated drafts: the user accepts them on the Timesheet. Returns the drafts and budgets of the days they fall on.",
      input: {
        drafts: z
          .array(
            z.object({
              key: z.string().describe('The issue key, e.g. PAY-12.'),
              start: z
                .string()
                .regex(
                  /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}$/,
                  'a local time as YYYY-MM-DD HH:MM',
                )
                .describe('When it began, local time: YYYY-MM-DD HH:MM.'),
              minutes: z
                .number()
                .int()
                .min(1)
                .max(24 * 60)
                .describe('How long, in minutes.'),
              reason: z
                .string()
                .max(200)
                .optional()
                .describe('Why: "Pairing on the invoice bug", in a few words.'),
            }),
          )
          .min(1)
          .max(MAX_IDS)
          .describe(`The drafts to add, at most ${MAX_IDS}.`),
      },
      run: async (args) => {
        const given = args.drafts as {
          key: string;
          start: string;
          minutes: number;
          reason?: string;
        }[];
        const list = given.map((draft) => ({
          key: draft.key.trim().toUpperCase(),
          startedAt: new Date(draft.start.replace(' ', 'T')).getTime(),
          seconds: draft.minutes * 60,
          ...(draft.reason ? { reason: draft.reason } : {}),
        }));
        // Each day's new time against its room: never past its hours.
        const step = deps.stores.get('app.preferences').worklogStepMinutes;
        const asked = new Map<string, number>();
        for (const draft of list) {
          const day = isoDate(new Date(draft.startedAt));
          asked.set(
            day,
            (asked.get(day) ?? 0) + roundToStep(draft.seconds, step),
          );
        }
        const problems = [...asked].flatMap(([day, seconds]) => {
          const room = budget(day);
          if (!room.workingDay) {
            return [`${day} isn't a working day (a weekend or a day off)`];
          }
          if (seconds <= room.roomSeconds) return [];
          return [
            `${day} has ${formatDuration(room.roomSeconds)} left (a ${formatDuration(room.targetSeconds)} day, ${formatDuration(room.loggedSeconds)} logged, ${formatDuration(room.draftedSeconds)} drafted); asked for ${formatDuration(seconds)}`,
          ];
        });
        if (problems.length > 0) {
          return fail(
            `Nothing added: ${problems.join('; ')}. Fit the drafts in the room left, or ask the user (to discard drafts, or to log past the day).`,
          );
        }
        await runLocal(
          deps,
          { mutation: 'worklogDraftsAdd', params: { drafts: list } },
          `add ${list.length} timesheet ${list.length === 1 ? 'draft' : 'drafts'}`,
        );
        const days = list.map((d) => isoDate(new Date(d.startedAt))).sort();
        return ok(drafts({ from: days[0], to: addDays(days.at(-1)!, 1) }));
      },
    }),

    tool({
      name: 'accept_timesheet_drafts',
      calls: ['worklogDraftsAccept'],
      description:
        'Logs timesheet drafts as worklogs (they sync to Jira in the background) and drops them. May wait for approval.',
      input: fieldsOf(WORKLOG_MUTATIONS.worklogDraftsAccept, { ids }),
      run: (args, caller) =>
        writeOrAsk(deps, caller, {
          tool: 'accept_timesheet_drafts',
          args,
          call: { mutation: 'worklogDraftsAccept', params: { ids: args.ids } },
          summary: `Log ${args.ids.length} timesheet ${args.ids.length === 1 ? 'draft' : 'drafts'}`,
        }),
    }),

    tool({
      name: 'discard_timesheet_drafts',
      calls: ['worklogDraftsDiscard'],
      description:
        'Drops timesheet drafts without logging them. Local only; generating again may make them again.',
      input: fieldsOf(WORKLOG_MUTATIONS.worklogDraftsDiscard, { ids }),
      run: async (args) =>
        ok(
          await runLocal(
            deps,
            { mutation: 'worklogDraftsDiscard', params: { ids: args.ids } },
            `discard ${args.ids.length} timesheet ${args.ids.length === 1 ? 'draft' : 'drafts'}`,
          ),
        ),
    }),
  ];
}
