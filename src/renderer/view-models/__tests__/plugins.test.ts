import { describe, expect, it } from 'vitest';
import worklogsCsv from '../../../plugins/worklogs-csv/plugin.json';
import {
  parseManifest,
  type PluginAccess,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import { pluginActions, pluginPaletteEntries, pluginRowView } from '../plugins';

const exportCsv = (access: PluginAccess, error: string | null = null) =>
  [{ manifest: parseManifest(worklogsCsv), access, error }] as PluginInfo[];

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
        title: 'Export CSV',
        icon: 'lucide:file-down',
        priority: -10,
      },
    ]);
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
        title: 'Export Timesheet as CSV',
        icon: 'lucide:file-down',
        section: 'calendar',
        context: week,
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
  });
});
