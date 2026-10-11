// Keyboard shortcuts, bound to commands. The single source for both the
// renderer's key handling and the accelerators shown in menus.
//
// Binding syntax: modifiers joined with `+`, then the key, e.g. `Mod+Alt+\`.
// `Mod` is ⌘ on macOS and Ctrl elsewhere.
//
// Only bindings with Mod are window-wide. Bindings without it (E, H, ⌥U,
// ⇧⌫, ...) are view keys: listed here so menus, tooltips and ⌘K show them,
// but only the focused view that owns them acts on them
// (`viewCommandForKeyPress`). A stray letter typed while no field has focus
// must never change data.

import type { CommandId } from './commands';
import type { Platform } from './window-frame';

export const KEYMAP: Partial<Record<CommandId, string>> = {
  // Also undo / redo the text edit while typing (handled in main).
  'app.undo': 'Mod+Z',
  'app.redo': 'Mod+Shift+Z',
  'view.toggleSidebar': 'Mod+\\',
  'view.toggleInspector': 'Mod+Alt+\\',
  'view.focusSearch': 'Mod+K',
  'nav.back': 'Mod+[',
  'nav.forward': 'Mod+]',
  // View keys: the inbox list handles them while it has focus. They act on
  // its ticked rows, else the open item.
  'inbox.markAllRead': 'Alt+U',
  'inbox.clearRead': 'Shift+Backspace',
  'inbox.done': 'E',
  'inbox.snooze': 'H',
  'inbox.comment': 'C',
  'inbox.toggleRead': 'U',
  // Flow → Rules: handled by the rules page while it is open.
  'rules.dryRunAll': 'Mod+R',
  'rules.duplicate': 'Mod+D',
  'rules.delete': 'Mod+Backspace',
};

/** Second bindings, only where the platform expects them. Never shown in menus. */
const EXTRA_KEYS: {
  id: CommandId;
  binding: string;
  platforms: Platform[];
}[] = [{ id: 'app.redo', binding: 'Mod+Y', platforms: ['windows', 'linux'] }];

interface Binding {
  mod: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

function parse(binding: string): Binding {
  const parts = binding.split('+');
  // The key itself may be `+`, so take the last part as-is.
  const key = parts.pop() || '+';
  return {
    mod: parts.includes('Mod'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    key: key.toLowerCase(),
  };
}

export interface KeyPress {
  key: string;
  /** Physical key (KeyboardEvent.code); covers ⌥ changing `key` on macOS. */
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const CODE_KEYS: Record<string, string> = {
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  Minus: '-',
  Equal: '=',
  Backquote: '`',
};

function keyFromCode(code: string | undefined) {
  if (!code) return undefined;
  if (code.startsWith('Key')) return code.slice(3).toLowerCase();
  if (code.startsWith('Digit')) return code.slice(5);
  return CODE_KEYS[code];
}

export function matchesBinding(
  binding: string,
  press: KeyPress,
  platform: Platform,
) {
  const wanted = parse(binding);
  const mod = platform === 'macos' ? press.metaKey : press.ctrlKey;
  return (
    wanted.mod === mod &&
    wanted.alt === press.altKey &&
    wanted.shift === press.shiftKey &&
    (wanted.key === press.key.toLowerCase() ||
      wanted.key === keyFromCode(press.code))
  );
}

/**
 * Finds the window-wide command bound to a key press, if any: only bindings
 * with Mod, so they also apply while typing. View keys are left to the view.
 */
export function commandForKeyPress(press: KeyPress, platform: Platform) {
  for (const [id, binding] of Object.entries(KEYMAP)) {
    if (!binding || !parse(binding).mod) continue;
    if (matchesBinding(binding, press, platform)) return id as CommandId;
  }
  for (const { id, binding, platforms } of EXTRA_KEYS) {
    if (!platforms.includes(platform)) continue;
    if (matchesBinding(binding, press, platform)) return id;
  }
  return undefined;
}

/** For a focused view: which of its own commands a key press runs, if any. */
export function viewCommandForKeyPress(
  press: KeyPress,
  platform: Platform,
  ids: readonly CommandId[],
) {
  return ids.find((id) => {
    const binding = KEYMAP[id];
    return !!binding && matchesBinding(binding, press, platform);
  });
}

/** Electron menu accelerator syntax. */
export function toAccelerator(binding: string) {
  return binding.replace('Mod', 'CmdOrCtrl');
}

/** Named keys: macOS glyph, then the label elsewhere. */
const KEY_GLYPHS: Record<string, [string, string]> = {
  backspace: ['⌫', 'Backspace'],
  enter: ['↵', 'Enter'],
  escape: ['⎋', 'Esc'],
};

/** The keys to press, one cap each: `['⇧', '⌘', 'C']`, `['Ctrl', 'Shift', 'C']`. */
export function bindingKeys(binding: string, platform: Platform) {
  const { mod, alt, shift, key } = parse(binding);
  const glyph =
    key.length === 1
      ? key.toUpperCase()
      : (KEY_GLYPHS[key]?.[platform === 'macos' ? 0 : 1] ?? key);
  const keys =
    platform === 'macos'
      ? [alt && '⌥', shift && '⇧', mod && '⌘', glyph]
      : [mod && 'Ctrl', alt && 'Alt', shift && 'Shift', glyph];
  return keys.filter((part): part is string => !!part);
}

/** Human label: `⌘K` on macOS, `Ctrl K` elsewhere. */
export function bindingLabel(binding: string, platform: Platform) {
  return bindingKeys(binding, platform).join(platform === 'macos' ? '' : ' ');
}
