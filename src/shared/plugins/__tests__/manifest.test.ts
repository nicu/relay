import { describe, expect, it } from 'vitest';
import invoice from '../../../../examples/invoice/plugin.json';
import {
  grantedAccess,
  parseManifest,
  pluginCommandId,
  pluginToolName,
  splitPluginCommandId,
} from '../manifest';
import { pluginToast } from '../api';

const base = {
  id: 'my-plugin',
  name: 'Mine',
  version: '1.0.0',
  description: 'Does a thing.',
  access: 'read',
  commands: [{ name: 'go', title: 'Go' }],
};

describe('parseManifest', () => {
  it('reads the built-in Invoice plugin: its invoice, and its work report with no setup', () => {
    const manifest = parseManifest(invoice);
    expect(manifest).toMatchObject({
      id: 'invoice',
      access: 'read',
      files: ['open', 'save'],
      contributions: [
        { slot: 'timesheet.header', command: 'make', icon: 'receipt' },
        {
          slot: 'timesheet.header',
          command: 'report',
          icon: 'table',
          priority: 'low',
        },
      ],
    });
    const [make, report] = manifest.commands;
    expect(make.withoutSetup).toBeUndefined();
    expect(report).toMatchObject({ name: 'report', withoutSetup: true });
  });

  it('defaults files and contributions to none and priority to normal', () => {
    const manifest = parseManifest({
      ...base,
      contributions: [
        { slot: 'timesheet.header', command: 'go', title: 'Go', icon: 'play' },
      ],
    });
    expect(manifest.files).toEqual([]);
    expect(manifest.contributions[0].priority).toBe('normal');
  });

  it('reads on which statuses a status button shows', () => {
    const manifest = parseManifest({
      ...base,
      contributions: [
        {
          slot: 'issue.status',
          command: 'go',
          title: 'Move to In Construction',
          icon: 'route',
          when: { statuses: ['To Do', 'Ready'] },
        },
      ],
    });
    expect(manifest.contributions[0].statuses).toEqual(['To Do', 'Ready']);
    expect(() =>
      parseManifest({
        ...base,
        contributions: [
          {
            slot: 'issue.status',
            command: 'go',
            title: 'Go',
            icon: 'route',
            when: { statuses: [3] },
          },
        ],
      }),
    ).toThrow(/when\.statuses\[0\]/);
  });

  it.each([
    [{ ...base, id: 'My Plugin' }, /id must be/],
    [{ ...base, access: 'everything' }, /access must be/],
    [{ ...base, files: ['delete'] }, /files may hold/],
    [{ ...base, commands: [{ name: 'go-now', title: 'Go' }] }, /camelCase/],
    [
      { ...base, commands: [base.commands[0], base.commands[0]] },
      /Two commands/,
    ],
    [
      { ...base, commands: [{ name: 'go', title: 'Go', palette: 'nowhere' }] },
      /no ⌘K section/,
    ],
    [
      {
        ...base,
        contributions: [
          { slot: 'sidebar.top', command: 'go', title: 'Go', icon: 'play' },
        ],
      },
      /no slot of the app/,
    ],
    [
      {
        ...base,
        contributions: [
          { slot: 'timesheet.header', command: 'stop', title: 'S', icon: 'x' },
        ],
      },
      /names no command/,
    ],
    [
      {
        ...base,
        contributions: [
          {
            slot: 'timesheet.header',
            command: 'go',
            title: 'Go',
            icon: '<svg>',
          },
        ],
      },
      /no icon name/,
    ],
  ])('refuses a wrong manifest (%#)', (raw, message) => {
    expect(() => parseManifest(raw)).toThrow(message);
  });
});

describe('access', () => {
  it('never grants more than the manifest asks for', () => {
    expect(grantedAccess({ access: 'read' }, 'read-write')).toBe('read');
    expect(grantedAccess({ access: 'read-write' }, 'read-write')).toBe(
      'read-write',
    );
    expect(grantedAccess({ access: 'read-write' }, undefined)).toBe('off');
  });

  it('names commands by plugin, and reads the names back', () => {
    const id = pluginCommandId('worklogs-csv', 'export');
    expect(id).toBe('worklogs-csv.export');
    expect(splitPluginCommandId(id)).toEqual({
      plugin: 'worklogs-csv',
      name: 'export',
    });
    expect(splitPluginCommandId('export')).toBeNull();
  });
});

