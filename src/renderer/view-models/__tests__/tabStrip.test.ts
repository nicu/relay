import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { TabsView } from '../../../shared/tabs';
import { keptTabs } from '../keepAlive';
import { dropSide, recentRows, stripTabs } from '../tabStrip';

const tab = (id: string, page: string, pinned = false) => ({
  id,
  history: [page],
  index: 0,
  pinned,
});

const view: TabsView = {
  tabs: [
    tab('a', 'needs-me', true),
    tab('b', 'issue:ONE-12'),
    tab('c', 'epic:ONE-5'),
    tab('d', 'project:PAY'),
    tab('e', 'search:diagram'),
    tab('f', 'issue:ONE-5'),
  ],
  recent: [
    { page: 'issue:ONE-12', at: 3 },
    { page: 'my-work', at: 2 },
    { page: 'project:PAY', at: 1 },
    { page: 'search:diagram', at: 0 },
  ],
  issues: {
    'ONE-12': MockIssue({ key: 'ONE-12', summary: 'Login', type: 'Bug' }),
    'ONE-5': MockIssue({ key: 'ONE-5', summary: 'Offline sync', type: 'Epic' }),
  },
};
const projects = [{ key: 'PAY', name: 'Payments' }] as never;

describe('the strip’s tabs', () => {
  it('names each page: an issue by key and summary, others by title', () => {
    expect(
      stripTabs(view, 'b', projects).map((t) => [t.label, t.active, t.pinned]),
    ).toEqual([
      ['Inbox', false, true],
      ['ONE-12 Login', true, false],
      ['Offline sync', false, false],
      ['Payments', false, false],
      ['Search: diagram', false, false],
      // The same epic from its key: its name, as from the sidebar.
      ['Offline sync', false, false],
    ]);
  });

  it('leads an issue with its type, any other page with its icon', () => {
    const [inbox, issue] = stripTabs(view, null, projects);
    expect(inbox.lead).toEqual({ icon: 'inbox' });
    expect(issue.lead).toEqual({ type: { kind: 'bug', name: 'Bug' } });
  });

  it('says what kind of page a tab is in its tooltip', () => {
    expect(stripTabs(view, null, projects).map((t) => t.tooltip)).toEqual([
      'Inbox',
      'ONE-12 · Login',
      'Epic · Offline sync',
      'Project · Payments',
      'Search: diagram',
      'ONE-5 · Offline sync',
    ]);
  });
});

describe('Recently viewed', () => {
  it('lists any page as kind and title, newest first', () => {
    expect(
      recentRows(view, projects).map((row) => [row.kind, row.title]),
    ).toEqual([
      ['ONE-12', 'Login'],
      ['View', 'My work'],
      ['Project', 'Payments'],
      ['Search', 'Search: diagram'],
    ]);
  });
});

describe('dragging a tab', () => {
  it('lands on the side of the tab the pointer is on', () => {
    expect(dropSide(10, { left: 0, width: 100 })).toBe('before');
    expect(dropSide(60, { left: 0, width: 100 })).toBe('after');
  });
});

describe('tabs kept alive', () => {
  it('keeps the shown tab and the latest others, up to the preference', () => {
    expect(keptTabs('a', ['b', 'a', 'c', 'd'], 3)).toEqual(['a', 'b', 'c']);
    expect(keptTabs('a', ['b', 'c'], 1)).toEqual(['a']);
    expect(keptTabs('a', [], 0)).toEqual(['a']);
  });
});
