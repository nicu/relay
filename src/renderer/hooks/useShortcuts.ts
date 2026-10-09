import { useEffect, useRef } from 'react';
import type { Platform } from '../../shared/window-frame';

export interface Shortcut {
  key: string;
  alt?: boolean;
  run: () => void;
}

/**
 * Binds Mod+key shortcuts, where Mod is ⌘ on macOS and Ctrl elsewhere.
 * Matches on event.code-independent `key` so layouts keep working.
 */
export function useShortcuts(platform: Platform, shortcuts: Shortcut[]) {
  const latest = useRef(shortcuts);
  latest.current = shortcuts;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = platform === 'macos' ? event.metaKey : event.ctrlKey;
      if (!mod || event.shiftKey) return;
      const match = latest.current.find(
        (shortcut) =>
          shortcut.key.toLowerCase() === event.key.toLowerCase() &&
          Boolean(shortcut.alt) === event.altKey,
      );
      if (!match) return;
      event.preventDefault();
      match.run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform]);
}
