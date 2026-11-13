import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  SETTINGS,
  type SettingsInfo,
} from '../../../shared/settings';
import { KNOWLEDGE_IDLE } from '../../../shared/knowledge/api';
import { renderApp } from '../../../test/render';
import { STORE_DEFAULTS } from '../../../test/stores';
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

  it('hides Assistant until a model is set up', () => {
    globalThis.fakeBridge.setPreferences({
      assistant: { ...assistant, provider: 'off' },
    });
    openOn('general');
    expect(nav('assistant')).toBeNull();
    expect(nav('model')).toBeInTheDocument();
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
    // A custom frame on, so its rows (shown only then) draw too.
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
      const { container } = renderApp(
        <SettingsRowContainer row={row} {...props} />,
      );
      await act(async () => undefined);
      expect(container).not.toBeEmptyDOMElement();
      expectEveryControlHasTestId(container);
    },
  );

  it('hides a custom frame’s colours while it’s off', () => {
    const row = rows.find((r) => r.id === 'appearance.frameAccent')!;
    const { container } = renderApp(
      <SettingsRowContainer
        row={row}
        {...props}
        prefs={{ ...props.prefs, customFrame: false }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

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

  it('downloads search’s model from its own row, whatever the provider, and says how much it has read', async () => {
    const row = rows.find((r) => r.id === 'model.searchModel')!;
    const { user, bridge, container } = renderApp(
      <SettingsRowContainer row={row} {...props} />,
    );
    expect(screen.getByText('Not downloaded · 35 MB')).toBeInTheDocument();
    await user.click(
      container.querySelector<HTMLElement>('[data-action-label="Download"]')!,
    );
    expect(bridge.calls).toContainEqual(
      expect.objectContaining({
        kind: 'command',
        name: 'assistant.downloadModel',
        params: { id: 'bge-small-en-v1.5' },
      }),
    );
    act(() => {
      bridge.setStore('assistant.models', {
        ...STORE_DEFAULTS()['assistant.models']!,
        'bge-small-en-v1.5': {
          state: 'ready',
          received: 36_685_152,
          size: 36_685_152,
          error: null,
        },
      });
      bridge.setStore('knowledge.status', {
        ...KNOWLEDGE_IDLE,
        meaning: { model: 'bge-small-en-v1.5', embedded: 1200, total: 1200 },
      });
    });
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(
      screen.getByText(/by meaning as well as words: 1,200 passages read/),
    ).toBeInTheDocument();
    expect(
      container.querySelector('[data-action-label="Remove"]'),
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
