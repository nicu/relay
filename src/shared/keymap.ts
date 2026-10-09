// Keyboard shortcuts, bound to commands. The single source for both the
// renderer's key handling and the accelerators shown in menus.
//
// Binding syntax: modifiers joined with `+`, then the key, e.g. `Mod+Alt+\`.
// `Mod` is ⌘ on macOS and Ctrl elsewhere.

import type { CommandId } from './commands';
import type { Platform } from './window-frame';

export const KEYMAP: Partial<Record<CommandId, string>> = {
  'view.toggleSidebar': 'Mod+\\',
  'view.toggleInspector': 'Mod+Alt+\\',
  'view.focusSearch': 'Mod+K',
  'nav.back': 'Mod+[',
  'nav.forward': 'Mod+]',
};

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

/** Finds the command bound to a key press, if any. */
export function commandForKeyPress(press: KeyPress, platform: Platform) {
  for (const [id, binding] of Object.entries(KEYMAP)) {
    if (binding && matchesBinding(binding, press, platform))
      return id as CommandId;
  }
  return undefined;
}

/** Electron menu accelerator syntax. */
export function toAccelerator(binding: string) {
  return binding.replace('Mod', 'CmdOrCtrl');
}

/** Human label: `⌘K` on macOS, `Ctrl K` elsewhere. */
export function bindingLabel(binding: string, platform: Platform) {
  const { mod, alt, shift, key } = parse(binding);
  const glyph = key.length === 1 ? key.toUpperCase() : key;
  if (platform === 'macos') {
    return `${alt ? '⌥' : ''}${shift ? '⇧' : ''}${mod ? '⌘' : ''}${glyph}`;
  }
  return [mod && 'Ctrl', alt && 'Alt', shift && 'Shift', glyph]
    .filter(Boolean)
    .join(' ');
}
