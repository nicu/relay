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

import type { CommandId, CommandParams } from './commands';
import { CALENDAR_LAYOUT_SHOWN } from './issue-calendar';
import type { Platform } from './window-frame';

/** Switch to account 1…9: `accounts.switchTo { n }`'s keys. */
export type AccountSlot =
  `accounts.switchTo#${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9}`;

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
export type BindingId = CommandId | AccountSlot | ColumnStep | ChatSize;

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
  return `Switch to account ${id.slice(at + 1)}`;
}

export const KEYMAP: Partial<Record<BindingId, string>> = {
  // Also undo / redo the text edit while typing (handled in main).
  'app.undo': 'Mod+Z',
  'app.redo': 'Mod+Shift+Z',
  'view.toggleSidebar': 'Mod+\\',
  'view.toggleSidebarClosed': 'Mod+Alt+Shift+\\',
  'view.toggleSidePanel': 'Mod+I',
  'view.focusSearch': 'Mod+K',
  // The Search page: issues, comments, decisions.
  'search.open': 'Mod+Shift+K',
  'settings.open': 'Mod+,',
  // Back and forward in the shown tab; Recently viewed, any page.
  'nav.back': 'Mod+[',
  'nav.forward': 'Mod+]',
  'nav.recent': 'Mod+Shift+H',
  // The pages: the sidebar's in its order, then the ones reached elsewhere.
  // The work pages, in the sidebar's order (shared/pages.ts › WORK_PAGES).
  'nav.inbox': 'Mod+1',
  'nav.myWork': 'Mod+2',
  'nav.triage': 'Mod+3',
  'nav.timesheet': 'Mod+4',
  'nav.activity': 'Mod+5',
  'nav.releases': 'Mod+6',
  'nav.assistant': 'Mod+7',
  // Accounts have no keys of their own (Switch to Account 1…9 can be given
  // one in Settings › Keyboard): ⌘1… may go to tabs.
  // ⇧⌘G is find's previous match, as everywhere.
  'timesheet.generate': 'Mod+Alt+G',
  'standup.copy': 'Mod+Shift+S',
  // Proposed changes waiting for review (the title bar's `N to review`).
  'changes.review': 'Mod+Alt+A',
  'view.quickOpen': 'Mod+P',
  // ⌘W closes the shown tab, as in a browser; ⇧⌘W the window.
  'window.close': 'Mod+Shift+W',
  'tabs.close': 'Mod+W',
  'tabs.next': 'Mod+Shift+]',
  'tabs.previous': 'Mod+Shift+[',
  'tabs.new': 'Mod+T',
  'tabs.reopen': 'Mod+Shift+T',
  'issues.openInTab': 'Mod+Alt+Enter',
  // ⌘N: the page's New (an issue, a rule on Rules, a skill on Skills, a
  // conversation on the Assistant page).
  'issues.create': 'Mod+N',
  'rules.new': 'Mod+N',
  'skills.new': 'Mod+N',
  'playbooks.new': 'Mod+N',
  'assistant.new': 'Mod+N',
  // ⌘R: run again: what's shown, read again from Jira.
  'view.refresh': 'Mod+R',
  // ⌘F: find in the page, on every page; ⌘G its next match, ⇧⌘G the
  // previous (⇧↵ in the bar too).
  'page.find': 'Mod+F',
  'page.findNext': 'Mod+G',
  'page.findPrevious': 'Mod+Shift+G',
  // ⌥⌘F: the page's own search or filter (an epic's people, the chats).
  'epics.choosePeople': 'Mod+Alt+F',
  'assistant.find': 'Mod+Alt+F',
  'epics.onlyMine': 'Alt+M',
  'issues.addFilter': 'Mod+Shift+F',
  // The issue the window shows (its page, or the open panel's).
  'worklogs.log': 'Mod+Shift+L',
  'issues.attachFile': 'Mod+Shift+U',
  'comments.attachFile': 'Mod+Alt+U',
  'tabs.togglePin': 'Mod+Alt+P',
  // A page's right panel (an epic's, the Timesheet's), by its panes'
  // order: the page's own, then the selected issue.
  // An issue list's layout, by the view's name.
  'issues.showList': 'Mod+Alt+L',
  'issues.showBoard': 'Mod+Alt+B',
  'issues.showTimeline': 'Mod+Alt+T',
  // The Timeline's Gantt: ⌥⌘= / ⌥⌘− / ⌥⌘0 zoom the chart.
  'timeline.zoomIn': 'Mod+Alt+=',
  'timeline.zoomOut': 'Mod+Alt+-',
  'timeline.zoomFit': 'Mod+Alt+0',
  'timeline.today': 'Mod+Alt+N',
  // An issue view's ordering, ascending or descending.
  'issues.toggleSortDirection': 'Mod+Shift+O',
  // An issue's Comments and Activity, newest or oldest first.
  'issues.toggleThreadOrder': 'Mod+Alt+O',
  'issues.toggleOwnWorklogs': 'Mod+Alt+Y',
  // View keys of every list (Inbox, issue lists and boards), handled by
  // the list with focus: the row under the cursor, or the selection. Open
  // in browser and Copy link also work on the issue the window shows.
  'list.toggleSelect': 'X',
  'list.clearSelection': 'Escape',
  'issues.peek': 'Space',
  'issues.openInBrowser': 'Mod+Enter',
  'issues.copyKey': 'Mod+C',
  'issues.copyLink': 'Mod+Shift+C',
  // A row's (or the shown issue's) fields, by their letter.
  'issues.changeStatus': 'S',
  'issues.changeAssignee': 'A',
  'issues.changePriority': 'P',
  'issues.changeLabels': 'L',
  'issues.changeEpic': 'Alt+E',
  // Picking work up (a project's Unclaimed): the row, or the selection.
  'issues.assignToMe': 'I',
  'issues.addBlocker': 'Alt+B',
  // Link the issue shown to another, from anywhere.
  'issues.addRelation': 'Mod+L',
  // The comment under a thread's cursor, or the one an Inbox row is about.
  'comments.reply': 'Alt+R',
  // A board's: the card under the cursor a column on.
  'issues.moveToColumn#next': 'Shift+ArrowRight',
  'issues.moveToColumn#previous': 'Shift+ArrowLeft',
  // View keys: the inbox list handles them while it has focus. They act on
  // its ticked rows, else the open item. ⇧ is the same on all of them.
  'inbox.markAllRead': 'Alt+Shift+U',
  'inbox.clearRead': 'Mod+Alt+Backspace',
  'inbox.doneSelected': 'E',
  'inbox.snoozeSelected': 'H',
  'inbox.dismissSelected': 'Alt+N',
  'inbox.comment': 'Alt+C',
  'inbox.toggleReadSelected': 'U',
  // View keys of the Timesheet: handled by its calendar while it has focus.
  'worklogs.delete': 'Backspace',
  'timesheet.previous': 'Alt+ArrowLeft',
  'timesheet.next': 'Alt+ArrowRight',
  'timesheet.today': 'Mod+Alt+N',
  'timesheet.showDay': 'Mod+Alt+E',
  'timesheet.showWeek': 'Mod+Alt+W',
  'timesheet.showMonth': 'Mod+Alt+M',
  'timesheet.acceptDraftsSelected': 'Alt+A',
  'timesheet.acceptAllDrafts': 'Alt+Shift+A',
  'timesheet.discardAllDrafts': 'Mod+Alt+Shift+Backspace',
  // The Rules page: handled by the rules page while it is open.
  'rules.save': 'Mod+S',
  'rules.duplicate': 'Mod+D',
  'rules.delete': 'Mod+Backspace',
  'errors.deleteSelected': 'Mod+Backspace',
  'captures.deleteSelected': 'Mod+Backspace',
  // The list pages' row keys (`ENTITY_LIST_KEYS`): view keys, run by the
  // page's list on the row under its cursor.
  'rules.toggle': 'Space',
  'errors.copySelected': 'Mod+C',
  'captures.copySelected': 'Mod+C',
  // Assistant › Skills: handled by the Skills page while it is open.
  'skills.duplicate': 'Mod+D',
  'skills.delete': 'Mod+Backspace',
  'skills.save': 'Mod+S',
  'playbooks.duplicate': 'Mod+D',
  'playbooks.delete': 'Mod+Backspace',
  'playbooks.saveDraft': 'Mod+S',
  // The Assistant page: the open conversation; its list of chats, beside
  // ⌘\ (sidebar) and ⌥⌘\ (right panel). Not ⌥⌘H: macOS's Hide Others.
  'assistant.deleteChat': 'Mod+Backspace',
  'assistant.toggleHistory': 'Mod+Shift+\\',
  // The shown conversation (an issue's Assistant tab, the Assistant page):
  // its newest waiting draft, its newest answer, its turn.
  'assistant.applyReplyDraftSelected': 'Mod+Shift+Enter',
  'assistant.editReplyDraftSelected': 'Mod+Shift+E',
  'assistant.discardReplyDraftSelected': 'Mod+Shift+Backspace',
  'assistant.regenerateSelected': 'Mod+Alt+R',
  'assistant.stopSelected': 'Mod+.',
  // The window's floating chat: shown or folded into its tab. ⇧⌘J is Open
  // in AI app.
  'assistant.open': 'Mod+J',
  'issues.openInAgent': 'Mod+Shift+J',
  // The chat between floating and the Assistant page: one key, each side
  // handling its own.
  'assistant.open#swap': 'Mod+Shift+A',
  // The Calendar layout's, while it's offered (CALENDAR_LAYOUT_SHOWN): ⌥⌘C,
  // and ⌥← ⌥→ on the issue under its cursor.
  ...(CALENDAR_LAYOUT_SHOWN
    ? {
        'issues.showCalendar': 'Mod+Alt+C',
        'issues.dueDateEarlier': 'Alt+ArrowLeft',
        'issues.dueDateLater': 'Alt+ArrowRight',
      }
    : {}),
  // Triage's view keys (TRIAGE_KEYS): a row's suggestions, or the
  // selection's; ⇧⌥Y every row's.
  'triage.acceptEpic': 'Alt+Shift+E',
  'triage.acceptAssignee': 'Alt+Shift+O',
  'triage.acceptSuggestions': 'Alt+Y',
  'triage.dismissSuggestions': 'Alt+Shift+D',
  'triage.acceptAll': 'Alt+Shift+Y',
  // A project's shown release (release readiness): its selected issues to
  // the next release or into this one, reopen one, copy its notes.
  'releases.moveToNextSelected': 'Mod+Alt+V',
  'releases.addSelected': 'Mod+Alt+Shift+V',
  'releases.reopenSelected': 'Mod+Alt+Shift+O',
  'releases.copyNotesSelected': 'Mod+Alt+Shift+L',
};

/**
 * Commands that share a binding on purpose: each works on its own page, so
 * a press runs the one the shown page handles (`commandsForKeyPress`).
 */
export const SHARED_KEYS: readonly (readonly CommandId[])[] = [
  [
    'issues.create',
    'rules.new',
    'skills.new',
    'playbooks.new',
    'assistant.new',
  ],
  ['epics.choosePeople', 'assistant.find'],
  ['rules.save', 'skills.save', 'playbooks.saveDraft'],
  ['rules.duplicate', 'skills.duplicate', 'playbooks.duplicate'],
  [
    'rules.delete',
    'skills.delete',
    'playbooks.delete',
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
 * `G` then a letter, while no field has focus: where it goes. The first
 * five work pages; ⌘1–9 reach all of them.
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
