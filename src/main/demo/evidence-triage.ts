// The demo's evidence for Triage's suggestions and Inbox's Quiet reviewer
// (docs/plans/triage-suggestions.md): a Refunds v2 epic and its issues,
// two issues to pick up, one review waiting on a teammate, and the commits
// that changed the refund code. Stored, and kept stored by the `jql` list
// (the demo never runs a JQL search), but on no list a page shows: a flow
// puts them on Triage or in Inbox's scope, so every other flow keeps the
// demo it knows.
//
// - NW-310 (to pick up) links NW-301 (done 12 days ago) and NW-302, both in
//   Refunds v2 and Bogdan's: Epic · Refunds v2 and Assignee · Bogdan
//   Ionescu, who also made most commits to the refund code. Its summary
//   shares words with NW-311 (done) and NW-320: Same words.
// - NW-313 (to pick up) links NW-302: the same epic and assignee.
// - NW-312 (to pick up) has nothing that suggests anything.
// - NW-320 is In Review with Ana Pop, who has done nothing in Jira or git
//   for 8 days; it blocks NW-321, the user's. Bogdan and Tom committed to
//   its files: Who else knows this code.

import type { IdentityRef, SourceItem } from '../../shared/knowledge/types';
import type { Database } from '../db/database';
import { createActivityRepository } from '../db/activity';
import { createIssueDetailsRepository } from '../db/issue-details';
import { createIssueRepository } from '../db/issues';
import { createKnowledgeRepository } from '../db/knowledge';
import { createSyncStateRepository } from '../db/sync-state';
import { topics } from '../../shared/data/topics';
import { detailsFromIssue, toCommentRow } from '../jira/issue-details';
import { toIssueRow } from '../jira/issues';

const DAY = 86_400_000;

const ME = { id: 'demo-me', name: 'Alex Morgan' };
const PRIYA = { id: 'demo-priya', name: 'Priya Nair' };
const TOM = { id: 'demo-tom', name: 'Tom Becker' };
const SAM = { id: 'demo-sam', name: 'Sam Okafor' };
const ANA = { id: 'demo-ana', name: 'Ana Pop' };
const BOGDAN = { id: 'demo-bogdan', name: 'Bogdan Ionescu' };
type Person = typeof ME;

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

const EPIC = { key: 'NW-300', summary: 'Refunds v2' };

interface EvidenceIssue {
  key: string;
  summary: string;
  type: string;
  status: Status;
  assignee: Person | null;
  reporter: Person;
  epic?: boolean;
  /** Days ago it was created, and resolved (done ones). */
  created: number;
  resolved?: number;
  components?: string[];
  links?: { key: string; type: 'Relates' | 'Blocks'; side: 'in' | 'out' }[];
  description: string;
}

const ISSUES: EvidenceIssue[] = [
  {
    key: 'NW-301',
    summary: 'Ledger lock released after a partial refund',
    type: 'Bug',
    status: 'done',
    assignee: BOGDAN,
    reporter: PRIYA,
    epic: true,
    created: 30,
    resolved: 12,
    components: ['Payments'],
    description: 'A partial refund kept the ledger lock until it timed out.',
  },
  {
    key: 'NW-302',
    summary: 'Refund webhook retries with backoff',
    type: 'Story',
    status: 'progress',
    assignee: BOGDAN,
    reporter: PRIYA,
    epic: true,
    created: 20,
    components: ['Payments'],
    description:
      'Retry the payment provider’s webhook with backoff, up to an hour.',
  },
  {
    key: 'NW-310',
    summary: 'Refund webhook times out for partial refunds',
    type: 'Bug',
    status: 'todo',
    assignee: null,
    reporter: PRIYA,
    created: 0,
    components: ['Payments'],
    links: [
      { key: 'NW-301', type: 'Relates', side: 'out' },
      { key: 'NW-302', type: 'Relates', side: 'out' },
    ],
    description:
      'When a merchant issues a partial refund over €500, the webhook to the payment provider waits on the ledger lock and times out after 30 s. Full refunds are fine.',
  },
  {
    key: 'NW-311',
    summary: 'Partial refund webhook returns 504',
    type: 'Bug',
    status: 'done',
    assignee: SAM,
    reporter: PRIYA,
    created: 40,
    resolved: 20,
    components: ['Payments'],
    description:
      'The provider answered 504 to partial refunds during its outage.',
  },
  {
    key: 'NW-312',
    summary: 'CSV export drops the currency column',
    type: 'Bug',
    status: 'todo',
    assignee: null,
    reporter: TOM,
    created: 1,
    description:
      'Exported orders have no currency column since the last release.',
  },
  {
    key: 'NW-313',
    summary: 'Ledger lock held on a retried refund',
    type: 'Bug',
    status: 'todo',
    assignee: null,
    reporter: SAM,
    created: 2,
    components: ['Payments'],
    links: [{ key: 'NW-302', type: 'Relates', side: 'out' }],
    description: 'A retried refund waits on the lock its first attempt holds.',
  },
  {
    key: 'NW-320',
    summary: 'Refund webhook signature v2',
    type: 'Story',
    status: 'review',
    assignee: ANA,
    reporter: ME,
    created: 15,
    components: ['Payments'],
    links: [{ key: 'NW-321', type: 'Blocks', side: 'out' }],
    description: 'Sign refund webhooks with the provider’s v2 scheme.',
  },
  {
    key: 'NW-321',
    summary: 'Signed webhook retries',
    type: 'Story',
    status: 'todo',
    assignee: ME,
    reporter: TOM,
    created: 6,
    components: ['Payments'],
    links: [{ key: 'NW-320', type: 'Blocks', side: 'in' }],
    description: 'Retries keep the v2 signature of the first attempt.',
  },
];

