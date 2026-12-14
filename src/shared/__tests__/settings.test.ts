import { RENAMED, renamedId } from '../renamed';
import { describe, expect, it } from 'vitest';
import {
  currentSectionId,
  SETTINGS,
  SETTINGS_NAV,
  DEFAULT_PREFERENCES,
  mergePreferences,
  normalizePreferences,
  rowShown,
  searchSettings,
  sectionOfRow,
  type Preferences,
} from '../settings';
import { widens } from '../access';

const rows = SETTINGS.flatMap((section) =>
  section.groups.flatMap((group) => group.rows),
);
const row = (id: string) => rows.find((each) => each.id === id)!;

describe('settings sections', () => {
  it('finds a row’s section, a moved row’s where it went', () => {
    expect(sectionOfRow('model.model')).toBe('model');
    expect(sectionOfRow('general.workingHours')).toBe('schedule');
    expect(sectionOfRow('integrations.mcpMode')).toBe('access');
    expect(sectionOfRow('nope')).toBeUndefined();
    expect(sectionOfRow(undefined)).toBeUndefined();
  });

  it('opens a section that went at the one that took its rows', () => {
    expect(currentSectionId('integrations')).toBe('access');
    // Gone into Access in 1.0.4, a section again for the plugins folder.
    expect(currentSectionId('plugins')).toBe('plugins');
    expect(currentSectionId('advanced')).toBe('appearance');
    expect(currentSectionId('model')).toBe('model');
    expect(currentSectionId('nope')).toBeUndefined();
  });

  it('groups the nav as App, Work, Automation, Connections, Diagnostics and Data', () => {
    expect(SETTINGS_NAV).toEqual([
      {
        name: 'App',
        items: [
          'general',
          'features',
          'appearance',
          'keyboard',
          'notifications',
        ],
      },
      { name: 'Work', items: ['schedule', 'timesheet'] },
      { name: 'Automation', items: ['rules', 'playbooks', 'skills', 'sites'] },
      {
        name: 'Connections',
        items: ['jira', 'repositories', 'model', 'access', 'plugins'],
      },
      { name: 'Diagnostics', items: ['errors', 'captures', 'activity'] },
      { name: 'Data', items: ['data', 'about'] },
    ]);
  });

  it('every moved row points at a row that exists', () => {
    for (const [from, to] of Object.entries(RENAMED.settingsRow).map(
      ([from, { to }]) => [from, to] as const,
    )) {
      expect(
        rows.some((each) => each.id === from),
        from,
      ).toBe(false);
      expect(row(to), `${from} → ${to}`).toBeDefined();
    }
  });

  it('every row id is unique and named after its section', () => {
    const ids = rows.map((each) => each.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const section of SETTINGS)
      for (const group of section.groups)
        for (const each of group.rows)
          expect(each.id.startsWith(`${section.id}.`), each.id).toBe(true);
  });

  it('drops the rows that left Settings', () => {
    for (const id of [
      'timesheet.weightCommit',
      'advanced.tabsKeptAlive',
      'model.timings',
      'general.showInMenuBar',
      'data.crashReports',
      'about.version',
      'about.errors',
      'jira.lastSync',
      'notifications.rules',
      'flow.importExport',
      'flow.runAfterSync',
      'flow.testField',
      'repositories.branchPlaybook',
      'assistant.quickActions',
      'data.keepDays',
      'data.attachmentCache',
      'data.clearData',
      'access.tools',
    ])
      expect(
        rows.some((each) => each.id === id),
        id,
      ).toBe(false);
  });

  it('offers every sidebar page to open to', () => {
    const control = row('general.openTo').control;
    const values =
      control.type === 'select' ? control.options.map((o) => o.value) : [];
    expect(values).toEqual(
      expect.arrayContaining(['activity', 'releases', 'skills', 'playbooks']),
    );
  });
});

