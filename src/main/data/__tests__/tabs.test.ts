// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { pageOf, type TabsByOwner } from '../../../shared/tabs';
import { toIssueRow } from '../../jira/issues';
import {
  issueDto,
  issueHarness,
} from '../../sync/__tests__/issue-data-harness';
import { createTabs } from '../tabs';
import type { UndoPlan } from '../undo';

vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const inWindow = { window: {} } as never;
const headless = { window: null };

function setup(before?: (harness: ReturnType<typeof issueHarness>) => void) {
  const harness = issueHarness();
  before?.(harness);
  const plans: UndoPlan[] = [];
  const undos: (() => void)[] = [];
  const tabs = createTabs({
    db: harness.db,
    data: harness.data,
    settings: harness.settings,
    stores: harness.stores,
    record: (plan) => {
      plans.push(plan);
      undos.push(plan.capture());
      plan.apply();
    },
  });
  const state = () => harness.stores.get('tabs');
  return {
    ...harness,
    tabs,
    plans,
    undos,
    state,
    /** Each tab's page, in strip order. */
    pages: () => state().tabs.map(pageOf),
    /** The tab showing `page`'s id. */
    idOf: (page: string) => state().tabs.find((t) => pageOf(t) === page)!.id,
  };
}

describe('tabs', () => {
  it('opens a tab on any page and keeps it across a restart', () => {
    const { tabs, pages, settings, stores, data, db } = setup();
    tabs.open({ page: 'my-work' }, headless);
    tabs.open({ page: 'issue:NW-1' }, headless);
    expect(pages()).toEqual(['my-work', 'issue:NW-1']);
    const again = createTabs({
      db,
      data,
      settings,
      stores,
      record: () => undefined,
    });
    expect(again.now().tabs.map(pageOf)).toEqual(['my-work', 'issue:NW-1']);
  });

  it('keeps each account’s tabs apart, by owner', () => {
    const { tabs, settings } = setup((h) => {
      h.settings.set('jira.site', { name: 'Acme', url: 'https://acme' });
      h.settings.set('jira.account', { id: 'u1' } as never);
    });
    tabs.open({ page: 'my-work' }, headless);
    const saved = settings.get('tabs') as TabsByOwner;
    expect(Object.keys(saved)).toEqual(['https://acme u1']);
  });

  it('forgets Recent’s search pages as one undo step, tabs untouched', () => {
    const { tabs, plans, undos, pages, state } = setup();
    tabs.open({ page: 'search:lead times' }, headless);
    tabs.visit('my-work');
    const words = { label: 'Clear Search History', done: 'Cleared' };
    tabs.forgetRecent((page) => page.startsWith('search:'), inWindow, words);
    expect(state().recent.map((r) => r.page)).toEqual(['my-work']);
    expect(pages()).toEqual(['search:lead times']);
    expect(plans.map((plan) => plan.label)).toEqual(['Clear Search History']);
    undos[0]();
    expect(state().recent.map((r) => r.page)).toEqual([
      'my-work',
      'search:lead times',
    ]);
    // Nothing to forget: no step.
    tabs.forgetRecent(() => false, inWindow, words);
    expect(plans).toHaveLength(1);
  });

  it('a new tab from a window is an undo step; a headless one isn’t', () => {
    const { tabs, plans, undos, pages } = setup();
    tabs.open({ page: 'my-work' }, headless);
    expect(plans).toEqual([]);
    tabs.open({ page: 'issue:NW-2' }, inWindow);
    expect(plans.map((plan) => plan.label)).toEqual(['Open NW-2']);
    undos[0]();
    expect(pages()).toEqual(['my-work']);
  });

  it('a window’s first tab is quiet', () => {
    const { tabs, plans } = setup();
    tabs.open({ page: 'inbox', quiet: true }, inWindow);
    expect(plans).toEqual([]);
  });

  it('browses within a tab, back and forward, with no undo step', () => {
    const { tabs, plans, state, idOf, pages } = setup();
    tabs.open({ page: 'inbox' }, headless);
    const id = idOf('inbox');
    tabs.navigate(id, 'my-work');
    tabs.navigate(id, 'issue:NW-1');
    expect(pages()).toEqual(['issue:NW-1']);
    tabs.step(id, -1);
    tabs.step(id, -1);
    expect(pages()).toEqual(['inbox']);
    tabs.step(id, 1);
    expect(pages()).toEqual(['my-work']);
    // A new page drops what was forward of it.
    tabs.navigate(id, 'timesheet');
    expect(state().tabs[0].history).toEqual(['inbox', 'my-work', 'timesheet']);
    expect(plans).toEqual([]);
    // Each page shown, by browsing or stepping, is the latest viewed.
    expect(state().recent.map((r) => r.page)).toEqual([
      'timesheet',
      'my-work',
      'inbox',
      'issue:NW-1',
    ]);
  });

  it('keeps the issues its pages show stored', () => {
    const { tabs, data } = setup();
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    tabs.open({ page: 'issue:NW-1' }, headless);
    expect(data.issues.entries('tabs').map((e) => e.key)).toEqual(['NW-1']);
  });

  it('tells windows only when a change reaches the tabs', () => {
    const { tabs, data, stores, state } = setup();
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    tabs.open({ page: 'issue:NW-1' }, headless);
    const sent = vi.spyOn(stores, 'set');
    const tabsSent = () =>
      sent.mock.calls.filter(([id]) => id === 'tabs').length;

    // Another issue's change during a sync: the tabs look the same.
    data.issues.upsertRows([toIssueRow(issueDto('NW-2'))!]);
    expect(tabsSent()).toBe(0);

    // The tab's own issue changed: its row goes out.
    data.issues.upsertRows([
      toIssueRow(issueDto('NW-1', { summary: 'Renamed' }))!,
    ]);
    expect(tabsSent()).toBe(1);
    expect(state().issues['NW-1']?.summary).toBe('Renamed');
  });

  it('acts on the shown tab without an id', () => {
    const { tabs, stores, pages, idOf } = setup();
    tabs.open({ page: 'my-work' }, headless);
    tabs.open({ page: 'issue:NW-2' }, headless);
    stores.set('app.place', { page: 'issue:NW-2', tab: idOf('issue:NW-2') });
    tabs.close(undefined, headless);
    expect(pages()).toEqual(['my-work']);
  });

  it('does nothing with no id and no tab shown', () => {
    const { tabs, pages } = setup();
    tabs.open({ page: 'my-work' }, headless);
    tabs.close(undefined, headless);
    expect(pages()).toEqual(['my-work']);
  });

  it('closes the tabs showing an issue (MCP’s keys)', () => {
    const { tabs, pages } = setup();
    tabs.open({ page: 'my-work' }, headless);
    tabs.open({ page: 'issue:NW-2' }, headless);
    tabs.close({ keys: ['NW-2'] }, headless);
    expect(pages()).toEqual(['my-work']);
  });

  it('closes others and all, keeping pinned tabs first', () => {
    const { tabs, pages, idOf } = setup();
    for (const page of ['issue:NW-1', 'issue:NW-2', 'timesheet'])
      tabs.open({ page }, headless);
    tabs.setPinned({ id: idOf('timesheet') }, true, headless);
    expect(pages()).toEqual(['timesheet', 'issue:NW-1', 'issue:NW-2']);
    tabs.closeOthers(idOf('issue:NW-2'), headless);
    expect(pages()).toEqual(['timesheet', 'issue:NW-2']);
    tabs.closeAll(headless);
    expect(pages()).toEqual(['timesheet']);
  });

  it('never closes the last tab: a window always shows one', () => {
    const { tabs, stores, pages, idOf } = setup();
    tabs.open({ page: 'inbox' }, headless);
    tabs.close({ ids: [idOf('inbox')] }, inWindow);
    expect(pages()).toEqual(['inbox']);
    // Close all with none pinned: the shown one stays.
    tabs.open({ page: 'issue:NW-1' }, headless);
    tabs.open({ page: 'timesheet' }, headless);
    stores.set('app.place', { page: 'issue:NW-1', tab: idOf('issue:NW-1') });
    tabs.closeAll(inWindow);
    expect(pages()).toEqual(['issue:NW-1']);
  });

  it('reopens the tab closed last where it was, with its history, newest first', () => {
    const { tabs, pages, idOf, state } = setup();
    for (const page of ['my-work', 'issue:NW-1', 'timesheet'])
      tabs.open({ page }, headless);
    const nw1 = idOf('issue:NW-1');
    tabs.navigate(nw1, 'issue:NW-2');
    tabs.close({ ids: [nw1] }, inWindow);
    tabs.close({ ids: [idOf('timesheet')] }, inWindow);
    expect(pages()).toEqual(['my-work']);

    expect(tabs.reopenClosed(inWindow)).not.toBe(nw1);
    expect(pages()).toEqual(['my-work', 'timesheet']);
    expect(tabs.reopenClosed(inWindow)).toBe(nw1);
    expect(pages()).toEqual(['my-work', 'issue:NW-2', 'timesheet']);
    expect(state().tabs[1].history).toEqual(['issue:NW-1', 'issue:NW-2']);
    expect(tabs.reopenClosed(inWindow)).toBeNull();
  });

  it('skips a closed tab undo already brought back', () => {
    const { tabs, pages, idOf, undos } = setup();
    for (const page of ['my-work', 'timesheet']) tabs.open({ page }, headless);
    tabs.close({ ids: [idOf('timesheet')] }, inWindow);
    undos.at(-1)!();
    expect(pages()).toEqual(['my-work', 'timesheet']);
    expect(tabs.reopenClosed(inWindow)).toBeNull();
  });

  it('pins several tabs, each after the pinned ones', () => {
    const { tabs, state, idOf } = setup();
    for (const page of ['a', 'b', 'c']) tabs.open({ page }, headless);
    tabs.setPinned({ id: idOf('b') }, true, inWindow);
    tabs.setPinned({ id: idOf('c') }, true, inWindow);
    expect(state().tabs.map((t) => [pageOf(t), t.pinned])).toEqual([
      ['b', true],
      ['c', true],
      ['a', false],
    ]);
  });

  it('pins an issue no tab shows in a new pinned tab', () => {
    const { tabs, state } = setup();
    tabs.setPinned({ key: 'NW-3' }, true, headless);
    expect(state().tabs).toMatchObject([
      { history: ['issue:NW-3'], pinned: true },
    ]);
  });

  it('unpins an issue pinned in another tab, from the one shown (its star)', () => {
    const { tabs, state, stores } = setup();
    tabs.open({ page: 'issue:NW-3' }, headless);
    tabs.open({ page: 'issue:NW-3' }, headless);
    const [first, second] = state().tabs.map((tab) => tab.id);
    expect(second).toBeDefined();
    tabs.setPinned({ id: first }, true, headless);
    stores.set('app.place', { page: 'issue:NW-3', tab: second });

    tabs.setPinned({ key: 'NW-3' }, false, headless);
    expect(state().tabs.map((tab) => tab.pinned)).toEqual([false, false]);

    // Pinned again from the shown tab: that one, alone.
    tabs.setPinned({ key: 'NW-3' }, true, headless);
    expect(
      state()
        .tabs.filter((tab) => tab.pinned)
        .map((tab) => tab.id),
    ).toEqual([second]);
  });

  it('moves a tab with an undo step', () => {
    const { tabs, pages, idOf, plans, undos } = setup();
    for (const page of ['a', 'b', 'c']) tabs.open({ page }, headless);
    tabs.move(idOf('c'), idOf('a'), inWindow);
    expect(pages()).toEqual(['c', 'a', 'b']);
    expect(plans).toHaveLength(1);
    undos[0]();
    expect(pages()).toEqual(['a', 'b', 'c']);
  });

  it('follows an issue’s rename', () => {
    const { tabs, pages, state } = setup();
    tabs.open({ page: 'issue:NEW-ABCD1234' }, headless);
    tabs.renameIssue('NEW-ABCD1234', 'NW-7');
    expect(pages()).toEqual(['issue:NW-7']);
    expect(state().recent[0].page).toBe('issue:NW-7');
  });

  it('opens an issue asked for by the key it had before Jira renamed it', () => {
    // Create returns the local key, and the outbox may rename it before the
    // window's open or browse arrives.
    const { tabs, pages, state, idOf } = setup();
    tabs.open({ page: 'inbox' }, headless);
    tabs.renameIssue('NEW-ABCD1234', 'NW-7');
    tabs.navigate(idOf('inbox'), 'issue:NEW-ABCD1234');
    expect(pages()).toEqual(['issue:NW-7']);
    tabs.open({ page: 'issue:NEW-ABCD1234' }, headless);
    expect(state().tabs.map((t) => t.history.at(-1))).toEqual([
      'issue:NW-7',
      'issue:NW-7',
    ]);
    expect(state().recent[0].page).toBe('issue:NW-7');
  });

  it('forgets an issue gone for good: a tab left with no page closes', () => {
    const { tabs, pages, state, idOf } = setup();
    tabs.open({ page: 'issue:D-1' }, headless);
    tabs.open({ page: 'my-work' }, headless);
    tabs.navigate(idOf('my-work'), 'issue:D-1');
    tabs.forget(['D-1']);
    expect(pages()).toEqual(['my-work']);
    expect(state().recent.map((r) => r.page)).toEqual(['my-work']);
  });

  it('drops pages of local issues no longer stored, at startup', () => {
    const first = setup();
    first.tabs.open({ page: 'issue:D-1' }, headless);
    first.tabs.open({ page: 'issue:NW-1' }, headless);
    const again = createTabs({
      db: first.db,
      data: first.data,
      settings: first.settings,
      stores: first.stores,
      record: () => undefined,
    });
    expect(again.now().tabs.map(pageOf)).toEqual(['issue:NW-1']);
  });

  it('takes back only what a step touched', () => {
    const { tabs, undos, pages } = setup();
    tabs.open({ page: 'issue:NW-1' }, inWindow);
    tabs.open({ page: 'issue:NW-2' }, headless);
    undos[0]();
    expect(pages()).toEqual(['issue:NW-2']);
  });

  it('undoing a close brings the tab back with its history', () => {
    const { tabs, undos, state, idOf, pages } = setup();
    tabs.open({ page: 'inbox' }, headless);
    tabs.open({ page: 'timesheet' }, headless);
    const id = idOf('inbox');
    tabs.navigate(id, 'my-work');
    tabs.close({ ids: [id] }, inWindow);
    expect(pages()).toEqual(['timesheet']);
    undos[0]();
    expect(state().tabs[0]).toEqual({
      id,
      history: ['inbox', 'my-work'],
      index: 1,
      pinned: false,
    });
  });
});

describe('the tabs saved before tabs held any page', () => {
  it('become page tabs once, pins and order kept, groups gone', () => {
    const { state, settings } = setup((h) =>
      h.settings.set('issues.tabs', {
        tabs: [
          { key: 'NW-1', pinned: true },
          { key: 'NW-2', pinned: false, groupId: 'g' },
          { key: 'NW-3', pinned: false },
        ],
        groups: [{ id: 'g', name: 'Login', color: 2, collapsed: false }],
        recent: [{ key: 'NW-3', at: 5 }],
      }),
    );
    expect(state().tabs.map((t) => [pageOf(t), t.pinned])).toEqual([
      ['issue:NW-1', true],
      ['issue:NW-2', false],
      ['issue:NW-3', false],
    ]);
    expect(state().recent).toEqual([{ page: 'issue:NW-3', at: 5 }]);
    expect(settings.get('issues.tabs')).toBeUndefined();
  });
});
