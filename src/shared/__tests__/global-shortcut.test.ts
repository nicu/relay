import { describe, expect, it } from 'vitest';
import { shortcutTakenMessage } from '../global-shortcut';

describe('shortcutTakenMessage', () => {
  it('names the shortcut as the platform draws it', () => {
    expect(shortcutTakenMessage('Alt+Space', 'macos')).toBe(
      '⌥Space is taken by another app. Pick another in Settings › General › Search from anywhere.',
    );
    expect(
      shortcutTakenMessage('Shift+CommandOrControl+Space', 'macos'),
    ).toMatch(/^⇧⌘Space is taken/);
    expect(shortcutTakenMessage('Control+Space', 'macos')).toMatch(
      /^⌃Space is taken/,
    );
    expect(
      shortcutTakenMessage('Shift+CommandOrControl+Space', 'windows'),
    ).toMatch(/^Ctrl Shift Space is taken/);
  });
});
