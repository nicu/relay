import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  SETTINGS,
  type SettingsInfo,
} from '../../../shared/settings';
import { DEFAULT_PROVIDER_MODEL } from '../../../shared/assistant';
import { renderApp } from '../../../test/render';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import { SettingsContainer } from '../SettingsContainer';
import { SettingsRowContainer } from '../SettingsRowContainer';

// Its virtual module is the build's.
vi.mock('../LicensesContainer', () => ({ LicensesContainer: () => null }));

// jsdom has no layout.
Element.prototype.scrollTo ??= () => undefined;

const INFO = {
  dbSize: 2_000_000,
  attachmentCache: { bytes: 0, files: 0 },
  lastSync: null,
  issueCount: 0,
  version: '1.2.3',
  ruleCount: 2,
  rulesOn: 1,
  fields: [{ id: 'cf1', name: 'Testing' }],
} as unknown as SettingsInfo;

const assistant = {
  ...DEFAULT_PREFERENCES.assistant,
  provider: 'anthropic' as const,
  model: 'claude-test',
};

const openOn = (section: 'general' | 'model' | 'data') =>
  renderApp(
    <SettingsContainer request={{ section }} onClose={() => undefined} />,
  );

const nav = (id: string) =>
  document.querySelector<HTMLElement>(`[data-section-id="${id}"]`)!;

beforeEach(() => {
  globalThis.fakeBridge.answer('settingsInfo', INFO);
  globalThis.fakeBridge.setPreferences({ assistant });
  globalThis.fakeBridge.setStore('mcp.status', {
    listening: false,
    clients: [],
    tools: [],
  } as never);
});

describe('Settings', () => {
  it('opens on the section asked for, listing its rows', async () => {
    openOn('general');
    expect(nav('general')).toBeInTheDocument();
    expect(
      document.querySelector('[data-setting-row="general.openAtLogin"]') ??
        document.querySelector('[data-setting-row]'),
    ).toBeInTheDocument();
  });

  it('changes a preference through settings.set', async () => {
    const { user, bridge } = openOn('general');
    const row = document.querySelector<HTMLElement>('[data-setting-row]')!;
    await user.click(within(row).getByRole('switch'));
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({ kind: 'command', name: 'settings.set' }),
    );
  });

  it('lists the Assistant, each MCP client and each plugin with one access control', async () => {
    globalThis.fakeBridge.setStore('mcp.status', {
      listening: true,
      port: 47824,
      clients: [
        {
          id: 'c1',
          kind: 'claude-code',
          label: 'Claude Code',
          account: 'work',
          access: 'read',
          createdAt: 0,
          lastUsedAt: null,
          reportedName: null,
          reportedVersion: null,
        },
      ],
      tools: [],
    } as never);
    globalThis.fakeBridge.setStore('plugins.list', [
      {
        manifest: {
          id: 'worklogs-csv',
          name: 'Export CSV',
          version: '1.0.0',
          description: 'Exports.',
          access: 'read',
          files: [],
          commands: [],
          contributions: [],
          settings: [],
        },
        access: 'read',
        builtIn: true,
        error: null,
        stopped: null,
        running: [],
      },
    ] as never);
    const { user, bridge } = renderApp(
      <SettingsContainer
        request={{ section: 'access' }}
        onClose={() => undefined}
      />,
    );
    const rows = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="access-level"]'),
    ].map((each) => each.dataset.accessRow);
    // One level for every AI assistant; plugins have theirs in Settings › Plugins.
    expect(rows).toEqual(['assistants']);
    expect(screen.getByText('Relay’s Assistant')).toBeInTheDocument();
    expect(screen.queryByText('Export CSV')).toBeNull();
    // The server level is gone: the server is On or Off.
    expect(
      document.querySelector('[data-testid="mcp-server-switch"]'),
    ).toBeInTheDocument();
    const level = document.querySelector<HTMLElement>(
      '[data-access-row="assistants"]',
    )!;
    await user.click(within(level).getByText('Read & write'));
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({
        kind: 'command',
        name: 'settings.set',
        params: { key: 'assistantAccess', value: 'read-write' },
      }),
    );
    expect(screen.queryByText(/Inbox/)).toBeNull();
  });

  it('lists every plugin in Plugins, those Relay ships too, each On or Off, and says when there are none', async () => {
    // None yet (an earlier test's list stays in the store).
    globalThis.fakeBridge.setStore('plugins.list', []);
    const { user, bridge } = renderApp(
      <SettingsContainer
        request={{ section: 'plugins' }}
        onClose={() => undefined}
      />,
    );
    expect(screen.getByText('No plugins yet.')).toBeInTheDocument();

    globalThis.fakeBridge.setStore('plugins.list', [
      {
        manifest: {
          id: 'status-walk',
          name: 'Status walk',
          version: '1.0.0',
          description: 'Moves an issue to In Construction.',
          access: 'read-write',
          files: [],
          commands: [],
          contributions: [],
          settings: [],
        },
        access: 'off',
        builtIn: true,
        error: null,
        stopped: null,
        running: [],
      },
    ] as never);
    expect(await screen.findByText('Status walk')).toBeInTheDocument();
    const toggle = document.querySelector<HTMLElement>(
      '[data-testid="plugin-switch"][data-plugin="status-walk"]',
    )!;
    // On grants all it asks for: here, read and write.
    await user.click(within(toggle).getByText('On'));
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({
        kind: 'command',
        name: 'plugins.setAccess',
        params: { plugin: 'status-walk', access: 'read-write' },
      }),
    );
  });

  it('opens a section that went at the one that took its rows', () => {
    renderApp(
      <SettingsContainer
        request={{ section: 'integrations' as never }}
        onClose={() => undefined}
      />,
    );
    expect(
      document.querySelector('[data-setting-row="access.mcpServer"]'),
    ).toBeInTheDocument();
  });

  it('tests the model once when its page shows', async () => {
    const { bridge } = renderApp(
      <SettingsContainer
        request={{ section: 'model' }}
        onClose={() => undefined}
      />,
    );
    bridge.onCommand('assistant.testConnection', () => ({
      ok: true,
      models: ['claude-test', 'other'],
      hasKey: true,
    }));
    await waitFor(() =>
      expect(
        bridge.calls.filter((c) => c.name === 'assistant.testConnection'),
      ).toHaveLength(1),
    );
  });

  it('searches every setting, and says when nothing matches', async () => {
    const { user } = openOn('general');
    const field = screen.getByLabelText('Search settings');
    await user.type(field, 'theme');
    expect(
      await screen.findAllByTestId('settings-group-title'),
    ).not.toHaveLength(0);
    await user.clear(field);
    await user.type(field, 'zzzzzz');
    expect(await screen.findByTestId('settings-empty')).toHaveTextContent(
      'zzzzzz',
    );
  });

  it('clears the search on Esc, then closes', async () => {
    const onClose = vi.fn();
    const { user } = renderApp(
      <SettingsContainer request={{ section: 'general' }} onClose={onClose} />,
    );
    const field = screen.getByLabelText<HTMLInputElement>('Search settings');
    await user.type(field, 'theme');
    await user.keyboard('{Escape}');
    expect(field.value).toBe('');
    expect(onClose).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('asks before a destructive row', async () => {
    const { user } = openOn('data');
    await user.click(
      document.querySelector<HTMLElement>('[data-action-label="Clear data…"]')!,
    );
    // The sheet is a dialog too: the question is over it.
    expect(await screen.findAllByRole('dialog')).toHaveLength(2);
  });
});