describe('rows shown for the provider, platform and frame', () => {
  const prefs = (
    provider: Preferences['assistant']['provider'],
    baseUrl = 'http://localhost:1234/v1',
  ) => ({
    assistant: { provider, baseUrl, model: 'm' },
    mcpServer: false,
    browserSites: [] as string[],
    repositories: [] as Preferences['repositories'],
  });
  const mac = { platform: 'darwin', glass: false, theme: 'system' as const };
  const shown = (id: string, p: ReturnType<typeof prefs>) =>
    rowShown(row(id), p, mac);

  it('shows code and commit email rows only once a repository is linked', () => {
    expect(shown('repositories.useCode', prefs('off'))).toBe(false);
    expect(shown('repositories.commitEmails', prefs('off'))).toBe(false);
    expect(shown('repositories.branchName', prefs('off'))).toBe(true);
    const linked = {
      ...prefs('off'),
      repositories: [{ path: '/code/app' }] as Preferences['repositories'],
    };
    expect(shown('repositories.useCode', linked)).toBe(true);
  });

  it('asks for an API key only where one is used', () => {
    expect(shown('model.apiKey', prefs('anthropic'))).toBe(true);
    expect(shown('model.apiKey', prefs('openai-compatible'))).toBe(false);
    expect(
      shown('model.apiKey', prefs('openai-compatible', 'https://x.example/v1')),
    ).toBe(true);
    expect(shown('model.apiKey', prefs('claude-cli'))).toBe(false);
    expect(shown('model.apiKey', prefs('off'))).toBe(false);
  });

  it('keeps the endpoint for a compatible server', () => {
    expect(shown('model.baseUrl', prefs('openai-compatible'))).toBe(true);
    expect(shown('model.baseUrl', prefs('anthropic'))).toBe(false);
    expect(shown('model.model', prefs('off'))).toBe(false);
  });

  it('shows the MCP port while the server is on, and trusted sites once there is one', () => {
    const off = prefs('off');
    expect(shown('access.mcpPort', off)).toBe(false);
    expect(shown('access.mcpPort', { ...off, mcpServer: true })).toBe(true);
    expect(shown('sites.list', off)).toBe(false);
    expect(shown('sites.list', { ...off, browserSites: ['github.com'] })).toBe(
      true,
    );
    // Found by search only once there's one: none, nothing to find.
    const found = (p: ReturnType<typeof prefs>) =>
      searchSettings('trusted sites', (r) => rowShown(r, p, mac)).map(
        (hit) => hit.section.id,
      );
    expect(found(off)).toEqual([]);
    expect(found({ ...off, browserSites: ['github.com'] })).toEqual(['sites']);
    // Access's old Websites row opens where it went.
    expect(renamedId('settingsRow', 'access.sites')).toBe('sites.list');
  });

  it('offers the system title bar on Linux only', () => {
    const p = prefs('off');
    expect(rowShown(row('appearance.windowFrame'), p, mac)).toBe(false);
    expect(
      rowShown(row('appearance.windowFrame'), p, {
        platform: 'linux',
        glass: false,
        theme: 'system',
      }),
    ).toBe(true);
  });

  it('offers the page and frame colours on Custom, the mode backgrounds elsewhere', () => {
    const p = prefs('off');
    const custom = { ...mac, theme: 'custom' as const };
    for (const id of [
      'appearance.customBackground',
      'appearance.frameBackground',
    ]) {
      expect(rowShown(row(id), p, custom)).toBe(true);
      expect(rowShown(row(id), p, mac)).toBe(false);
    }
    expect(rowShown(row('appearance.darkBackground'), p, mac)).toBe(true);
    expect(rowShown(row('appearance.darkBackground'), p, custom)).toBe(false);
  });
});

describe('searchSettings', () => {
  it('finds nothing for an empty query', () => {
    expect(searchSettings('  ')).toEqual([]);
  });

  it('finds moved settings where they are now', () => {
    const where = (query: string) =>
      searchSettings(query).flatMap((hit) =>
        hit.groups.flatMap((group) => group.rows.map((row) => row.id)),
      );
    expect(where('search from anywhere')).toContain(
      'keyboard.spotlightShortcut',
    );
    expect(where('ask before changes')).toContain('access.askBeforeChanges');
    expect(where('jira searches')).toContain('access.allowJql');
    expect(where('claude code opens in')).toContain('model.claudeCodeIn');
  });

  it('leaves out rows not shown', () => {
    const hits = searchSettings('api key', () => false);
    expect(hits).toEqual([]);
  });

  it('lists a group whose title matches, and the section whose title does', () => {
    const [jira] = searchSettings('jira').filter(
      (h) => h.section.id === 'jira',
    );
    expect(jira.hit).toBe(true);
    const groups = searchSettings('startup').flatMap((h) => h.groups);
    expect(groups.some((g) => g.hit && g.title === 'Startup')).toBe(true);
  });
});

describe('the Assistant’s model from before', () => {
  it('turns a provider Relay no longer offers off', () => {
    expect(
      normalizePreferences({
        assistant: {
          provider: 'builtin',
          baseUrl: '',
          model: 'gemma-4-e2b-it',
        },
      }).assistant.provider,
    ).toBe('off');
  });
});

