import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import {
  openCall,
  previewable,
  searchNodes,
  searchRows,
  type SearchPageInput,
} from '../searchPage';

const NOW = Date.parse('2026-11-17T10:00:00Z');

const input = (over: Partial<SearchPageInput>): SearchPageInput => ({
  query: '',
  chip: 'all',
  found: { issues: [], comments: [], decisions: [] },
  now: NOW,
  ...over,
});

const keys = (nodes: ReturnType<typeof searchNodes>) =>
  searchRows(nodes).map((node) => node.key);

describe('the Search page’s rows', () => {
  it('lists recent searches on an empty page, then Clear History', () => {
    const nodes = searchNodes(input({ recent: ['price list', 'sso'] }));
    expect(keys(nodes)).toEqual([
      'section:recent',
      'recent:price list',
      'recent:sso',
      'clear-history',
    ]);
    const rows = searchRows(nodes).map((node) => node.item);
    expect(openCall(rows[1], 'here')).toEqual({
      id: 'search.open',
      params: { query: 'price list' },
    });
    expect(openCall(rows[3], 'here')?.id).toBe('search.clearHistory');
    expect(rows.some(previewable)).toBe(false);
    expect(searchNodes(input({}))).toEqual([]);
    // A search kept with pills reads as its words and the pills' names.
    const kept = searchRows(
      searchNodes(input({ recent: ['summary:lead summary:times is:open'] })),
    )[1].item;
    expect(kept).toMatchObject({
      label: 'lead times',
      detail: 'Summary · Not done',
    });
  });

  it('lists the issues the words found, then Search Jira last', () => {
    const found = {
      ...input({}).found,
      issues: [MockIssue({ key: 'NW-1', summary: 'Chat widget' })],
    };
    expect(keys(searchNodes(input({ query: 'chat', found })))).toEqual([
      'section:issues',
      'NW-1',
      'jira',
    ]);
    // Nothing stored: no Issues section, Search Jira alone.
    expect(keys(searchNodes(input({ query: 'tariff' })))).toEqual(['jira']);
    // The Comments chip shows neither.
    expect(
      keys(searchNodes(input({ query: 'chat', chip: 'comments', found }))),
    ).toEqual([]);
  });
});
