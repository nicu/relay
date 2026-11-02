// The demo's made-up team (Northwind, project NW), seeded once into an empty
// demo folder: issues with their descriptions and comments, two epics with
// their issues, months of worklogs, the user's own Jira activity on the days
// left unlogged (what drafts are made from), teammates' changes for Inbox, a
// git repository of the user's commits, a vacation in the calendar feed and
// a day off added by hand. Dates are relative to the day it's seeded.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  addDays,
  isoDate,
  normalizeDaysOff,
  parseIsoDate,
  startOfWeek,
  type FeedDayOff,
} from '../../shared/calendar';
import { epicList } from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { normalizePreferences } from '../../shared/settings';
import type { AppContext } from '../core/context';
import { createActivityRepository } from '../db/activity';
import { createInboxRepository, type StoredEvent } from '../db/inbox';
import { createIssueDetailsRepository } from '../db/issue-details';
import { createIssueRepository } from '../db/issues';
import { createSyncStateRepository } from '../db/sync-state';
import { createStatusRepository } from '../db/statuses';
import { createWorklogRepository, type WorklogRow } from '../db/worklogs';
import { detailsFromIssue, toCommentRow } from '../jira/issue-details';
import { toIssueRow } from '../jira/issues';

const SITE = {
  name: 'Northwind',
  url: 'https://northwind-demo.atlassian.net',
  cloudId: 'demo',
};
const ME = { id: 'demo-me', name: 'Alex Morgan' };
const PRIYA = { id: 'demo-priya', name: 'Priya Nair' };
const TOM = { id: 'demo-tom', name: 'Tom Becker' };
const SAM = { id: 'demo-sam', name: 'Sam Okafor' };
type Person = typeof ME;
const EMAIL = 'alex@northwind.example';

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
type Status = keyof typeof STATUS;

const EPICS: Record<
  string,
  { summary: string; lead: Person; due: number; description: string }
> = {
  'NW-100': {
    summary: 'Checkout redesign',
    lead: PRIYA,
    due: 24,
    description:
      'One-page checkout: address, delivery and payment on one screen, with inline errors instead of reloads. Target: checkout drop-off under 18%.',
  },
  'NW-200': {
    summary: 'Mobile offline mode',
    lead: TOM,
    due: 45,
    description:
      'Orders placed without a connection queue on the device and sync when back online, with a banner when something conflicts.',
  },
};

interface DemoIssue {
  key: string;
  summary: string;
  type: string;
  epic: string | null;
  status: Status;
  assignee: Person;
  description: string;
  /** Days ago it was created. */
  created: number;
  comments?: [Person, number, string][];
}

