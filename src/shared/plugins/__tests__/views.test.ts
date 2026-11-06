import { describe, expect, it } from 'vitest';
import {
  pluginViewKeys,
  pluginViewOf,
  pluginViewPage,
  searchPluginView,
  viewOfPage,
} from '../views';

describe('pluginViewOf', () => {
  it('keeps sections of issue and plain rows, with actions and details', () => {
    const view = pluginViewOf({
      search: 'Search follow-ups',
      empty: 'Nothing',
      sections: [
        {
          id: 'stale',
          title: 'Stale',
          rows: [
            {
              id: 'PAY-12',
              title: 'Fix login',
              issueKey: 'PAY-12',
              badge: { text: 'Stale', tone: 'warn' },
              actions: [
                { title: 'Follow up…', command: 'followUpWith', key: 'F' },
                { title: 'Bad', command: 'not.a.name' },
              ],
              detail: {
                markdown: '**Fix** it',
                fields: [{ label: 'Status', value: 'To Do' }],
              },
            },
          ],
        },
        { title: 'Projects', rows: [{ title: 'PAY', subtitle: '4 open' }] },
        { title: 'Empty', rows: [] },
      ],
    });
    expect(view).toEqual({
      search: 'Search follow-ups',
      empty: 'Nothing',
      sections: [
        {
          id: 'stale',
          title: 'Stale',
          rows: [
            {
              id: 'PAY-12',
              title: 'Fix login',
              issueKey: 'PAY-12',
              badge: { text: 'Stale', tone: 'warn' },
              keywords: [],
              actions: [
                { title: 'Follow up…', command: 'followUpWith', key: 'f' },
              ],
              detail: {
                markdown: '**Fix** it',
                fields: [{ label: 'Status', value: 'To Do' }],
              },
            },
          ],
        },
        {
          id: 'Projects',
          title: 'Projects',
          rows: [
            {
              id: 'PAY',
              title: 'PAY',
              subtitle: '4 open',
              keywords: [],
              actions: [],
            },
          ],
        },
      ],
    });
    expect(pluginViewKeys(view)).toEqual(['PAY-12']);
  });

  it('takes `rows` as one untitled section; ids stay unique; bad keys and tones go', () => {
    const view = pluginViewOf({
      rows: [
        { title: 'One', issueKey: 'nope', badge: { text: 'x', tone: 'pink' } },
        { title: 'One' },
        { id: 'two', title: 'Two' },
      ],
    });
    expect(view.sections).toHaveLength(1);
    expect(view.sections[0]!.title).toBeUndefined();
    expect(view.sections[0]!.rows.map((row) => row.id)).toEqual(['One', 'two']);
    expect(view.sections[0]!.rows[0]).not.toHaveProperty('issueKey');
    expect(view.sections[0]!.rows[0]!.badge).toEqual({
      text: 'x',
      tone: 'neutral',
    });
    expect(view.search).toBe('Search');
  });

  it('keeps the filter’s choice among its options', () => {
    const filter = {
      label: 'Issues',
      options: [
        { value: 'assigned', label: 'Mine' },
        { value: 'involved', label: 'Involved' },
      ],
    };
    expect(pluginViewOf({ filter }, 'involved').filter?.value).toBe('involved');
    expect(pluginViewOf({ filter }, 'nope').filter?.value).toBe('assigned');
    expect(pluginViewOf({ filter: { label: 'x', options: [] } }).filter).toBe(
      undefined,
    );
  });
});

describe('searchPluginView', () => {
  const view = pluginViewOf({
    sections: [
      {
        title: 'Stale',
        rows: [
          { title: 'Fix login', issueKey: 'PAY-12' },
          { title: 'Docs', keywords: ['readme'] },
        ],
      },
      { title: 'Projects', rows: [{ title: 'PAY', subtitle: '4 open' }] },
    ],
  });

  it('keeps rows holding every word typed, dropping emptied sections', () => {
    const found = searchPluginView(view, 'pay 12');
    expect(found.sections.map((s) => s.rows.map((r) => r.title))).toEqual([
      ['Fix login'],
    ]);
    expect(searchPluginView(view, 'README').sections[0]!.rows[0]!.title).toBe(
      'Docs',
    );
  });

  it('finds an issue by its stored summary', () => {
    const found = searchPluginView(view, 'password', {
      'PAY-12': { summary: 'Password reset fails' },
    });
    expect(found.sections[0]!.rows[0]!.issueKey).toBe('PAY-12');
  });

  it('keeps everything with nothing typed', () => {
    expect(searchPluginView(view, '  ')).toBe(view);
  });
});

it('names a view’s page', () => {
  expect(pluginViewPage('issue-tools.followUps')).toBe(
    'plugin:issue-tools.followUps',
  );
  expect(viewOfPage('plugin:issue-tools.followUps')).toBe(
    'issue-tools.followUps',
  );
  expect(viewOfPage('plugin:')).toBeNull();
  expect(viewOfPage('my-work')).toBeNull();
});
