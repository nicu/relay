// Product knowledge for the demo (docs/plans/product-knowledge.md):
// Northwind's issues as the Jira source would log them, and a repository
// whose commits name them, so every link shows offline:
// - an issue's code: NW-112's commit and files, shipped in tag v4.1.0;
//   NW-118's later commit, not released yet;
// - related issues: NW-118 changed the price list import NW-112 wrote (the
//   same file); NW-245 names NW-112;
// - topics: the Suppliers and Orders components, the price-list label;
// - a timeline: NW-118 moved from 4.1.0 to 4.2.0.
// Jira items go straight into the log (the demo can't reach Jira); the
// repository is read by the real git source on the first sync.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type {
  IdentityRef,
  ItemOf,
  SourceItem,
} from '../../shared/knowledge/types';
import type { KnowledgeRepository } from '../db/knowledge';

const DAY = 24 * 60 * 60 * 1000;

const person = (id: string, name: string): IdentityRef => ({
  kind: 'jira',
  value: id,
  name,
});
const ALEX = person('demo-me', 'Alex Morgan');
const PRIYA = person('demo-priya', 'Priya Nair');
const TOM = person('demo-tom', 'Tom Becker');
const SAM = person('demo-sam', 'Sam Okafor');

const text = (value: string) => ({ type: 'text', text: value });
const p = (value: string) => ({ type: 'paragraph', content: [text(value)] });
const h = (value: string) => ({
  type: 'heading',
  attrs: { level: 2 },
  content: [text(value)],
});
const ul = (...items: string[]) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [p(item)] })),
});
const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });

type Status = 'todo' | 'progress' | 'done';
const STATUS = {
  todo: { name: 'To Do', category: 'new' as const },
  progress: { name: 'In Progress', category: 'indeterminate' as const },
  done: { name: 'Done', category: 'done' as const },
};

function issue(
  key: string,
  summary: string,
  fields: {
    status: Status;
    resolution?: string | null;
    fixVersions?: string[];
    components: string[];
    labels?: string[];
    description: unknown;
    author?: IdentityRef;
    at: number;
    issueType?: string;
  },
): ItemOf<'jira.issue'> {
  return {
    id: `jira:${key}`,
    source: 'jira',
    kind: 'jira.issue',
    occurredAt: fields.at,
    author: fields.author ?? PRIYA,
    content: {
      key,
      project: 'NW',
      summary,
      issueType: fields.issueType ?? 'Story',
      status: STATUS[fields.status],
      resolution:
        fields.resolution !== undefined
          ? fields.resolution
          : fields.status === 'done'
            ? 'Done'
            : null,
      fixVersions: fields.fixVersions ?? [],
      components: fields.components,
      labels: fields.labels ?? [],
      epicKey: null,
      description: fields.description,
    },
  };
}

const comment = (
  key: string,
  id: string,
  body: string,
  author: IdentityRef,
  at: number,
): ItemOf<'jira.comment'> => ({
  id: `jira:${key}#comment/${id}`,
  source: 'jira',
  kind: 'jira.comment',
  occurredAt: at,
  author,
  content: { issueKey: key, body: doc(p(body)) },
});

