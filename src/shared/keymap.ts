// Keyboard shortcuts, bound to commands. The single source for both the
// renderer's key handling and the accelerators shown in menus.
//
// Binding syntax: modifiers joined with `+`, then the key, e.g. `Mod+Alt+\`.
// `Mod` is ⌘ on macOS and Ctrl elsewhere.
//
// Only bindings with Mod are window-wide. Bindings without it (S, E, ⌥M,
// Space, ...) are view keys: listed here so menus, tooltips and ⌘K show
// them, but only the focused view that owns them acts on them
// (`viewCommandForKeyPress`). A bare letter (`isLetterKey`) is a view key
// only, and acts only while a list or an issue has focus and no field does
// (Linear's): it opens a picker or moves (S, A, P, L), or does one step the
// user can undo on what's under the cursor (I, E, H, U, X); anything that
// removes at once keeps a modifier. Window-wide, a few bare keys act while
// no field has focus: `/` Search, and `G` then a letter goes somewhere
// (`GO_KEYS`). The lists' keys (`LIST_KEYS`) are view keys whatever their
// modifiers: ⌘C copies the selected rows' keys only in a list.

import { COMMANDS, type CommandId, type CommandParams } from './commands';
import type { Platform } from './window-frame';

/** Switch to account 1…9: `accounts.switchTo { n }`'s keys. */
export type AccountSlot =
  `accounts.switchTo#${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

/** The strip's first to eighth tab: `tabs.showAt { n }`'s keys, ⌘1–⌘8. */
export type TabSlot = `tabs.showAt#${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`;

/** A board's card to the next or previous column: `issues.moveToColumn { step }`'s keys. */
export type ColumnStep =
  | 'issues.moveToColumn#next'
  | 'issues.moveToColumn#previous';

/** The chat to its other size, page or floating: `assistant.open { size: 'swap' }`'s key. */
export type ChatSize = 'assistant.open#swap';

/**
 * What a shortcut runs: a command, or a command with fixed params (a
 * variant, `id#variant`: `accounts.switchTo#3` is Switch to account 3,
 * `issues.moveToColumn#next` the next column). Variants are params in the
 * catalog (docs/copy.md › Command naming); a key still binds to each.
 */
export type BindingId =
  | CommandId
  | AccountSlot
  | TabSlot
  | ColumnStep
  | ChatSize;

/** The next and previous column, each its own key to bind. */
export const COLUMN_STEPS: readonly ColumnStep[] = [
  'issues.moveToColumn#next',
  'issues.moveToColumn#previous',
];

/** A command's variants in its palette entries' order: their keys show there. */
const PALETTE_VARIANTS: Partial<Record<CommandId, readonly BindingId[]>> = {
  'issues.moveToColumn': COLUMN_STEPS,
};

/** The variant a command's `index`th palette entry runs, if it has one. */
export const variantOf = (id: CommandId, index: number) =>
  PALETTE_VARIANTS[id]?.[index];

