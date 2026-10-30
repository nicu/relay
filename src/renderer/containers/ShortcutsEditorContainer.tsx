import { useRef, useState, type KeyboardEvent } from 'react';
import { COMMANDS, type CommandId } from '../../shared/commands';
import {
  bindingFromKeyPress,
  bindingKeys,
  bindingLabel,
  bindingMatchesQuery,
  isEditingBinding,
  isLetterKey,
  isViewKey,
  isWindowWide,
  KEYMAP,
  mayShareKey,
  sameBinding,
  WEEK_KEYS,
  withShortcut,
  type KeyPress,
  type ShortcutOverrides,
} from '../../shared/keymap';
import type { Platform } from '../../shared/window-frame';
import { matchIn } from '../../shared/text-match';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ShortcutsEditorLayout } from '../layouts/ShortcutsEditorLayout';
import { ShortcutGroupPresenter } from '../presenters/ShortcutGroupPresenter';
import {
  ShortcutRowPresenter,
  type ShortcutRowView,
} from '../presenters/ShortcutRowPresenter';
import { Button, SearchField, SettingsEmpty, ToolButton } from '../primitives';

/**
 * Where a binding works. `window`: anywhere in the window, so it needs Mod
 * (a stray letter must never run a command). `view`: only while a list
 * (Inbox, an issue list or board) has focus, so ⌥ or ⇧ with a key is
 * enough. A bare letter is never a shortcut (`isLetterKey`).
 */
type Scope = 'window' | 'view';

interface Group {
  title: string;
  note?: string;
  ids: CommandId[];
}

/** Commands that can take a shortcut: a default one, or a palette row that runs without params. */
function bindable(id: CommandId) {
  if (KEYMAP[id]) return true;
  const palette = COMMANDS[id].palette;
  return !!palette && !palette.entries && palette.appliesTo !== 'issue';
}

/** Every bindable command, grouped by id prefix, in catalog order. */
function groups(): Group[] {
  const everywhere: CommandId[] = [];
  const lists: CommandId[] = [];
  const rules: CommandId[] = [];
  const calendar: CommandId[] = [];
  const tabs: CommandId[] = [];
  for (const id of Object.keys(COMMANDS) as CommandId[]) {
    if (!bindable(id)) continue;
    if (id.startsWith('week.') || WEEK_KEYS.includes(id)) calendar.push(id);
    else if (id.startsWith('rules.')) rules.push(id);
    else if (id.startsWith('inbox.') || isViewKey(id)) lists.push(id);
    else if (id.startsWith('tabs.') || id.startsWith('issue.')) tabs.push(id);
    else everywhere.push(id);
  }
  return [
    { title: 'Everywhere', ids: everywhere },
    {
      title: 'Lists and Inbox',
      note: 'They work while a list or board has focus: Inbox, My work, an epic’s issues. Done, Snooze and the rest of Inbox’s only there. ⌘↵ and ⇧⌘C also work on the issue shown, Reply on an issue’s Comments.',
      ids: lists,
    },
    {
      title: 'Issue tabs',
      note: 'They act on the shown issue and its group.',
      ids: tabs,
    },
    { title: 'Rules', note: 'On the Rules page.', ids: rules },
    {
      title: 'Timesheet',
      note: 'While the Timesheet’s calendar has focus.',
      ids: calendar,
    },
  ];
}

const GROUPS = groups();

const scopeOf = (id: CommandId): Scope => (isViewKey(id) ? 'view' : 'window');

/** Where a key acts: window-wide, in a list, or in the Timesheet. */
const keyScope = (id: CommandId) =>
  WEEK_KEYS.includes(id) ? 'week' : isViewKey(id) ? 'list' : 'window';

/** Row titles where the catalog's reads wrong out of its menu. */
const LABELS: Partial<Record<CommandId, string>> = {
  'comment.reply': 'Reply to Comment',
  'comment.attachFile': 'Add File to Comment',
  'issues.toggleDisplayOptions': 'Issue View Options',
  'week.previous': 'Previous Week or Month',
  'week.next': 'Next Week or Month',
  'week.toggleDisplayOptions': 'View Options',
};

