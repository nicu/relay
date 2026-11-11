// Doc sources for the demo (docs/plans/doc-sources.md): Northwind's docs
// as if fetched, so the rail's Docs, ⌘K and `docs_*` show them offline. The
// demo never fetches (outbound records it): its snapshots go straight
// into the knowledge log, and the first index run splits them.
// - NW-100 (the supplier portal epic) links its spec in Jira: every issue
//   of the epic inherits it;
// - NW-112 links the price list CSV format;
// - project NW lists its engineering handbook.

import type { DocRepository } from '../db/docs';
import type { IssueRemoteLinkRow } from '../db/issue-details';
import type { KnowledgeRepository } from '../db/knowledge';
import { docSnapshotItem } from '../docs/snapshots';

const DAY = 24 * 60 * 60 * 1000;

const SPEC = 'https://docs.northwind.example/supplier-portal/spec';
const CSV = 'https://docs.northwind.example/supplier-portal/price-list-csv';
const HANDBOOK = 'https://docs.northwind.example/engineering/handbook';

/** The demo's Jira remote links, by issue. */
export const DEMO_REMOTE_LINKS: Record<string, IssueRemoteLinkRow[]> = {
  'NW-100': [
    {
      id: 'demo-doc-1',
      issue_key: 'NW-100',
      url: SPEC,
      title: 'Supplier portal v3: spec',
      position: 0,
    },
  ],
  'NW-112': [
    {
      id: 'demo-doc-2',
      issue_key: 'NW-112',
      url: CSV,
      title: 'Price list CSV format',
      position: 0,
    },
  ],
};

const PAGES: { url: string; title: string; daysAgo: number; text: string }[] = [
  {
    url: SPEC,
    title: 'Supplier portal v3: spec',
    daysAgo: 6,
    text: `# Supplier portal v3

## Goals

- Suppliers keep their own price lists, lead times and contacts up to date.
- Buyers see a supplier's current prices without asking by mail.

## Price lists

Suppliers upload a CSV or XLSX price list. An import replaces the supplier's prices from its effective date; rows that fail are reported by line, and nothing is imported until every row passes.

## Lead times

Each supplier sets a lead time per product group, in working days. The order page shows the expected delivery from it.

## Rollout

Behind the \`supplier-portal-v3\` flag, first for five suppliers, then for all in the next release.`,
  },
  {
    url: CSV,
    title: 'Price list CSV format',
    daysAgo: 4,
    text: `# Price list CSV format

## Columns

| Column | Required | Example |
| --- | --- | --- |
| sku | yes | NW-SKU-1042 |
| price | yes | 12.40 |
| currency | yes | EUR |
| effective_from | no | 2026-12-01 |

## Currencies

Currency codes are ISO 4217. An unknown code fails its row with "Unknown currency"; prices are kept to the cent, never rounded per line.`,
  },
  {
    url: HANDBOOK,
    title: 'Northwind engineering handbook',
    daysAgo: 20,
    text: `# Northwind engineering handbook

## Reviews

Every change needs one approving review; a change to money (prices, invoices, totals) needs two.

## Releases

We release every second Tuesday. A fix version names the release an issue ships in.`,
  },
];

/** The demo's docs: Northwind's handbook on the project, and every page's snapshot. */
export function seedDocs(
  { docs, log }: { docs: DocRepository; log: KnowledgeRepository },
  now: number,
) {
  docs.putProjectDoc({
    id: 'demo-project-doc-1',
    project: 'NW',
    url: HANDBOOK,
    title: 'Northwind engineering handbook',
    createdAt: now - 30 * DAY,
  });
  for (const page of PAGES) {
    const at = now - page.daysAgo * DAY;
    log.appendItems([docSnapshotItem(page.url, page.title, page.text, at)], at);
    docs.recordFetch({ url: page.url, status: 'ok', triedAt: at, error: null });
  }
}