const isoDay = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The Jira side, as of `now`: what the knowledge Jira source would log. */
export function demoKnowledgeItems(now: number): SourceItem[] {
  const ago = (days: number) => now - days * DAY;
  const version = (
    name: string,
    releaseDate: number,
    released: boolean,
  ): ItemOf<'jira.version'> => ({
    id: `jira:version/NW/${name}`,
    source: 'jira',
    kind: 'jira.version',
    occurredAt: releaseDate,
    author: null,
    content: {
      project: 'NW',
      name,
      releaseDate: isoDay(releaseDate),
      released,
    },
  });
  const component = (
    name: string,
    lead: IdentityRef,
  ): ItemOf<'jira.component'> => ({
    id: `jira:component/NW/${name}`,
    source: 'jira',
    kind: 'jira.component',
    occurredAt: 0,
    author: null,
    content: { project: 'NW', name, lead },
  });

  return [
    version('4.1.0', ago(40), true),
    version('4.2.0', ago(-10), false),
    version('4.3.0', ago(-40), false),
    component('Suppliers', PRIYA),
    component('Orders', TOM),
    issue('NW-112', 'Supplier price list import', {
      status: 'done',
      fixVersions: ['4.1.0'],
      components: ['Suppliers'],
      labels: ['price-list'],
      at: ago(55),
      description: doc(
        p('Suppliers upload their price lists instead of emailing them.'),
        h('Acceptance criteria'),
        ul(
          'The price list import accepts CSV and XLSX files.',
          'Rows with an unknown product code must be skipped and listed in the import report.',
          'Suppliers receive an email when a price list import fails.',
        ),
        h('Out of scope'),
        ul('The import does not accept PDF price lists.'),
      ),
    }),
    // A bug against NW-112's criterion: how it behaves, not a second rule.
    issue('NW-245', 'No email when a price list import fails', {
      issueType: 'Bug',
      status: 'progress',
      components: ['Suppliers'],
      labels: ['price-list'],
      at: ago(3),
      author: TOM,
      description: doc(
        p('Found after NW-112 shipped.'),
        h('Actual result'),
        p('Suppliers receive no email when a price list import fails.'),
        h('Expected result'),
        p('Suppliers receive an email when a price list import fails.'),
      ),
    }),
    issue('NW-118', 'Price list error states', {
      status: 'progress',
      fixVersions: ['4.2.0'],
      components: ['Suppliers'],
      labels: ['price-list'],
      at: ago(6),
      description: doc(
        h('Acceptance criteria'),
        ul(
          'The import report should show the row number of each error.',
          'An unknown currency code must stop the price list import.',
        ),
      ),
    }),
    {
      id: 'jira:NW-118#changelog',
      source: 'jira',
      kind: 'jira.changelog',
      occurredAt: ago(30),
      author: null,
      content: {
        issueKey: 'NW-118',
        entries: [
          {
            id: '9001',
            at: ago(30),
            author: PRIYA,
            field: 'Fix Version',
            from: '4.1.0',
            to: '4.2.0',
          },
        ],
      },
    },
    issue('NW-209', 'Delay banner on late shipments', {
      status: 'done',
      fixVersions: ['4.1.0'],
      components: ['Orders'],
      labels: ['delay-banner'],
      at: ago(50),
      description: doc(
        h('Acceptance criteria'),
        ul(
          'The order page shows a delay banner when a shipment is more than 24 hours late.',
          'The delay banner names the carrier.',
        ),
      ),
    }),
    comment(
      'NW-209',
      '20901',
      'Decision: show the delay banner when a shipment is more than 12 hours late; support asked for an earlier warning.',
      SAM,
      ago(12),
    ),
    issue('NW-230', 'Delay banner from 12 hours late', {
      status: 'done',
      fixVersions: ['4.2.0'],
      components: ['Orders'],
      labels: ['delay-banner'],
      at: ago(9),
      description: doc(
        h('Acceptance criteria'),
        ul(
          'The order page shows the delay banner when a shipment is more than 12 hours late.',
        ),
      ),
    }),
    issue('NW-212', 'Warehouse status in the order header', {
      status: 'done',
      fixVersions: ['4.1.0'],
      components: ['Orders'],
      labels: ['warehouse-status'],
      at: ago(45),
      description: doc(
        p('The order header shows the warehouse status of each order.'),
      ),
    }),
    issue('NW-232', 'Roll out the warehouse status to all customers', {
      status: 'done',
      fixVersions: ['4.1.0'],
      components: ['Orders'],
      labels: ['warehouse-status'],
      at: ago(38),
      description: doc(
        p(
          'The warehouse status is shown to all customers, not only the pilot.',
        ),
      ),
    }),
    issue('NW-240', 'Weekly price list reminder', {
      status: 'todo',
      fixVersions: ['4.3.0'],
      components: ['Suppliers'],
      labels: ['price-list'],
      at: ago(3),
      description: doc(
        h('Acceptance criteria'),
        ul('Suppliers will receive a weekly price list reminder email.'),
      ),
    }),
    issue('NW-236', 'Shipping insurance by default', {
      status: 'done',
      resolution: "Won't Do",
      components: ['Orders'],
      at: ago(20),
      description: doc(
        p('Every order will include shipping insurance by default.'),
      ),
    }),
    comment(
      'NW-236',
      '23601',
      'We will not add shipping insurance by default; customers choose it at checkout.',
      ALEX,
      ago(19),
    ),
  ];
}

const FILES: Record<string, string> = {
  'src/suppliers/PriceListImport.ts': `import { sendImportFailedEmail } from './emails';

/** The file types a supplier may upload. */
export const ACCEPTED_FORMATS = ['csv', 'xlsx'];

/** Reads a supplier's price list into products and prices. */
export class PriceListImport {
  run(upload: Upload) {
    if (!ACCEPTED_FORMATS.includes(upload.format)) {
      return this.fail(upload, 'Unsupported file type');
    }
    return this.readRows(upload);
  }

  fail(upload: Upload, reason: string) {
    sendImportFailedEmail(upload.supplier, reason);
    return { ok: false, reason };
  }
}
`,
  'src/orders/DelayBanner.tsx': `/** Hours late before the order page warns about a shipment. */
export const DELAY_BANNER_HOURS = 24;

export function DelayBanner({ shipment }: { shipment: Shipment }) {
  if (shipment.hoursLate <= DELAY_BANNER_HOURS) return null;
  return <Banner>Delayed by {shipment.carrier}</Banner>;
}
`,
  'src/orders/OrderHeader.tsx': `export function OrderHeader({ order }: { order: Order }) {
  return (
    <header>
      <OrderTitle order={order} />
      {flags.isOn('orders.warehouseStatus') && (
        <WarehouseStatus order={order} />
      )}
    </header>
  );
}
`,
  'config/app.yaml': `suppliers:
  priceList:
    formats: [csv, xlsx]
    maxRows: 50000
orders:
  delayBannerHours: 24
`,
};

