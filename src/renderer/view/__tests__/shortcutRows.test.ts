import { describe, expect, it } from 'vitest';
import { effectiveKeymap } from '../../../shared/keymap';
import type { ShortcutRecording } from '../../../shared/shortcut-editor';
import {
  shortcutRowView,
  shortcutsEmptyNote,
  shortcutSearchPlaceholder,
  shortcutSearchValue,
} from '../shortcutRows';

const id = 'view.focusSearch' as const;

const row = (
  recording: ShortcutRecording | null = null,
  overrides = {},
  platform: 'macos' | 'linux' = 'macos',
) =>
  shortcutRowView(id, undefined, {
    recording,
    keymap: effectiveKeymap(),
    overrides,
    platform,
  });

describe('shortcutRowView', () => {
  it('shows a command’s keys at rest', () => {
    expect(row()).toMatchObject({
      keys: ['⌘', 'K'],
      state: 'idle',
      placeholder: 'None',
      recording: false,
      changed: false,
      clash: false,
      message: undefined,
    });
  });

  it('empties the keys while waiting for new ones', () => {
    expect(row({ id })).toMatchObject({
      keys: [],
      state: 'recording',
      placeholder: 'Press keys…',
      recording: true,
    });
  });

  it('says how to leave, in the platform’s words', () => {
    expect(row({ id }).message).toContain('⌫ removes');
    expect(row({ id }, {}, 'linux').message).toContain('Backspace removes');
  });

  it('shows keys that break a rule, with the rule', () => {
    const problem = 'Add ⌘ or so.';
    expect(row({ id, binding: 'Alt+J', problem })).toMatchObject({
      state: 'invalid',
      message: problem,
    });
  });

  it('names who has the keys, asking to replace', () => {
    const clash = 'view.quickOpen' as const;
    expect(row({ id, binding: 'Mod+P', clash })).toMatchObject({
      state: 'invalid',
      clash: true,
      recording: false,
      message: expect.stringMatching(/^Already used by .*\. Replace it\?$/),
    });
  });

  it('leaves other rows alone', () => {
    expect(row({ id: 'view.quickOpen' })).toMatchObject({
      state: 'idle',
      keys: ['⌘', 'K'],
    });
  });

  it('offers Reset once it differs from the default', () => {
    expect(row(null, { [id]: 'Mod+J' }).changed).toBe(true);
  });

  it('says what its keys button does', () => {
    expect(row().keysLabel).toMatch(/: ⌘ ?K\. Click to change\.$/);
    const unbound = shortcutRowView('app.undo', undefined, {
      recording: null,
      keymap: {},
      overrides: {},
      platform: 'macos',
    });
    expect(unbound.keysLabel).toMatch(/: no shortcut\. Click to record one\.$/);
  });
});

describe('the search field', () => {
  it('shows what was typed, or the keys pressed', () => {
    expect(shortcutSearchValue({ query: 'cmd', byKeys: null }, 'macos')).toBe(
      'cmd',
    );
    expect(shortcutSearchValue({ query: 'cmd', byKeys: {} }, 'macos')).toBe('');
    expect(
      shortcutSearchValue({ query: '', byKeys: { binding: 'Mod+K' } }, 'macos'),
    ).toMatch(/^⌘ ?K$/);
  });

  it('prompts for the kind of search on', () => {
    expect(shortcutSearchPlaceholder({ query: '', byKeys: null })).toBe(
      'Search by name or keys',
    );
    expect(shortcutSearchPlaceholder({ query: '', byKeys: {} })).toBe(
      'Press keys to find their command…',
    );
  });

  it('suggests what to try', () => {
    expect(shortcutsEmptyNote({ query: 'x', byKeys: {} }, 'macos')).toBe(
      'No command uses these keys.',
    );
    expect(shortcutsEmptyNote({ query: 'x', byKeys: null }, 'macos')).toMatch(
      /^Try a command name/,
    );
  });
});