const labelOf = (id: CommandId) =>
  LABELS[id] ??
  (COMMANDS[id].palette?.title ?? COMMANDS[id].title).replace(/…$/, '');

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
function problemWith(binding: string, id: CommandId, platform: Platform) {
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
  if (isLetterKey(binding)) {
    const alt = platform === 'macos' ? '⌥' : 'Alt';
    return `Add ${alt} or another modifier: a key on its own is typing, never a shortcut.`;
  }
  const scope = scopeOf(id);
  if (scope === 'window' && !isWindowWide(binding)) {
    const mod = platform === 'macos' ? '⌘' : 'Ctrl';
    return `Add ${mod}: shortcuts that work everywhere need it, so typing never runs a command. Keys without it only work in Lists, Inbox and the Timesheet.`;
  }
  return undefined;
}

/**
 * What a key press means to a keys recorder: bare Esc cancels, Tab passes
 * on (focus moves), bare Backspace / Delete clears, else the keys pressed
 * (none for a modifier on its own).
 */
function readRecorderKey(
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
interface Recording {
  id: CommandId;
  /** The keys pressed, once there are any. */
  binding?: string;
  /** The keys break a rule (shown inline); try again. */
  problem?: string;
  /** Another command has these keys; save only after Replace. */
  clash?: CommandId;
}

/**
 * Settings → Keyboard shortcuts: every bindable command, grouped, with its
 * keys. Click the keys to record new ones; Esc cancels, Backspace / Delete
 * unbinds. A clash must be confirmed (it unbinds the other command).
 * Overrides live in the `shortcuts` preference.
 *
 * The search matches titles and keys typed as text (`cmd k`, `⌘⇧K`); with
 * Record keys on, it takes a key press instead and shows only its command.
 */
export function ShortcutsEditorContainer() {
  const { platform, keymap } = usePlatform();
  const overrides: ShortcutOverrides =
    useStore('app.preferences')?.shortcuts ?? {};
  const [recording, setRecording] = useState<Recording | null>(null);
  const [query, setQuery] = useState('');
  /** Searching by a key press, and the one pressed. */
  const [byKeys, setByKeys] = useState<{ binding?: string } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const save = (next: ShortcutOverrides) =>
    void runCommand('settings.set', { key: 'shortcuts', value: next });

  // Keys clash within one scope (window-wide, a list's, the Timesheet's),
  // unless the commands share them on purpose (⌘N, ⌘R).
  const clashFor = (id: CommandId, binding: string) =>
    (Object.keys(keymap) as CommandId[]).find((other) => {
      const theirs = keymap[other];
      return (
        other !== id &&
        !!theirs &&
        sameBinding(theirs, binding) &&
        keyScope(other) === keyScope(id) &&
        !mayShareKey(id, other)
      );
    });

  /** Saves a binding unless it clashes; then asks first. */
  const apply = (id: CommandId, binding: string) => {
    const clash = clashFor(id, binding);
    if (clash) {
      setRecording({ id, binding, clash });
      return;
    }
    setRecording(null);
    save(withShortcut(overrides, id, binding));
  };

  const replace = (id: CommandId, binding: string, other: CommandId) => {
    setRecording(null);
    save(withShortcut(withShortcut(overrides, other, null), id, binding));
  };

  const reset = (id: CommandId) => {
    const fallback = KEYMAP[id];
    if (fallback) apply(id, fallback);
    else {
      setRecording(null);
      save(withShortcut(overrides, id, null));
    }
  };

  const onKeyDown = (
    id: CommandId,
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (recording?.id !== id) return;
    const key = readRecorderKey(event, platform);
    // Esc cancels the recording only; the next Esc closes Settings.
    if (key === 'cancel') {
      event.preventDefault();
      event.stopPropagation();
      setRecording(null);
      return;
    }
    if (recording.clash) return;
    // Tab moves on (the blur cancels), so the keyboard never gets stuck here.
    if (key === 'pass') return;
    // Keys being recorded never reach the window keymap or the modal.
    event.preventDefault();
    event.stopPropagation();
    if (key === 'clear') {
      setRecording(null);
      save(withShortcut(overrides, id, null));
      return;
    }
    const { binding } = key;
    if (!binding) return; // A modifier on its own: keep waiting.
    const problem = problemWith(binding, id, platform);
    if (problem) {
      setRecording({ id, binding, problem });
      return;
    }
    apply(id, binding);
  };

  const backspace = platform === 'macos' ? '⌫' : 'Backspace';

  const toggleByKeys = () => {
    // Leaving keeps the keys as a text search, so the list stays as it is.
    if (byKeys)
      setQuery(byKeys.binding ? bindingLabel(byKeys.binding, platform) : '');
    setByKeys(byKeys ? null : {});
    searchRef.current?.focus();
  };

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const key = readRecorderKey(event, platform);
    // Esc clears the search, or leaves Record keys; the next Esc closes Settings.
    if (key === 'cancel') {
      if (!byKeys && !query) return;
      event.preventDefault();
      event.stopPropagation();
      if (byKeys) toggleByKeys();
      else setQuery('');
      return;
    }
    if (!byKeys || key === 'pass') return;
    // Keys searched for never reach the window keymap or the modal.
    event.preventDefault();
    event.stopPropagation();
    if (key === 'clear') {
      setByKeys({});
      return;
    }
    if (key.binding) setByKeys({ binding: key.binding });
  };

  /** Whether a command is shown, and the searched run of its title. */
  const found = (id: CommandId): { match?: [number, number] } | null => {
    const binding = keymap[id];
    if (byKeys) {
      if (!byKeys.binding) return {};
      return binding && sameBinding(binding, byKeys.binding) ? {} : null;
    }
    const q = query.trim();
    if (!q) return {};
    const match = matchIn(labelOf(id), q);
    if (match) return { match };
    return binding && bindingMatchesQuery(binding, q, platform) ? {} : null;
  };

  const rowView = (
    id: CommandId,
    match: [number, number] | undefined,
  ): ShortcutRowView => {
    const label = labelOf(id);
    const active = recording?.id === id ? recording : null;
    const binding = active?.binding ?? keymap[id];
    const keys = binding ? bindingKeys(binding, platform) : [];
    let message: string | undefined;
    if (active?.clash) {
      message = `Already used by ${labelOf(active.clash)}. Replace it?`;
    } else if (active?.problem) {
      message = active.problem;
    } else if (active) {
      message = `Press the new keys. Esc cancels, ${backspace} removes the shortcut.`;
    }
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
      message,
      recording: !!active && !active.clash,
      changed: Object.hasOwn(overrides, id),
      clash:
        active?.clash && active.binding
          ? {
              onReplace: () =>
                replace(
                  id,
                  active.binding as string,
                  active.clash as CommandId,
                ),
              onCancel: () => setRecording(null),
            }
          : undefined,
    };
  };

  const shown = GROUPS.map((group) => ({
    ...group,
    rows: group.ids.flatMap((id) => {
      const hit = found(id);
      return hit ? [{ id, match: hit.match }] : [];
    }),
  })).filter((group) => group.rows.length > 0);

  return (
    <ShortcutsEditorLayout
      search={
        <SearchField
          ref={searchRef}
          label="Search shortcuts"
          placeholder={
            byKeys
              ? 'Press keys to find their command…'
              : 'Search by name or keys'
          }
          value={
            byKeys?.binding
              ? bindingLabel(byKeys.binding, platform)
              : byKeys
                ? ''
                : query
          }
          onChange={setQuery}
          onKeyDown={onSearchKeyDown}
          recording={!!byKeys}
          trailing={
            <ToolButton
              icon="keyboard"
              label="Record keys"
              size="sm"
              pressed={!!byKeys}
              onClick={toggleByKeys}
            />
          }
        />
      }
      groups={
        shown.length > 0 ? (
          shown.map((group) => (
            <ShortcutGroupPresenter
              key={group.title}
              title={group.title}
              note={group.note}
            >
              {group.rows.map(({ id, match }) => (
                <ShortcutRowPresenter
                  key={id}
                  row={rowView(id, match)}
                  onRecord={() => setRecording({ id })}
                  onKeyDown={(event) => onKeyDown(id, event)}
                  onBlur={() => {
                    // A clash waits for Replace / Cancel, which takes focus.
                    if (recording?.id === id && !recording.clash)
                      setRecording(null);
                  }}
                  onReset={() => reset(id)}
                />
              ))}
            </ShortcutGroupPresenter>
          ))
        ) : (
          <SettingsEmpty
            title="No shortcuts found"
            note={
              byKeys
                ? 'No command uses these keys.'
                : `Try a command name, or keys like ${bindingLabel('Mod+K', platform)}.`
            }
          />
        )
      }
      footer={
        <Button
          size="control"
          variant="raised"
          disabled={Object.keys(overrides).length === 0}
          onClick={() => {
            setRecording(null);
            save({});
          }}
        >
          Reset all shortcuts
        </Button>
      }
    />
  );
}
