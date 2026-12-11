// Settings › Keyboard as plain decisions: which commands take a
// shortcut, where they list, which keys they may have, and what a search
// shows. The renderer records keys and draws; the rules are here.

import { COMMANDS, type CommandId } from './commands';
import {
  bindingFromKeyPress,
  bindingKeys,
  bindingLabel,
  keysIn,
  bindingMatchesQuery,
  isEditingBinding,
  isLetterKey,
  isViewKey,
  isWindowWide,
  KEYMAP,
  mayShareKey,
  sameBinding,
  CALENDAR_KEYS,
  WEEK_KEYS,
  type KeyPress,
  ACCOUNT_SLOTS,
  COLUMN_STEPS,
  TAB_SLOTS,
  bindingCommand,
  variantTitle,
  type BindingId,
  type Keymap,
  SHARED_KEYS,
} from './keymap';
import { CALENDAR_LAYOUT_SHOWN } from './issue-calendar';
import { matchIn } from './text-match';
import type { Platform } from './window-frame';

export interface ShortcutGroup {
  title: string;
  note?: string;
  ids: BindingId[];
}

/** Commands that can take a shortcut: a default one, or a palette row that runs without params. */
function bindable(id: CommandId) {
  if (KEYMAP[id]) return true;
  const palette = COMMANDS[id].palette;
  return !!palette && !palette.entries && palette.appliesTo !== 'issue';
}

/** A calendar's view key: the Timesheet's, an issue calendar's. */
const onCalendar = (binding: BindingId) => {
  const id = bindingCommand(binding);
  return WEEK_KEYS.includes(id) || CALENDAR_KEYS.includes(id);
};

/** Every bindable command, grouped by id prefix, in catalog order. */
function groups(): ShortcutGroup[] {
  const everywhere: BindingId[] = [];
  const lists: BindingId[] = [];
  const rules: BindingId[] = [];
  const calendar: BindingId[] = [];
  const tabs: BindingId[] = [];
  for (const id of Object.keys(COMMANDS) as CommandId[]) {
    if (!bindable(id)) continue;
    // Show tab 1…8, then Last tab: ⌘1–⌘9, as a browser's.
    if (id === 'tabs.showLast') tabs.push(...TAB_SLOTS);
    if (onCalendar(id)) calendar.push(id);
    else if (id.startsWith('rules.') || id.startsWith('automation.'))
      rules.push(id);
    else if (id.startsWith('inbox.') || isViewKey(id)) lists.push(id);
    else if (id.startsWith('tabs.') || id === 'issues.openInTab') tabs.push(id);
    else everywhere.push(id);
    // Switch to account 1…9: one key each, none by default.
    if (id === 'accounts.add') everywhere.push(...ACCOUNT_SLOTS);
    // A board's card to the next or previous column: a key each.
    if (id === 'issues.moveToColumn') lists.push(...COLUMN_STEPS);
    // The chat to its other size: a key of its own.
    if (id === 'assistant.open') everywhere.push('assistant.open#swap');
  }
  return [
    { title: 'Everywhere', ids: everywhere },
    {
      title: 'Lists and Inbox',
      note: 'They work while a list or board has focus: Inbox, My work, an epic’s issues. Done, Snooze and the rest of Inbox’s only there. {Mod+Enter} and {Mod+Shift+C} also work on the issue shown, Reply on an issue’s Comments.',
      ids: lists,
    },
    {
      title: 'Tabs',
      note: 'They act on the tab strip: the shown tab, or a new one.',
      ids: tabs,
    },
    {
      title: 'Automation',
      note: 'On the Automation page: Rules, Playbooks and Skills, each on the list shown.',
      ids: rules,
    },
    {
      title: CALENDAR_LAYOUT_SHOWN ? 'Calendars' : 'Timesheet',
      note: CALENDAR_LAYOUT_SHOWN
        ? 'While a calendar has focus: the Timesheet’s, or an issue list shown as a calendar, where {Alt+ArrowLeft} {Alt+ArrowRight} move the due date of the issue under the cursor.'
        : 'While the Timesheet’s calendar has focus.',
      ids: calendar,
    },
  ];
}

