import { describe, expect, it } from 'vitest';
import worklogsCsv from '../../../plugins/worklogs-csv/plugin.json';
import type { AccessLevel } from '../../../shared/access';
import {
  parseManifest,
  type PluginInfo,
} from '../../../shared/plugins/manifest';
import {
  pluginActions,
  pluginPaletteEntries,
  pluginRowView,
  statusActions,
} from '../plugins';

const exportCsv = (
  access: AccessLevel,
  error: string | null = null,
  stopped: string | null = null,
) =>
  [
    {
      manifest: parseManifest(worklogsCsv),
      access,
      error,
      stopped,
      running: [] as PluginInfo['running'],
    },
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

  it('is On or Off, On granting what it asks, and says what it asks', () => {
    const view = pluginRowView(exportCsv('read', 'No app opens .csv')[0]);
    expect(view.on).toBe(true);
    expect(view.grant).toBe('read');
    expect(pluginRowView(exportCsv('off')[0]).on).toBe(false);
    expect(view.description).toContain(
      'Asks to read, and to open and save files.',
    );
    expect(view.description).toContain('Last run failed: No app opens .csv');
    expect(view.stopped).toBe(false);
  });
});

describe('a plugin beside an issue’s status', () => {
  const walk = (over: Partial<PluginInfo> = {}): PluginInfo => ({
    manifest: parseManifest({
      id: 'status-walk',
      name: 'Status walk',
      version: '1.0.0',
      description: 'Walks an issue to In Construction.',
      access: 'read-write',
      commands: [{ name: 'walk', title: 'Move to In Construction' }],
      contributions: [
        {
          slot: 'issue.status',
          command: 'walk',
          title: 'Move to In Construction',
          icon: 'route',
          when: { statuses: ['To Do', 'Ready'] },
        },
      ],
    }),
    access: 'read-write',
    builtIn: false,
    error: null,
    stopped: null,
    running: [],
    ...over,
  });

  it('shows on the statuses it names, any case, and on no other', () => {
    expect(statusActions([walk()], { key: 'NW-1', status: 'to do' })).toEqual([
      {
        command: 'status-walk.walk',
        title: 'Move to In Construction',
        icon: 'lucide:route',
        disabled: false,
        running: false,
      },
    ]);
    expect(
      statusActions([walk()], { key: 'NW-1', status: 'In Construction' }),
    ).toEqual([]);
    expect(
      statusActions([walk({ access: 'off' })], {
        key: 'NW-1',
        status: 'Ready',
      }),
    ).toEqual([]);
  });

  it('runs on its issue only: the in-progress icon there, the button elsewhere', () => {
    const plugins = [
      walk({ running: [{ command: 'status-walk.walk', key: 'NW-1' }] }),
    ];
    expect(
      statusActions(plugins, { key: 'nw-1', status: 'Ready' })[0].running,
    ).toBe(true);
    expect(
      statusActions(plugins, { key: 'NW-2', status: 'Ready' })[0].running,
    ).toBe(false);
  });
});