/** The switcher's first to ninth account, each its own key to bind. */
export const ACCOUNT_SLOTS: readonly AccountSlot[] = (
  [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
).map((n) => `accounts.switchTo#${n}` as const);

/** The strip's tabs by place, each its own key (⌘1–⌘8). */
export const TAB_SLOTS: readonly TabSlot[] = (
  [1, 2, 3, 4, 5, 6, 7, 8] as const
).map((n) => `tabs.showAt#${n}` as const);

/** A binding's command and params: `accounts.switchTo#3` is `{ n: 3 }`. */
export function bindingCall(id: BindingId): {
  id: CommandId;
  params: CommandParams<CommandId>;
} {
  const at = id.indexOf('#');
  if (at < 0) return { id: id as CommandId, params: undefined };
  const variant = id.slice(at + 1);
  if (id === 'assistant.open#swap')
    return { id: 'assistant.open', params: { size: 'swap' } };
  // The card's key is the board's to add.
  if (id.startsWith('issues.moveToColumn#'))
    return {
      id: 'issues.moveToColumn',
      params: { step: variant === 'next' ? 1 : -1 } as never,
    };
  if (id.startsWith('tabs.showAt#'))
    return { id: 'tabs.showAt', params: { n: Number(variant) } as never };
  return {
    id: 'accounts.switchTo',
    params: { n: Number(variant) },
  };
}

/** The command a binding runs, its variant aside. */
export const bindingCommand = (id: BindingId): CommandId => bindingCall(id).id;

/** A variant's own title, where shortcuts are listed. */
export function variantTitle(id: BindingId): string | undefined {
  const at = id.indexOf('#');
  if (at < 0) return undefined;
  if (id === 'issues.moveToColumn#next') return 'Move to next column';
  if (id === 'issues.moveToColumn#previous') return 'Move to previous column';
  if (id === 'assistant.open#swap') return 'Chat as a page or floating';
  if (id.startsWith('tabs.showAt#')) return `Show tab ${id.slice(at + 1)}`;
  return `Switch to account ${id.slice(at + 1)}`;
}

/**
 * A command's default binding is its definition's (`keys`); these are the
 * variants' (`id#variant`, `bindingCall`), which are no command of their own.
 */
const VARIANT_KEYS: Partial<Record<BindingId, string>> = {
  // A board's: the card under the cursor a column on.
  'issues.moveToColumn#next': 'Shift+ArrowRight',
  'issues.moveToColumn#previous': 'Shift+ArrowLeft',
  // The chat between floating and the Assistant page: one key, each side
  // handling its own.
  'assistant.open#swap': 'Mod+Shift+A',
  // The strip's tabs by place, as a browser's; ⌘9 is the last (`tabs.showLast`).
  ...Object.fromEntries(TAB_SLOTS.map((slot, i) => [slot, `Mod+${i + 1}`])),
};

/** Every default binding: each command's own (`keys`), then the variants'. */
export const KEYMAP: Partial<Record<BindingId, string>> = {
  ...Object.fromEntries(
    (Object.keys(COMMANDS) as CommandId[]).flatMap((id) => {
      const keys = COMMANDS[id].keys;
      return keys ? [[id, keys]] : [];
    }),
  ),
  ...VARIANT_KEYS,
};

/**
 * Commands that share a binding on purpose: each works on its own page, so
 * a press runs the one the shown page handles (`commandsForKeyPress`).
 */
export const SHARED_KEYS: readonly (readonly CommandId[])[] = [
  ['issues.create', 'automation.new', 'assistant.new'],
  [
    'automation.delete',
    'assistant.deleteChat',
    'errors.deleteSelected',
    'captures.deleteSelected',
  ],
  // The Timesheet steps its range; an issue calendar moves a due date.
  ['timesheet.previous', 'issues.dueDateEarlier'],
  ['timesheet.next', 'issues.dueDateLater'],
  // ⌥⌘N: today, in a timeline and in the Timesheet.
  ['timeline.today', 'timesheet.today'],
  // A list page's row keys: Space and ⌘C on what that list holds.
  ['issues.peek', 'rules.toggle'],
  ['issues.copyKey', 'errors.copySelected', 'captures.copySelected'],
];

/** Whether two commands may share a binding (`SHARED_KEYS`). */
export function mayShareKey(a: CommandId, b: CommandId) {
  return SHARED_KEYS.some((group) => group.includes(a) && group.includes(b));
}

/**
 * Every list's view keys (Inbox, My work, an epic's issues,
 * as list or board): each runs them from its own key handler while it has
 * focus, on the row under the cursor or its selection.
 */
export const LIST_KEYS: readonly CommandId[] = [
  'list.toggleSelect',
  'list.clearSelection',
  'issues.peek',
  'issues.openInBrowser',
  'issues.copyKey',
  'issues.copyLink',
  'issues.changeStatus',
  'issues.changeAssignee',
  'issues.changePriority',
  'issues.changeLabels',
  'issues.changeEpic',
  'issues.assignToMe',
  'issues.addBlocker',
  'issues.addRelation',
];

/**
 * The shown issue's own keys while it has focus (its panel or page, no
 * field): its status, assignee, priority, labels; assign it to you.
 */
export const ISSUE_KEYS: readonly CommandId[] = [
  'issues.changeStatus',
  'issues.changeAssignee',
  'issues.changePriority',
  'issues.changeLabels',
  'issues.assignToMe',
];

/**
 * Bare letters for window-wide commands, while a list or an issue has
 * focus and no field does: C a new issue (⌘N everywhere). Not shown in
 * menus: the command's own binding is.
 */
export const FOCUS_KEYS: Partial<Record<CommandId, string>> = {
  'issues.create': 'C',
};

/**
 * `G` then a letter, while no field has focus: where it goes. Five work
 * pages; the sidebar, ⌘K and the Go menu reach them all (⌘1–9 are tabs).
 */
export const GO_KEYS: Partial<Record<CommandId, string>> = {
  'nav.inbox': 'I',
  'nav.myWork': 'M',
  'nav.timesheet': 'T',
  'nav.activity': 'A',
  'nav.releases': 'R',
};

/** How long after `G` its second letter still counts. */
export const GO_KEY_MS = 1200;

/** Bare keys that act window-wide while no field has focus: `/` Search. */
export const BARE_WINDOW_KEYS: Partial<Record<CommandId, string>> = {
  'search.open': '/',
};

/**
 * The keys bare letters replaced (Nov 2026), still bound for one release so
 * hands that learned them keep working. Never shown, never edited.
 */
export const LEGACY_KEYS: Partial<Record<CommandId, string>> = {
  'issues.changeStatus': 'Alt+S',
  'issues.changeAssignee': 'Alt+A',
  'issues.changePriority': 'Alt+P',
  'issues.assignToMe': 'Alt+Shift+A',
  'list.toggleSelect': 'Alt+X',
  'inbox.doneSelected': 'Alt+D',
  'inbox.snoozeSelected': 'Alt+Z',
  'inbox.toggleReadSelected': 'Alt+U',
  'issues.addRelation': 'Alt+L',
};

/**
 * A board's own view keys (My work's, an epic's), while one of its columns
 * has focus: ⇧← ⇧→ move the card under the cursor a column.
 */
export const BOARD_KEYS: readonly BindingId[] = COLUMN_STEPS;

/**
 * Triage's own view keys, while its list has focus: accept or dismiss the
 * suggestions of the row under the cursor, or of the selection
 * (docs/plans/triage-suggestions.md); ⇧⌥Y every row's.
 */
export const TRIAGE_KEYS: readonly CommandId[] = [
  'triage.acceptEpic',
  'triage.acceptAssignee',
  'triage.acceptSuggestions',
  'triage.dismissSuggestions',
  'triage.acceptAll',
];

/**
 * The people filter's view keys (an epic's page, a project's), while one of
 * its issue lists or boards has focus: ⌥M only mine. A view without the
 * filter leaves them alone.
 */
export const PEOPLE_KEYS: readonly CommandId[] = ['epics.onlyMine'];

/**
 * The list pages' view keys (Rules, Skills, Playbooks, Errors, Captures:
 * `useEntityListPage`), while their list has focus: Esc, then each page's
 * own on the row under the cursor (Space turns a rule on or off, ⌘C copies
 * an error's details or a screenshot).
 */
export const ENTITY_LIST_KEYS: readonly CommandId[] = [
  'list.clearSelection',
  'rules.toggle',
  'errors.copySelected',
  'captures.copySelected',
];

/** A thread's view keys, while it has focus: the entry under the cursor. */
export const THREAD_KEYS: readonly CommandId[] = ['comments.reply'];

/**
 * Keys that work window-wide on the issue the window shows (its page, or
 * the open panel's): list keys, Link to issue and Open in the default AI
 * app. ⌘C stays the list's: elsewhere it copies text.
 */
export const SHOWN_ISSUE_KEYS: readonly CommandId[] = [
  'issues.openInBrowser',
  'issues.copyLink',
  'issues.addRelation',
  'issues.openInAgent',
];

/**
 * The Inbox list's view keys: the lists' own, then its items'. It runs
 * these from its own key handler while it has focus, so their bindings need
 * no Mod (but never a bare letter). Every other command's needs Mod.
 */
export const INBOX_LIST_KEYS: readonly CommandId[] = [
  ...LIST_KEYS,
  'inbox.doneSelected',
  'inbox.dismissSelected',
  'inbox.snoozeSelected',
  'inbox.comment',
  'comments.reply',
  'inbox.toggleReadSelected',
  'inbox.markAllRead',
  'inbox.markAllUnread',
  'inbox.clearRead',
  'inbox.clearAll',
  'inbox.toggleSnoozed',
];

/** The Timesheet calendar's view keys, while it has focus. */
export const WEEK_KEYS: readonly CommandId[] = [
  'worklogs.delete',
  'timesheet.previous',
  'timesheet.next',
  'timesheet.today',
  'timesheet.showDay',
  'timesheet.showWeek',
  'timesheet.showMonth',
  'timesheet.acceptDraftsSelected',
  'timesheet.acceptAllDrafts',
  'timesheet.discardAllDrafts',
];

/**
 * An issue calendar's view keys, while it has focus: ⌥← ⌥→ move the due
 * date of the issue under the cursor.
 */
export const CALENDAR_KEYS: readonly CommandId[] = [
  'issues.dueDateEarlier',
  'issues.dueDateLater',
];

/** Overrides on top of KEYMAP: a binding, or null to unbind. */
export type ShortcutOverrides = Partial<Record<BindingId, string | null>>;

/** Command id (or variant) → binding, after the user's overrides. */
export type Keymap = Partial<Record<BindingId, string>>;

const effective = new WeakMap<ShortcutOverrides, Keymap>();

/**
 * KEYMAP with the user's overrides applied (null unbinds). Cached per
 * overrides object, so the same preferences give the same keymap.
 */
export function effectiveKeymap(overrides?: ShortcutOverrides): Keymap {
  if (!overrides) return KEYMAP;
  let keymap = effective.get(overrides);
  if (!keymap) {
    keymap = { ...KEYMAP };
    for (const [id, binding] of Object.entries(overrides) as [
      BindingId,
      string | null | undefined,
    ][]) {
      if (binding === null) delete keymap[id];
      // A bare letter only for a view key (a window-wide one saved so keeps
      // its default).
      else if (
        typeof binding === 'string' &&
        binding &&
        (!isLetterKey(binding) || isViewKey(id))
      )
        keymap[id] = binding;
    }
    effective.set(overrides, keymap);
  }
  return keymap;
}

/**
 * The overrides with one command set to `binding` (null unbinds). A binding
 * equal to the default drops the override instead.
 */
export function withShortcut(
  overrides: ShortcutOverrides,
  id: BindingId,
  binding: string | null,
): ShortcutOverrides {
  const next = { ...overrides };
  const fallback = KEYMAP[id] ?? null;
  const same =
    binding === null || fallback === null
      ? binding === fallback
      : sameBinding(binding, fallback);
  if (same) delete next[id];
  else next[id] = binding;
  return next;
}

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
  /** Where it was pressed: a bare letter never acts in a field. */
  target?: unknown;
  /** Physical key (KeyboardEvent.code); covers ⌥ changing `key` on macOS. */
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

const CODE_KEYS: Record<string, string> = {
  Space: 'space',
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

/** Whether the platform's Mod key (⌘ on macOS, Ctrl elsewhere) is held. */
export function isModPress(
  press: { metaKey: boolean; ctrlKey: boolean },
  platform: Platform,
) {
  return platform === 'macos' ? press.metaKey : press.ctrlKey;
}

export function matchesBinding(
  binding: string,
  press: KeyPress,
  platform: Platform,
) {
  const wanted = parse(binding);
  const mod = isModPress(press, platform);
  return (
    wanted.mod === mod &&
    wanted.alt === press.altKey &&
    wanted.shift === press.shiftKey &&
    (wanted.key === press.key.toLowerCase() ||
      wanted.key === keyFromCode(press.code))
  );
}

const EDITING_KEYS = new Set([
  'arrowup',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'backspace',
  'delete',
]);

/**
 * Whether a binding is a text-editing combo: ⌘/Ctrl or ⌥/Alt with an arrow,
 * Backspace or Delete (caret by word or line, delete word or line). A text
 * field needs these, so they never run a command while one has focus.
 */
export function isEditingBinding(binding: string) {
  const { mod, alt, key } = parse(binding);
  return (mod || alt) && EDITING_KEYS.has(key);
}

/** Whether a command's keys only work in the view that owns them. */
export function isViewKey(binding: BindingId) {
  const id = bindingCommand(binding);
  return (
    (INBOX_LIST_KEYS.includes(id) && !SHOWN_ISSUE_KEYS.includes(id)) ||
    BOARD_KEYS.includes(binding) ||
    ENTITY_LIST_KEYS.includes(id) ||
    TRIAGE_KEYS.includes(id) ||
    PEOPLE_KEYS.includes(id) ||
    THREAD_KEYS.includes(id) ||
    WEEK_KEYS.includes(id) ||
    CALENDAR_KEYS.includes(id)
  );
}

/**
 * Whether a key press is a view's key that reaches the shown page from
 * outside its view (`forwardToPage`). Never a bare key (⌫, Space): pressed
 * from there, it would land on a row nobody picked.
 */
export function isPageKeyPress(
  press: KeyPress,
  platform: Platform,
  keymap: Keymap,
) {
  if (!press.metaKey && !press.ctrlKey && !press.altKey && !press.shiftKey) {
    return false;
  }
  return Object.entries(keymap).some(
    ([id, binding]) =>
      !!binding &&
      isViewKey(id as BindingId) &&
      matchesBinding(binding, press, platform),
  );
}

/**
 * The window-wide commands bound to a key press, in keymap order: only
 * bindings with Mod, so they also apply while typing. View keys are left to
 * the view. While typing (`editing`), text-editing combos are left to the
 * field. More than one only for `SHARED_KEYS`: the window runs the one the
 * shown page handles.
 */
export function commandsForKeyPress(
  press: KeyPress,
  platform: Platform,
  keymap: Keymap,
  editing = false,
): BindingId[] {
  const found: BindingId[] = [];
  for (const [id, binding] of Object.entries(keymap)) {
    if (!binding || !parse(binding).mod) continue;
    if (isViewKey(id as BindingId)) continue;
    if (editing && isEditingBinding(binding)) continue;
    if (matchesBinding(binding, press, platform)) found.push(id as BindingId);
  }
  if (found.length > 0) return found;
  for (const { id, binding, platforms } of EXTRA_KEYS) {
    if (!platforms.includes(platform)) continue;
    if (matchesBinding(binding, press, platform)) return [id];
  }
  return [];
}

/** For a focused view: which of its own commands a key press runs, if any. */
export function viewCommandForKeyPress<T extends BindingId>(
  press: KeyPress,
  platform: Platform,
  ids: readonly T[],
  keymap: Keymap,
): T | undefined {
  const legacy = LEGACY_KEYS as Partial<Record<BindingId, string>>;
  const typing = isTypingTarget(press.target);
  const matches = (binding: string | undefined) =>
    !!binding &&
    // A bare letter is typing while a field has focus.
    !(typing && isLetterKey(binding)) &&
    matchesBinding(binding, press, platform);
  return ids.find((id) => matches(keymap[id]) || matches(legacy[id]));
}

/** What a list or an issue runs for `C` and the other `FOCUS_KEYS`. */
export function focusCommandForKeyPress(press: KeyPress, platform: Platform) {
  if (isTypingTarget(press.target)) return undefined;
  return (Object.entries(FOCUS_KEYS) as [CommandId, string][]).find(
    ([, binding]) => matchesBinding(binding, press, platform),
  )?.[0];
}

/**
 * A text field, or anything else the caret types into (duck-typed: shared
 * code has no DOM). Checked before a bare letter acts.
 */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as {
    isContentEditable?: boolean;
    tagName?: string;
    readOnly?: boolean;
    type?: string;
  };
  if (element.isContentEditable) return true;
  if (element.tagName === 'TEXTAREA') return !element.readOnly;
  if (element.tagName !== 'INPUT') return false;
  const nonText = ['button', 'checkbox', 'color', 'file', 'image', 'radio'];
  return !element.readOnly && !nonText.includes(element.type ?? 'text');
}

/**
 * A bare letter or digit, with or without ⇧ (`D`, `Shift+U`): what typing
 * presses, so only a view key's, and never while a field has focus.
 */
export function isLetterKey(binding: string) {
  const { mod, alt, key } = parse(binding);
  return !mod && !alt && /^[a-z0-9]$/.test(key);
}

/** Window-wide (has Mod), as opposed to a view key. */
export function isWindowWide(binding: string) {
  return parse(binding).mod;
}

/** Whether two bindings press the same keys (`Mod+k` and `Mod+K` do). */
export function sameBinding(a: string, b: string) {
  const x = parse(a);
  const y = parse(b);
  return (
    x.mod === y.mod && x.alt === y.alt && x.shift === y.shift && x.key === y.key
  );
}

const MODIFIER_KEYS = new Set([
  'Meta',
  'Control',
  'Alt',
  'AltGraph',
  'Shift',
  'CapsLock',
  'Fn',
  'OS',
]);

const capitalize = (key: string) =>
  key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);

