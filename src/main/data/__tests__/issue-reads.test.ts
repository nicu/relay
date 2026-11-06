// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import {
  issueDto,
  issueHarness,
  refused,
} from '../../sync/__tests__/issue-data-harness';
import { toIssueRow } from '../../jira/issues';
import { clampLimit, jqlWithin } from '../issue-reads';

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
  /** A harness with these issues stored, as a sync left them. */
  const stored = (...dtos: ReturnType<typeof issueDto>[]) => {
    const harness = issueHarness();
    harness.data.issues.upsertRows(
      dtos.flatMap((dto) => toIssueRow(dto) ?? []),
    );
    return harness;
  };
  const keysOf = (result: { issues: { key: string }[] }) =>
    result.issues.map((issue) => issue.key);

  it('answers from the stored copy when it can, asking Jira nothing', async () => {
    const { reads, jira } = stored(issueDto('NW-1'), issueDto('NW-2'));
    const found = await reads.jqlSearch('project = NW ORDER BY key DESC');
    expect(keysOf(found)).toEqual(['NW-2', 'NW-1']);
    expect(found).toMatchObject({ source: 'local', partial: false });
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('asks Jira for a clause only it answers, and keeps its results as the jql list', async () => {
    const { reads, jira, keys, announced } = stored(issueDto('NW-1'));
    jira.answers.search = () => [issueDto('NW-2')];
    const found = await reads.jqlSearch('project = NW AND status WAS Done');
    expect(keysOf(found)).toEqual(['NW-2']);
    expect(found.source).toBe('jira');
    // Why Jira was asked.
    expect(found.unsupported.map((item) => item.clause)).toEqual([
      'status WAS Done',
    ]);
    expect(keys('jql')).toEqual(['NW-2']);
    expect(announced.flat()).toContain(topics.list('jql'));
  });

  it('offline, says a partial answer is what may match', async () => {
    const { reads, jira, net } = stored(issueDto('NW-1'));
    net.online = false;
    const found = await reads.jqlSearch('project = NW AND status WAS Done');
    expect(found).toMatchObject({ source: 'local', partial: true });
    expect(keysOf(found)).toEqual(['NW-1']);
    expect(jira.searchIssues).not.toHaveBeenCalled();
  });

  it('asks Jira for an issue it doesn’t store yet', async () => {
    const { reads, jira } = stored(issueDto('NW-1'));
    jira.answers.search = (jql) => {
      expect(jql).toBe('key = NW-9');
      return [issueDto('NW-9')];
    };
    expect(keysOf(await reads.jqlSearch('key = NW-9'))).toEqual(['NW-9']);
  });

  it('keeps Jira to a view’s keys, its drafts left out', async () => {
    const { reads, jira } = stored(issueDto('NW-1'));
    jira.answers.search = () => [];
    await reads.jqlSearch('type = Task AND status was Done ORDER BY key', {
      within: ['NW-1', 'D-1'],
    });
    expect(jira.searchIssues).toHaveBeenCalledWith(
      expect.objectContaining({
        jql: '(type = Task AND status was Done) AND key in (NW-1) ORDER BY key',
      }),
    );
  });

  it('never asks Jira for local, always for jira', async () => {
    const { reads, jira } = stored();
    expect(
      (await reads.jqlSearch('key = NW-9', { source: 'local' })).issues,
    ).toEqual([]);
    expect(jira.searchIssues).not.toHaveBeenCalled();
    jira.answers.search = () => [issueDto('NW-3')];
    const found = await reads.jqlSearch('project = NW', { source: 'jira' });
    expect(found.source).toBe('jira');
  });

  it('words a query it can’t read, offline with where', async () => {
    const { reads, net } = stored();
    net.online = false;
    await expect(reads.jqlSearch('status =')).rejects.toThrow(
      "Relay couldn't read that JQL: Expected a value after =.",
    );
  });

  it('words a syntax error Jira refuses too', async () => {
    const { reads, jira } = issueHarness();
    jira.answers.search = () => {
      throw refused(400, 'Bad clause.');
    };
    await expect(reads.jqlSearch('nope =')).rejects.toThrow(
      "Jira didn't run that JQL: Bad clause.",
    );
  });
});

describe('jqlWithin', () => {
  it('keeps a query to some keys, before its order', () => {
    expect(jqlWithin('status = Done', null, ['NW-1', 'NW-2'])).toBe(
      '(status = Done) AND key in (NW-1, NW-2)',
    );
    expect(
      jqlWithin('ORDER BY key', { where: null, orderBy: [], whereEnd: 0 }, [
        'NW-1',
      ]),
    ).toBe('key in (NW-1) ORDER BY key');
    expect(jqlWithin('status = Done', null, ['D-1'])).toBeNull();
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
    await reads.textSearch('login');
    expect(announced.at(-1)).toContain(topics.list('assigned'));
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
