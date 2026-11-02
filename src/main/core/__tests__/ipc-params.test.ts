// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFERENCES,
  type Preferences,
} from '../../../shared/settings';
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
    ['mcpMode', 'read', prefs()],
    ['mcpMode', 'read-write', prefs({ mcpMode: 'read' })],
    ['mcpAskBeforeWrite', false, prefs()],
    ['mcpAllowJql', true, prefs({ mcpAllowJql: false })],
    ['assistantAccess', 'read-write', prefs()],
    ['assistantAskBeforeWrite', false, prefs()],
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

  it('asks before an MCP client may write', () => {
    expect(
      askFromWindow(
        'mcp.setClientAccess',
        { id: 'c1', access: 'read-write' },
        prefs(),
      ),
    ).not.toBeNull();
    expect(
      askFromWindow(
        'mcp.setClientAccess',
        { id: 'c1', access: 'read' },
        prefs(),
      ),
    ).toBeNull();
  });

  it.each([
    ['mcpMode', 'off', prefs({ mcpMode: 'read-write' })],
    ['mcpMode', 'read', prefs({ mcpMode: 'read-write' })],
    ['mcpAskBeforeWrite', true, prefs({ mcpAskBeforeWrite: false })],
    ['assistantAccess', 'read', prefs({ assistantAccess: 'read-write' })],
    [
      'assistantAskBeforeWrite',
      true,
      prefs({ assistantAskBeforeWrite: false }),
    ],
    ['mcpDisabledTools', ['jira_update'], prefs({ mcpDisabledTools: [] })],
    ['density', 'compact', prefs()],
  ] as const)(
    'narrowing or anything else asks nothing: %s → %j',
    (key, value, before) => {
      expect(askFromWindow('settings.set', set(key, value), before)).toBeNull();
    },
  );

  it('asks nothing for a value it would normalise away', () => {
    expect(
      askFromWindow('settings.set', set('mcpMode', 'everything'), prefs()),
    ).toBeNull();
  });

  it('still refuses what a window may never set', () => {
    expect(refusedFromWindow('settings.set', set('repositories', []))).toMatch(
      'can’t be set from a window',
    );
  });
});
