import { useState, type KeyboardEvent } from 'react';
import type { CommandId } from '../../shared/commands';
import {
  KEYMAP,
  withShortcut,
  type ShortcutOverrides,
} from '../../shared/keymap';
import {
  bindingClash,
  recordStep,
  type ShortcutRecording,
} from '../../shared/shortcut-editor';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';
import { useStore } from './useStore';

/**
 * Recording a command's keys: click to start, Esc cancels, Backspace / Delete
 * unbinds. A clash must be confirmed (it unbinds the other command).
 * Overrides live in the `shortcuts` preference.
 */
export function useShortcutRecorder() {
  const { platform, keymap } = usePlatform();
  const overrides: ShortcutOverrides =
    useStore('app.preferences')?.shortcuts ?? {};
  const [recording, setRecording] = useState<ShortcutRecording | null>(null);

  const save = (next: ShortcutOverrides) =>
    void runCommand('settings.set', { key: 'shortcuts', value: next });

  /** Saves a binding unless it clashes; then asks first. */
  const apply = (id: CommandId, binding: string) => {
    const clash = bindingClash(keymap, id, binding);
    if (clash) {
      setRecording({ id, binding, clash });
      return;
    }
    setRecording(null);
    save(withShortcut(overrides, id, binding));
  };

  const reset = (id: CommandId) => {
    const fallback = KEYMAP[id];
    if (fallback) apply(id, fallback);
    else {
      setRecording(null);
      save(withShortcut(overrides, id, null));
    }
  };

  /** The clash waiting on the user: these keys, taken from the other command. */
  const replace = () => {
    if (!recording?.clash || !recording.binding) return;
    const { id, binding, clash } = recording;
    setRecording(null);
    save(withShortcut(withShortcut(overrides, clash, null), id, binding));
  };

  const onKeyDown = (
    id: CommandId,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (recording?.id !== id) return;
    const step = recordStep(event, recording, platform);
    // Tab moves on (the blur cancels), so the keyboard never gets stuck here.
    if (step.kind === 'ignore') return;
    // Keys being recorded never reach the window keymap or the modal, and
    // Esc cancels the recording only: the next Esc closes Settings.
    event.preventDefault();
    event.stopPropagation();
    if (step.kind === 'cancel') setRecording(null);
    else if (step.kind === 'clear') {
      setRecording(null);
      save(withShortcut(overrides, id, null));
    } else if (step.kind === 'refuse') {
      setRecording({ id, binding: step.binding, problem: step.problem });
    } else if (step.kind === 'bind') apply(id, step.binding);
  };

  return {
    recording,
    overrides,
    start: (id: CommandId) => setRecording({ id }),
    cancel: () => setRecording(null),
    replace,
    reset,
    onKeyDown,
    onBlur: (id: CommandId) => {
      // A clash waits for Replace / Cancel, which takes focus.
      if (recording?.id === id && !recording.clash) setRecording(null);
    },
    resetAll: () => {
      setRecording(null);
      save({});
    },
  };
}
