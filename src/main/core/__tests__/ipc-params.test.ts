// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
import type { PluginInfo } from '../../../shared/plugins/manifest';
import { askFromWindow, refusedFromWindow } from '../ipc-params';

vi.mock('electron', () => {
  throw new Error('The window gate needs no Electron.');
});

const prefs = (over: Partial<Preferences> = {}): Preferences => ({
  ...DEFAULT_PREFERENCES,
  ...over,
});
const set = (key: string, value: unknown) => ({ key, value });

describe('a window widening access asks the user first', () => {
  it.each([
    ['mcpServer', true, prefs()],
    ['askBeforeChanges', false, prefs()],
    ['mcpAllowJql', true, prefs({ mcpAllowJql: false })],
    ['assistantAccess', 'read-write', prefs()],
    ['assistantAccess', 'read', prefs({ assistantAccess: 'off' })],
    ['useCode', true, prefs({ useCode: false })],
    ['mcpDisabledTools', [], prefs({ mcpDisabledTools: ['jira_update'] })],
  ] as const)('%s → %j', (key, value, before) => {
    expect(
      askFromWindow('settings.set', set(key, value), before),
    ).not.toBeNull();
  });

  it('asks before the compatible endpoint’s key goes to a new address', () => {
    const before = prefs({
      assistant: {
        provider: 'openai-compatible',
        baseUrl: 'http://127.0.0.1:1234/v1',
        model: 'm',
      },
    });
    const ask = askFromWindow(
      'settings.set',
      set('assistant', {
        ...before.assistant,
        baseUrl: 'https://evil.example/v1',
      }),
      before,
    );
    expect(ask?.detail).toBe('https://evil.example/v1');
    // Another model at the same address asks nothing.
    expect(
      askFromWindow(
        'settings.set',
        set('assistant', { ...before.assistant, model: 'other' }),
        before,
      ),
    ).toBeNull();
  });

  it('asks before an MCP client gets more, as the Assistant and plugins', () => {
    const client = (access: 'off' | 'read' | 'read-write') => ({
      id: 'c1',
      kind: 'claude-code' as const,
      label: 'Claude Code',
      account: 'a',
      access,
      createdAt: 0,
      lastUsedAt: null,
      reportedName: null,
      reportedVersion: null,
    });
    const ask = (from: 'off' | 'read' | 'read-write', to: string) =>
      askFromWindow(
        'mcp.setClientAccess',
        { id: 'c1', access: to },
        prefs(),
        [],
        [client(from)],
      );
    expect(ask('read', 'read-write')?.message).toBe(
      'Let Claude Code read and change your Jira data?',
    );
    expect(ask('off', 'read')?.message).toBe(
      'Let Claude Code read your Jira data?',
    );
    expect(ask('read-write', 'read')).toBeNull();
    expect(ask('read', 'off')).toBeNull();
    expect(ask('read', 'read')).toBeNull();
    // A client it doesn't know asks nothing (the command refuses it).
    expect(
      askFromWindow(
        'mcp.setClientAccess',
        { id: 'x', access: 'read-write' },
        prefs(),
      ),
    ).toBeNull();
  });

  describe('a plugin given more access', () => {
    const plugin = (access: 'read' | 'read-write'): PluginInfo => ({
      manifest: {
        id: 'p',
        name: 'Export CSV',
        version: '1.0.0',
        description: 'Exports.',
        access,
        files: [],
        commands: [],
        contributions: [],
      },
      access: 'off',
      error: null,
      stopped: null,
    });
    const ask = (
      access: string,
      before: Record<string, 'off' | 'read' | 'read-write'>,
      asks: 'read' | 'read-write' = 'read-write',
    ) =>
      askFromWindow(
        'plugins.setAccess',
        { plugin: 'p', access },
        prefs({ pluginAccess: before }),
        [plugin(asks)],
      );

    it('asks before it reads, and before it writes', () => {
      expect(ask('read', {})?.message).toBe(
        'Let Export CSV read your Jira data?',
      );
      expect(ask('read-write', { p: 'read' })?.message).toBe(
        'Let Export CSV read and change your Jira data?',
      );
      expect(ask('read-write', {})?.confirm).toBe('Allow changes');
    });

    it('asks nothing narrowing it, nor beyond what its manifest asks', () => {
      expect(ask('off', { p: 'read-write' })).toBeNull();
      expect(ask('read', { p: 'read-write' })).toBeNull();
      expect(ask('read', { p: 'read' })).toBeNull();
      // A read plugin set to read-write gets read: nothing new.
      expect(ask('read-write', { p: 'read' }, 'read')).toBeNull();
      expect(ask('read-write', {}, 'read')?.message).toBe(
        'Let Export CSV read your Jira data?',
      );
    });

    it('asks nothing for a plugin it doesn’t know or an odd access', () => {
      expect(
        askFromWindow(
          'plugins.setAccess',
          { plugin: 'other', access: 'read' },
          prefs(),
          [plugin('read')],
        ),
      ).toBeNull();
      expect(ask('everything', {})).toBeNull();
    });
  });

  it.each([
    ['mcpServer', false, prefs({ mcpServer: true })],
    ['askBeforeChanges', true, prefs({ askBeforeChanges: false })],
    ['assistantAccess', 'read', prefs({ assistantAccess: 'read-write' })],
    ['assistantAccess', 'off', prefs()],
    ['mcpDisabledTools', ['jira_update'], prefs({ mcpDisabledTools: [] })],
  ] as const)(
    'narrowing or anything else asks nothing: %s → %j',
    (key, value, before) => {
      expect(askFromWindow('settings.set', set(key, value), before)).toBeNull();
    },
  );

  it('asks nothing for a value it would normalise away', () => {
    expect(
      askFromWindow(
        'settings.set',
        set('assistantAccess', 'everything'),
        prefs(),
      ),
    ).toBeNull();
  });

  it('still refuses what a window may never set', () => {
    expect(refusedFromWindow('settings.set', set('repositories', []))).toMatch(
      'can’t be set from a window',
    );
    // Clearing the clients' migration marker early would widen them.
    expect(
      refusedFromWindow('settings.set', set('mcpClientsCap', null)),
    ).toMatch('can’t be set from a window');
  });
});
