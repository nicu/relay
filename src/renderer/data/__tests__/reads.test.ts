import { beforeEach, describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { queryClient } from '../client';
import { readIssueList } from '../useIssueList';

const bridge = globalThis.fakeBridge;
const { data } = bridge.bridge;

describe('reads outside a component', () => {
  const realRead = data.read;

  beforeEach(() => {
    data.read = realRead;
    queryClient.clear();
    bridge.answer('issueList', [MockIssue()]);
  });

  it('never ask main to sync, so a menu never reaches Jira', async () => {
    const asked: unknown[] = [];
    data.read = ((query: never, params: never, options: never) => {
      asked.push(options);
      return realRead(query, params);
    }) as never;
    await readIssueList('assigned');
    expect(asked).toEqual([{ sync: false }]);
  });

  it('read once, however many menus ask', async () => {
    await Promise.all([readIssueList('assigned'), readIssueList('assigned')]);
    await readIssueList('assigned');
    expect(bridge.reads.issueList).toBe(1);
  });

  it('read again once the data changed', async () => {
    await readIssueList('assigned');
    bridge.changed(['list:assigned']);
    await readIssueList('assigned');
    expect(bridge.reads.issueList).toBe(2);
  });

  it('read again when a topic they depend on changed', async () => {
    let reads = 0;
    data.read = (async () => {
      reads += 1;
      return { data: [], syncedAt: 1, dependsOn: ['issue:B'] };
    }) as never;
    await readIssueList('assigned');
    bridge.changed(['issue:OTHER']);
    await readIssueList('assigned');
    expect(reads).toBe(1);
    bridge.changed(['issue:B']);
    await readIssueList('assigned');
    expect(reads).toBe(2);
  });
});