const LINK_TYPES = {
  Relates: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
  Blocks: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
};

const user = (person: Person) => ({
  accountId: person.id,
  displayName: person.name,
});

const doc = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** A linked issue as Jira nests it in a link. */
const nested = (
  key: string,
  summary: string,
  status: Status,
  type: string,
) => ({
  key,
  fields: { summary, status: STATUS[status], issuetype: { name: type } },
});

function rawOf(
  issue: EvidenceIssue,
  index: number,
  now: number,
  find: (key: string) => { summary: string; status: Status; type: string },
) {
  return {
    id: String(30_000 + index),
    key: issue.key,
    fields: {
      summary: issue.summary,
      status: STATUS[issue.status],
      issuetype: { name: issue.type },
      project: { key: 'NW', name: 'Northwind' },
      assignee: issue.assignee ? user(issue.assignee) : null,
      reporter: user(issue.reporter),
      priority: { name: 'Medium' },
      labels: [],
      components: (issue.components ?? []).map((name) => ({ name })),
      fixVersions: [],
      created: new Date(now - issue.created * DAY).toISOString(),
      updated: new Date(
        now - (issue.resolved ?? Math.min(issue.created, 1)) * DAY,
      ).toISOString(),
      ...(issue.resolved !== undefined
        ? { resolutiondate: new Date(now - issue.resolved * DAY).toISOString() }
        : {}),
      ...(issue.epic
        ? {
            parent: {
              key: EPIC.key,
              fields: {
                summary: EPIC.summary,
                issuetype: { name: 'Epic', hierarchyLevel: 1 },
              },
            },
          }
        : {}),
      issuelinks: (issue.links ?? []).map((link, i) => {
        const other = find(link.key);
        return {
          id: `${30_000 + index * 10 + i}`,
          type: LINK_TYPES[link.type],
          [link.side === 'out' ? 'outwardIssue' : 'inwardIssue']: nested(
            link.key,
            other.summary,
            other.status,
            other.type,
          ),
        };
      }),
      description: doc(issue.description),
    },
  };
}

const git = (person: Person, email: string): IdentityRef => ({
  kind: 'git',
  value: email,
  name: person.name,
});
const ANA_GIT = git(ANA, 'ana@northwind.example');
const BOGDAN_GIT = git(BOGDAN, 'bogdan@northwind.example');
const TOM_GIT = git(TOM, 'tom@northwind.example');
const REPO = 'northwind-payments';

