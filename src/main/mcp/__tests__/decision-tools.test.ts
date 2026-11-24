// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { data, ME, NOW, READER, toolHarness } from './harness';

// An epic's decision record through MCP (docs/plans/decision-record.md):
// `decisions_list` reads it, `decisions_add` (local: never Jira) writes it,
// for a client that may only read too.

function setup() {
  const t = toolHarness();
  t.addIssue('NW-100', { issue_type: 'Epic', summary: 'Supplier portal' });
  t.addIssue(
    'NW-12',
    { epic_key: 'NW-100', epic_summary: 'Supplier portal' },
    {
      comments: [
        {
          id: '10',
          issue_key: 'NW-12',
          author_id: 'ana',
          author_name: 'Ana Pop',
          author_avatar: null,
          body_md: 'We agreed: CSV only.',
          created_at: Date.parse('2026-11-03T14:00:00Z'),
          updated_at: Date.parse('2026-11-03T14:00:00Z'),
        },
      ],
    },
  );
  t.addIssue('NW-7');
  return t;
}

describe('decisions_add', () => {
  it('records on the issue’s epic, who and when from its comment; a reader only lists them', async () => {
    const t = setup();
    const refused = await t.call(
      'decisions_add',
      { text: 'CSV only.', issueKey: 'nw-12', commentId: '10' },
      READER,
    );
    expect(refused.ok).toBe(false);
    const added = data(
      await t.call('decisions_add', {
        text: 'CSV only.',
        issueKey: 'nw-12',
        commentId: '10',
      }),
    );
    expect(added.decision).toMatchObject({
      epicKey: 'NW-100',
      text: 'CSV only.',
      decidedAt: '2026-11-03T14:00:00.000Z',
      decidedBy: { accountId: 'ana', name: 'Ana Pop' },
      source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
    });
    const listed = data(
      await t.call('decisions_list', { epicKey: 'NW-12' }, READER),
    );
    expect(listed.epicKey).toBe('NW-100');
    expect(listed.decisions).toHaveLength(1);
  });

  it('takes an epic alone, a day and `me`', async () => {
    const t = setup();
    const added = data(
      await t.call('decisions_add', {
        text: 'Ship in v2.',
        epicKey: 'NW-100',
        decidedAt: '2026-11-01',
        decidedBy: 'me',
      }),
    );
    expect(added.decision).toMatchObject({
      source: null,
      decidedAt: '2026-11-01T00:00:00.000Z',
      decidedBy: { accountId: ME.id, name: ME.name },
      recordedAt: new Date(NOW).toISOString(),
    });
  });

  it('says why it can’t', async () => {
    const t = setup();
    const errorOf = async (args: Record<string, unknown>) => {
      const result = await t.call('decisions_add', { text: 'x', ...args });
      return !result.ok && result.error;
    };
    expect(await errorOf({ issueKey: 'NW-7' })).toBe(
      'NW-7 is in no epic: a decision is kept on an epic.',
    );
    expect(await errorOf({ issueKey: 'NW-12', commentId: '99' })).toBe(
      'NW-12 has no stored comment 99; get_comments lists them.',
    );
    expect(await errorOf({})).toBe(
      'Give the issue it was decided on, or the epic.',
    );
    expect(await errorOf({ issueKey: 'NW-404' })).toMatch(
      /NW-404 isn't stored locally/,
    );
  });
});
