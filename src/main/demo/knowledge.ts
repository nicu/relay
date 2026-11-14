// Product knowledge for the demo (docs/plans/product-knowledge.md):
// Northwind's issues as the Jira source would log them, and a repository
// whose commits name them, so every link shows offline:
// - an issue's code: NW-112's commit and files, shipped in tag v4.1.0;
//   NW-118's later commit, not released yet;
// - related issues: NW-118 changed the price list import NW-112 wrote (the
//   same file); NW-245 names NW-112;
// - topics: the Suppliers and Orders components, the price-list label;
// - a timeline: NW-118 moved from 4.1.0 to 4.2.0;
// - bugs: NW-215's and NW-221's fixes changed the order totals, and
//   NW-215 was reopened before it was done again.
// Jira items go straight into the log (the demo can't reach Jira); the
// repository is read by the real git source on the first sync.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
    // Bugs (the project page's Bugs view): two whose fixes changed the
    // same file, and one of them reopened after it was first done.
    issue('NW-215', 'Crash on an order with no shipments', {
      issueType: 'Bug',
      status: 'done',
      components: ['Orders'],
      at: ago(1),
      author: TOM,
      description: doc(
        p('Opening an order whose shipments were all cancelled crashes.'),
      ),
    }),
    {
      id: 'jira:NW-215#changelog',
      source: 'jira',
      kind: 'jira.changelog',
      occurredAt: ago(1),
      author: null,
      content: {
        issueKey: 'NW-215',
        entries: [
          {
            id: '9101',
            at: ago(9),
            author: ALEX,
            field: 'status',
            from: 'In Progress',
            to: 'Done',
          },
          {
            id: '9102',
            at: ago(7),
            author: TOM,
            field: 'status',
            from: 'Done',
            to: 'In Progress',
          },
          {
            id: '9103',
            at: ago(1),
            author: ALEX,
            field: 'status',
            from: 'In Progress',
            to: 'Done',
          },
        ],
      },
    },
    issue('NW-221', 'Supplier invoice totals off by a cent', {
      issueType: 'Bug',
      status: 'todo',
      components: ['Suppliers'],
      at: ago(0),
      author: TOM,
      description: doc(
        p('Invoices with more than 40 lines round each line first.'),
      ),
    }),
    // Evidence on code (docs/plans/product-knowledge.md › 10): NW-250, a
    // Suppliers bug created two days ago, changes the emails NW-247 (closed,
    // Suppliers) changed and shipped in 4.1.1 eight days ago: a possible
    // regression. NW-248 (closed, Orders) changed the shared sender too:
    // closed work to retest, no regression (another component).
    version('4.1.1', ago(8), true),
    issue('NW-247', 'Retry failed supplier emails', {
      status: 'done',
      fixVersions: ['4.1.1'],
      components: ['Suppliers'],
      at: ago(9),
      description: doc(
        p('A failed supplier email is sent again an hour later.'),
      ),
    }),
    issue('NW-248', 'Order confirmation email', {
      status: 'done',
      components: ['Orders'],
      at: ago(20),
      description: doc(p('Customers get an email when their order is placed.')),
    }),
    issue('NW-250', 'Failed import emails go to the wrong supplier', {
      issueType: 'Bug',
      status: 'progress',
      components: ['Suppliers'],
      at: ago(1),
      author: TOM,
      description: doc(
        p(
          'Since Monday a supplier whose price list import fails gets the email meant for another supplier.',
        ),
      ),
    }),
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
  const git = (
    args: string[],
    at?: number,
    author: Record<string, string> = {},
  ) =>
    spawnSync('git', args, {
      cwd: dir,
      env: {
        ...process.env,
        ...(at && {
          GIT_AUTHOR_DATE: new Date(at).toISOString(),
          GIT_COMMITTER_DATE: new Date(at).toISOString(),
        }),
        ...author,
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
  // The emails (demoKnowledgeItems' evidence): NW-248 and NW-247 changed the
  // shared sender, NW-250's fix changes it again, and no test.
  const change = (file: string, line: string) => {
    const at = path.join(dir, file);
    mkdirSync(path.dirname(at), { recursive: true });
    writeFileSync(
      at,
      `${existsSync(at) ? readFileSync(at, 'utf8') : ''}${line}\n`,
    );
  };
  const commit = (message: string, at: number) => {
    git(['add', '.']);
    return git(['commit', '-q', '-m', message], at).status === 0;
  };
  change(
    'src/emails/send.ts',
    'export const send = (to: string) => mailer.send(to);',
  );
  if (!commit('NW-248 Send the order confirmation email', now - 20 * DAY))
    return false;
  change(
    'src/emails/send.ts',
    'export const retry = (to: string) => later(send, to);',
  );
  change(
    'src/suppliers/emails.ts',
    'export const failed = (supplier: Supplier) => retry(supplier.email);',
  );
  if (!commit('NW-247 Retry failed supplier emails', now - 10 * DAY))
    return false;
  change(
    'src/emails/send.ts',
    '// One address per send: retries keep their own.',
  );
  change(
    'src/suppliers/emails.ts',
    'export const failedFor = (upload: Upload) => failed(upload.supplier);',
  );
  if (
    !commit('NW-250 Send a failed import email to its own supplier', now - DAY)
  )
    return false;
  // Two bug fixes in the order totals (the Bugs view's hot spot), by Tom:
  // not the user's commits, so Activity and drafts don't count them.
  const tom = {
    GIT_AUTHOR_NAME: 'Tom Becker',
    GIT_AUTHOR_EMAIL: 'tom@northwind.example',
  };
  const fix = (message: string, at: number, files: Record<string, string>) => {
    for (const [file, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), content);
    }
    git(['add', '.']);
    git(['commit', '-q', '-m', message], at, tom);
  };
  fix('NW-215 Read no shipment from an empty list', now - 4 * DAY, {
    'src/orders/OrderTotals.ts': `/** An order's total, and its shipments' (none: zero). */
export const shipmentsTotal = (order: Order) =>
  order.shipments.reduce((sum, shipment) => sum + shipment.cost, 0);
`,
    'src/orders/TrackingBadge.tsx': `export const TrackingBadge = ({ order }: { order: Order }) =>
  order.shipments[0] ? <Badge>{order.shipments[0].status}</Badge> : null;
`,
  });
  fix('NW-221 Add invoice lines up before rounding', now - 2 * DAY, {
    'src/orders/OrderTotals.ts': `/** An order's total, and its shipments' (none: zero). */
export const shipmentsTotal = (order: Order) =>
  order.shipments.reduce((sum, shipment) => sum + shipment.cost, 0);

/** Lines added up first, then rounded once. */
export const invoiceTotal = (lines: number[]) =>
  Math.round(lines.reduce((sum, line) => sum + line, 0) * 100) / 100;
`,
  });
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