const ISSUES: DemoIssue[] = [
  {
    key: 'NW-112',
    summary: 'Address autocomplete on checkout',
    type: 'Story',
    epic: 'NW-100',
    status: 'review',
    assignee: ME,
    created: 34,
    description:
      'Suggest addresses as the customer types the postcode, from the new address API. Falls back to manual entry when the API is slow (over 400 ms).',
    comments: [
      [PRIYA, 6, 'Design is final in Figma, page "Checkout v3".'],
      [ME, 2, 'Wired the postcode lookup to the new address API.'],
    ],
  },
  {
    key: 'NW-118',
    summary: 'Payment step error states',
    type: 'Story',
    epic: 'NW-100',
    status: 'progress',
    assignee: ME,
    created: 30,
    description:
      'Declined cards, 3-D Secure timeouts and network errors show inline under the card field, with what to do next. No full-page errors.',
    comments: [
      [ME, 3, 'Card declined and 3-D Secure timeout now show inline.'],
      [
        PRIYA,
        0,
        '@Alex Morgan can you check the declined-card copy with design before Friday?',
      ],
    ],
  },
  {
    key: 'NW-121',
    summary: 'Saved cards list',
    type: 'Story',
    epic: 'NW-100',
    status: 'todo',
    assignee: ME,
    created: 21,
    description:
      'Returning customers pick a saved card; the last used one is first. Expired cards show greyed with Update.',
  },
  {
    key: 'NW-124',
    summary: 'Delivery slot picker',
    type: 'Story',
    epic: 'NW-100',
    status: 'done',
    assignee: PRIYA,
    created: 38,
    description:
      'Pick a delivery day and a two-hour slot; full slots show why.',
  },
  {
    key: 'NW-127',
    summary: 'Checkout analytics events',
    type: 'Task',
    epic: 'NW-100',
    status: 'progress',
    assignee: SAM,
    created: 16,
    description:
      'Send step_viewed and step_completed for each checkout step, for the drop-off dashboard.',
  },
  {
    key: 'NW-221',
    summary: 'Apple Pay button misaligned on iPad',
    type: 'Bug',
    epic: 'NW-100',
    status: 'todo',
    assignee: ME,
    created: 0,
    description:
      'On iPad in landscape the Apple Pay button sits 8 px below the card field. Seen on iPadOS 18, Safari.',
  },
  {
    key: 'NW-204',
    summary: 'Sync queue for offline orders',
    type: 'Story',
    epic: 'NW-200',
    status: 'progress',
    assignee: ME,
    created: 26,
    description:
      'Orders placed offline go to a local queue and are sent in order once the device is back online, retrying with backoff.',
    comments: [
      [TOM, 5, 'Can the queue survive an app update?'],
      [ME, 4, 'Queue retries with backoff; orders keep their local ids.'],
    ],
  },
  {
    key: 'NW-209',
    summary: 'Conflict banner when back online',
    type: 'Story',
    epic: 'NW-200',
    status: 'todo',
    assignee: ME,
    created: 12,
    description:
      'When a queued order no longer applies (an item sold out), show a banner that opens the order to fix it.',
  },
  {
    key: 'NW-215',
    summary: 'Crash on resume with an empty cart',
    type: 'Bug',
    epic: 'NW-200',
    status: 'done',
    assignee: ME,
    created: 18,
    description:
      'Resuming the app after the cart was cleared on another device crashes on the cart badge.',
    comments: [
      [ME, 7, 'Root cause: resume restored a cart that was already cleared.'],
      [TOM, 1, 'Verified on 4.2 RC, closing.'],
    ],
  },
  {
    key: 'NW-212',
    summary: 'Offline indicator in the header',
    type: 'Story',
    epic: 'NW-200',
    status: 'review',
    assignee: TOM,
    created: 14,
    description:
      'A quiet "Offline" pill in the header while there is no connection.',
  },
  {
    key: 'NW-220',
    summary: 'Release checklist for 4.2',
    type: 'Task',
    epic: null,
    status: 'progress',
    assignee: ME,
    created: 9,
    description:
      'Feature flags, store screenshots, release notes and the staged rollout plan for 4.2.',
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

/** Commits on the unlogged days and before: issue, branch, subject. */
const COMMITS: [string, string, string][] = [
  ['NW-118', 'feature/NW-118-payment-errors', 'Show card declined inline'],
  ['NW-118', 'feature/NW-118-payment-errors', 'Handle 3-D Secure timeout'],
  ['NW-204', 'feature/NW-204-sync-queue', 'Retry queued orders with backoff'],
  [
    'NW-204',
    'feature/NW-204-sync-queue',
    'Keep local order ids across retries',
  ],
  ['NW-112', 'feature/NW-112-address-autocomplete', 'Debounce postcode lookup'],
  ['NW-215', 'fix/NW-215-resume-crash', 'Guard the cart badge on resume'],
];

const DAY = 86_400_000;
const at = (day: string, hours: number) =>
  parseIsoDate(day).getTime() + hours * HOUR * 1000;
const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const user = (person: Person) => ({
  accountId: person.id,
  displayName: person.name,
});

function rawIssue(issue: DemoIssue, index: number, now: number) {
  const epic = issue.epic ? EPICS[issue.epic] : null;
  return {
    id: String(10000 + index),
    key: issue.key,
    fields: {
      summary: issue.summary,
      status: STATUS[issue.status],
      issuetype: { name: issue.type },
      project: { key: 'NW', name: 'Northwind' },
      assignee: user(issue.assignee),
      reporter: user(PRIYA),
      priority: { name: index % 3 === 0 ? 'High' : 'Medium' },
      labels: issue.type === 'Bug' ? ['customer-reported'] : [],
      created: new Date(now - issue.created * DAY).toISOString(),
      updated: new Date(now - index * 3_600_000).toISOString(),
      ...(issue.status === 'done'
        ? { resolutiondate: new Date(now - 2 * DAY).toISOString() }
        : {}),
      ...(issue.epic && epic
        ? {
            parent: {
              key: issue.epic,
              fields: {
                summary: epic.summary,
                issuetype: { name: 'Epic', hierarchyLevel: 1 },
              },
            },
          }
        : {}),
      description: adf(issue.description),
      comment: {
        startAt: 0,
        total: issue.comments?.length ?? 0,
        maxResults: 50,
        comments: [],
      },
    },
  };
}

function rawEpic(key: string, index: number, now: number) {
  const epic = EPICS[key];
  return {
    id: String(9000 + index),
    key,
    fields: {
      summary: epic.summary,
      status: STATUS.progress,
      issuetype: { name: 'Epic', hierarchyLevel: 1 },
      project: { key: 'NW', name: 'Northwind' },
      assignee: user(epic.lead),
      reporter: user(epic.lead),
      labels: [],
      created: new Date(now - 60 * DAY).toISOString(),
      updated: new Date(now - DAY).toISOString(),
      duedate: isoDate(new Date(now + epic.due * DAY)),
      description: adf(epic.description),
    },
  };
}

/** A git repository of the user's commits, with a GitHub remote. */
function seedRepository(dir: string, days: string[]) {
  mkdirSync(dir, { recursive: true });
  const git = (args: string[], env: Record<string, string> = {}) =>
    spawnSync('git', args, {
      cwd: dir,
      env: { ...process.env, ...env },
      encoding: 'utf8',
    });
  if (git(['init', '-q', '-b', 'main']).status !== 0) return false;
  git(['config', 'user.email', EMAIL]);
  git(['config', 'user.name', ME.name]);
  git(['remote', 'add', 'origin', 'git@github.com:northwind/storefront.git']);
  const commit = (message: string, when: number) => {
    writeFileSync(path.join(dir, 'CHANGES.md'), `${message}\n${when}\n`, {
      flag: 'a',
    });
    git(['add', '.']);
    const date = new Date(when).toISOString();
    git(['commit', '-q', '-m', message], {
      GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_DATE: date,
    });
  };
  commit('Initial storefront', parseIsoDate(days[0]).getTime() - 30 * DAY);
  days.forEach((day, i) => {
    for (const [n, [key, branch, subject]] of COMMITS.entries()) {
      if ((n + i) % 3 !== 0) continue;
      // Each branch grows over the days, from main the first time.
      if (git(['checkout', '-q', branch]).status !== 0)
        git(['checkout', '-q', '-b', branch, 'main']);
      commit(`${key} ${subject}`, at(day, 10 + n * 1.2));
    }
    git(['checkout', '-q', 'main']);
  });
  return true;
}

const WORKFLOW = [
  { id: '1', name: 'To Do', category: 'new' as const },
  { id: '3', name: 'In Progress', category: 'indeterminate' as const },
  { id: '10001', name: 'In Review', category: 'indeterminate' as const },
  { id: '10002', name: 'Done', category: 'done' as const },
];
const PRIORITIES = ['Highest', 'High', 'Medium', 'Low', 'Lowest'].map(
  (name, index) => ({ id: String(index + 1), name }),
);
const ISSUE_TYPES = {
  NW: ['Story', 'Task', 'Bug'].map((name, index) => ({
    id: String(100 + index),
    name,
    subtask: false,
  })),
};

/**
 * Seeds the demo folder once: nothing happens when it already has an
 * account. `siteUrl`: where its Jira answers (a fake one, RELAY_DEMO_JIRA),
 * else Northwind's made-up site, which nothing reaches.
 */
export function seedDemo(
  context: AppContext,
  demoDir: string,
  siteUrl: string | null = null,
) {
  const { settings, db } = context;
  if (settings.get('jira.account')) return;
  const now = Date.now();
  const today = isoDate(new Date(now));

  settings.set('jira.site', { ...SITE, url: siteUrl ?? SITE.url });
  settings.set('jira.account', ME);
  settings.set('jira.email', EMAIL);
  settings.set('jira.auth', 'token');
  settings.set('jira.projects', { keys: ['NW'], readAt: now });

  // Issues, My work, each epic's issues, and every issue's details.
  const issues = createIssueRepository(db);
  const syncState = createSyncStateRepository(db);
  const raws = [
    ...Object.keys(EPICS).map((key, i) => rawEpic(key, i, now)),
    ...ISSUES.map((issue, i) => rawIssue(issue, i, now)),
  ];
  const rows = raws.map(toIssueRow).filter((row) => row !== null);
  issues.upsertRows(rows);
  // Epics are in no list of their own: the tabs' list keeps them stored
  // (as it does the sidebar's), or replacing a list would prune them.
  issues.addToList(
    'tabs',
    rows.filter((row) => row.issue_type === 'Epic'),
  );
  issues.replaceList(
    'assigned',
    rows.filter(
      (row) => row.issue_type !== 'Epic' && row.assignee_id === ME.id,
    ),
  );
  syncState.markSynced(topics.list('assigned'), now);
  for (const key of Object.keys(EPICS)) {
    issues.replaceList(
      epicList(key),
      rows.filter((row) => row.epic_key === key),
    );
    syncState.markSynced(topics.list(epicList(key)), now);
  }
  const details = createIssueDetailsRepository(db);
  let commentId = 1;
  details.replaceMany(
    raws.map((raw) => {
      const issue = ISSUES.find((i) => i.key === raw.key);
      const comments = (issue?.comments ?? [])
        .map(([person, daysAgo, text]) =>
          toCommentRow(raw.key, {
            id: `demo-comment-${commentId++}`,
            author: user(person),
            body: adf(text),
            created: new Date(now - daysAgo * DAY - 3 * 3_600_000),
          }),
        )
        .filter((row) => row !== null);
      return detailsFromIssue(raw.key, raw, comments, []);
    }),
    now,
  );
  for (const raw of raws) {
    details.replaceExtras(raw.key, { remoteLinks: [], development: null }, now);
    syncState.markSynced(topics.issue(raw.key), now);
  }

  // Days off: a vacation from the calendar two weeks ago, a holiday by hand.
  const thisWeek = startOfWeek(today);
  const vacationStart = addDays(thisWeek, -14);
  const vacation: FeedDayOff[] = [
    { start: vacationStart, end: addDays(vacationStart, 4), title: 'Vacation' },
  ];
  settings.set('calendar.feed', { daysOff: vacation, readAt: now - 600_000 });
  const holiday = addDays(thisWeek, -25);
  const isOff = (day: string) =>
    day === holiday ||
    vacation.some((off) => off.start <= day && day <= off.end);

  // Worklogs on every working day from six weeks back, except the ones
  // left for drafts: today, yesterday and last Friday.
  const unlogged = [addDays(thisWeek, -3), addDays(today, -1), today].filter(
    (day, i, all) => all.indexOf(day) === i,
  );
  const byWeek = new Map<string, WorklogRow[]>();
  const issueOf = new Map(ISSUES.map((issue) => [issue.key, issue]));
  const workedDays: string[] = [];
  let id = 1;
  for (let day = addDays(thisWeek, -42); day <= today; day = addDays(day, 1)) {
    const weekday = parseIsoDate(day).getDay();
    const week = startOfWeek(day);
    if (!byWeek.has(week)) byWeek.set(week, []);
    if (weekday === 0 || weekday === 6 || isOff(day)) continue;
    workedDays.push(day);
    if (unlogged.includes(day)) continue;
    const plan = DAY_PLANS[(parseIsoDate(day).getDate() + weekday) % 4];
    for (const [key, from, hours] of plan) {
      const issue = issueOf.get(key);
      if (!issue) continue;
      // Numeric, as Jira's are (its worklog/updated and /list take numbers).
      const worklogId = String(20_000 + id++);
      const started = at(day, from);
      const epic = issue.epic ? EPICS[issue.epic] : null;
      byWeek.get(week)?.push({
        id: worklogId,
        week,
        issue_key: key,
        issue_summary: issue.summary,
        epic_key: issue.epic,
        epic_summary: epic?.summary ?? null,
        started_at: started,
        seconds: hours * HOUR,
        comment: null,
        raw: JSON.stringify({
          id: worklogId,
          author: user(ME),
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
  const own: StoredEvent[] = [];
  let eventId = 1;
  const event = (
    list: StoredEvent[],
    when: number,
    actor: Person,
    rest: Partial<StoredEvent> & Pick<StoredEvent, 'issueKey' | 'type'>,
  ) =>
    list.push({
      id: `demo-event-${eventId++}`,
      actor,
      at: when,
      self: actor.id === ME.id,
      ...rest,
    });
  const status = (from: Status, to: Status) => ({
    type: 'status' as const,
    from: STATUS[from].name,
    to: STATUS[to].name,
    fromId: STATUS[from].id,
    toId: STATUS[to].id,
  });
  for (const day of unlogged) {
    event(own, at(day, 9.5), ME, {
      issueKey: 'NW-118',
      ...status('todo', 'progress'),
    });
    event(own, at(day, 10.2), ME, {
      issueKey: 'NW-118',
      type: 'comment',
      body: 'Declined card copy updated.',
    });
    event(own, at(day, 11.4), ME, {
      issueKey: 'NW-204',
      type: 'comment',
      body: 'Backoff capped at 5 minutes.',
    });
    event(own, at(day, 14.1), ME, {
      issueKey: 'NW-204',
      ...status('progress', 'review'),
    });
    event(own, at(day, 15.3), ME, {
      issueKey: 'NW-112',
      type: 'field',
      field: 'Description',
      fieldId: 'description',
    });
  }
  event(own, at(addDays(today, -1), 9.1), ME, {
    issueKey: 'NW-220',
    type: 'field',
    field: 'Labels',
    fieldId: 'labels',
  });
  createActivityRepository(db).keepEvents(own);
  syncState.markSynced(topics.activity(), now);

  // Teammates' changes on the user's issues: what Inbox sorts.
  const inbox: StoredEvent[] = [];
  const hoursAgo = (h: number) => now - h * 3_600_000;
  event(inbox, hoursAgo(1), PRIYA, {
    issueKey: 'NW-118',
    type: 'mention',
    body: '@Alex Morgan can you check the declined-card copy with design before Friday?',
  });
  event(inbox, hoursAgo(2), TOM, {
    issueKey: 'NW-221',
    type: 'created',
  });
  event(inbox, hoursAgo(2), TOM, {
    issueKey: 'NW-221',
    type: 'assigned',
    from: TOM.name,
    to: ME.name,
    fromId: TOM.id,
    toId: ME.id,
  });
  event(inbox, hoursAgo(4), TOM, {
    issueKey: 'NW-204',
    ...status('review', 'progress'),
  });
  event(inbox, hoursAgo(4.1), TOM, {
    issueKey: 'NW-204',
    type: 'comment',
    body: 'Sending back: the queue loses orders when the app is killed mid-retry.',
  });
  event(inbox, hoursAgo(20), TOM, {
    issueKey: 'NW-215',
    type: 'comment',
    body: 'Verified on 4.2 RC, closing.',
  });
  event(inbox, hoursAgo(20.2), TOM, {
    issueKey: 'NW-215',
    ...status('review', 'done'),
  });
  event(inbox, hoursAgo(26), PRIYA, {
    issueKey: 'NW-112',
    type: 'field',
    field: 'Priority',
    fieldId: 'priority',
    from: 'Medium',
    to: 'High',
  });
  event(inbox, hoursAgo(30), SAM, {
    issueKey: 'NW-209',
    type: 'assigned',
    from: SAM.name,
    to: ME.name,
    fromId: SAM.id,
    toId: ME.id,
  });
  event(inbox, hoursAgo(50), PRIYA, {
    issueKey: 'NW-112',
    type: 'comment',
    body: 'Design is final in Figma, page "Checkout v3".',
  });
  createInboxRepository(db).upsertEvents(inbox);
  syncState.markSynced(topics.inbox(), now);

  // What sync reads and the menus work from offline: the project's workflow,
  // each issue's moves, the site's priorities and issue types.
  createStatusRepository(db).replaceProject('NW', WORKFLOW);
  for (const row of rows) {
    const from = row.status_id;
    const moves = WORKFLOW.filter((status) => status.id !== from).map((to) => ({
      transitionId: `to-${to.id}`,
      to,
    }));
    details.replaceExtras(row.key, { transitions: { from, moves } }, now);
  }
  settings.set('jira.priorities', PRIORITIES);
  settings.set('jira.issueTypes', ISSUE_TYPES);

  // Preferences: the holiday, and the repository Activity scans.
  const repoDir = path.join(demoDir, 'repos', 'storefront');
  const repo = seedRepository(repoDir, workedDays.slice(-12));
  settings.set(
    'app.preferences',
    normalizePreferences({
      ...settings.get('app.preferences'),
      daysOff: normalizeDaysOff([{ start: holiday, end: holiday }]),
      repositories: repo
        ? [{ id: 'repo-storefront', name: 'storefront', path: repoDir }]
        : [],
    }),
  );
}
