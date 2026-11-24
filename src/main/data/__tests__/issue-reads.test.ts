// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import {
  issueDto,
  issueHarness,
  refused,
} from '../../sync/__tests__/issue-data-harness';
import { clampLimit } from '../issue-reads';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

describe('clampLimit', () => {
  it('keeps a limit within its bounds', () => {
    expect(clampLimit(undefined, 8, 50)).toBe(8);
    expect(clampLimit(0, 8, 50)).toBe(8);
    expect(clampLimit(-3, 8, 50)).toBe(1);
    expect(clampLimit(7.9, 8, 50)).toBe(7);
    expect(clampLimit(500, 8, 50)).toBe(50);
    expect(clampLimit(Number.NaN, 8, 50)).toBe(8);
  });
});

describe('issue lookup', () => {
  it('reads a refused key as not found', async () => {
    const { reads, jira, keys } = issueHarness();
    jira.answers.search = () => {
      throw refused(400, 'The value NOPE-1 does not exist');
    };
    expect(await reads.lookup(' nope-1 ')).toEqual({
      found: false,
      key: 'NOPE-1',
    });
    expect(keys('searched')).toEqual([]);
  });

  it('keeps what it finds, as upper case typed', async () => {
    const { reads, jira, keys } = issueHarness();
    jira.answers.search = (jql) => {
      expect(jql).toContain('"NW-1"');
      return [issueDto('NW-1')];
    };
    expect(await reads.lookup('nw-1')).toEqual({ found: true, key: 'NW-1' });
    expect(keys('searched')).toEqual(['NW-1']);
  });

  it('refuses offline, with no request', async () => {
    const { reads, jira, net } = issueHarness();
    net.online = false;
    await expect(reads.lookup('NW-1')).rejects.toThrow('Jira is offline.');
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('refuses signed out', async () => {
    const { reads, net } = issueHarness();
    net.connected = false;
    await expect(reads.lookup('NW-1')).rejects.toThrow(
      'Not connected to Jira.',
    );
  });
});

describe('JQL search', () => {
  it('stores the results as the jql list and answers from SQLite', async () => {
    const { reads, jira, keys, announced } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    const found = await reads.jqlSearch('project = NW');
    expect(found.map((issue) => issue.key)).toEqual(['NW-1']);
    expect(keys('jql')).toEqual(['NW-1']);
    expect(announced.flat()).toContain(topics.list('jql'));
  });

  it('words a syntax error for the caller', async () => {
    const { reads, jira } = issueHarness();
    jira.answers.search = () => {
      throw refused(400, 'Bad clause.');
    };
    await expect(reads.jqlSearch('nope =')).rejects.toThrow(
      'Jira didn’t run that JQL: Bad clause.',
    );
  });
});

describe('text search', () => {
  it('stores rows but joins no list', async () => {
    const { reads, data, jira, keys } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    const found = await reads.textSearch('login');
    expect(found.map((issue) => issue.key)).toEqual(['NW-1']);
    expect(data.issues.row('NW-1')).not.toBeNull();
    expect(keys('assigned')).toEqual([]);
  });

  it('reads refused text as no results', async () => {
    const { reads, jira } = issueHarness();
    jira.answers.search = () => {
      throw refused(400, 'Reserved word.');
    };
    expect(await reads.textSearch('and')).toEqual([]);
  });

  it('tells lists only when it refreshed a row they may show', async () => {
    const { reads, jira, announced } = issueHarness();
    jira.answers.search = () => [issueDto('NW-1')];
    await reads.textSearch('login');
    expect(announced.at(-1)).not.toContain(topics.list('assigned'));
    // Another text: the same again is the cache's (cache.test.ts).
    await reads.textSearch('login page');
    expect(announced.at(-1)).toContain(topics.list('assigned'));
  });
});

describe('Search Jira', () => {
  it('keeps what it finds as a lookup does, and returns the keys', async () => {
    const { reads, jira, keys, announced } = issueHarness();
    jira.answers.search = (jql) => {
      // The query's words alone: operators are the local search's.
      expect(jql).toContain('text ~ "sync diagram*"');
      return [issueDto('NW-7'), issueDto('NW-3')];
    };
    expect(await reads.searchJira('sync project:NW diagram')).toEqual({
      keys: ['NW-7', 'NW-3'],
    });
    expect(keys('searched').sort()).toEqual(['NW-3', 'NW-7']);
    expect(announced.flat()).toContain(topics.search());
  });

  it('asks nothing for operators alone', async () => {
    const { reads, jira } = issueHarness();
    expect(await reads.searchJira('is:open')).toEqual({ keys: [] });
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('refuses offline, with no request', async () => {
    const { reads, jira, net } = issueHarness();
    net.online = false;
    await expect(reads.searchJira('sync')).rejects.toThrow(/offline/);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });
});

describe('one issue on demand', () => {
  it('leaves a draft alone', async () => {
    const { reads, jira } = issueHarness();
    expect(await reads.refreshIssue('D-1')).toBe(false);
    expect(jira.bulkFetchIssues).not.toHaveBeenCalled();
  });

  it('reads the issue however fresh it is', async () => {
    const { reads, jira } = issueHarness();
    expect(await reads.refreshIssue('NW-1')).toBe(true);
    expect(await reads.refreshIssue('NW-1')).toBe(true);
    expect(jira.bulkFetchIssues).toHaveBeenCalledTimes(2);
  });

  it('throws offline', async () => {
    const { reads, net } = issueHarness();
    net.online = false;
    await expect(reads.refreshIssue('NW-1')).rejects.toThrow('Jira is offline');
  });
});

describe('people search', () => {
  it('adds Jira’s people, not its apps or the inactive, each once', async () => {
    const { reads, jira } = issueHarness();
    jira.answers.users = [
      { accountId: 'a', displayName: 'Ana', accountType: 'atlassian' },
      { accountId: 'a', displayName: 'Ana', accountType: 'atlassian' },
      { accountId: 'b', displayName: 'Bot', accountType: 'app' },
      { accountId: 'c', displayName: 'Gone', active: false },
    ];
    expect(await reads.searchPeople('an')).toEqual([
      { id: 'a', name: 'Ana', avatarUrl: undefined },
    ]);
  });

  it('answers from what the app holds offline', async () => {
    const { reads, net } = issueHarness();
    net.online = false;
    expect(await reads.searchPeople('an')).toEqual([]);
  });
});

describe('draft keys', () => {
  it('never uses a number twice, past the drafts there are', () => {
    const { reads, settings } = issueHarness();
    expect(reads.newDraftKey()).toBe('D-1');
    expect(reads.newDraftKey()).toBe('D-2');
    settings.delete('drafts.next');
    expect(reads.newDraftKey()).toBe('D-1');
  });
});