describe('a command as a tool', () => {
  it('reads as read unless it says otherwise, and never does more than the plugin asks', () => {
    expect(parseManifest(base).commands[0].effect).toBe('read');
    expect(() =>
      parseManifest({
        ...base,
        commands: [{ name: 'go', title: 'Go', effect: 'jira' }],
      }),
    ).toThrow(/needs access read-write/);
    expect(() =>
      parseManifest({
        ...base,
        commands: [{ name: 'go', title: 'Go', effect: 'everything' }],
      }),
    ).toThrow(/is no effect/);
  });

  it('takes an input of plain values, its required ones named', () => {
    const manifest = parseManifest({
      ...base,
      commands: [
        {
          name: 'go',
          title: 'Go',
          input: {
            type: 'object',
            properties: { date: { type: 'string' }, keys: { type: 'array' } },
            required: ['date'],
          },
        },
      ],
    });
    expect(manifest.commands[0].input).toEqual({
      type: 'object',
      properties: {
        date: { type: 'string' },
        keys: { type: 'array', items: { type: 'string' } },
      },
      required: ['date'],
    });
    expect(() =>
      parseManifest({
        ...base,
        commands: [
          {
            name: 'go',
            title: 'Go',
            input: { type: 'object', properties: {}, required: ['x'] },
          },
        ],
      }),
    ).toThrow(/names no property: x/);
  });

  it('names its tool <plugin>_<command>, and Invoice says what it is for', () => {
    expect(pluginToolName('worklogs-csv', 'exportMonth')).toBe(
      'worklogs_csv_export_month',
    );
    const read = parseManifest(invoice);
    expect(read.about).toMatch(/work report/);
    for (const command of read.commands)
      expect(command.input?.required).toEqual(['date']);
  });

  it('reads its settings dialog’s fields, and a plugin may have none', () => {
    expect(parseManifest(base).settings).toEqual([]);
    const manifest = parseManifest({
      ...base,
      settings: [
        { key: 'issuer.name', label: 'Name', group: 'From', required: true },
        { key: 'rate', label: 'Rate', kind: 'number', default: 50 },
        {
          key: 'dates',
          label: 'Dates',
          kind: 'choice',
          choices: ['ISO', 'EU'],
          default: 'EU',
        },
        {
          key: 'template',
          label: 'Template',
          kind: 'file',
          file: 'template.html',
          names: { total: 'What’s to pay' },
        },
      ],
    });
    expect(manifest.settings).toEqual([
      {
        key: 'issuer.name',
        label: 'Name',
        kind: 'text',
        group: 'From',
        required: true,
      },
      { key: 'rate', label: 'Rate', kind: 'number', default: 50 },
      {
        key: 'dates',
        label: 'Dates',
        kind: 'choice',
        choices: ['ISO', 'EU'],
        default: 'EU',
      },
      {
        key: 'template',
        label: 'Template',
        kind: 'file',
        file: 'template.html',
        names: { total: 'What’s to pay' },
      },
    ]);
  });

  it('keeps its settings app-wide unless it says each workspace', () => {
    expect(parseManifest(base).settingsScope).toBeUndefined();
    expect(
      parseManifest({ ...base, settingsScope: 'workspace' }).settingsScope,
    ).toBe('workspace');
    expect(parseManifest({ ...base, settingsScope: 'app' })).not.toHaveProperty(
      'settingsScope',
    );
    expect(() => parseManifest({ ...base, settingsScope: 'issue' })).toThrow(
      /app or workspace/,
    );
  });

  it('says what’s wrong with a setting', () => {
    const wrong = (setting: Record<string, unknown>) => () =>
      parseManifest({
        ...base,
        settings: [{ key: 'a', label: 'A', ...setting }],
      });
    expect(wrong({ key: 'a b' })).toThrow(/words joined by dots/);
    expect(wrong({ kind: 'colour' })).toThrow(/kind must be one of/);
    expect(wrong({ kind: 'choice' })).toThrow(/choice with no choices/);
    expect(wrong({ kind: 'choice', choices: ['x'], default: 'y' })).toThrow(
      /none of its choices/,
    );
    expect(wrong({ kind: 'number', default: '5' })).toThrow(
      /doesn’t suit a number/,
    );
    expect(
      wrong({ kind: 'file', file: 'a.html', default: '/etc/hosts' }),
    ).toThrow(/doesn’t suit a file/);
    expect(wrong({ kind: 'file' })).toThrow(/no file name/);
    expect(wrong({ kind: 'text', preview: true })).toThrow(
      /only a choice has previews/,
    );
    expect(wrong({ kind: 'file', file: '../../.ssh/id_rsa' })).toThrow(
      /a file's name/,
    );
    expect(wrong({ kind: 'file', file: '.env' })).toThrow(/a file's name/);
    expect(() =>
      parseManifest({
        ...base,
        settings: [
          { key: 'a', label: 'A' },
          { key: 'a', label: 'Again' },
        ],
      }),
    ).toThrow(/Two settings are keyed a/);
  });
});

describe('a plugin’s toast', () => {
  it('reads as `Title · detail`, a warning or an error staying', () => {
    expect(pluginToast('Done')).toEqual({ message: 'Done', sticky: false });
    expect(
      pluginToast({ title: 'Exported', detail: '3 issues', tone: 'error' }),
    ).toEqual({ message: 'Exported · 3 issues', sticky: true });
  });
});
