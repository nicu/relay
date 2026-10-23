// The demo's made-up team (Northwind, project NW), seeded once into an empty
// demo folder: issues, months of worklogs, the user's own Jira activity on
// the days left unlogged (what drafts are made from), a vacation in the
// calendar feed and a day off added by hand. Dates are relative to today.

import {
  addDays,
  isoDate,
  normalizeDaysOff,
  parseIsoDate,
  startOfWeek,
  type FeedDayOff,
} from '../../shared/calendar';
import { topics } from '../../shared/data/topics';
import { normalizePreferences } from '../../shared/settings';
import type { AppContext } from '../core/context';
import { createActivityRepository } from '../db/activity';
import type { StoredEvent } from '../db/inbox';
import { createIssueRepository } from '../db/issues';
import { createSyncStateRepository } from '../db/sync-state';
import { createWorklogRepository, type WorklogRow } from '../db/worklogs';
import { toIssueRow } from '../jira/issues';

const SITE = {
  name: 'Northwind',
  url: 'https://northwind-demo.atlassian.net',
  cloudId: 'demo',
};
const ME = { id: 'demo-me', name: 'Alex Morgan' };
const PEOPLE = [
  { id: 'demo-priya', name: 'Priya Nair' },
  { id: 'demo-tom', name: 'Tom Becker' },
];

const STATUS = {
  todo: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
  progress: {
    id: '3',
    name: 'In Progress',
    statusCategory: { key: 'indeterminate' },
  },
  review: {
    id: '10001',
    name: 'In Review',
    statusCategory: { key: 'indeterminate' },
  },
  done: { id: '10002', name: 'Done', statusCategory: { key: 'done' } },
};

const EPICS = {
  'NW-100': 'Checkout redesign',
  'NW-200': 'Mobile offline mode',
};

const ISSUES: {
  key: string;
  summary: string;
  type: string;
  epic: keyof typeof EPICS | null;
  status: keyof typeof STATUS;
}[] = [
  {
    key: 'NW-112',
    summary: 'Address autocomplete on checkout',
    type: 'Story',
    epic: 'NW-100',
    status: 'review',
  },
  {
    key: 'NW-118',
    summary: 'Payment step error states',
    type: 'Story',
    epic: 'NW-100',
    status: 'progress',
  },
  {
    key: 'NW-121',
    summary: 'Saved cards list',
    type: 'Story',
    epic: 'NW-100',
    status: 'todo',
  },
  {
    key: 'NW-204',
    summary: 'Sync queue for offline orders',
    type: 'Story',
    epic: 'NW-200',
    status: 'progress',
  },
  {
    key: 'NW-209',
    summary: 'Conflict banner when back online',
    type: 'Story',
    epic: 'NW-200',
    status: 'todo',
  },
  {
    key: 'NW-215',
    summary: 'Crash on resume with an empty cart',
    type: 'Bug',
    epic: 'NW-200',
    status: 'done',
  },
  {
    key: 'NW-220',
    summary: 'Release checklist for 4.2',
    type: 'Task',
    epic: null,
    status: 'progress',
  },
];

const HOUR = 3600;

/** A day's worklogs: which issues, from when, how long (hours). */
const DAY_PLANS: [string, number, number][][] = [
  [
    ['NW-112', 9, 3],
    ['NW-220', 13, 1],
    ['NW-118', 14, 4],
  ],
  [
    ['NW-204', 9, 4],
    ['NW-215', 14, 2],
    ['NW-209', 16, 2],
  ],
  [
    ['NW-118', 9, 2.5],
    ['NW-112', 11.5, 1.5],
    ['NW-204', 14, 4],
  ],
  [
    ['NW-215', 9, 1],
    ['NW-204', 10, 3],
    ['NW-220', 14, 1.5],
    ['NW-118', 15.5, 2.5],
  ],
];

const COMMENTS: Record<string, string> = {
  'NW-112': 'Wired the postcode lookup to the new address API.',
  'NW-118': 'Card declined and 3-D Secure timeout now show inline.',
  'NW-204': 'Queue retries with backoff; orders keep their local ids.',
  'NW-215': 'Root cause: resume restored a cart that was already cleared.',
};

const at = (day: string, hours: number) =>
  parseIsoDate(day).getTime() + hours * HOUR * 1000;

function rawIssue(issue: (typeof ISSUES)[number], index: number, now: number) {
  return {
    id: String(10000 + index),
    key: issue.key,
    fields: {
      summary: issue.summary,
      status: STATUS[issue.status],
      issuetype: { name: issue.type },
      project: { key: 'NW', name: 'Northwind' },
      assignee: { accountId: ME.id, displayName: ME.name },
      reporter: { accountId: PEOPLE[0].id, displayName: PEOPLE[0].name },
      priority: { name: index % 3 === 0 ? 'High' : 'Medium' },
      labels: [],
      created: new Date(now - (40 - index) * 86_400_000).toISOString(),
      updated: new Date(now - index * 3_600_000).toISOString(),
      ...(issue.epic
        ? {
            parent: {
              key: issue.epic,
              fields: {
                summary: EPICS[issue.epic],
                issuetype: { name: 'Epic', hierarchyLevel: 1 },
              },
            },
          }
        : {}),
    },
  };
}

function rawEpic(key: keyof typeof EPICS, index: number, now: number) {
  return {
    id: String(9000 + index),
    key,
    fields: {
      summary: EPICS[key],
      status: STATUS.progress,
      issuetype: { name: 'Epic', hierarchyLevel: 1 },
      project: { key: 'NW', name: 'Northwind' },
      assignee: { accountId: PEOPLE[1].id, displayName: PEOPLE[1].name },
      created: new Date(now - 60 * 86_400_000).toISOString(),
      updated: new Date(now - 86_400_000).toISOString(),
    },
  };
}

