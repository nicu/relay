// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { toIssueRow } from '../../jira/issues';
import {
  issueDto,
  issueHarness,
} from '../../sync/__tests__/issue-data-harness';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const T0 = Date.UTC(2026, 10, 1);

/**
 * Five issues about idempotency, alike for the index; the user (`me`) has
 * done something on three of them, none on the newest.
 */
function stored() {
  const h = issueHarness();
  h.settings.set('jira.account', { id: 'me', name: 'Me' });
  const summary = 'Idempotency key support';
  h.data.issues.upsertRows(
    [
      // Its own id: the builder takes it from the number, as PAY-977's.
      {
        ...issueDto('INFRA-977', {
          summary,
          updated: '2026-11-20T10:00:00.000+0000',
        }),
        id: '10977',
      },
      issueDto('PAY-977', { summary, assignee: { accountId: 'me' } }),
      issueDto('PAY-1', { summary, reporter: { accountId: 'me' } }),
      issueDto('PAY-2', { summary }),
      issueDto('PAY-3', { summary }),
    ].flatMap((dto) => toIssueRow(dto) ?? []),
  );
  h.data.issueDetails.replace(
    {
      key: 'PAY-2',
      description_md: '',
      comments: [
        {
          id: 'c1',
          issue_key: 'PAY-2',
          author_id: 'me',
          author_name: 'Me',
          author_avatar: null,
          body_md: 'On it.',
          created_at: T0,
          updated_at: T0,
        },
      ],
      attachments: [],
    },
    T0,
  );
  h.data.search.catchUp();
  return h;
}

describe('search ranks what the user worked on first', () => {
  it('among matches about as good: assigned, raised, commented, then the rest', () => {
    const { data } = stored();
    const keys = data.search.search('idempo', 10).map((issue) => issue.key);
    expect(keys.slice(0, 3).sort()).toEqual(['PAY-1', 'PAY-2', 'PAY-977']);
    expect(keys.slice(3).sort()).toEqual(['INFRA-977', 'PAY-3']);
  });

  it('a number alone: the user’s issue of that number first, however old', () => {
    const { data } = stored();
    const keys = data.search.search('977', 10).map((issue) => issue.key);
    expect(keys.slice(0, 2)).toEqual(['PAY-977', 'INFRA-977']);
  });

  it('ranks by the match alone for someone not signed in', () => {
    const { data, settings } = stored();
    settings.set('jira.account', null as never);
    expect(data.search.search('idempo', 10)).toHaveLength(5);
  });
});
