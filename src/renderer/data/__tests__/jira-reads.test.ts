import { describe, expect, it } from 'vitest';
import { lookupIssue, searchJira, searchPeople } from '../jiraReads';

const bridge = globalThis.fakeBridge;

// What a window asks Jira on demand goes through renderer/data, by its
// command, with only the params the caller gave.

describe('reads asked of Jira on demand', () => {
  it('find people, none when nothing came back', async () => {
    expect(await searchPeople('ana')).toEqual([]);
    bridge.onCommand('people.search', ({ query, limit }) => [
      { id: 'ana', name: `${query}:${limit}` },
    ]);
    expect(await searchPeople('ana', 12)).toEqual([
      { id: 'ana', name: 'ana:12' },
    ]);
  });

  it('look an issue up, and search Jira, as asked', async () => {
    const asked: unknown[] = [];
    bridge.onCommand('issues.lookup', (params) => {
      asked.push(params);
      return { found: true, key: 'NW-1' };
    });
    bridge.onCommand('search.jira', (params) => {
      asked.push(params);
      return { keys: ['NW-2'] };
    });
    expect(await lookupIssue('nw-1')).toEqual({ found: true, key: 'NW-1' });
    expect(await searchJira('tariff', true)).toEqual({ keys: ['NW-2'] });
    expect(asked).toEqual([{ key: 'nw-1' }, { query: 'tariff', again: true }]);
  });
});