/** Seeds the demo folder once: nothing happens when it already has an account. */
export function seedDemo(context: AppContext) {
  const { settings, db } = context;
  if (settings.get('jira.account')) return;
  const now = Date.now();
  const today = isoDate(new Date(now));

  settings.set('jira.site', SITE);
  settings.set('jira.account', ME);
  settings.set('jira.email', 'alex@northwind.example');
  settings.set('jira.auth', 'token');
  settings.set('jira.projects', { keys: ['NW'], readAt: now });

  // Issues and My work.
  const issues = createIssueRepository(db);
  const rows = [
    ...Object.keys(EPICS).map((key, i) =>
      rawEpic(key as keyof typeof EPICS, i, now),
    ),
    ...ISSUES.map((issue, i) => rawIssue(issue, i, now)),
  ]
    .map(toIssueRow)
    .filter((row) => row !== null);
  issues.upsertRows(rows);
  issues.replaceList(
    'assigned',
    rows.filter((row) => row.issue_type !== 'Epic'),
  );
  const syncState = createSyncStateRepository(db);
  syncState.markSynced(topics.list('assigned'), now);

  // Days off: a vacation from the calendar two weeks ago, a holiday by hand.
  const thisWeek = startOfWeek(today);
  const vacationStart = addDays(thisWeek, -14);
  const vacation: FeedDayOff[] = [
    { start: vacationStart, end: addDays(vacationStart, 4), title: 'Vacation' },
  ];
  settings.set('calendar.feed', { daysOff: vacation, readAt: now - 600_000 });
  const holiday = addDays(thisWeek, -25);
  // Before the settings feature reads them (seedDemo runs first).
  settings.set(
    'app.preferences',
    normalizePreferences({
      ...(settings.get('app.preferences') ?? {}),
      daysOff: normalizeDaysOff([{ start: holiday, end: holiday }]),
    }),
  );
  const isOff = (day: string) =>
    day === holiday ||
    vacation.some((off) => off.start <= day && day <= off.end);

  // Worklogs on every working day from six weeks back, except the ones
  // left for drafts: today, yesterday and last Friday.
  const unlogged = new Set([today, addDays(today, -1), addDays(thisWeek, -3)]);
  const byWeek = new Map<string, WorklogRow[]>();
  const issueOf = new Map(ISSUES.map((issue) => [issue.key, issue]));
  let id = 1;
  for (let day = addDays(thisWeek, -42); day <= today; day = addDays(day, 1)) {
    const weekday = parseIsoDate(day).getDay();
    const week = startOfWeek(day);
    if (!byWeek.has(week)) byWeek.set(week, []);
    if (weekday === 0 || weekday === 6 || isOff(day) || unlogged.has(day))
      continue;
    const plan = DAY_PLANS[(parseIsoDate(day).getDate() + weekday) % 4];
    for (const [key, from, hours] of plan) {
      const issue = issueOf.get(key);
      if (!issue) continue;
      const worklogId = `demo-${id++}`;
      const started = at(day, from);
      byWeek.get(week)?.push({
        id: worklogId,
        week,
        issue_key: key,
        issue_summary: issue.summary,
        epic_key: issue.epic,
        epic_summary: issue.epic ? EPICS[issue.epic] : null,
        started_at: started,
        seconds: hours * HOUR,
        comment: null,
        raw: JSON.stringify({
          id: worklogId,
          author: { accountId: ME.id, displayName: ME.name },
          started: new Date(started).toISOString(),
          timeSpentSeconds: hours * HOUR,
        }),
      });
    }
  }
  const worklogs = createWorklogRepository(db);
  for (const [week, weekRows] of byWeek) {
    worklogs.replaceWeek(week, weekRows);
    syncState.markSynced(topics.worklogs(week), now);
  }

  // The user's own Jira activity on the unlogged days: what drafts weigh.
  const events: StoredEvent[] = [];
  const me = { id: ME.id, name: ME.name };
  let eventId = 1;
  const event = (day: string, hours: number, rest: Partial<StoredEvent>) =>
    events.push({
      id: `demo-event-${eventId++}`,
      issueKey: 'NW-118',
      type: 'comment',
      actor: me,
      at: at(day, hours),
      self: true,
      ...rest,
    });
  for (const day of unlogged) {
    if (day > today) continue;
    event(day, 9.5, {
      issueKey: 'NW-118',
      type: 'status',
      from: 'To Do',
      to: 'In Progress',
      fromId: STATUS.todo.id,
      toId: STATUS.progress.id,
    });
    event(day, 10.2, { issueKey: 'NW-118', body: COMMENTS['NW-118'] });
    event(day, 11.4, { issueKey: 'NW-204', body: COMMENTS['NW-204'] });
    event(day, 14.1, {
      issueKey: 'NW-204',
      type: 'status',
      from: 'In Progress',
      to: 'In Review',
      fromId: STATUS.progress.id,
      toId: STATUS.review.id,
    });
    event(day, 15.3, {
      issueKey: 'NW-112',
      type: 'field',
      field: 'Description',
      fieldId: 'description',
    });
    event(day, 16.2, { issueKey: 'NW-215', body: COMMENTS['NW-215'] });
  }
  event(addDays(today, -1), 9.1, {
    issueKey: 'NW-220',
    type: 'assigned',
    from: PEOPLE[1].name,
    to: ME.name,
    fromId: PEOPLE[1].id,
    toId: ME.id,
  });
  createActivityRepository(db).keepEvents(events);
  syncState.markSynced(topics.activity(), now);
}
