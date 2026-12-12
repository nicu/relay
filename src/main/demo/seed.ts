// The demo's made-up team (Northwind, project NW), seeded once into an empty
// demo folder: issues with their descriptions and comments, two epics with
// their issues, months of worklogs, the user's own Jira activity on the days
// left unlogged (what drafts are made from), teammates' changes for Inbox, a
// git repository of the user's commits, a vacation in the calendar feed and
// a day off added by hand, and what GitHub reports on a few issues through
// Jira's Development panel. Dates are relative to the day it's seeded.

import { runProcessSync } from '../outbound/process';
import { SAFE_CONFIG } from '../assistant/tools/run';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  addDays,
  isoDate,
  isWorkingDay,
  normalizeDaysOff,
  parseIsoDate,
  startOfWeek,
  WORK_WEEK,
  type FeedDayOff,
} from '../../shared/calendar';
import { epicList, projectList, releaseList } from '../../shared/data/queries';
import { releaseKey } from '../../shared/release-readiness';
import { topics } from '../../shared/data/topics';
import type { IssueDevelopment } from '../../shared/data/models';
import type { AppContext } from '../core/context';
import { createActivityRepository } from '../db/activity';
import { createInboxRepository, type StoredEvent } from '../db/inbox';
import { createIssueDetailsRepository } from '../db/issue-details';
import { createIssueRepository } from '../db/issues';
import { createSyncStateRepository } from '../db/sync-state';
import { createStatusRepository } from '../db/statuses';
import { seedEvidenceTriage } from './evidence-triage';
import { createWorklogRepository, type WorklogRow } from '../db/worklogs';
import { detailsFromIssue, toCommentRow } from '../jira/issue-details';
import { toIssueRow } from '../jira/issues';
import { demoAvatar } from './avatars';
import {
  redactError,
  type ErrorResolution,
  type NewError,
} from '../../shared/errors';
import { issueKeyProject } from '../../shared/issue-key';

const SITE = {
  name: 'Northwind',
  url: 'https://northwind-demo.atlassian.net',
  cloudId: 'demo',
};
/** The demo's projects: Northwind, and Shipping, which shares release 4.2. */
const PROJECTS: Record<string, string> = { NW: SITE.name, SHIP: 'Shipping' };
const projectOf = (key: string) => {
  const project = issueKeyProject(key);
  return { key: project, name: PROJECTS[project] ?? project };
};
/** The demo's own user (Northwind's): whose day off it places. */
export const DEMO_ME_ID = 'demo-me';
type Person = { id: string; name: string; avatarUrl?: string };
const ME: Person = {
  id: DEMO_ME_ID,
  name: 'Alex Morgan',
  avatarUrl: demoAvatar('alex'),
};
const PRIYA: Person = {
  id: 'demo-priya',
  name: 'Priya Nair',
  avatarUrl: demoAvatar('priya'),
};
const TOM: Person = {
  id: 'demo-tom',
  name: 'Tom Becker',
  avatarUrl: demoAvatar('tom'),
};
// No picture: the demo keeps one face drawn as initials.
const SAM: Person = { id: 'demo-sam', name: 'Sam Okafor' };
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
    summary: 'Supplier portal',
    lead: PRIYA,
    due: 24,
    description:
      'Suppliers keep their own price lists, stock and lead times up to date, with problems shown next to the row instead of emailed back. Target: a new price list live within a day.',
  },
  'NW-200': {
    summary: 'Order tracking',
    lead: TOM,
    due: 45,
    description:
      'Customers and the sales team see where each order is, from the warehouse to the door, with a banner when a shipment runs late.',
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
  /** Days ago it was last updated; else within the last hours. */
  updated?: number;
  /** Days from now it's due (the Calendar's chips); none when not given. */
  due?: number;
  /** Its fix versions' names (an epic's and a project's Releases). */
  fixVersions?: string[];
  comments?: [Person, number, string][];
}