export const SHORTCUT_GROUPS = groups();

/** Row titles where the catalog's reads wrong out of its menu. */
const LABELS: Partial<Record<CommandId, string>> = {
  'comments.reply': 'Reply to comment',
  'comments.attachFile': 'Add file to comment',
  'view.displayOptions': 'View options',
  'timesheet.previous': 'Previous week or month',
  'timesheet.next': 'Next week or month',
  'issues.dueDateEarlier': 'Due date a day earlier',
  'issues.dueDateLater': 'Due date a day later',
  // One for each Automation list, on the one shown.
  'automation.new': 'New rule, playbook or skill',
  'automation.duplicate': 'Duplicate',
  'automation.delete': 'Delete',
  'automation.save': 'Save',
};

export function shortcutLabel(binding: BindingId) {
  const variant = variantTitle(binding);
  if (variant) return variant;
  const id = binding as CommandId;
  return (
    LABELS[id] ??
    (COMMANDS[id].palette?.title ?? COMMANDS[id].title).replace(/…$/, '')
  );
}

/** Keys the app or the OS already uses, and what for. */
const RESERVED: { bindings: string[]; use: string }[] = [
  {
    bindings: ['Mod+C', 'Mod+V', 'Mod+X', 'Mod+A'],
    use: 'copy, paste and select all',
  },
  {
    bindings: ['Mod+Q'],
    use: 'quitting',
  },
  {
    bindings: [
      'ArrowUp',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'Shift+ArrowUp',
      'Shift+ArrowDown',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'Enter',
      'Shift+F10',
    ],
    use: 'moving and selecting in lists',
  },
];

/** Why a binding can't be saved for this command, if it can't. */
export function bindingProblem(
  binding: string,
  id: BindingId,
  platform: Platform,
) {
  const label = bindingLabel(binding, platform);
  const reserved = RESERVED.find(({ bindings }) =>
    bindings.some((other) => sameBinding(other, binding)),
  );
  // A command's own default may be recorded again (⌘C for Copy Key: a list
  // key, so copying text works everywhere else).
  const fallback = KEYMAP[id];
  const own = !!fallback && sameBinding(fallback, binding);
  if (reserved && !own) return `${label} is used for ${reserved.use}.`;
  // Caret and delete combos in text fields. A default that is one (⌘⌫ for
  // Delete Rule) may be recorded again; it only acts outside text fields.
  if (isEditingBinding(binding) && !own) {
    return `${label} is used for moving the caret and deleting text.`;
  }
  // A letter on its own is typing: only a list's or an issue's key may be
  // one, and it never acts while a field has focus.
  if (isLetterKey(binding) && !isViewKey(id)) {
    const mod = bindingKeys('Mod+A', platform)[0];
    return `Add ${mod}: a letter on its own only works in a list or on an issue.`;
  }
  // Window-wide keys need Mod, so a stray letter never runs a command; a
  // view key only acts while a list has focus, so ⌥ or ⇧ with a key will do.
  if (!isViewKey(id) && !isWindowWide(binding)) {
    const mod = bindingKeys('Mod+A', platform)[0];
    return `Add ${mod}: shortcuts that work everywhere need it, so typing never runs a command. Keys without it only work in Lists, Inbox and the Timesheet.`;
  }
  return undefined;
}

/** Where a key acts: window-wide, in a list, or in the Timesheet. */
const keyScope = (id: BindingId) =>
  onCalendar(id) ? 'week' : isViewKey(id) ? 'list' : 'window';

/**
 * The command that already has these keys. Keys clash within one scope
 * (window-wide, a list's, the Timesheet's), unless the commands share them
 * on purpose (⌘N, ⌘R). Several that share them among themselves are named
 * by the one first in their group (`SHARED_KEYS`): ⌘C is Copy key's.
 */
