// Settings › Keyboard shortcuts: a command's row, and what the search says.

import type { CommandId } from '../../shared/commands';
import {
  bindingKeys,
  bindingLabel,
  type Keymap,
  type ShortcutOverrides,
} from '../../shared/keymap';
import {
  shortcutLabel,
  type ShortcutRecording,
  type ShortcutSearch,
} from '../../shared/shortcut-editor';
import type { Platform } from '../../shared/window-frame';
import type { ShortcutRowView } from '../presenters/ShortcutRowPresenter';

/** What a row says while it records. */
function recordingMessage(active: ShortcutRecording, platform: Platform) {
  if (active.clash) {
    return `Already used by ${shortcutLabel(active.clash)}. Replace it?`;
  }
  if (active.problem) return active.problem;
  const backspace = platform === 'macos' ? '⌫' : 'Backspace';
  return `Press the new keys. Esc cancels, ${backspace} removes the shortcut.`;
}

export function shortcutRowView(
  id: CommandId,
  match: [number, number] | undefined,
  {
    recording,
    keymap,
    overrides,
    platform,
  }: {
    recording: ShortcutRecording | null;
    keymap: Keymap;
    overrides: ShortcutOverrides;
    platform: Platform;
  },
): ShortcutRowView {
  const label = shortcutLabel(id);
  const active = recording?.id === id ? recording : null;
  const binding = active?.binding ?? keymap[id];
  const keys = binding ? bindingKeys(binding, platform) : [];
  return {
    id,
    label,
    match,
    keys: active && !active.binding ? [] : keys,
    state:
      active?.clash || active?.problem
        ? 'invalid'
        : active
          ? 'recording'
          : 'idle',
    placeholder: active ? 'Press keys…' : 'None',
    keysLabel: binding
      ? `${label}: ${bindingLabel(binding, platform)}. Click to change.`
      : `${label}: no shortcut. Click to record one.`,
    message: active ? recordingMessage(active, platform) : undefined,
    recording: !!active && !active.clash,
    changed: Object.hasOwn(overrides, id),
    clash: !!active?.clash && !!active.binding,
  };
}

/** The search field's text: the keys pressed, or what was typed. */
export function shortcutSearchValue(
  { query, byKeys }: ShortcutSearch,
  platform: Platform,
) {
  if (byKeys?.binding) return bindingLabel(byKeys.binding, platform);
  return byKeys ? '' : query;
}

export const shortcutSearchPlaceholder = ({ byKeys }: ShortcutSearch) =>
  byKeys ? 'Press keys to find their command…' : 'Search by name or keys';

/** What to try when nothing was found. */
export function shortcutsEmptyNote(
  { byKeys }: ShortcutSearch,
  platform: Platform,
) {
  return byKeys
    ? 'No command uses these keys.'
    : `Try a command name, or keys like ${bindingLabel('Mod+K', platform)}.`;
}
