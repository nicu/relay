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

  it('read again once a table they read was written', async () => {
    await readIssueList('assigned');
    bridge.changed(['issue_lists']);
    await readIssueList('assigned');
    expect(bridge.reads.issueList).toBe(2);
  });

  it('not read again for a table they don’t read', async () => {
    await readIssueList('assigned');
    bridge.changed(['rules', 'timer_entries']);
    await readIssueList('assigned');
    expect(bridge.reads.issueList).toBe(1);
  });
});
