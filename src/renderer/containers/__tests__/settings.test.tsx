import { act, screen, waitFor, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsSectionOf } from '../../../shared/pages';
import {
  currentSectionId,
  DEFAULT_PREFERENCES,
  isSettingsPageId,
  SETTINGS,
  type SettingsInfo,
} from '../../../shared/settings';
import { renderApp } from '../../../test/render';
import { expectEveryControlHasTestId } from '../../../test/testIds';
import { SettingsPageContext } from '../../hooks/useSettingsPage';
import { SettingsPageContainer } from '../SettingsPageContainer';
import { SettingsRowContainer } from '../SettingsRowContainer';
import { SettingsSidebarContainer } from '../SettingsSidebarContainer';

// Its virtual module is the build's.
vi.mock('../LicensesContainer', () => ({ LicensesContainer: () => null }));
// The sidebar's footer (the sync status) is the app sidebar's, tested there.
vi.mock('../SidebarStatusContainer', () => ({
  SidebarStatusContainer: () => null,
}));

// jsdom has no layout.
Element.prototype.scrollTo ??= () => undefined;

const INFO = {
  dbSize: 2_000_000,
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

/**
 * A settings page as a window draws it: the settings sidebar and the page,
 * sharing the window's Settings state (`useSettingsPage` in the frame).
 */
function SettingsAt({
  section,
  onBack = () => undefined,
}: {
  section: string;
  onBack?: () => void;
}) {
  const [shown, setShown] = useState(settingsSectionOf(`settings:${section}`)!);
  const [query, setQuery] = useState('');
  const [flash, setFlash] = useState<{ row?: string; at: number }>();
  const searchRef = useRef<HTMLInputElement | null>(null);
  return (
    <SettingsPageContext.Provider
      value={{
        section: shown,
        sectionShown: true,
        active: shown,
        query,
        setQuery,
        flash,
        searchRef,
        focusTick: 0,
        showSection: (id) => {
          setQuery('');
          setShown(currentSectionId(id) ?? 'general');
        },
        showResult: ({ section: to, row }) => {
          if (isSettingsPageId(to)) return;
          setShown(to);
          setFlash({ row, at: Date.now() });
        },
        back: onBack,
      }}
    >
      <SettingsSidebarContainer compact={false} />
      <SettingsPageContainer />
    </SettingsPageContext.Provider>
  );
}

const openOn = (section: string) => renderApp(<SettingsAt section={section} />);

const nav = (id: string) =>
  document.querySelector<HTMLElement>(`[data-section-id="${id}"]`)!;

beforeEach(() => {
  globalThis.fakeBridge.answer('settingsInfo', INFO);
  globalThis.fakeBridge.setPreferences({ assistant });
  globalThis.fakeBridge.setStore('mcp.status', {
    listening: false,
    clients: [],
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

  it('lists each MCP client and each plugin with one access control, the Assistant none', async () => {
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
    const { user, bridge } = openOn('access');
    const rows = [
      ...document.querySelectorAll<HTMLElement>('[data-testid="access-level"]'),
    ].map((each) => each.dataset.accessRow);
    // One level for every MCP client; plugins have theirs in Settings ›
    // Plugins, and the Assistant asks in its chat instead.
    expect(rows).toEqual(['assistants']);
    expect(screen.queryByText('Relay’s Assistant')).toBeNull();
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
    const { user, bridge } = openOn('plugins');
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
    openOn('integrations');
    expect(
      document.querySelector('[data-setting-row="access.mcpServer"]'),
    ).toBeInTheDocument();
  });

  it('tests the model once when its page shows', async () => {
    const { bridge } = openOn('model');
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

  it('lists what a search finds in the sidebar, and a pick shows it on its page', async () => {
    const { user } = openOn('general');
    const field = screen.getByLabelText('Search settings');
    await user.type(field, 'theme');
    const results = await screen.findAllByTestId('settings-result');
    // A section's heading first, then what matched in it.
    expect(results[0]).toHaveAttribute('data-result-kind', 'section');
    const row = results.find((r) => r.dataset.resultKind === 'row')!;
    await user.click(row);
    // Its section's page, the row there and pulsing; the search stays.
    const id = row.dataset.rowId!;
    expect(
      document.querySelector(`[data-setting-row="${id}"]`),
    ).toBeInTheDocument();
    expect(field).toHaveValue('theme');

    await user.clear(field);
    await user.type(field, 'zzzzzz');
    expect(
      await screen.findByTestId('settings-results-empty'),
    ).toHaveTextContent('zzzzzz');
  });

  it('moves through the results with the arrows and opens one with Enter', async () => {
    const { user } = openOn('general');
    await user.type(screen.getByLabelText('Search settings'), 'api key');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    const active = document.querySelector<HTMLElement>(
      '[data-testid="settings-result"][aria-current="page"]',
    )!;
    expect(active).toHaveAttribute('data-result-kind', 'row');
    await user.keyboard('{Enter}');
    expect(
      document.querySelector(`[data-setting-row="${active.dataset.rowId}"]`),
    ).toBeInTheDocument();
  });

  it('clears the search on Esc, then goes back to the app', async () => {
    const onClose = vi.fn();
    const { user } = renderApp(
      <SettingsAt section="general" onBack={onClose} />,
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
      document.querySelector<HTMLElement>(
        '[data-action-label="Download again…"]',
      )!,
    );
    expect(await screen.findAllByRole('dialog')).toHaveLength(1);
  });
});

describe('every kind of row', () => {
  const props = {
    prefs: { ...DEFAULT_PREFERENCES, assistant },
    info: INFO,
    now: Date.UTC(2026, 9, 5),
    flash: false,
    searching: false,
    weekStartsOn: 1,
    modelTest: { testing: false },
    onTestModel: () => undefined,
    onConfirm: () => undefined,
    onShowSection: () => undefined,
  };
  const rows = SETTINGS.flatMap((section) =>
    section.groups.flatMap((group) => group.rows),
  );

  it.each(rows.map((row) => [row.id, row] as const))(
    'draws %s',
    async (_id, row) => {
      const { container } = renderApp(
        <SettingsRowContainer row={row} {...props} />,
      );
      await act(async () => undefined);
      expect(container).not.toBeEmptyDOMElement();
      expectEveryControlHasTestId(container);
    },
  );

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
