// Northwind's issues the demo keeps "in Jira" only: stored nowhere until
// the Search page's Search Jira finds them (`search.jira`), so the offline
// demo shows what a remote match looks like (e2e/flows/search.spec.ts).
// Their word ("tariff") is in no seeded issue, comment or doc, stemmed or not
// ("customs" would be: search stems "customer" to it).

import type { IssueRow } from '../db/issues';
import { toIssueRow } from '../jira/issues';

const DAY = 86_400_000;

const REMOTE: {
  key: string;
  summary: string;
  description: string;
  status: { id: string; name: string; statusCategory: { key: string } };
  daysAgo: number;
}[] = [
  {
    key: 'NW-141',
    summary: 'Tariff codes on EU customs declarations',
    description:
      'Every shipment leaving the EU warehouse carries its tariff codes, filled from the order lines.',
    status: { id: '1', name: 'To Do', statusCategory: { key: 'new' } },
    daysAgo: 12,
  },
  {
    key: 'NW-142',
    summary: 'Tariff tables per destination country',
    description: 'Keep one tariff table per destination country.',
    status: { id: '10002', name: 'Done', statusCategory: { key: 'done' } },
    daysAgo: 40,
  },
];

const rawOf = (issue: (typeof REMOTE)[number], index: number, now: number) => ({
  id: String(20000 + index),
  key: issue.key,
  fields: {
    summary: issue.summary,
    status: issue.status,
    issuetype: { name: 'Story' },
    project: { key: 'NW', name: 'Northwind' },
    reporter: { accountId: 'demo-priya', displayName: 'Priya Nair' },
    labels: [],
    created: new Date(now - (issue.daysAgo + 5) * DAY).toISOString(),
    updated: new Date(now - issue.daysAgo * DAY).toISOString(),
  },
});

/**
 * Jira's text search, as the offline demo answers it: the issues "in Jira"
 * whose summary or description hold every word (the last as a prefix, as
 * `text ~ "…*"` does), newest first.
 */
export function demoJiraText(text: string, limit: number): IssueRow[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const now = Date.now();
  return REMOTE.flatMap((issue, index) => {
    const haystack = `${issue.summary} ${issue.description}`.toLowerCase();
    const holds = words.every((word) => haystack.includes(word));
    const row = holds ? toIssueRow(rawOf(issue, index, now)) : null;
    return row ? [row] : [];
  })
    .sort((a, b) => b.updated_at - a.updated_at)
    .slice(0, limit);
}