export function bindingClash(keymap: Keymap, id: BindingId, binding: string) {
  const clashing = (Object.keys(keymap) as BindingId[]).filter((other) => {
    const theirs = keymap[other];
    return (
      other !== id &&
      !!theirs &&
      sameBinding(theirs, binding) &&
      keyScope(other) === keyScope(id) &&
      !mayShareKey(bindingCommand(id), bindingCommand(other))
    );
  });
  const group = SHARED_KEYS.find((one) =>
    clashing.some((other) => one.includes(bindingCommand(other))),
  );
  return (
    clashing.find((other) => group?.[0] === bindingCommand(other)) ??
    clashing[0]
  );
}

/**
 * What a key press means to a keys recorder: bare Esc cancels, Tab passes
 * on (focus moves), bare Backspace / Delete clears, else the keys pressed
 * (none for a modifier on its own).
 */
export function readRecorderKey(
  event: KeyPress,
  platform: Platform,
): 'cancel' | 'pass' | 'clear' | { binding?: string } {
  const bare =
    !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey;
  if (bare && event.key === 'Escape') return 'cancel';
  if (event.key === 'Tab' && !event.metaKey && !event.ctrlKey && !event.altKey)
    return 'pass';
  if (bare && (event.key === 'Backspace' || event.key === 'Delete'))
    return 'clear';
  return { binding: bindingFromKeyPress(event, platform) };
}

/** A recording in progress, or one waiting on the user. */
export interface ShortcutRecording {
  id: BindingId;
  /** The keys pressed, once there are any. */
  binding?: string;
  /** The keys break a rule (shown inline); try again. */
  problem?: string;
  /** Another command has these keys; save only after Replace. */
  clash?: BindingId;
}

/** What a key press does to a row that's recording. */
export type RecordStep =
  | { kind: 'cancel' }
  /** Left to the browser: Tab moves on, and a clash waits for its buttons. */
  | { kind: 'ignore' }
  | { kind: 'clear' }
  /** A modifier on its own: keep waiting. */
  | { kind: 'wait' }
  /** Keys that break a rule, shown on the row. */
  | { kind: 'refuse'; binding: string; problem: string }
  | { kind: 'bind'; binding: string };

export function recordStep(
  event: KeyPress,
  { id, clash }: ShortcutRecording,
  platform: Platform,
): RecordStep {
  const key = readRecorderKey(event, platform);
  if (key === 'cancel') return { kind: 'cancel' };
  if (clash || key === 'pass') return { kind: 'ignore' };
  if (key === 'clear') return { kind: 'clear' };
  const { binding } = key;
  if (!binding) return { kind: 'wait' };
  const problem = bindingProblem(binding, id, platform);
  return problem
    ? { kind: 'refuse', binding, problem }
    : { kind: 'bind', binding };
}

/** What Settings' search looks for: text, or a key press. */
export interface ShortcutSearch {
  query: string;
  /** Searching by a key press, and the one pressed. */
  byKeys: { binding?: string } | null;
}

/** Whether a command is shown, and the searched run of its title. */
function foundIn(
  id: BindingId,
  { query, byKeys }: ShortcutSearch,
  keymap: Keymap,
  platform: Platform,
): { match?: [number, number] } | null {
  const binding = keymap[id];
  if (byKeys) {
    if (!byKeys.binding) return {};
    return binding && sameBinding(binding, byKeys.binding) ? {} : null;
  }
  const q = query.trim();
  if (!q) return {};
  const match = matchIn(shortcutLabel(id), q);
  if (match) return { match };
  return binding && bindingMatchesQuery(binding, q, platform) ? {} : null;
}

/** The groups with something to show, and each command's searched run. */
export function shownShortcutGroups(
  search: ShortcutSearch,
  keymap: Keymap,
  platform: Platform,
) {
  return SHORTCUT_GROUPS.map((group) => ({
    ...group,
    note: group.note && keysIn(group.note, platform),
    rows: group.ids.flatMap((id) => {
      const hit = foundIn(id, search, keymap, platform);
      return hit ? [{ id, match: hit.match }] : [];
    }),
  })).filter((group) => group.rows.length > 0);
}
