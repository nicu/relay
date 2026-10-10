import { useEffect } from 'react';
import { commandForKeyPress } from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import { runCommand } from './useCommands';

/** Turns key presses into commands, per the shared keymap. Mount once per window. */
export function useKeymap(platform: Platform) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const inText =
        !!target &&
        (target.isContentEditable ||
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');
      const id = commandForKeyPress(event, platform, inText);
      if (!id) return;
      event.preventDefault();
      void runCommand(id, undefined as never);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform]);
}