/**
 * Adds Northwind's product code to the demo repository and tags it as
 * 4.1.0, the release before the latest commits. `false` when git failed.
 */
export function seedKnowledgeRepository(dir: string, now: number): boolean {
  const git = (args: string[], at?: number) =>
    spawnSync('git', args, {
      cwd: dir,
      env: {
        ...process.env,
        ...(at && {
          GIT_AUTHOR_DATE: new Date(at).toISOString(),
          GIT_COMMITTER_DATE: new Date(at).toISOString(),
        }),
      },
      encoding: 'utf8',
    });
  if (git(['checkout', '-q', 'main']).status !== 0) return false;
  for (const [file, content] of Object.entries(FILES)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  }
  git(['add', '.']);
  const released = now - 41 * DAY;
  git(
    ['commit', '-q', '-m', 'NW-112 Price list import and the order page'],
    released,
  );
  git(['tag', '-a', 'v4.1.0', '-m', 'Northwind 4.1.0'], released);
  // After the release: the import report's row numbers (NW-118), pending,
  // in the import NW-112 wrote too.
  writeFileSync(
    path.join(dir, 'src/suppliers/ImportReport.ts'),
    `/** One line per row the import skipped, with its row number. */
export function reportLine(row: number, reason: string) {
  return \`Row \${row}: \${reason}\`;
}
`,
  );
  writeFileSync(
    path.join(dir, 'src/suppliers/PriceListImport.ts'),
    `${FILES['src/suppliers/PriceListImport.ts']}export { reportLine } from './ImportReport';
`,
  );
  git(['add', '.']);
  if (
    git(
      ['commit', '-q', '-m', 'NW-118 Show the row number of each import error'],
      now - 5 * DAY,
    ).status !== 0
  )
    return false;
  seedReleaseCandidate(dir, now);
  return true;
}

/**
 * Release readiness for 4.2 (board 2 of the evidence mocks), by Tom so the
 * user's Activity stays theirs: NW-210's branch merged to main though the
 * issue is still In Progress and in 4.3; the candidate tag `v4.2.0-rc1`
 * cut after it; then NW-199's fix on a branch that was never merged,
 * though the issue is Done in 4.2.
 */
function seedReleaseCandidate(dir: string, now: number) {
  const tom = {
    GIT_AUTHOR_NAME: 'Tom Becker',
    GIT_AUTHOR_EMAIL: 'tom@northwind.example',
    GIT_COMMITTER_NAME: 'Tom Becker',
    GIT_COMMITTER_EMAIL: 'tom@northwind.example',
  };
  const git = (args: string[], at: number) =>
    spawnSync('git', args, {
      cwd: dir,
      env: {
        ...process.env,
        ...tom,
        GIT_AUTHOR_DATE: new Date(at).toISOString(),
        GIT_COMMITTER_DATE: new Date(at).toISOString(),
      },
      encoding: 'utf8',
    });
  const write = (file: string, content: string) => {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  };
  const merged = now - 4 * DAY;
  git(['checkout', '-q', '-b', 'nw-210-carrier-retries', 'main'], merged);
  write(
    'src/orders/CarrierWebhook.ts',
    `/** Retries a carrier webhook that failed, with backoff. */
export const WEBHOOK_RETRIES = [60, 300, 1800];
`,
  );
  git(['add', '.'], merged);
  git(
    ['commit', '-q', '-m', 'NW-210 Retry carrier webhooks with backoff'],
    merged,
  );
  git(['checkout', '-q', 'main'], merged);
  git(
    [
      'merge',
      '--no-ff',
      '-q',
      '-m',
      "Merge branch 'nw-210-carrier-retries'",
      'nw-210-carrier-retries',
    ],
    merged + 60_000,
  );
  git(
    ['tag', '-a', 'v4.2.0-rc1', '-m', 'Northwind 4.2.0, first candidate'],
    now - 3 * DAY,
  );
  const fixed = now - 2 * DAY;
  git(['checkout', '-q', '-b', 'nw-199-stock-lock', 'main'], fixed);
  write(
    'src/orders/StockLock.ts',
    `/** Lets go of an order's reserved stock as it's cancelled. */
export function releaseStock(order: { id: string }) {
  return { released: order.id };
}
`,
  );
  git(['add', '.'], fixed);
  git(
    [
      'commit',
      '-q',
      '-m',
      'NW-199 Release the stock lock when an order is cancelled',
    ],
    fixed,
  );
  write(
    'src/orders/StockLock.test.ts',
    `import { releaseStock } from './StockLock';
releaseStock({ id: 'NW-1001' });
`,
  );
  git(['add', '.'], fixed + 3_600_000);
  git(
    ['commit', '-q', '-m', 'NW-199 Cover the cancel path'],
    fixed + 3_600_000,
  );
  git(['checkout', '-q', 'main'], fixed);
}

/** Logs the demo's Jira side. */
export function seedKnowledgeLog(log: KnowledgeRepository, now: number) {
  log.appendItems(demoKnowledgeItems(now), now);
}
