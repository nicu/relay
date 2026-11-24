// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { data, ME, NOW, READER, toolHarness } from './harness';

// An epic's decision record through MCP (docs/plans/decision-record.md):
// `list_decisions` reads it, `add_decision` (local: never Jira) writes it,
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

describe('add_decision', () => {
  it('records on the issue’s epic, who and when from its comment; a reader only lists them', async () => {
    const t = setup();
    const refused = await t.call(
      'add_decision',
      { text: 'CSV only.', key: 'nw-12', commentId: '10' },
      READER,
    );
    expect(refused.ok).toBe(false);
    const added = data(
      await t.call('add_decision', {
        text: 'CSV only.',
        key: 'nw-12',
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
      await t.call('list_decisions', { key: 'NW-12' }, READER),
    );
    expect(listed.epicKey).toBe('NW-100');
    expect(listed.decisions).toHaveLength(1);
  });

  it('takes an epic alone, a day and `me`', async () => {
    const t = setup();
    const added = data(
      await t.call('add_decision', {
        text: 'Ship in v2.',
        key: 'NW-100',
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
      const result = await t.call('add_decision', { text: 'x', ...args });
      return !result.ok && result.error;
    };
    expect(await errorOf({ key: 'NW-7' })).toBe(
      'NW-7 is in no epic: a decision is kept on an epic.',
    );
    expect(await errorOf({ key: 'NW-12', commentId: '99' })).toBe(
      'NW-12 has no stored comment 99; get_issue_comments lists them.',
    );
    expect(await errorOf({})).toBe(
      "The arguments don't fit add_decision: key: Invalid input: expected string, received undefined.",
    );
    expect(await errorOf({ key: 'NW-404' })).toMatch(
      /NW-404 isn't stored locally/,
    );
  });

  it('still reads the old parameter names, issueKey and epicKey', async () => {
    const t = setup();
    const onIssue = data(
      await t.call('decisions_add', {
        text: 'CSV only.',
        issueKey: 'nw-12',
        commentId: '10',
      }),
    );
    expect(onIssue.decision).toMatchObject({
      epicKey: 'NW-100',
      source: { kind: 'comment', issueKey: 'NW-12' },
    });
    const onEpic = data(
      await t.call('add_decision', { text: 'Ship.', epicKey: 'NW-100' }),
    );
    expect(onEpic.decision).toMatchObject({ source: null });
    const listed = data(await t.call('list_decisions', { epicKey: 'NW-12' }));
    expect(listed.decisions).toHaveLength(2);
  });
});