describe('every kind of row', () => {
  const props = {
    // A custom frame on, as its rows show only then (`rowShown`, the page's).
    prefs: { ...DEFAULT_PREFERENCES, assistant, customFrame: true },
    info: INFO,
    now: Date.UTC(2026, 9, 5),
    flash: false,
    searching: false,
    weekStartsOn: 1,
    modelTest: { testing: false },
    onTestModel: () => undefined,
    onConfirm: () => undefined,
    onShowSection: () => undefined,
    onClose: () => undefined,
  };
  const rows = SETTINGS.flatMap((section) =>
    section.groups.flatMap((group) => group.rows),
  );

  it.each(rows.map((row) => [row.id, row] as const))(
    'draws %s',
    async (_id, row) => {
      // A Built-in model's rows draw for Built-in.
      const prefs =
        row.shownWhen === 'builtin'
          ? {
              ...props.prefs,
              assistant: {
                ...props.prefs.assistant,
                provider: 'builtin' as const,
                model: DEFAULT_PROVIDER_MODEL.builtin ?? '',
              },
            }
          : props.prefs;
      const { container } = renderApp(
        <SettingsRowContainer row={row} {...props} prefs={prefs} />,
      );
      await act(async () => undefined);
      expect(container).not.toBeEmptyDOMElement();
      expectEveryControlHasTestId(container);
    },
  );

  it('shows Show only for search hits on a page of its own', () => {
    const row = rows.find((r) => r.control.type === 'shortcuts')!;
    const { container, rerender } = renderApp(
      <SettingsRowContainer row={row} {...props} />,
    );
    expect(container.querySelector('[data-action-label="Show"]')).toBeNull();
    rerender(<SettingsRowContainer row={row} {...props} searching />);
    expect(
      container.querySelector('[data-action-label="Show"]'),
    ).toBeInTheDocument();
  });

  it('picks a model from what the test listed', () => {
    const row = rows.find(
      (r) => r.control.type === 'assistant' && r.control.part === 'model',
    )!;
    renderApp(
      <SettingsRowContainer
        row={row}
        {...props}
        modelTest={{
          testing: false,
          result: { ok: true, models: ['claude-test'], hasKey: true },
        }}
      />,
    );
    expect(screen.getByTestId('settings-select')).toHaveTextContent(
      'claude-test',
    );
  });
});
