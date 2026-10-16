import { useEffect, useRef } from 'react';
import { commandForKeyPress } from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import { runCommand } from './useCommands';
import { useEffectiveKeymap } from './usePlatform';

/** A text field, or anything else the caret types into. */
export function isEditable(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement) return !target.readOnly;
  if (!(target instanceof HTMLInputElement)) return false;
  const nonText = [
    'button',
    'checkbox',
    'color',
    'file',
    'image',
    'radio',
    'range',
    'reset',
    'submit',
  ];
  return !target.readOnly && !nonText.includes(target.type);
}

/**
 * Turns key presses into commands, per the keymap after the user's
 * overrides. Mount once per window.
 */
export function useKeymap(platform: Platform) {
  const current = useEffectiveKeymap();
  const keymap = useRef(current);
  keymap.current = current;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A focused view already handled it (type-to-find, its own ⌘C, a
      // shortcut being recorded).
      if (event.defaultPrevented) return;
      const id = commandForKeyPress(
        event,
        platform,
        keymap.current,
        isEditable(event.target),
      );
      if (!id) return;
      event.preventDefault();
      void runCommand(id, undefined as never);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform]);
}
