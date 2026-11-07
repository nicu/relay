// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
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

function setup() {
  const harness = issueHarness();
  const plans: UndoPlan[] = [];
  const undos: (() => void)[] = [];
  const tabs = createTabs({
    data: harness.data,
    settings: harness.settings,
    stores: harness.stores,
    record: (plan) => {
      plans.push(plan);
      undos.push(plan.capture());
      plan.apply();
    },
  });
  return {
    ...harness,
    tabs,
    plans,
    undos,
    open: () => harness.stores.get('issues.tabs').tabs.map((tab) => tab.key),
  };
}

describe('tabs', () => {
  it('saves what’s opened, and it survives a restart', () => {
    const { tabs, open, settings } = setup();
    tabs.open('NW-1', undefined, headless);
    expect(open()).toEqual(['NW-1']);
    expect(settings.get('issues.tabs')?.tabs.map((t) => t.key)).toEqual([
      'NW-1',
    ]);
  });

  it('a window’s change is an undo step, a headless one isn’t', () => {
    const { tabs, plans } = setup();
    tabs.open('NW-1', undefined, headless);
    expect(plans).toEqual([]);
    tabs.open('NW-2', undefined, inWindow);
    expect(plans.map((plan) => plan.label)).toEqual(['Open NW-2']);
  });

  it('opening a tab already open is no step, only Recent moves', () => {
    const { tabs, plans, stores } = setup();
    tabs.open('NW-1', undefined, inWindow);
    tabs.open('NW-1', undefined, inWindow);
    expect(plans).toHaveLength(1);
    expect(stores.get('issues.tabs').recent.map((r) => r.key)).toEqual([
      'NW-1',
    ]);
  });

  it('keeps open and recent issues stored', () => {
    const { tabs, data } = setup();
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    tabs.open('NW-1', undefined, headless);
    expect(data.issues.entries('tabs').map((e) => e.key)).toEqual(['NW-1']);
  });

  it('tells windows only when a change reaches the tabs', () => {
    const { tabs, data, stores } = setup();
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    tabs.open('NW-1', undefined, headless);
    const sent = vi.spyOn(stores, 'set');
    const tabsSent = () =>
      sent.mock.calls.filter(([id]) => id === 'issues.tabs').length;

    // Another issue's change during a sync: the tabs look the same.
    data.issues.upsertRows([toIssueRow(issueDto('NW-2'))!]);
    data.sync.changed([topics.issue('NW-2')]);
    expect(tabsSent()).toBe(0);

    // The tab's own issue changed: its row goes out.
    data.issues.upsertRows([
      toIssueRow(issueDto('NW-1', { summary: 'Renamed' }))!,
    ]);
    data.sync.changed([topics.issue('NW-1')]);
    expect(tabsSent()).toBe(1);
    expect(stores.get('issues.tabs').issues['NW-1']?.summary).toBe('Renamed');
  });

  it('acts on the shown tab without a key', () => {
    const { tabs, stores, open } = setup();
    tabs.open('NW-1', undefined, headless);
    tabs.open('NW-2', undefined, headless);
    stores.set('app.page', 'issue:NW-2');
    tabs.close(undefined, headless);
    expect(open()).toEqual(['NW-1']);
  });

  it('does nothing with no key and no tab shown', () => {
    const { tabs, open } = setup();
    tabs.open('NW-1', undefined, headless);
    tabs.close(undefined, headless);
    expect(open()).toEqual(['NW-1']);
  });

  it('closes others and all, keeping pinned tabs', () => {
    const { tabs, open } = setup();
    for (const key of ['NW-1', 'NW-2', 'NW-3'])
      tabs.open(key, undefined, headless);
    tabs.setPinned('NW-1', true, headless);
    tabs.closeOthers('NW-2', headless);
    expect(open()).toEqual(['NW-1', 'NW-2']);
    tabs.closeAll(headless);
    expect(open()).toEqual(['NW-1']);
  });

  it('a preview takes no tab, and a tab empties the slot', () => {
    const { tabs, stores, open } = setup();
    tabs.showPreview('NW-1');
    expect(stores.get('issues.preview')).toBe('NW-1');
    expect(open()).toEqual([]);
    tabs.open('NW-1', undefined, headless);
    expect(stores.get('issues.preview')).toBeNull();
  });

  it('closing the preview empties its slot, with no undo step', () => {
    const { tabs, stores, plans } = setup();
    tabs.showPreview('NW-1');
    tabs.close(['NW-1'], inWindow);
    expect(stores.get('issues.preview')).toBeNull();
    expect(plans).toEqual([]);
  });

  it('turning preview off makes the preview shown a tab', () => {
    const { tabs, stores, open } = setup();
    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      issuePreview: true,
    });
    tabs.showPreview('NW-1');
    stores.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      issuePreview: false,
    });
    expect(open()).toEqual(['NW-1']);
  });

  it('follows an issue’s rename, its preview too', () => {
    const { tabs, stores, open } = setup();
    tabs.open('NEW-ABCD1234', undefined, headless);
    tabs.renameIssue('NEW-ABCD1234', 'NW-7');
    expect(open()).toEqual(['NW-7']);

    tabs.showPreview('NEW-00000000');
    tabs.renameIssue('NEW-00000000', 'NW-8');
    expect(stores.get('issues.preview')).toBe('NW-8');
  });

  it('forgets an issue gone for good', () => {
    const { tabs, stores, open } = setup();
    tabs.open('D-1', undefined, headless);
    tabs.forget(['D-1']);
    expect(open()).toEqual([]);
    expect(stores.get('issues.tabs').recent).toEqual([]);
  });

  it('drops tabs of local issues no longer stored, at startup', () => {
    const first = setup();
    first.tabs.open('D-1', undefined, headless);
    first.tabs.open('NW-1', undefined, headless);
    createTabs({
      data: first.data,
      settings: first.settings,
      stores: first.stores,
      record: () => undefined,
    });
    expect(first.settings.get('issues.tabs')?.tabs.map((t) => t.key)).toEqual([
      'NW-1',
    ]);
  });

  it('refreshes each tab’s row when data changes', () => {
    const { tabs, data, stores } = setup();
    tabs.open('NW-1', undefined, headless);
    data.issues.upsertRows([toIssueRow(issueDto('NW-1'))!]);
    data.sync.changed([topics.issue('NW-1')]);
    expect(stores.get('issues.tabs').issues?.['NW-1']).toBeDefined();
  });

  it('takes back only what a step touched', () => {
    const { tabs, undos, open } = setup();
    tabs.open('NW-1', undefined, inWindow);
    tabs.open('NW-2', undefined, headless);
    undos[0]();
    expect(open()).toEqual(['NW-2']);
  });
});

