import { useEffect, useRef } from 'react';
import type { CommandId, CommandParams } from '../../shared/commands';
import {
  bindingCall,
  commandsForKeyPress,
  isPageKeyPress,
  SHOWN_ISSUE_KEYS,
} from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import { floatingLayerOf } from '../primitives';
import { forwardToPage } from './forwardToPage';
import { closeMenu } from './menuHost';
import { pickRunnable, runCommand } from './useCommands';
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

/** A menu's search field (`MenuSurface`'s combobox, in a float). */
function isMenuField(target: EventTarget | null) {
  return (
    target instanceof HTMLInputElement &&
    target.getAttribute('role') === 'combobox' &&
    !!floatingLayerOf(target)
  );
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
      // A menu's search field keeps every key (⌘Z, ⌘A, ⌘X…): a shortcut
      // would close the menu under the typing, sending it to the page.
      if (isMenuField(event.target)) return;
      // Nothing has focus (a page shown with ⌘1): the key is the page's,
      // unless a dialog or a menu is up or text is selected to copy.
      if (
        event.target === document.body &&
        window.getSelection()?.isCollapsed !== false &&
        !document.querySelector('[role="dialog"], [popover]:popover-open') &&
        isPageKeyPress(event, platform, keymap.current) &&
        forwardToPage(event)
      ) {
        return;
      }
      const ids = commandsForKeyPress(
        event,
        platform,
        keymap.current,
        isEditable(event.target),
      );
      if (ids.length === 0) return;
      event.preventDefault();
      // A shortcut acts on the window, not the open menu: it closes first.
      closeMenu();
      // A list key outside its list: the issue the window shows.
      const calls = ids.map(bindingCall);
      if (SHOWN_ISSUE_KEYS.includes(calls[0].id)) {
        void runCommand('issues.runOnSelected', {
          id: calls[0].id as CommandParams<'issues.runOnSelected'>['id'],
        });
        return;
      }
      // A shared key (⌘N, ⌘R): the page's own.
      const id: CommandId | undefined = pickRunnable(calls.map((c) => c.id));
      const call = calls.find((c) => c.id === id);
      if (call) void runCommand(call.id, call.params);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [platform]);
}