/**
 * The binding a key press makes (`Mod+Shift+K`), for recording a shortcut.
 * Undefined for a lone modifier, or a modifier the syntax can't express
 * (Ctrl on macOS, the Windows key elsewhere).
 */
export function bindingFromKeyPress(press: KeyPress, platform: Platform) {
  if (MODIFIER_KEYS.has(press.key)) return undefined;
  if (platform === 'macos' ? press.ctrlKey : press.metaKey) return undefined;
  // Letters and digits as typed (follows the layout); else the physical key,
  // which ignores what ⌥ and ⇧ do to `key` (⇧1 is `1`, not `!`).
  const key = /^[a-z0-9]$/i.test(press.key)
    ? press.key
    : (keyFromCode(press.code) ?? (press.key === ' ' ? 'space' : press.key));
  if (!key || key === 'Dead' || key === 'Unidentified') return undefined;
  const mod = isModPress(press, platform);
  return [
    mod && 'Mod',
    press.altKey && 'Alt',
    press.shiftKey && 'Shift',
    capitalize(key),
  ]
    .filter((part): part is string => !!part)
    .join('+');
}

/** Electron accelerator names where they differ from `KeyboardEvent.key`. */
const ACCELERATOR_KEYS: Record<string, string> = {
  arrowup: 'Up',
  arrowdown: 'Down',
  arrowleft: 'Left',
  arrowright: 'Right',
  escape: 'Esc',
  '+': 'Plus',
};

