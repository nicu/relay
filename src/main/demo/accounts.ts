// Demo mode's second account (RELAY_DEMO_ACCOUNTS=2,
// docs/plans/multi-account.md › Demo mode): Acme, a small site of its own
// beside Northwind, signed in and in its own folder, so switching accounts
// runs end to end on seeded data.

import { projectList } from '../../shared/data/queries';
import { topics } from '../../shared/data/topics';
import { ownerKey, type Accounts } from '../accounts';
import { openDatabase } from '../db/database';
import { createIssueRepository } from '../db/issues';
import { createSettings } from '../db/settings';
import { createSyncStateRepository } from '../db/sync-state';
import { toIssueRow } from '../jira/issues';
import { demoAvatar } from './avatars';
import { apiTokenSecret, type Secrets } from '../secrets';

export const ACME_SITE = {
  name: 'Acme',
  url: 'https://acme-demo.atlassian.net',
  cloudId: 'demo-acme',
};
const ME = {
  id: 'demo-acme-me',
  name: 'Alex Morgan',
  avatarUrl: demoAvatar('alex'),
};
const EMAIL = 'alex@acme.example';
export const ACME_OWNER = ownerKey(ACME_SITE.url, ME.id);

const DAY = 86_400_000;
const STATUS = {
  todo: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
  progress: {
    id: '3',
    name: 'In Progress',
    statusCategory: { key: 'indeterminate' },
  },
};
const ISSUES: { summary: string; status: keyof typeof STATUS }[] = [
  { summary: 'Rocket skates: brake test plan', status: 'progress' },
  { summary: 'Anvil delivery tracking page', status: 'todo' },
  { summary: 'Giant magnet: support ticket backlog', status: 'todo' },
];

/** How many demo accounts RELAY_DEMO_ACCOUNTS asks for: 1 or 2. */
export const demoAccountCount = () =>
  process.env.RELAY_DEMO_ACCOUNTS === '2' ? 2 : 1;

/**
 * Makes Acme's folder and seeds it once: its site, its account, its token
 * and its own few issues. Nothing happens when the registry already has it.
 */
export function seedAcmeAccount(accounts: Accounts, secrets: Secrets) {
  if (accounts.list().some((entry) => entry.key === ACME_OWNER)) return;
  const where = accounts.prepare(ACME_OWNER);
  const db = openDatabase(where.dbFile);
  const settings = createSettings(db);
  const now = Date.now();
  settings.set('jira.site', ACME_SITE);
  settings.set('jira.account', ME);
  settings.set('jira.email', EMAIL);
  settings.set('jira.auth', 'token');
  settings.set('jira.projects', {
    keys: ['ACME'],
    readAt: now,
    projects: [{ key: 'ACME', name: ACME_SITE.name }],
  });
  const rows = ISSUES.map((issue, index) =>
    toIssueRow({
      id: String(20000 + index),
      key: `ACME-${index + 1}`,
      fields: {
        summary: issue.summary,
        status: STATUS[issue.status],
        issuetype: { name: 'Task' },
        project: { key: 'ACME', name: ACME_SITE.name },
        assignee: { accountId: ME.id, displayName: ME.name },
        reporter: { accountId: ME.id, displayName: ME.name },
        priority: { id: '3', name: 'Medium' }, // With its id, as Jira gives it (seed.ts PRIORITIES).
        labels: [],
        created: new Date(now - (10 + index) * DAY).toISOString(),
        updated: new Date(now - index * 3_600_000).toISOString(),
      },
    }),
  ).filter((row) => row !== null);
  const issues = createIssueRepository(db);
  const syncState = createSyncStateRepository(db);
  issues.upsertRows(rows);
  issues.replaceList('assigned', rows);
  syncState.markSynced(topics.list('assigned'), now);
  issues.replaceList(projectList('ACME'), rows);
  syncState.markSynced(topics.list(projectList('ACME')), now);
  db.close();
  secrets.set(apiTokenSecret(ACME_OWNER), 'demo-token');
  accounts.describe(ACME_OWNER, {
    site: { name: ACME_SITE.name, url: ACME_SITE.url },
    email: EMAIL,
    signedIn: true,
  });
}