describe('Access preferences from before (never widening)', () => {
  const levels = ['off', 'read', 'read-write'] as const;

  it('starts off, asking, the Assistant at Read', () => {
    const prefs = normalizePreferences({});
    expect(prefs).toMatchObject({
      mcpServer: false,
      mcpClientsCap: null,
      askBeforeChanges: true,
      assistantAccess: 'read',
    });
  });

  it('turns the server level into On or Off, and caps clients below Read & write', () => {
    expect(normalizePreferences({ mcpMode: 'off' })).toMatchObject({
      mcpServer: false,
      mcpClientsCap: 'read',
    });
    expect(normalizePreferences({ mcpMode: 'read' })).toMatchObject({
      mcpServer: true,
      mcpClientsCap: 'read',
    });
    expect(normalizePreferences({ mcpMode: 'read-write' })).toMatchObject({
      mcpServer: true,
      mcpClientsCap: null,
    });
  });

  it('keeps one toggle on when either ask was on', () => {
    const ask = (mcp?: boolean, assistant?: boolean) =>
      normalizePreferences({
        mcpAskBeforeWrite: mcp,
        assistantAskBeforeWrite: assistant,
      }).askBeforeChanges;
    expect(ask(true, false)).toBe(true);
    expect(ask(false, true)).toBe(true);
    expect(ask(false, false)).toBe(false);
    expect(ask(undefined, false)).toBe(false);
    expect(ask()).toBe(true);
  });

  it('never gives any client or the Assistant more than it had', () => {
    for (const mode of levels)
      for (const client of ['read', 'read-write'] as const) {
        const prefs = normalizePreferences({ mcpMode: mode });
        // What the client could do before: the lower of both.
        const before =
          mode === 'off' ? 'off' : mode === 'read' ? 'read' : client;
        const after =
          mode === 'off'
            ? 'off'
            : prefs.mcpClientsCap === 'read'
              ? 'read'
              : client;
        expect(widens(before, after), `${mode} / ${client}`).toBe(false);
      }
    for (const access of ['read', 'read-write'] as const)
      expect(
        normalizePreferences({ assistantAccess: access }).assistantAccess,
      ).toBe(access);
  });

  it('reads them from an account’s stored copy, and saves only the new keys', () => {
    const prefs = mergePreferences(
      {},
      {
        mcpMode: 'read',
        mcpAskBeforeWrite: false,
        assistantAskBeforeWrite: true,
      },
    );
    expect(prefs).toMatchObject({
      mcpServer: true,
      mcpClientsCap: 'read',
      askBeforeChanges: true,
    });
    expect(prefs).not.toHaveProperty('mcpMode');
    expect(prefs).not.toHaveProperty('mcpAskBeforeWrite');
  });

  it('keeps the new values once stored, the marker cleared too', () => {
    expect(
      normalizePreferences({
        mcpMode: 'read',
        mcpServer: false,
        mcpClientsCap: null,
        askBeforeChanges: false,
      }),
    ).toMatchObject({
      mcpServer: false,
      mcpClientsCap: null,
      askBeforeChanges: false,
    });
  });

  it('defaults keep today’s behaviour', () => {
    expect(DEFAULT_PREFERENCES.assistantAccess).toBe('read');
  });
});

describe('settings saved while skills were recipes', () => {
  it('keeps their shortcuts and quick actions', () => {
    const prefs = normalizePreferences({
      shortcuts: { 'recipes.new': 'Mod+Shift+N' },
      quickActions: [{ recipeId: 'summary', enabled: true }],
    });
    expect(prefs.shortcuts).toEqual({ 'automation.new': 'Mod+Shift+N' });
    expect(prefs.quickActions).toEqual([{ skillId: 'summary', enabled: true }]);
  });

  it('moves a command id to its new name', () => {
    expect(renamedId('command', 'assistant.runRecipe')).toBe(
      'assistant.runSkill',
    );
    expect(renamedId('command', 'issues.copyKey')).toBe('issues.copyKey');
    expect(renamedId('command', 'issue.copyKey')).toBe('issues.copyKey');
    expect(renamedId('command', 'week.showDay')).toBe('timesheet.showDay');
    expect(renamedId('command', 'inbox.toggleRead')).toBe(
      'inbox.toggleReadSelected',
    );
    expect(renamedId('command', 'assistant.minimise')).toBe(
      'assistant.minimize',
    );
  });
});

describe('font size', () => {
  it('is one of the five presets, Default (13) else', () => {
    expect(normalizePreferences({}).fontSize).toBe(13);
    for (const size of [11, 12, 13, 14, 16]) {
      expect(normalizePreferences({ fontSize: size }).fontSize).toBe(size);
    }
    expect(normalizePreferences({ fontSize: 15 }).fontSize).toBe(13);
  });
});

describe('Sync every', () => {
  it('is five minutes at least: a saved 1 reads as 5', () => {
    for (const given of [1, 2, 0])
      expect(
        normalizePreferences({ syncEveryMinutes: given }).syncEveryMinutes,
      ).toBe(5);
    expect(
      normalizePreferences({ syncEveryMinutes: 15 }).syncEveryMinutes,
    ).toBe(15);
  });

  it('offers nothing shorter', () => {
    const row = SETTINGS.flatMap((section) => section.groups)
      .flatMap((group) => group.rows)
      .find((one) => one.id === 'jira.syncEvery');
    expect(row?.control).toMatchObject({
      options: [5, 15, 30, 60].map((value) => ({ value })),
    });
  });
});

describe('shortcuts saved for a command that became a variant', () => {
  it('binds Switch to account 3 as accounts.switchTo#3', () => {
    expect(renamedId('command', 'accounts.switch3')).toBe(
      'accounts.switchTo#3',
    );
  });
});
