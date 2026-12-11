import { describe, expect, it } from 'vitest';
import {
  bindingCall,
  commandsForKeyPress,
  effectiveKeymap,
  isPageKeyPress,
  PEOPLE_KEYS,
  viewCommandForKeyPress,
  type KeyPress,
} from '../keymap';
import {
  bindingClash,
  bindingProblem,
  readRecorderKey,
  recordStep,
  shortcutLabel,
  SHORTCUT_GROUPS,
  shownShortcutGroups,
} from '../shortcut-editor';

const press = (key: string, modifiers: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: '',
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...modifiers,
});

const keymap = effectiveKeymap();

describe('SHORTCUT_GROUPS', () => {
  it('sorts commands where they work', () => {
    const inGroup = (title: string) =>
      SHORTCUT_GROUPS.find((group) => group.title === title)?.ids ?? [];
    expect(inGroup('Lists and Inbox')).toContain('issues.peek');
    expect(inGroup('Timesheet')).toContain('timesheet.next');
    expect(inGroup('Automation')).toContain('automation.new');
    expect(inGroup('Everywhere')).toContain('view.focusSearch');
  });
});

describe('the hidden Calendar layout', () => {
  it('lists none of its commands, and binds none of its keys', () => {
    const listed = SHORTCUT_GROUPS.flatMap((group) => group.ids);
    expect(listed).not.toContain('issues.showCalendar');
    expect(listed).not.toContain('issues.dueDateLater');
    expect(keymap['issues.showCalendar']).toBeUndefined();
    expect(keymap['issues.dueDateEarlier']).toBeUndefined();
    // ⌥← ⌥→ are the Timesheet's alone.
    expect(
      bindingClash(keymap, 'timesheet.next', 'Alt+ArrowRight'),
    ).toBeUndefined();
  });
});

describe('⌥M only mine', () => {
  const altM = press('µ', { code: 'KeyM', altKey: true });

  it('runs on a page that filters by people, from its list or board', () => {
    expect(viewCommandForKeyPress(altM, 'macos', PEOPLE_KEYS, keymap)).toBe(
      'epics.onlyMine',
    );
    // Pressed with nothing focused, it reaches the shown page's list.
    expect(isPageKeyPress(altM, 'macos', keymap)).toBe(true);
    // A view key: never window-wide, so typing an M with ⌥ stays text.
    expect(commandsForKeyPress(altM, 'macos', keymap)).toEqual([]);
  });

  it('is a verb on ⌥; the Timesheet’s Month is a view, on ⌥⌘', () => {
    expect(keymap['epics.onlyMine']).toBe('Alt+M');
    expect(keymap['timesheet.showMonth']).toBe('Mod+Alt+M');
    expect(bindingClash(keymap, 'epics.onlyMine', 'Alt+M')).toBeUndefined();
  });
});

describe('shortcutLabel', () => {
  it('reads well out of its menu, with no trailing dots', () => {
    expect(shortcutLabel('comments.reply')).toBe('Reply to comment');
    expect(shortcutLabel('view.focusSearch')).not.toMatch(/…$/);
  });
});

describe('bindingProblem', () => {
  it('refuses keys the app or the OS uses', () => {
    expect(bindingProblem('Mod+V', 'view.focusSearch', 'macos')).toBe(
      '⌘V is used for copy, paste and select all.',
    );
  });

  it('lets a command have its own default back', () => {
    expect(bindingProblem('Mod+C', 'issues.copyKey', 'macos')).toBeUndefined();
  });

  it('refuses a bare letter for a window-wide command, naming Mod', () => {
    expect(bindingProblem('K', 'view.focusSearch', 'linux')).toMatch(
      /^Add Ctrl/,
    );
    expect(bindingProblem('K', 'view.focusSearch', 'macos')).toMatch(/^Add ⌘/);
  });

  it('takes a bare letter for a list’s key', () => {
    expect(bindingProblem('T', 'issues.changeStatus', 'macos')).toBeUndefined();
  });

  it('asks a window-wide shortcut for Mod', () => {
    expect(bindingProblem('Alt+K', 'view.focusSearch', 'macos')).toMatch(
      /^Add ⌘/,
    );
  });

  it('takes a view key without Mod', () => {
    expect(bindingProblem('Alt+K', 'issues.peek', 'macos')).toBeUndefined();
  });
});

describe('bindingClash', () => {
  it('names the command that already has the keys', () => {
    expect(bindingClash(keymap, 'view.toggleSidebar', 'Mod+K')).toBe(
      'view.focusSearch',
    );
  });

  it('finds no clash with its own binding', () => {
    expect(bindingClash(keymap, 'view.focusSearch', 'Mod+K')).toBeUndefined();
  });

  it('clashes only within a scope', () => {
    const copy = keymap['issues.copyKey'] as string;
    expect(bindingClash(keymap, 'issues.peek', copy)).toBe('issues.copyKey');
    expect(bindingClash(keymap, 'view.focusSearch', copy)).toBeUndefined();
  });

  it('allows keys shared on purpose', () => {
    const shared = keymap['issues.create'] as string;
    expect(bindingClash(keymap, 'automation.new', shared)).toBeUndefined();
  });
});