const ISSUES: DemoIssue[] = [
  {
    key: 'NW-112',
    fixVersions: ['4.2'],
    summary: 'Supplier price list import',
    type: 'Story',
    epic: 'NW-100',
    status: 'review',
    assignee: ME,
    created: 34,
    description:
      'Suppliers upload their price list as a CSV and each product takes its new price. A price that moves by more than 20% waits for purchasing to approve it.',
    comments: [
      [PRIYA, 6, 'Design is final, page "Supplier portal v3".'],
      [ME, 2, 'Wired the CSV upload to the new price list API.'],
    ],
  },
  {
    key: 'NW-118',
    fixVersions: ['4.2'],
    summary: 'Price list error states',
    type: 'Story',
    epic: 'NW-100',
    status: 'progress',
    assignee: ME,
    created: 30,
    due: 0,
    description:
      'Unknown product codes, bad currencies and missing columns show next to the row they are on, with what to fix. No rejected uploads by email.',
    comments: [
      [ME, 3, 'Unknown product codes and bad currencies now show inline.'],
      [
        PRIYA,
        0,
        '@Alex Morgan can you check the unknown-product copy with design before Friday?',
      ],
    ],
  },
  {
    key: 'NW-121',
    summary: 'Supplier lead times page',
    type: 'Story',
    epic: 'NW-100',
    status: 'todo',
    assignee: ME,
    created: 21,
    due: 0,
    description:
      'Suppliers set a lead time per product; the slowest come first. Discontinued products show greyed with Restore.',
  },
  {
    key: 'NW-124',
    fixVersions: ['4.1'],
    summary: 'Supplier contacts by role',
    type: 'Story',
    epic: 'NW-100',
    status: 'done',
    assignee: PRIYA,
    created: 38,
    description:
      'Each supplier lists a contact for sales, shipping and invoices; a missing one says who to ask.',
  },
  {
    key: 'NW-127',
    fixVersions: ['4.2'],
    summary: 'Supplier portal audit events',
    type: 'Task',
    epic: 'NW-100',
    status: 'progress',
    assignee: SAM,
    created: 16,
    description:
      'Record price_changed and stock_updated for each supplier edit, for the purchasing report.',
  },
  {
    key: 'NW-221',
    summary: 'Supplier invoice totals off by a cent',
    type: 'Bug',
    epic: 'NW-100',
    status: 'todo',
    assignee: ME,
    created: 0,
    description:
      'Invoices with more than 40 lines round each line before adding them up, so the total is a cent off. Seen on invoices in euros, with prices from the NW-112 import.',
  },
  {
    key: 'NW-204',
    fixVersions: ['4.2'],
    summary: 'Shipment ETA on the order page',
    type: 'Story',
    epic: 'NW-200',
    status: 'progress',
    assignee: ME,
    created: 26,
    due: 3,
    description:
      'Each order shows its carrier’s estimated arrival, read every hour; when the carrier doesn’t answer it keeps the last one and retries with backoff.',
    comments: [
      [TOM, 5, 'Does the ETA survive a change of carrier?'],
      [
        ME,
        4,
        'ETA lookups retry with backoff; shipments keep their tracking ids.',
      ],
    ],
  },
  {
    key: 'NW-209',
    summary: 'Delay banner on late shipments',
    type: 'Story',
    epic: 'NW-200',
    status: 'todo',
    assignee: ME,
    created: 12,
    description:
      'When a shipment misses its ETA by a day, show a banner that opens the order, to let the customer know. The ETA is the one NW-204 reads.',
  },
  {
    key: 'NW-215',
    fixVersions: ['4.1'],
    summary: 'Crash on an order with no shipments',
    type: 'Bug',
    epic: 'NW-200',
    status: 'done',
    assignee: ME,
    created: 18,
    description:
      'Opening an order whose shipments were all cancelled crashes on the tracking badge.',
    comments: [
      [
        ME,
        7,
        'Root cause: the badge read the first shipment of an empty list.',
      ],
      [TOM, 1, 'Verified on 4.2 RC, closing.'],
    ],
  },
  {
    key: 'NW-212',
    summary: 'Warehouse status in the order header',
    type: 'Story',
    epic: 'NW-200',
    status: 'review',
    assignee: TOM,
    created: 14,
    description:
      'A quiet pill in the order header: Picking, Packed, Shipped or Delivered.',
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
      'Feature flags, help centre screenshots, release notes and the staged rollout plan for 4.2.',
  },
  {
    // Untouched for four months: the project page's Gone quiet.
    key: 'NW-150',
    summary: 'Return labels for damaged parcels',
    type: 'Task',
    epic: null,
    status: 'todo',
    assignee: TOM,
    created: 160,
    updated: 120,
    description:
      'A customer reporting a damaged parcel gets a prepaid return label by email, with the carrier the order shipped with.',
  },
  {
    key: 'NW-250',
    summary: 'Failed import emails go to the wrong supplier',
    type: 'Bug',
    epic: null,
    status: 'progress',
    assignee: ME,
    created: 2,
    description:
      'Since Monday a supplier whose price list import fails gets the email meant for another supplier.',
  },
  {
    // Release readiness (4.2): done.
    key: 'NW-199',
    fixVersions: ['4.2'],
    summary: 'Stock lock released after a cancelled order',
    type: 'Bug',
    epic: 'NW-200',
    status: 'done',
    assignee: TOM,
    created: 11,
    updated: 4,
    description:
      'Cancelling an order keeps its stock reserved until the nightly job runs; the lock should go with the order.',
  },
  {
    // Release readiness: in 4.3, still In Progress.
    key: 'NW-210',
    fixVersions: ['4.3'],
    summary: 'Carrier webhook retries',
    type: 'Story',
    epic: 'NW-200',
    status: 'progress',
    assignee: ME,
    created: 8,
    updated: 1,
    description:
      'A carrier webhook that fails is retried with backoff, so a shipment never misses its tracking update.',
  },
  {
    // A release across projects: Shipping spells 4.2 its own way.
    key: 'SHIP-31',
    fixVersions: ['v4.2.0'],
    summary: 'Label printer driver update',
    type: 'Task',
    epic: null,
    status: 'done',
    assignee: TOM,
    created: 14,
    updated: 3,
    description:
      'The warehouse label printers take the new driver, so labels print at the right size again.',
  },
  {
    key: 'SHIP-34',
    fixVersions: ['v4.2.0'],
    summary: 'Split shipments across warehouses',
    type: 'Story',
    epic: null,
    status: 'progress',
    assignee: PRIYA,
    created: 9,
    updated: 1,
    description:
      'An order whose items sit in two warehouses ships from both, each parcel with its own tracking number.',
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
  [
    'NW-118',
    'feature/NW-118-price-list-errors',
    'Show unknown product codes inline',
  ],
  ['NW-118', 'feature/NW-118-price-list-errors', 'Handle bad currency codes'],
  [
    'NW-204',
    'feature/NW-204-shipment-eta',
    'Retry carrier ETA lookups with backoff',
  ],
  ['NW-204', 'feature/NW-204-shipment-eta', 'Keep tracking ids across retries'],
  ['NW-112', 'feature/NW-112-price-list-import', 'Parse supplier CSV columns'],
  [
    'NW-215',
    'fix/NW-215-empty-shipments',
    'Guard the tracking badge on empty orders',
  ],
];

/** Where the repository lives on GitHub: Development's links. */
const GITHUB = 'https://github.com/example/northwind';

/**
 * What Jira's Development panel reports for a few issues (GitHub, through
 * the dev-status API): branch, pull request, commits, checks. Kept as the
 * app stores it; the fake Jira answers its dev-status routes from it.
 */
const DEVELOPMENT: Record<
  string,
  {
    branch: string;
    pr: {
      number: number;
      title: string;
      status: IssueDevelopment['pullRequests'][number]['status'];
      review?: IssueDevelopment['pullRequests'][number]['review'];
      /** Hours ago it last changed. */
      updated: number;
    };
    commits: { count: number; sha: string; hoursAgo: number };
    builds?: { passed: number; failed: number };
  }
> = {
  'NW-112': {
    branch: 'feature/NW-112-price-list-import',
    pr: {
      number: 41,
      title: 'NW-112 Supplier price list import',
      status: 'open',
      review: 'approved',
      updated: 20,
    },
    commits: { count: 3, sha: '4c1e9a2', hoursAgo: 22 },
    builds: { passed: 4, failed: 0 },
  },
  'NW-118': {
    branch: 'feature/NW-118-price-list-errors',
    pr: {
      number: 44,
      title: 'NW-118 Price list error states',
      status: 'open',
      review: 'pending',
      updated: 3,
    },
    commits: { count: 2, sha: 'a7d03f5', hoursAgo: 5 },
    builds: { passed: 3, failed: 0 },
  },
  'NW-204': {
    branch: 'feature/NW-204-shipment-eta',
    pr: {
      number: 43,
      title: 'NW-204 Shipment ETA on the order page',
      status: 'open',
      review: 'changes-requested',
      updated: 4,
    },
    commits: { count: 4, sha: '9b52e10', hoursAgo: 6 },
    builds: { passed: 2, failed: 1 },
  },
  'NW-215': {
    branch: 'fix/NW-215-empty-shipments',
    pr: {
      number: 39,
      title: 'NW-215 Crash on an order with no shipments',
      status: 'merged',
      updated: 30,
    },
    commits: { count: 1, sha: 'e31b7c8', hoursAgo: 52 },
  },
};

function developmentOf(key: string, now: number): IssueDevelopment | null {
  const dev = DEVELOPMENT[key];
  if (!dev) return null;
  return {
    branches: [
      {
        name: dev.branch,
        url: `${GITHUB}/tree/${dev.branch}`,
        repo: 'example/northwind',
      },
    ],
    pullRequests: [
      {
        id: `#${dev.pr.number}`,
        title: dev.pr.title,
        url: `${GITHUB}/pull/${dev.pr.number}`,
        status: dev.pr.status,
        ...(dev.pr.review ? { review: dev.pr.review } : {}),
        updatedAt: now - dev.pr.updated * 3_600_000,
      },
    ],
    commits: {
      count: dev.commits.count,
      latest: {
        id: dev.commits.sha,
        url: `${GITHUB}/commit/${dev.commits.sha}`,
        at: now - dev.commits.hoursAgo * 3_600_000,
      },
    },
    ...(dev.builds
      ? {
          builds: {
            ...dev.builds,
            total: dev.builds.passed + dev.builds.failed,
          },
        }
      : {}),
    syncedAt: now,
  };
}

const DAY = 86_400_000;
const at = (day: string, hours: number) =>
  parseIsoDate(day).getTime() + hours * HOUR * 1000;
const PEOPLE = [ME, PRIYA, TOM, SAM];
const MENTION = new RegExp(`@(${PEOPLE.map((p) => p.name).join('|')})`, 'g');

/**
 * Text as Jira's rich text: one paragraph, each "@Name" of the team a
 * mention node, as Jira stores one, so it's drawn and found as a mention.
 */
function adf(text: string) {
  const content: object[] = [];
  let from = 0;
  for (const match of text.matchAll(MENTION)) {
    if (match.index > from)
      content.push({ type: 'text', text: text.slice(from, match.index) });
    const person = PEOPLE.find((p) => p.name === match[1]);
    content.push({
      type: 'mention',
      attrs: { id: person?.id, text: `@${match[1]}` },
    });
    from = match.index + match[0].length;
  }
  if (from < text.length)
    content.push({ type: 'text', text: text.slice(from) });
  return { type: 'doc', version: 1, content: [{ type: 'paragraph', content }] };
}
const user = (person: Person) => ({
  accountId: person.id,
  displayName: person.name,
  ...(person.avatarUrl && { avatarUrls: { '48x48': person.avatarUrl } }),
});

/** The releases' ids, as the e2e fake Jira gives them. */
const VERSION_IDS: Record<string, string> = {
  '4.1': '10200',
  '4.2': '10201',
  '4.3': '10202',
  'v4.2.0': '10301',
};

/**
 * What blocks what, `[blocker, blocked]`: the user's NW-204 holds up Tom's
 * NW-212, so someone waits on it before a day off (shared/handover.ts).
 */
const DEMO_BLOCKS: [string, string][] = [['NW-204', 'NW-212']];

/** An issue's Blocks links, as Jira's `issuelinks` lists them. */
function blockLinks(key: string) {
  const type = {
    id: '10000',
    name: 'Blocks',
    inward: 'is blocked by',
    outward: 'blocks',
  };
  const linked = (other: string) => {
    const issue = ISSUES.find((i) => i.key === other)!;
    return {
      key: other,
      fields: { summary: issue.summary, status: STATUS[issue.status] },
    };
  };
  return DEMO_BLOCKS.flatMap(([blocker, blocked], i): object[] => {
    if (blocker === key)
      return [{ id: `demo-link-${i}`, type, outwardIssue: linked(blocked) }];
    if (blocked === key)
      return [{ id: `demo-link-${i}`, type, inwardIssue: linked(blocker) }];
    return [];
  });
}

function rawIssue(issue: DemoIssue, index: number, now: number) {
  const epic = issue.epic ? EPICS[issue.epic] : null;
  return {
    id: String(10000 + index),
    key: issue.key,
    fields: {
      summary: issue.summary,
      status: STATUS[issue.status],
      issuetype: { name: issue.type },
      project: projectOf(issue.key),
      assignee: user(issue.assignee),
      reporter: user(PRIYA),
      // With its id, as Jira gives it: an undone priority change puts this
      // one back, by its id.
      priority: PRIORITIES.find(
        (one) => one.name === (index % 3 === 0 ? 'High' : 'Medium'),
      ),
      labels: issue.type === 'Bug' ? ['customer-reported'] : [],
      fixVersions: (issue.fixVersions ?? []).map((name) => ({
        id: VERSION_IDS[name],
        name,
      })),
      created: new Date(now - issue.created * DAY).toISOString(),
      updated: new Date(
        issue.updated === undefined
          ? now - index * 3_600_000
          : now - issue.updated * DAY,
      ).toISOString(),
      ...(issue.due === undefined
        ? {}
        : { duedate: isoDate(new Date(now + issue.due * DAY)) }),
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
      ...(DEMO_BLOCKS.some((link) => link.includes(issue.key))
        ? { issuelinks: blockLinks(issue.key) }
        : {}),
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
  // The same overrides as the Assistant's git: no hooks, pager or
  // transport from anyone's config runs.
  const git = (args: string[], env: Record<string, string> = {}) =>
    runProcessSync('git', [...SAFE_CONFIG, ...args], { cwd: dir, env });
  if (git(['init', '-q', '-b', 'main']).status !== 0) return false;
  git(['config', 'user.email', EMAIL]);
  git(['config', 'user.name', ME.name]);
  git(['remote', 'add', 'origin', `${GITHUB}.git`]);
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
  commit('Initial commit', parseIsoDate(days[0]).getTime() - 30 * DAY);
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
  // With its name, as a read of Jira's projects keeps it: offline the
  // sidebar says "Northwind", not "NW".
  settings.set('jira.projects', {
    keys: Object.keys(PROJECTS),
    readAt: now,
    projects: Object.entries(PROJECTS).map(([key, name]) => ({ key, name })),
  });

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
  // Each project's page: everything in it, epics too, whoever has it.
  for (const project of Object.keys(PROJECTS)) {
    issues.replaceList(
      projectList(project),
      rows.filter((row) => row.project_key === project),
    );
    syncState.markSynced(topics.list(projectList(project)), now);
  }
  // The releases' pages: 4.1 (shipped), 4.2 across Northwind and Shipping,
  // 4.3 (demo never syncs).
  for (const name of ['4.1', '4.2', '4.3']) {
    const release = releaseKey(name);
    issues.replaceList(
      releaseList(release),
      ISSUES.filter((issue) =>
        issue.fixVersions?.some((version) => releaseKey(version) === release),
      ).flatMap((issue) => rows.filter((row) => row.key === issue.key)),
    );
    syncState.markSynced(topics.list(releaseList(release)), now);
  }
  const details = createIssueDetailsRepository(db);
  let commentId = 1;
  // Each seeded comment's id by its issue and text: an Inbox event about it
  // takes the same id (c:<comment id>), as Jira's do, so its entry draws the
  // stored comment, mentions and all.
  const commentIds = new Map<string, string>();
  details.replaceMany(
    raws.map((raw) => {
      const issue = ISSUES.find((i) => i.key === raw.key);
      const comments = (issue?.comments ?? [])
        .map(([person, daysAgo, text]) => {
          const id = `demo-comment-${commentId++}`;
          commentIds.set(`${raw.key}\n${text}`, id);
          return toCommentRow(raw.key, {
            id,
            author: user(person),
            body: adf(text),
            created: new Date(now - daysAgo * DAY - 3 * 3_600_000),
          });
        })
        .filter((row) => row !== null);
      return detailsFromIssue(raw.key, raw, comments, []);
    }),
    now,
  );
  for (const raw of raws) {
    details.replaceExtras(
      raw.key,
      {
        remoteLinks: [],
        development: developmentOf(raw.key, now),
      },
      now,
    );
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
  // left for drafts: today, yesterday, last Friday, and on a weekend this
  // week's Friday (on a Sunday neither of the first two is a working day).
  const friday = addDays(thisWeek, 4);
  const unlogged = [
    addDays(thisWeek, -3),
    ...(friday < today ? [friday] : []),
    addDays(today, -1),
    today,
  ].filter((day, i, all) => all.indexOf(day) === i);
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
  /** A comment or mention event's id when it is about a seeded comment. */
  const commentEventId = (rest: Partial<StoredEvent>) => {
    if (rest.type !== 'comment' && rest.type !== 'mention') return undefined;
    const id = commentIds.get(`${rest.issueKey}\n${rest.body}`);
    return id ? `c:${id}` : undefined;
  };
  const event = (
    list: StoredEvent[],
    when: number,
    actor: Person,
    rest: Partial<StoredEvent> & Pick<StoredEvent, 'issueKey' | 'type'>,
  ) =>
    list.push({
      id: commentEventId(rest) ?? `demo-event-${eventId++}`,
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
      body: 'Unknown-product copy updated.',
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
    body: '@Alex Morgan can you check the unknown-product copy with design before Friday?',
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
    body: 'Sending back: the ETA goes blank when the carrier times out mid-retry.',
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
    body: 'Design is final, page "Supplier portal v3".',
  });
  // Sam handed NW-112 over for review: someone waits on it before a day off.
  event(inbox, hoursAgo(72), SAM, {
    issueKey: 'NW-112',
    type: 'assigned',
    from: SAM.name,
    to: ME.name,
    fromId: SAM.id,
    toId: ME.id,
  });
  createInboxRepository(db).upsertEvents(inbox);
  syncState.markSynced(topics.inbox(), now);

  // What sync reads and the menus work from offline: the project's workflow,
  // each issue's moves, the site's priorities and issue types.
  for (const project of Object.keys(PROJECTS))
    createStatusRepository(db).replaceProject(project, WORKFLOW);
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
  // The project's open releases with their dates, as the fix versions menu
  // and release readiness read them: 4.2 in ten days, 4.3 in forty.
  // Shipping's 4.2 is v4.2.0, two days after Northwind's.
  const versions = (list: readonly (readonly [string, number])[]) =>
    list.map(([name, days]) => ({
      versionId: VERSION_IDS[name],
      name,
      releaseDate: isoDate(new Date(now + days * DAY)),
    }));
  settings.set('jira.versions', {
    NW: versions([
      ['4.2', 10],
      ['4.3', 40],
    ]),
    SHIP: versions([['v4.2.0', 12]]),
  });
  // What shipped last: Northwind's 4.1, five days ago.
  settings.set('jira.releasedVersions', { NW: versions([['4.1', -5]]) });

  // Preferences: the holiday, and the repository Activity scans.
  const repoDir = path.join(demoDir, 'repos', 'northwind');
  const repo = seedRepository(repoDir, workedDays.slice(-12));
  // The holiday and the repository are this account's (PREFERENCE_SCOPE).
  settings.set('account.preferences', {
    ...settings.get('account.preferences'),
    daysOff: normalizeDaysOff([{ start: holiday, end: holiday }]),
    repositories: repo
      ? [{ id: 'repo-northwind', name: 'northwind', path: repoDir }]
      : [],
  });
  seedErrors(context, now);
  // Triage's suggestions: stored, on no page yet.
  seedEvidenceTriage(db, now);
  placeDemoDayOff(settings, today);
}

/**
 * The demo's day off, on the next working day after `today` (the account's
 * working days, past its other days off and the calendar feed's), so today
 * is the last working day before it: My work's handover notice
 * (shared/handover.ts). Run at every demo launch, it moves the one it
 * placed before and leaves days off added by hand alone.
 */
export function placeDemoDayOff(
  settings: AppContext['settings'],
  today: string,
) {
  // An earlier version's database keeps its preferences app-wide until the
  // settings feature makes them the account's; a set holding only the day
  // off would read as the account's own, and they'd be lost.
  const preferences = settings.get('account.preferences');
  if (!preferences) return;
  const placed = settings.get('demo.dayOff');
  const others = normalizeDaysOff(preferences.daysOff ?? []).filter(
    (off) => !(off.start === placed && off.end === placed),
  );
  const calendar = {
    workingDays: preferences.workingDays?.length
      ? preferences.workingDays
      : WORK_WEEK,
    daysOff: [...others, ...(settings.get('calendar.feed')?.daysOff ?? [])],
  };
  let next = addDays(today, 1);
  for (let step = 0; step < 31 && !isWorkingDay(next, calendar); step++)
    next = addDays(next, 1);
  settings.set('account.preferences', {
    ...preferences,
    daysOff: normalizeDaysOff([...others, { start: next, end: next }]),
  });
  settings.set('demo.dayOff', next);
}

const HOUR_MS = 60 * 60_000;

/** A few errors from the last days: the Errors page's, the last still open. */
function seedErrors({ errors }: AppContext, now: number) {
  const { repository } = errors;
  const past = (hours: number) => now - hours * HOUR_MS;
  const seeded: [NewError, number, ErrorResolution | null][] = [
    [
      {
        source: 'outbox',
        key: 'NW-118',
        command: 'field',
        message: 'Priority is locked while the release is frozen.',
        ref: 'demo:outbox',
        details: {
          kind: 'field',
          label: 'Priority of NW-118',
          status: 400,
          attempts: 1,
        },
      },
      past(50),
      'discarded',
    ],
    [
      {
        source: 'sync',
        command: 'list:involved',
        message: 'Jira took too long to answer.',
        ref: 'demo:sync',
        details: { topic: 'list:involved' },
      },
      past(26),
      'succeeded',
    ],
    [
      {
        source: 'mcp',
        command: 'get_issue',
        message:
          'NW-999 isn’t stored locally. Use search_issues, or search_jira with `key = NW-999` to fetch it from Jira, then try again.',
        details: { extra: { client: 'Claude Code' } },
      },
      past(3),
      null,
    ],
  ];
  for (const [error, at, resolution] of seeded) {
    repository.add(redactError(error), at);
    if (resolution && error.ref)
      repository.resolve(error.ref, resolution, at + HOUR_MS);
  }
  // Seen already: the sidebar counts only what happens from here.
  repository.markSeen();
}
