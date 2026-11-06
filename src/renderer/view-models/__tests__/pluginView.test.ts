import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { pluginViewOf } from '../../../shared/plugins/views';
import {
  actionCall,
  actionForKey,
  actionHints,
  pluginViewRows,
  pluginViewTree,
} from '../pluginView';

const NOW = Date.UTC(2026, 10, 6, 12);
const view = 'issue-tools.followUps';
const data = {
  ...pluginViewOf({
    sections: [
      {
        id: 'stale',
        title: 'Stale',
        rows: [
          {
            title: 'Fix login',
            issueKey: 'PAY-12',
            badge: { text: 'Stale', tone: 'warn' },
            actions: [
              { title: 'Follow up…', command: 'followUpWith', key: 'f' },
            ],
          },
          { title: 'Not stored', issueKey: 'PAY-99' },
        ],
      },
      { rows: [{ id: 'pay', title: 'PAY', subtitle: '4 open' }] },
    ],
  }),
  issues: { 'PAY-12': MockIssue({ key: 'PAY-12', summary: 'Fix login' }) },
};

describe('a plugin view’s tree', () => {
  const tree = pluginViewTree(view, data, NOW);

  it('makes a titled section a group, an untitled one’s rows roots', () => {
    expect(tree.map((node) => node.key)).toEqual(['group:stale', 'row:pay']);
    expect(tree[0]!.children?.map((node) => node.key)).toEqual([
      'PAY-12',
      'row:PAY-99',
    ]);
  });

  it('draws a stored issue as an issue row, with the plugin’s pill', () => {
    const rows = pluginViewRows(tree);
    expect(rows.get('PAY-12')).toMatchObject({
      kind: 'issue',
      issue: { issueKey: 'PAY-12', title: 'Fix login' },
      badge: { command: view, text: 'Stale', tone: 'rev' },
    });
  });

  it('draws an issue Relay doesn’t hold as a plain row naming its key', () => {
    expect(pluginViewRows(tree).get('row:PAY-99')).toMatchObject({
      kind: 'row',
      view: { title: 'Not stored', subtitle: 'PAY-99' },
    });
  });
});

describe('a row’s actions', () => {
  const row = data.sections[0]!.rows[0]!;
  const action = row.actions[0]!;

  it('run the plugin’s command with the row as its context', () => {
    expect(actionCall(view, row, action)).toEqual({
      command: 'issue-tools.followUpWith',
      context: { view, row: 'PAY-12', keys: ['PAY-12'] },
    });
  });

  it('take ⌥ and their letter, whatever ⌥ makes of it', () => {
    const press = { altKey: true, metaKey: false, ctrlKey: false };
    expect(actionForKey(row.actions, { ...press, code: 'KeyF' })).toBe(action);
    expect(
      actionForKey(row.actions, { ...press, code: 'KeyG' }),
    ).toBeUndefined();
    expect(
      actionForKey(row.actions, { ...press, metaKey: true, code: 'KeyF' }),
    ).toBeUndefined();
    expect(actionHints(row.actions, '⌥')).toEqual([
      { keys: ['⌥F'], label: 'Follow up…' },
    ]);
  });
});
