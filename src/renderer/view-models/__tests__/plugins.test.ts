import { describe, expect, it } from 'vitest';
import worklogsCsv from '../../../plugins/worklogs-csv/plugin.json';
import issueToolsJson from '../../../plugins/issue-tools/plugin.json';
import {
  parseManifest,
  type PluginAccess,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import {
  pluginActions,
  pluginPaletteEntries,
  pluginRowView,
  pluginSectionView,
  pluginSettingViews,
  pluginViewItems,
  selectionSlots,
} from '../plugins';

const exportCsv = (
  access: PluginAccess,
  error: string | null = null,
  stopped: string | null = null,
) =>
  [
    {
      manifest: parseManifest(worklogsCsv),
      access,
      error,
      stopped,
      settings: {},
      secrets: [],
      writesAllowed: false,
    },
  ] as PluginInfo[];

const issueTools = (
  access: PluginAccess,
  over: Partial<PluginInfo> = {},
): PluginInfo => ({
  manifest: parseManifest(issueToolsJson),
  access,
  error: null,
  stopped: null,
  settings: { label: 'follow-up', staleDays: '14', badges: true },
  secrets: [],
  writesAllowed: false,
  ...over,
});

const week = {
  range: 'week' as const,
  date: '2026-11-05',
  days: ['2026-11-02', '2026-11-06'],
};

describe('plugin slots', () => {
  it('draws a plugin that’s on, folding before the header’s own buttons', () => {
    expect(pluginActions(exportCsv('read'), 'timesheet.header')).toEqual([
      {
        command: 'worklogs-csv.export',
        title: 'Export Month as CSV',
        icon: 'lucide:file-down',
        priority: -10,
        disabled: false,
      },
    ]);
  });

  it('keeps a stopped plugin’s button, disabled, and leaves it out of ⌘K until restarted', () => {
    const stopped = exportCsv('read', null, 'worklogs-csv stopped (exit 1)');
    expect(pluginActions(stopped, 'timesheet.header')).toMatchObject([
      { command: 'worklogs-csv.export', disabled: true },
    ]);
    expect(pluginPaletteEntries(stopped, { 'timesheet.header': week })).toEqual(
      [],
    );
    const view = pluginRowView(stopped[0]);
    expect(view.stopped).toBe(true);
    expect(view.description).toContain(
      'Stopped: worklogs-csv stopped (exit 1). Restart it to run it again.',
    );
  });

  it('draws nothing of a plugin that’s off', () => {
    expect(pluginActions(exportCsv('off'), 'timesheet.header')).toEqual([]);
    expect(
      pluginPaletteEntries(exportCsv('off'), { 'timesheet.header': week }),
    ).toEqual([]);
  });

  it('offers its command in ⌘K only while its slot is shown, with its context', () => {
    expect(pluginPaletteEntries(exportCsv('read'), {})).toEqual([]);
    expect(
      pluginPaletteEntries(exportCsv('read'), { 'timesheet.header': week }),
    ).toEqual([
      {
        command: 'worklogs-csv.export',
        title: 'Export Timesheet Month as CSV',
        icon: 'lucide:file-down',
        plugin: { id: 'worklogs-csv', name: 'Export CSV' },
        section: 'calendar',
        call: {
          id: 'plugins.run',
          params: { command: 'worklogs-csv.export', context: week },
        },
      },
    ]);
  });

  it('offers only the access a plugin asks for, and says what it asks', () => {
    const view = pluginRowView(exportCsv('read', 'No app opens .csv')[0]);
    expect(view.options.map((option) => option.value)).toEqual(['off', 'read']);
    expect(view.description).toContain(
      'Asks to read, and to open and save files.',
    );
    expect(view.description).toContain('Last run failed: No app opens .csv');
    expect(view.stopped).toBe(false);
  });

  it('fills every new slot of a plugin that’s on, and none once it’s off', () => {
    const on = [issueTools('read-write')];
    const slots = [
      'issue.menu',
      'selection.menu',
      'issue.rail',
      'list.rowBadge',
      'statusBar',
      'today.section',
      'copy.transform',
    ] as const;
    for (const slot of slots) {
      // The issue's menu has Follow up… too.
      expect(pluginActions(on, slot)).toHaveLength(
        slot === 'issue.menu' ? 2 : 1,
      );
      expect(pluginActions([issueTools('off')], slot)).toEqual([]);
    }
    expect(pluginSettingViews(issueTools('off'))).toEqual([]);
  });

  it('offers ⌘K’s selection the issue menu’s commands and Copy as, under the plugin’s own section', () => {
    expect(selectionSlots([])).toEqual({});
    const one = pluginPaletteEntries(
      [issueTools('read-write')],
      selectionSlots(['ONE-1']),
    );
    expect(one.map((entry) => [entry.title, entry.call.id])).toEqual([
      ['Add Follow-up Label', 'plugins.run'],
      ['Follow Up…', 'plugins.run'],
      ['Copy as Markdown List', 'plugins.copyAs'],
      // Its view, wherever ⌘K opens.
      ['Follow-ups', 'nav.open'],
    ]);
    expect(one[0]?.plugin).toEqual({ id: 'issue-tools', name: 'Issue Tools' });
    expect(one[2]?.call.params).toEqual({
      command: 'issue-tools.copyMarkdown',
      keys: ['ONE-1'],
    });
    const several = pluginPaletteEntries(
      [issueTools('read-write')],
      selectionSlots(['ONE-1', 'ONE-2']),
    );
    expect(several[0]?.call.params).toEqual({
      command: 'issue-tools.followUp',
      context: { keys: ['ONE-1', 'ONE-2'] },
    });
  });

  it('shows its settings with their values, a secret only as stored or not', () => {
    const views = pluginSettingViews(
      issueTools('read-write', { secrets: ['token'] }),
    );
    expect(views).toEqual([
      expect.objectContaining({
        key: 'label',
        type: 'text',
        value: 'follow-up',
      }),
      expect.objectContaining({
        key: 'staleDays',
        type: 'choice',
        value: '14',
      }),
      expect.objectContaining({ key: 'badges', type: 'toggle', value: true }),
      { key: 'token', label: 'Example secret', type: 'secret', stored: true },
    ]);
  });

  it('asks before writing until told not to, and only while it may write', () => {
    expect(pluginRowView(issueTools('read-write')).askBeforeWrite).toBe(true);
    expect(
      pluginRowView(issueTools('read-write', { writesAllowed: true }))
        .askBeforeWrite,
    ).toBe(false);
    expect(pluginRowView(issueTools('read')).askBeforeWrite).toBeUndefined();
  });

  it('draws a section’s rows with tones, and says why when there’s nothing', () => {
    expect(
      pluginSectionView(
        {
          fields: [],
          rows: [{ title: 'Fix it', issueKey: 'ONE-1', tone: 'warn' }],
        },
        'ready',
        undefined,
      ),
    ).toEqual({
      fields: [],
      rows: [
        { id: '0:ONE-1', title: 'Fix it', issueKey: 'ONE-1', tone: 'rev' },
      ],
      hint: undefined,
    });
    expect(
      pluginSectionView(
        { fields: [], rows: [], empty: 'All fresh.' },
        'ready',
        undefined,
      ).hint,
    ).toBe('All fresh.');
    expect(pluginSectionView(undefined, 'error', 'It threw').hint).toBe(
      'Couldn’t read it: It threw',
    );
  });
});

describe('plugin views', () => {
  it('lists each view of a plugin that’s on, for the sidebar and ⌘K', () => {
    expect(pluginViewItems([issueTools('read')])).toEqual([
      {
        id: 'plugin:issue-tools.followUps',
        view: 'issue-tools.followUps',
        label: 'Follow-ups',
        icon: 'lucide:list-todo',
        plugin: { id: 'issue-tools', name: 'Issue Tools' },
      },
    ]);
    expect(pluginViewItems([issueTools('off')])).toEqual([]);
    const [go] = pluginPaletteEntries([issueTools('read')], {}).filter(
      (entry) => entry.call.id === 'nav.open',
    );
    expect(go).toMatchObject({
      title: 'Follow-ups',
      section: 'go',
      call: { params: { page: 'plugin:issue-tools.followUps' } },
    });
  });
});
