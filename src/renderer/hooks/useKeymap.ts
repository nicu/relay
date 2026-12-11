import { useEffect, useRef } from 'react';
import type { CommandId, CommandParams } from '../../shared/commands';
import {
  BARE_WINDOW_KEYS,
  bindingCall,
  commandsForKeyPress,
  GO_KEY_MS,
  GO_KEYS,
  isPageKeyPress,
  matchesBinding,
  SHOWN_ISSUE_KEYS,
  type KeyPress,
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

/** Nothing up over the page: no dialog, menu or popover. */
const pageUp = () =>
  !document.querySelector('[role="dialog"], [popover]:popover-open');

/** The command a bare window key or `G`'s second letter runs. */
function bareCommand(
  table: Partial<Record<CommandId, string>>,
  press: KeyPress,
  platform: Platform,
) {
  return (Object.entries(table) as [CommandId, string][]).find(([, binding]) =>
    matchesBinding(binding, press, platform),
  )?.[0];
}

/**
 * Turns key presses into commands, per the keymap after the user's
 * overrides; and, while no field has focus, `/` (Search) and `G` then a
 * letter (`GO_KEYS`). Mount once per window.
 */
export function useKeymap(platform: Platform) {
  const current = useEffectiveKeymap();
  const keymap = useRef(current);
  keymap.current = current;

  useEffect(() => {
    // When `G` was pressed, waiting for where to go.
    let goAt = 0;
    const bare = (event: KeyboardEvent) =>
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !isEditable(event.target) &&
      pageUp();
    /**
     * `G` then a letter, before any list sees either (`G` `A` is Activity,
     * never a row's assignee): first, as the key goes down.
     */
    const onGoKey = (event: KeyboardEvent) => {
      if (!bare(event)) {
        goAt = 0;
        return;
      }
      const waiting = Date.now() - goAt < GO_KEY_MS;
      goAt = 0;
      const to = waiting && bareCommand(GO_KEYS, event, platform);
      if (to) {
        event.preventDefault();
        event.stopPropagation();
        void runCommand(to, undefined);
      } else if (!event.shiftKey && event.key.toLowerCase() === 'g') {
        goAt = Date.now();
        event.preventDefault();
        event.stopPropagation();
      }
    };
    /** `/` (Search): a bare key while no field has focus. */
    const onBareKey = (event: KeyboardEvent) => {
      if (!bare(event)) return false;
      const id = bareCommand(BARE_WINDOW_KEYS, event, platform);
      if (!id) return false;
      event.preventDefault();
      void runCommand(id, undefined);
      return true;
    };
    const onKeyDown = (event: KeyboardEvent) => {
      // A focused view already handled it (type-to-find, its own ⌘C, a
      // shortcut being recorded).
      if (event.defaultPrevented) return;
      if (onBareKey(event)) return;
      // A menu's search field keeps every key (⌘Z, ⌘A, ⌘X…): a shortcut
      // would close the menu under the typing, sending it to the page.
      if (isMenuField(event.target)) return;
      // Nothing has focus (a page just shown with G then I), or a control outside the
      // page's view does (the Timesheet's Next, just clicked): the key is
      // the page's, unless a dialog or a menu is up or text is selected to
      // copy. A field keeps its keys; a view has had its own.
      const outsideViews =
        event.target === document.body ||
        (event.target instanceof HTMLElement &&
          !isEditable(event.target) &&
          !event.target.closest('[data-page-keys]'));
      if (
        outsideViews &&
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
    window.addEventListener('keydown', onGoKey, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onGoKey, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [platform]);
}
