import { describe, expect, it } from 'vitest';
import worklogsCsv from '../../../plugins/worklogs-csv/plugin.json';
import issueTools from '../../../plugins/issue-tools/plugin.json';
import {
  grantedAccess,
  parseManifest,
  pluginCommandId,
  splitPluginCommandId,
} from '../manifest';

const base = {
  id: 'my-plugin',
  name: 'Mine',
  version: '1.0.0',
  description: 'Does a thing.',
  access: 'read',
  commands: [{ name: 'go', title: 'Go' }],
};

describe('parseManifest', () => {
  it('reads the built-in Export CSV plugin', () => {
    const manifest = parseManifest(worklogsCsv);
    expect(manifest).toMatchObject({
      id: 'worklogs-csv',
      access: 'read',
      files: ['open', 'save'],
      contributions: [
        {
          slot: 'timesheet.header',
          command: 'export',
          icon: 'file-down',
          priority: 'low',
        },
      ],
    });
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

describe('a manifest’s settings', () => {
  it('reads Issue Tools: a contribution to every new slot, and its settings', () => {
    const manifest = parseManifest(issueTools);
    expect(manifest.access).toBe('read-write');
    expect(manifest.contributions.map((c) => c.slot).sort()).toEqual([
      'copy.transform',
      'issue.menu',
      'issue.menu',
      'issue.rail',
      'list.rowBadge',
      'selection.menu',
      'statusBar',
      'today.section',
    ]);
    expect(manifest.settings.map((field) => [field.key, field.type])).toEqual([
      ['label', 'text'],
      ['staleDays', 'choice'],
      ['badges', 'toggle'],
      ['token', 'secret'],
    ]);
  });

  it('has none unless it names some', () => {
    expect(parseManifest(base).settings).toEqual([]);
  });

  it('says what’s wrong with a field', () => {
    const withSettings = (settings: unknown) => () =>
      parseManifest({ ...base, settings });
    expect(withSettings([{ key: 'x', label: 'X', type: 'colour' }])).toThrow(
      /type must be text, toggle, choice, secret/,
    );
    expect(
      withSettings([{ key: 'x', label: 'X', type: 'choice', options: [] }]),
    ).toThrow(/at least one choice/);
    expect(
      withSettings([
        {
          key: 'x',
          label: 'X',
          type: 'choice',
          options: [{ value: 'a', label: 'A' }],
          default: 'b',
        },
      ]),
    ).toThrow(/none of its options/);
    expect(
      withSettings([{ key: 'x', label: 'X', type: 'secret', default: 'pw' }]),
    ).toThrow(/no default/);
    expect(
      withSettings([
        { key: 'x', label: 'X', type: 'toggle' },
        { key: 'x', label: 'Y', type: 'text' },
      ]),
    ).toThrow(/Two settings are named x/);
  });
});

describe('views', () => {
  it('reads Issue Tools’ view', () => {
    expect(parseManifest(issueTools).views).toEqual([
      {
        name: 'followUps',
        title: 'Follow-ups',
        icon: 'list-todo',
        command: 'board',
      },
    ]);
  });

  it('defaults to none', () => {
    expect(parseManifest(base).views).toEqual([]);
  });

  it('says what’s wrong with one', () => {
    const view = { name: 'list', title: 'List', icon: 'list', command: 'go' };
    expect(() =>
      parseManifest({ ...base, views: [{ ...view, command: 'nope' }] }),
    ).toThrow(/views\[0\].command names no command/);
    expect(() =>
      parseManifest({ ...base, views: [{ ...view, name: 'Bad Name' }] }),
    ).toThrow(/views\[0\].name must be a camelCase word/);
    expect(() => parseManifest({ ...base, views: [view, view] })).toThrow(
      /Two views are named list/,
    );
  });
});
