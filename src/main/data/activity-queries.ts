// The Activity page's read (docs/plans/activity.md): the user's own Jira
// events, their worklogs and their commits in a range, as one list of
// signals, read from SQLite only. features/activity.ts keeps them current.

import type {
  Activity,
  ActivityKind,
  ActivitySignal,
} from '../../shared/activity';
import type { Repository } from '../../shared/assistant';
import {
  addDays,
  isoDate,
  isWorkingDay,
  parseIsoDate,
  startOfWeek,
  type WorkCalendar,
} from '../../shared/calendar';
import { inKnownProject, issueKeyProject } from '../../shared/issue-key';
import type { Preferences } from '../../shared/settings';
import { planStandup } from '../../shared/standup';
import {
  CARRY_DAYS,
  draftsStale,
  loggedByDay,
  draftRules,
  weighedSignalIds,
} from '../../shared/timesheet';
import type { Queries } from './queries';
import type { ActivityRepository, CommitRow } from '../db/activity';
import type { StoredEvent } from '../db/inbox';
import type { IssueRepository } from '../db/issues';
import type { SyncStateRepository } from '../db/sync-state';
import type { DraftRow, WorklogDraftRepository } from '../db/worklog-drafts';
import type { WorklogRepository } from '../db/worklogs';
import type { TimerRepository } from '../db/timers';
import { entrySeconds, type TimerEntry } from '../../shared/timers';
import type { WorklogDraft } from '../../shared/data/models';
import { siteIssue } from './draft-mutations';
import { topics } from '../../shared/data/topics';
import {
  WORKED_ON_WINDOWS,
  workedOnKeys,
  workedOnRanges,
  type WorkedOnWindow,
} from '../../shared/worked-on';
import { formatDuration } from '../../shared/format';

/** Fields Jira changes when time is logged, not work of their own. */
const WORKLOG_FIELDS = new Set([
  'timespent',
  'timeestimate',
  'timeoriginalestimate',
  'worklogid',
]);

/** What one of the user's own events is, or null when it isn't their work. */
function eventSignal(event: StoredEvent): ActivitySignal | null {
  const signal = (kind: ActivityKind, label: string): ActivitySignal => ({
    id: event.id,
    source: 'jira',
    lane: 'jira',
    at: event.at,
    kind,
    issueKey: event.issueKey,
    label,
  });
  switch (event.type) {
    case 'status':
      return signal('status', `${event.from ?? '?'} → ${event.to ?? '?'}`);
    case 'comment': {
      const line = event.body?.trim().split('\n')[0];
      return signal('comment', line ? `Comment: ${line}` : 'Comment');
    }
    case 'created':
      return signal('created', 'Created the issue');
    case 'assigned':
      return signal('assigned', 'Assigned to you');
    case 'field':
      // Assigned to someone else (to the user is `assigned`).
      if ((event.field ?? '').toLowerCase() === 'assignee')
        return signal('handoff', `Handed to ${event.to ?? 'nobody'}`);
      // Logging time changes these; the worklog itself is the signal.
      return WORKLOG_FIELDS.has((event.field ?? '').toLowerCase())
        ? null
        : {
            ...signal('field', `Edited ${event.field ?? 'a field'}`),
            ...(event.field ? { field: event.field } : {}),
          };
    default:
      // A linked issue's move is already its own issue's status change.
      return null;
  }
}

/** Prefixes of things written like keys that are never issues (`UTF-8`). */
const NOT_PROJECTS = new Set([
  'AES',
  'CVE',
  'HTTP',
  'ISO',
  'MD',
  'RFC',
  'SHA',
  'TLS',
  'UTF',
]);

/**
 * Projects the commits give reason to believe in: one a branch is named
 * for, or one with several issues among their keys.
 */
function likelyProjects(commits: CommitRow[]): Set<string> {
  const numbers = new Map<string, Set<string>>();
  const named = new Set<string>();
  for (const commit of commits) {
    for (const key of commit.issueKeys) {
      const project = issueKeyProject(key);
      if (commit.branch?.includes(key)) named.add(project);
      numbers.set(project, (numbers.get(project) ?? new Set()).add(key));
    }
  }
  const likely = new Set(named);
  for (const [project, keys] of numbers)
    if (keys.size >= 3) likely.add(project);
  for (const project of NOT_PROJECTS) likely.delete(project);
  return likely;
}