describe('tab groups', () => {
  const grouped = () => {
    const context = setup();
    context.tabs.open('NW-1', undefined, headless);
    context.tabs.open('NW-2', undefined, headless);
    context.tabs.group({ keys: ['NW-1', 'NW-2'], name: 'Mine' }, headless);
    return {
      ...context,
      id: () => context.stores.get('issues.tabs').groups[0]?.id,
      groups: () => context.stores.get('issues.tabs').groups,
    };
  };

  it('groups tabs under a name, else the shared epic, else Group', () => {
    const { groups } = grouped();
    expect(groups().map((group) => group.name)).toEqual(['Mine']);

    const { tabs, stores } = setup();
    tabs.open('NW-3', undefined, headless);
    tabs.group({ keys: ['NW-3'] }, headless);
    expect(stores.get('issues.tabs').groups[0].name).toBe('Group');
  });

  it('renames with an undo step; folding is never one', () => {
    const { tabs, id, groups, plans } = grouped();
    tabs.updateGroup(id(), { collapsed: true }, inWindow);
    expect(plans).toEqual([]);
    expect(groups()[0].collapsed).toBe(true);

    tabs.updateGroup(id(), { name: ' New ' }, inWindow);
    expect(plans.map((plan) => plan.label)).toEqual(['Rename “Mine” to “New”']);
    expect(groups()[0].name).toBe('New');
  });

  it('ignores a group that isn’t there', () => {
    const { tabs, groups } = grouped();
    tabs.toggleGroup('gone');
    tabs.closeGroup('gone', headless);
    expect(groups()).toHaveLength(1);
  });

  it('dissolves a group, keeping its tabs, or closes them', () => {
    const { tabs, id, groups, open } = grouped();
    tabs.dissolveGroup(id(), headless);
    expect(groups()).toEqual([]);
    expect(open()).toHaveLength(2);

    tabs.group({ keys: ['NW-1'] }, headless);
    tabs.closeGroup(id(), headless);
    expect(open()).toEqual(['NW-2']);
  });

  it('takes tabs out of their group', () => {
    const { tabs, stores } = grouped();
    tabs.ungroup(['NW-1'], headless);
    const state = stores.get('issues.tabs');
    expect(state.tabs.find((t) => t.key === 'NW-1')?.groupId).toBeUndefined();
  });

  const store = (...dtos: ReturnType<typeof issueDto>[]) =>
    dtos.map((dto) => toIssueRow(dto)!);
  const inEpic = (key: string, epic: string, summary: string) =>
    issueDto(key, {
      parent: { key: epic, fields: { summary, issuetype: { name: 'Epic' } } },
    });
  const inStatus = (key: string, name: string) =>
    issueDto(key, {
      status: { id: name, name, statusCategory: { key: 'indeterminate' } },
    });
  const groupBy = (
    stores: ReturnType<typeof setup>['stores'],
    tabsGroupBy: 'none' | 'epic' | 'status',
  ) => stores.set('app.preferences', { ...DEFAULT_PREFERENCES, tabsGroupBy });
  const groupNames = (stores: ReturnType<typeof setup>['stores']) => {
    const { tabs, groups } = stores.get('issues.tabs');
    return Object.fromEntries(
      groups.map((g) => [
        g.name,
        tabs.filter((t) => t.groupId === g.id).map((t) => t.key),
      ]),
    );
  };

  it('groups by epic when the preference turns on', () => {
    const { tabs, data, stores } = setup();
    groupBy(stores, 'none');
    data.issues.upsertRows(store(inEpic('NW-2', 'NW-1', 'Login')));
    tabs.open('NW-2', undefined, headless);
    expect(stores.get('issues.tabs').groups).toEqual([]);

    groupBy(stores, 'epic');
    expect(groupNames(stores)).toEqual({ Login: ['NW-2'] });
  });

  it('regroups by status, and a tab follows its issue to its new status', () => {
    const { tabs, data, stores } = setup();
    data.issues.upsertRows(
      store(inStatus('NW-1', 'To Do'), inStatus('NW-2', 'In Progress')),
    );
    tabs.open('NW-1', undefined, headless);
    tabs.open('NW-2', undefined, headless);
    groupBy(stores, 'status');
    expect(groupNames(stores)).toEqual({
      'To Do': ['NW-1'],
      'In Progress': ['NW-2'],
    });

    data.issues.upsertRows(store(inStatus('NW-1', 'In Progress')));
    data.sync.changed([topics.issue('NW-1')]);
    // The emptied group goes.
    expect(groupNames(stores)).toEqual({ 'In Progress': ['NW-2', 'NW-1'] });
  });

  it('follows an issue that moves to another epic, or leaves its epic', () => {
    const { tabs, data, stores } = setup();
    data.issues.upsertRows(store(inEpic('NW-3', 'NW-1', 'Login')));
    tabs.open('NW-3', undefined, headless);
    expect(groupNames(stores)).toEqual({ Login: ['NW-3'] });

    data.issues.upsertRows(store(inEpic('NW-3', 'NW-2', 'Billing')));
    data.sync.changed([topics.issue('NW-3')]);
    expect(groupNames(stores)).toEqual({ Billing: ['NW-3'] });

    data.issues.upsertRows(store(issueDto('NW-3')));
    data.sync.changed([topics.issue('NW-3')]);
    expect(stores.get('issues.tabs').groups).toEqual([]);
  });

  it('leaves tabs placed by hand, and groups made by hand, where they are', () => {
    const { tabs, data, stores } = setup();
    data.issues.upsertRows(
      store(inStatus('NW-1', 'To Do'), inStatus('NW-2', 'To Do')),
    );
    tabs.open('NW-1', undefined, headless);
    tabs.open('NW-2', undefined, headless);
    tabs.group({ keys: ['NW-1'], name: 'Mine' }, headless);
    groupBy(stores, 'status');
    data.issues.upsertRows(
      store(inStatus('NW-1', 'Done'), inStatus('NW-2', 'Done')),
    );
    data.sync.changed([topics.issue('NW-1'), topics.issue('NW-2')]);
    expect(groupNames(stores)).toEqual({ Mine: ['NW-1'], Done: ['NW-2'] });
  });

  it('leaves groups as they are when grouping turns off', () => {
    const { tabs, data, stores } = setup();
    data.issues.upsertRows(store(inStatus('NW-1', 'To Do')));
    tabs.open('NW-1', undefined, headless);
    groupBy(stores, 'status');
    groupBy(stores, 'none');
    data.issues.upsertRows(store(inStatus('NW-1', 'Done')));
    data.sync.changed([topics.issue('NW-1')]);
    expect(groupNames(stores)).toEqual({ 'To Do': ['NW-1'] });
  });
});