/** Electron menu accelerator syntax. */
export function toAccelerator(binding: string) {
  const { mod, alt, shift, key } = parse(binding);
  return [
    mod && 'CmdOrCtrl',
    alt && 'Alt',
    shift && 'Shift',
    ACCELERATOR_KEYS[key] ?? capitalize(key),
  ]
    .filter((part): part is string => !!part)
    .join('+');
}

/** An Electron accelerator back as a binding (`CmdOrCtrl+Shift+C` → `Mod+Shift+C`). */
export function fromAccelerator(accelerator: string) {
  const parts = accelerator.split('+');
  const key = parts.pop() || '+';
  const named = Object.entries(ACCELERATOR_KEYS).find(
    ([, name]) => name.toLowerCase() === key.toLowerCase(),
  )?.[0];
  return [
    ...parts.map((part) =>
      /^(CmdOrCtrl|CommandOrControl|Cmd|Command|Ctrl|Control)$/i.test(part)
        ? 'Mod'
        : part,
    ),
    named ?? key,
  ].join('+');
}

/**
 * An Electron accelerator as the platform draws it (`Alt+Space`: `⌥Space`,
 * `Alt Space`). macOS's Control stays ⌃, which bindings have no word for.
 */
export function acceleratorLabel(
  accelerator: string,
  platform: Platform,
): string {
  const control = /(^|\+)Control\+/;
  if (platform === 'macos' && control.test(accelerator))
    return `⌃${acceleratorLabel(accelerator.replace(control, '$1'), platform)}`;
  return bindingLabel(fromAccelerator(accelerator), platform);
}