export function createActivityQueries(deps: {
  activity: ActivityRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  syncState: SyncStateRepository;
  repositories: () => Repository[];
  /** The projects the user can browse: keys outside them aren't issues. */
  projects: () => readonly string[];
  drafts: WorklogDraftRepository;
  /** Timers: their time is drafts of its own (docs/plans/playbooks.md › Timers). */
  timers?: TimerRepository;
  /** Settings › Timesheet's rules, for whether drafts still hold. */
  preferences: () => Preferences;
  /** Working days and days off, the calendar feed's too. */
  calendar: () => WorkCalendar;
  /** The signed-in user's account id: their issues make Today and Blockers. */
  me: () => string | null;
}): Pick<
  Queries,
  | 'activity'
  | 'workedOn'
  | 'worklogDrafts'
  | 'worklogDraft'
  | 'worklogDraftsStatus'
  | 'standup'
  | 'standupIssues'
> {
  const ours = siteIssue(deps.projects, deps.issues);
  /**
   * Timers' entries (docs/plans/playbooks.md › Timers), one per issue per
   * day, from their first start for the time they hold, never rounded: a
   * running one up to now (the window grows it with the clock). Those whose
   * time went into a draft don't show.
   */
  const timerDrafts = (entries: readonly TimerEntry[]) => {
    const now = Date.now();
    return entries
      .filter((entry) => !entry.draftId)
      .map((entry) => ({
        id: entry.id,
        issueKey: entry.issueKey,
        startedAt: entry.startedAt,
        seconds: entrySeconds(entry, now),
        carried: false,
        reason: entry.runningSince === null ? 'Timer' : 'Timer running',
        evidence: [],
        timer: {
          held: entry.seconds,
          runningSince: entry.runningSince,
          ...(entry.startedFrom ? { from: entry.startedFrom } : {}),
        },
      }));
  };
  /** Drafts and timers' entries as the Timesheet shows them, by start. */
  const shownDrafts = (
    rows: readonly DraftRow[],
    parts: ReturnType<typeof timerDrafts>,
  ): WorklogDraft[] => {
    const issues = deps.issues.byKeys([
      ...new Set([
        ...rows.map((row) => row.issueKey),
        ...parts.map((part) => part.issueKey),
      ]),
    ]);
    const withIssue = <T extends { issueKey: string }>(row: T) => {
      const issue = issues.get(row.issueKey);
      return {
        ...row,
        issueSummary: issue?.summary ?? '',
        ...(issue ? { issueType: issue.type } : {}),
        ...(issue?.epic ? { epic: issue.epic } : {}),
      };
    };
    return [
      ...rows.map((row) =>
        withIssue({
          id: row.id,
          issueKey: row.issueKey,
          startedAt: row.startedAt,
          seconds: row.seconds,
          carried: row.carried,
          reason: row.reason,
          evidence: row.evidence,
          ...(row.pinned ? { pinned: true } : {}),
        }),
      ),
      ...parts.map(withIssue),
    ].sort((a, b) => a.startedAt - b.startedAt);
  };
  const queries: Pick<Queries, 'activity' | 'worklogDrafts' | 'worklogDraft'> =
    {
      worklogDrafts: ({ from, to }) => ({
        data: shownDrafts(
          deps.drafts.range(from, to),
          timerDrafts(deps.timers?.between(from, to) ?? []),
        ),
        syncedAt: null,
      }),
      worklogDraft: ({ id }) => ({
        data:
          shownDrafts(
            deps.drafts.byIds([id]),
            timerDrafts(deps.timers?.byIds([id]) ?? []),
          )[0] ?? null,
        syncedAt: null,
      }),
      activity: ({ from, to }) => {
        const start = parseIsoDate(from).getTime();
        const end = parseIsoDate(to).getTime();
        const repos = deps.repositories();
        const projects = deps.projects();
        const signals: ActivitySignal[] = [];

        for (const event of deps.activity.ownEvents(start, end)) {
          const signal = eventSignal(event);
          if (signal) signals.push(signal);
        }

        // Worklogs are kept by Monday week.
        for (const worklog of deps.worklogs.between(
          startOfWeek(from),
          to,
          start,
          end,
        )) {
          signals.push({
            id: `w:${worklog.id}`,
            source: 'jira',
            lane: 'jira',
            at: worklog.startedAt,
            kind: 'worklog',
            issueKey: worklog.issueKey,
            label: `worklog ${formatDuration(worklog.seconds)}`,
            seconds: worklog.seconds,
          });
        }

        const repoNames = new Map(repos.map((repo) => [repo.id, repo.name]));
        const commits = deps.activity.commits(
          start,
          end,
          repos.map((repo) => repo.id),
        );
        const likely = likelyProjects(commits);
        for (const commit of commits) {
          // A key of a project the user can browse first; else one whose
          // project looks like a project (a repository shared with another
          // site's projects), never `UTF-8`.
          const key =
            commit.issueKeys.find((k) => inKnownProject(k, projects)) ??
            commit.issueKeys.find((k) => likely.has(issueKeyProject(k)));
          signals.push({
            id: `g:${commit.repoId}:${commit.sha}`,
            source: 'git',
            lane: commit.repoId,
            at: commit.at,
            kind: 'commit',
            ...(key ? { issueKey: key } : {}),
            label: commit.subject,
            commit: {
              repo: repoNames.get(commit.repoId) ?? '',
              sha: commit.sha,
              ...(commit.branch ? { branch: commit.branch } : {}),
            },
          });
        }

        signals.sort((a, b) => a.at - b.at);
        const keys = [
          ...new Set(signals.flatMap((s) => (s.issueKey ? [s.issueKey] : []))),
        ];
        const summaries: Record<string, string> = {};
        for (const [key, issue] of deps.issues.byKeys(keys))
          summaries[key] = issue.summary;
        const data: Activity = {
          lanes: [
            { id: 'jira', source: 'jira', name: 'Jira' },
            ...repos.map((repo) => ({
              id: repo.id,
              source: 'git' as const,
              name: repo.name,
            })),
          ],
          signals,
          summaries,
        };
        return {
          data,
          syncedAt: deps.syncState.get(topics.activity()).lastSyncedAt,
        };
      },
    };
  // The standup for a day (shared/standup.ts): its previous working day
  // and that day's carry-over reach back at most twice CARRY_DAYS. Only
  // this site's issues, as for drafts.
  const standup: Queries['standup'] = ({ date }) => {
    const calendar = deps.calendar();
    const { data, syncedAt } = queries.activity({
      from: addDays(date, -2 * CARRY_DAYS),
      to: addDays(date, 1),
    });
    const signals = data.signals.filter(
      (signal) => !signal.issueKey || ours(signal.issueKey),
    );
    const named = deps.issues.byKeys([
      ...new Set(signals.flatMap((s) => (s.issueKey ? [s.issueKey] : []))),
    ]);
    const issues = new Map(named);
    for (const issue of deps.issues.list('assigned'))
      issues.set(issue.key, issue);
    return {
      data: planStandup({
        date,
        isWorkingDay: (day) => isWorkingDay(day, calendar),
        signals,
        issues: [...issues.values()],
        me: deps.me(),
        rules: draftRules(deps.preferences()),
      }),
      syncedAt,
    };
  };
  return {
    ...queries,
    // The windows' signals (own events, worklogs) and every assignment to
    // the user, by anyone; shared/worked-on.ts decides what counts.
    workedOn: () => {
      const today = isoDate(new Date());
      const ranges = workedOnRanges(today, deps.preferences().weekStartsOn);
      const windows = Object.fromEntries(
        WORKED_ON_WINDOWS.map((window) => [
          window,
          {
            start: parseIsoDate(ranges[window].from).getTime(),
            end: parseIsoDate(ranges[window].to).getTime(),
          },
        ]),
      ) as Record<WorkedOnWindow, { start: number; end: number }>;
      const from = [ranges.week.from, ranges.lastMonth.from].sort()[0];
      const to = [ranges.week.to, ranges.month.to].sort()[1];
      const { data, syncedAt } = queries.activity({ from, to });
      const assigned = deps.activity
        .assignedEvents(
          parseIsoDate(from).getTime(),
          parseIsoDate(to).getTime(),
        )
        .map((event) => ({
          at: event.at,
          kind: 'assigned' as const,
          issueKey: event.issueKey,
        }));
      return {
        data: workedOnKeys([...data.signals, ...assigned], windows),
        syncedAt,
      };
    },
    // Whether the drafts in a range still hold: each generation's record
    // against today's signals and logged time.
    worklogDraftsStatus: ({ from, to }) => {
      const today = isoDate(new Date());
      const rules = draftRules(deps.preferences());
      const reasons = deps.drafts.runs(from, to).flatMap((run) => {
        const last = run.to <= today ? run.to : addDays(today, 1);
        const { signals } = queries.activity({ from: run.from, to: last }).data;
        const logged = [];
        for (
          let week = startOfWeek(run.from);
          week < last;
          week = addDays(week, 7)
        )
          logged.push(...deps.worklogs.week(week));
        const stale = draftsStale(run, {
          signals: weighedSignalIds(signals, run.from, last, rules),
          logged: loggedByDay(logged, run.from, last),
        });
        return stale ? [stale] : [];
      });
      return { data: { stale: reasons[0] ?? null }, syncedAt: null };
    },
    standup,
    // The standup's issues as stored, each once, for drawing them as My
    // work does (the Activity page's Standup view, Inbox's standup item).
    standupIssues: ({ date }) => {
      const { data, syncedAt } = standup({ date });
      const keys = [
        ...new Set(
          [...data.blockers, ...data.yesterday, ...data.today].map(
            (line) => line.issueKey,
          ),
        ),
      ];
      const found = deps.issues.byKeys(keys);
      return {
        data: keys.flatMap((key) => found.get(key) ?? []),
        syncedAt,
      };
    },
  };
}