/** Knowledge's side: the issues and the commits that changed the refund code. */
function knowledgeItems(now: number): SourceItem[] {
  const issues: SourceItem[] = ISSUES.map((issue) => ({
    id: `jira:${issue.key}`,
    source: 'jira',
    kind: 'jira.issue',
    occurredAt: now - issue.created * DAY,
    author: {
      kind: 'jira',
      value: issue.reporter.id,
      name: issue.reporter.name,
    },
    content: {
      key: issue.key,
      project: 'NW',
      summary: issue.summary,
      issueType: issue.type,
      status: {
        name: STATUS[issue.status].name,
        category: STATUS[issue.status].statusCategory.key as
          | 'new'
          | 'indeterminate'
          | 'done',
      },
      resolution: issue.status === 'done' ? 'Done' : null,
      fixVersions: [],
      components: issue.components ?? [],
      labels: [],
      epicKey: issue.epic ? EPIC.key : null,
      description: doc(issue.description),
    },
  }));
  const commit = (
    sha: string,
    author: IdentityRef,
    daysAgo: number,
    subject: string,
    files: string[],
  ): SourceItem => ({
    id: `git:${REPO}@${sha.slice(0, 7)}`,
    source: 'git',
    kind: 'git.commit',
    occurredAt: now - daysAgo * DAY,
    author,
    content: {
      repo: REPO,
      sha,
      parents: [],
      subject,
      body: '',
      mainline: true,
      firstTag: null,
      files: files.map((path) => ({ path, change: 'M' as const })),
    },
  });
  const WEBHOOK = 'src/refunds/webhook.ts';
  const SIGN = 'src/refunds/sign.ts';
  const LEDGER = 'src/refunds/ledger.ts';
  return [
    ...issues,
    commit(
      'b1a01de0c1',
      BOGDAN_GIT,
      25,
      'NW-301 Release the ledger lock after a partial refund',
      [LEDGER, WEBHOOK],
    ),
    commit(
      'b1a02de0c2',
      BOGDAN_GIT,
      14,
      'NW-301 Test partial refunds over the lock',
      [LEDGER, WEBHOOK],
    ),
    commit(
      'b1a03de0c3',
      BOGDAN_GIT,
      9,
      'NW-302 Retry the refund webhook with backoff',
      [WEBHOOK],
    ),
    commit(
      'b1a04de0c4',
      BOGDAN_GIT,
      6,
      'NW-302 Cap the webhook backoff at an hour',
      [WEBHOOK, SIGN],
    ),
    commit('70a01de0c1', TOM_GIT, 11, 'NW-320 Read the provider’s v2 key', [
      SIGN,
    ]),
    commit('a0a01de0c1', ANA_GIT, 8, 'NW-320 Sign refund webhooks with v2', [
      SIGN,
      WEBHOOK,
    ]),
  ];
}

/** Seeds the evidence, as of `now`, beside the demo's team and issues. */
export function seedEvidenceTriage(db: Database, now: number) {
  const issues = createIssueRepository(db);
  const details = createIssueDetailsRepository(db);
  const syncState = createSyncStateRepository(db);
  const byKey = new Map(ISSUES.map((issue) => [issue.key, issue]));
  const find = (key: string) => byKey.get(key)!;
  const epic = {
    id: '29999',
    key: EPIC.key,
    fields: {
      summary: EPIC.summary,
      status: STATUS.progress,
      issuetype: { name: 'Epic', hierarchyLevel: 1 },
      project: { key: 'NW', name: 'Northwind' },
      assignee: user(TOM),
      reporter: user(TOM),
      labels: [],
      created: new Date(now - 45 * DAY).toISOString(),
      updated: new Date(now - DAY).toISOString(),
      description: doc(
        'Refunds a merchant can make in part, signed and retried.',
      ),
    },
  };
  const raws = [epic, ...ISSUES.map((issue, i) => rawOf(issue, i, now, find))];
  const rows = raws.map(toIssueRow).filter((row) => row !== null);
  issues.upsertRows(rows);
  issues.addToList('jql', rows);

  // Ana's last word on her review, eight days ago.
  const comment = toCommentRow('NW-320', {
    id: 'demo-comment-ana-1',
    author: user(ANA),
    body: doc('Starting on the signature review today.'),
    created: new Date(now - 8 * DAY),
  });
  details.replaceMany(
    raws.map((raw) =>
      detailsFromIssue(
        raw.key,
        raw,
        raw.key === 'NW-320' && comment ? [comment] : [],
        [],
      ),
    ),
    now,
  );
  for (const raw of raws) syncState.markSynced(topics.issue(raw.key), now);
  // When the review was asked of her: NW-320 moved to In Review.
  createActivityRepository(db).keepEvents([
    {
      id: 'demo-event-ana-review',
      issueKey: 'NW-320',
      type: 'status',
      actor: ANA,
      at: now - 8 * DAY,
      from: STATUS.progress.name,
      to: STATUS.review.name,
      fromId: STATUS.progress.id,
      toId: STATUS.review.id,
      self: false,
    },
  ]);
  createKnowledgeRepository(db).appendItems(knowledgeItems(now), now);
}
