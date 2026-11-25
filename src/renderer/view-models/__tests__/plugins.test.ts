import { describe, expect, it } from 'vitest';
import worklogsCsv from '../../../plugins/worklogs-csv/plugin.json';
import type { AccessLevel } from '../../../shared/access';
import {
  parseManifest,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import { pluginActions, pluginPaletteEntries, pluginRowView } from '../plugins';

const exportCsv = (
  access: AccessLevel,
  error: string | null = null,
  stopped: string | null = null,
) =>
  [
    { manifest: parseManifest(worklogsCsv), access, error, stopped },
  ] as PluginInfo[];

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
        title: 'Export month as CSV',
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
        title: 'Export Timesheet month as CSV',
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
    expect(view.stopped).toBe(false);
  });
});