describe('readRecorderKey', () => {
  it('reads Esc, Tab and Backspace', () => {
    expect(readRecorderKey(press('Escape'), 'macos')).toBe('cancel');
    expect(readRecorderKey(press('Tab'), 'macos')).toBe('pass');
    expect(readRecorderKey(press('Backspace'), 'macos')).toBe('clear');
  });

  it('reads them with modifiers as keys to record', () => {
    expect(
      readRecorderKey(press('Backspace', { metaKey: true }), 'macos'),
    ).toEqual({ binding: expect.any(String) });
  });
});

describe('recordStep', () => {
  const recording = { id: 'view.focusSearch' as const };

  it('cancels on Esc, even while a clash waits', () => {
    expect(
      recordStep(
        press('Escape'),
        { ...recording, clash: 'view.quickOpen' },
        'macos',
      ),
    ).toEqual({ kind: 'cancel' });
  });

  it('leaves keys alone while a clash waits for its buttons', () => {
    expect(
      recordStep(
        press('K', { metaKey: true }),
        { ...recording, clash: 'view.quickOpen' },
        'macos',
      ),
    ).toEqual({ kind: 'ignore' });
  });

  it('lets Tab move on, so the keyboard never gets stuck', () => {
    expect(recordStep(press('Tab'), recording, 'macos')).toEqual({
      kind: 'ignore',
    });
  });

  it('keeps waiting through a modifier on its own', () => {
    expect(
      recordStep(press('Meta', { metaKey: true }), recording, 'macos'),
    ).toEqual({ kind: 'wait' });
  });

  it('refuses keys that break a rule, saying why', () => {
    expect(
      recordStep(press('v', { metaKey: true }), recording, 'macos'),
    ).toEqual({
      kind: 'refuse',
      binding: 'Mod+V',
      problem: expect.stringContaining('copy, paste'),
    });
  });

  it('binds what passes', () => {
    expect(
      recordStep(press('j', { metaKey: true }), recording, 'macos'),
    ).toEqual({ kind: 'bind', binding: 'Mod+J' });
  });
});

describe('shownShortcutGroups', () => {
  const titles = (search: Parameters<typeof shownShortcutGroups>[0]) =>
    shownShortcutGroups(search, keymap, 'macos').flatMap((group) =>
      group.rows.map((row) => row.id),
    );

  it('shows every group with no search', () => {
    expect(
      shownShortcutGroups({ query: '', byKeys: null }, keymap, 'macos'),
    ).toHaveLength(SHORTCUT_GROUPS.length);
  });

  it('finds a command by name and marks the run', () => {
    const [group] = shownShortcutGroups(
      { query: 'reply to', byKeys: null },
      keymap,
      'macos',
    );
    expect(group.rows[0]).toEqual({ id: 'comments.reply', match: [0, 8] });
  });

  it('finds a command by keys typed as text', () => {
    expect(titles({ query: 'cmd k', byKeys: null })).toContain(
      'view.focusSearch',
    );
  });

  it('finds only the command with the keys pressed', () => {
    const shown = titles({ query: '', byKeys: { binding: 'Mod+K' } });
    expect(shown).toContain('view.focusSearch');
    expect(shown).not.toContain('view.quickOpen');
  });

  it('shows everything until keys are pressed', () => {
    expect(titles({ query: '', byKeys: {} }).length).toBeGreaterThan(10);
  });

  it('drops groups with nothing found', () => {
    expect(
      shownShortcutGroups({ query: 'zzzqq', byKeys: null }, keymap, 'macos'),
    ).toEqual([]);
  });
});

describe('a variant’s shortcut', () => {
  it('lists Switch to account 1…9, each running accounts.switchTo { n }', () => {
    const everywhere = SHORTCUT_GROUPS.find((g) => g.title === 'Everywhere');
    expect(everywhere?.ids).toContain('accounts.switchTo#3');
    expect(shortcutLabel('accounts.switchTo#3')).toBe('Switch to account 3');
    expect(bindingCall('accounts.switchTo#3')).toEqual({
      id: 'accounts.switchTo',
      params: { n: 3 },
    });
    expect(bindingCall('nav.inbox')).toEqual({
      id: 'nav.inbox',
      params: undefined,
    });
  });

  it('lists Show tab 1…8 then Last tab under Tabs, ⌘1–⌘9 as a browser’s', () => {
    const tabs = SHORTCUT_GROUPS.find((g) => g.ids.includes('tabs.showLast'));
    const at = tabs?.ids.indexOf('tabs.showLast') ?? -1;
    expect(tabs?.ids.slice(at - 8, at + 1)).toEqual([
      'tabs.showAt#1',
      'tabs.showAt#2',
      'tabs.showAt#3',
      'tabs.showAt#4',
      'tabs.showAt#5',
      'tabs.showAt#6',
      'tabs.showAt#7',
      'tabs.showAt#8',
      'tabs.showLast',
    ]);
    expect(shortcutLabel('tabs.showAt#2')).toBe('Show tab 2');
    expect(bindingCall('tabs.showAt#2')).toEqual({
      id: 'tabs.showAt',
      params: { n: 2 },
    });
  });

  it('moves the chat to its other size with ⇧⌘A: assistant.open { size: swap }', () => {
    const everywhere = SHORTCUT_GROUPS.find((g) => g.title === 'Everywhere');
    expect(everywhere?.ids).toContain('assistant.open#swap');
    expect(shortcutLabel('assistant.open#swap')).toBe(
      'Chat as a page or floating',
    );
    expect(bindingCall('assistant.open#swap')).toEqual({
      id: 'assistant.open',
      params: { size: 'swap' },
    });
  });
});