/** Named keys: macOS glyph, then the label elsewhere. */
const KEY_GLYPHS: Record<string, [string, string]> = {
  backspace: ['⌫', 'Backspace'],
  delete: ['⌦', 'Delete'],
  enter: ['↵', 'Enter'],
  escape: ['⎋', 'Esc'],
  tab: ['⇥', 'Tab'],
  space: ['Space', 'Space'],
  arrowup: ['↑', '↑'],
  arrowdown: ['↓', '↓'],
  arrowleft: ['←', '←'],
  arrowright: ['→', '→'],
};

/** The keys to press, one cap each: `['⇧', '⌘', 'C']`, `['Ctrl', 'Shift', 'C']`. */
export function bindingKeys(binding: string, platform: Platform) {
  const { mod, alt, shift, key } = parse(binding);
  const glyph =
    KEY_GLYPHS[key]?.[platform === 'macos' ? 0 : 1] ?? capitalize(key);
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

/** macOS's modifier glyphs, each a cap of its own in a label. */
const MAC_MODIFIERS = '⌃⌥⇧⌘';

/**
 * A shortcut's label (`bindingLabel`, `acceleratorLabel`) back into its
 * caps: `⇧⌘,` is `['⇧', '⌘', ',']`, `Ctrl Shift C` is `['Ctrl', 'Shift', 'C']`.
 */
export function labelKeys(label: string): string[] {
  const text = label.trim();
  if (!text) return [];
  if (/\s/.test(text) && text !== ' ') return text.split(/\s+/);
  const caps: string[] = [];
  let rest = text;
  while (rest.length > 1 && MAC_MODIFIERS.includes(rest[0])) {
    caps.push(rest[0]);
    rest = rest.slice(1);
  }
  return [...caps, rest];
}

/** The keys held down now: modifiers, and the others by name (`heldKeyName`). */
export interface HeldKeys {
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  /** Bindings' names for them: `c`, `,`, `enter`, `arrowup`, `space`. */
  keys: string[];
}

export const NO_KEYS_HELD: HeldKeys = {
  meta: false,
  ctrl: false,
  alt: false,
  shift: false,
  keys: [],
};

/**
 * A key pressed, by the name a binding gives it: its physical key first
 * (⇧ turns `,` into `<`, ⌥ `c` into `ç` on macOS), else what it types.
 */
export function heldKeyName(press: { key: string; code?: string }) {
  const named = keyFromCode(press.code);
  if (named) return named;
  return press.key === ' ' ? 'space' : press.key.toLowerCase();
}

/** Each modifier's caps, on every platform, and what holds it. */
const MODIFIER_CAPS: Record<string, keyof Omit<HeldKeys, 'keys'>> = {
  '⌘': 'meta',
  '⌃': 'ctrl',
  Ctrl: 'ctrl',
  '⌥': 'alt',
  Alt: 'alt',
  '⇧': 'shift',
  Shift: 'shift',
};

/** A cap's key by the name a binding gives it (`↵` and `Enter` are `enter`). */
function capKeyName(cap: string) {
  const named = Object.entries(KEY_GLYPHS).find(([, glyphs]) =>
    glyphs.includes(cap),
  )?.[0];
  return named ?? cap.toLowerCase();
}

/** Whether a cap's key is held now: `⌘` while ⌘ is, `,` while `,` is. */
export function capHeld(cap: string, held: HeldKeys) {
  const modifier = MODIFIER_CAPS[cap];
  if (modifier) return held[modifier];
  return held.keys.includes(capKeyName(cap));
}

/**
 * Copy with keys in it, each drawn for the platform: `{Mod+Z}` reads `⌘Z`
 * on macOS and `Ctrl Z` elsewhere (docs/copy.md › Platform text). Copy never
 * spells a key itself.
 */
export const keysIn = (text: string, platform: Platform) =>
  text.replace(/\{([^{}\s]+)\}/g, (_, binding: string) =>
    bindingLabel(binding, platform),
  );

/** Words and glyphs people type for a modifier. Ctrl is Mod: the syntax has no other. */
const QUERY_MODIFIERS: Record<string, 'mod' | 'alt' | 'shift'> = {
  mod: 'mod',
  cmd: 'mod',
  command: 'mod',
  meta: 'mod',
  ctrl: 'mod',
  control: 'mod',
  '⌘': 'mod',
  '⌃': 'mod',
  alt: 'alt',
  opt: 'alt',
  option: 'alt',
  '⌥': 'alt',
  shift: 'shift',
  '⇧': 'shift',
};

/** Other names a key goes by when typed: `up` for ArrowUp, `esc`, `return`. */
const QUERY_KEYS: Record<string, string> = {
  up: 'arrowup',
  down: 'arrowdown',
  left: 'arrowleft',
  right: 'arrowright',
  esc: 'escape',
  return: 'enter',
  del: 'delete',
  plus: '+',
};

/**
 * Whether a typed query names a binding's keys: `cmd k`, `⌘⇧K`, `ctrl+shift+p`,
 * `alt up`. Every modifier typed must be in the binding and the key, if typed,
 * must be its key; anything else in the query (a second key, a word) is no match.
 */
export function bindingMatchesQuery(
  binding: string,
  query: string,
  platform: Platform,
) {
  const tokens = query
    .toLowerCase()
    // Glyphs come glued together (⇧⌘K), so split them off as their own words.
    .replace(/([⌘⌃⌥⇧])/g, ' $1 ')
    .split(/[\s+]+/)
    .filter(Boolean);
  // The split drops `+`; a lone one, `cmd ++` or `cmd +` means the plus key
  // (but `cmd+` is still being typed).
  if (/(^|\s|\+)\+$/.test(query.trim())) tokens.push('+');
  if (tokens.length === 0) return false;
  const wanted = parse(binding);
  const glyph = KEY_GLYPHS[wanted.key]?.[platform === 'macos' ? 0 : 1];
  let key: string | undefined;
  for (const token of tokens) {
    const modifier = QUERY_MODIFIERS[token];
    if (modifier) {
      if (!wanted[modifier]) return false;
      continue;
    }
    if (key !== undefined) return false;
    key = token;
  }
  if (key === undefined) return true;
  return (
    key === wanted.key ||
    QUERY_KEYS[key] === wanted.key ||
    glyph?.toLowerCase() === key
  );
}
