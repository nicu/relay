import { describe, expect, it } from 'vitest';
import {
  BARE_WINDOW_KEYS,
  effectiveKeymap,
  focusCommandForKeyPress,
  GO_KEYS,
  INBOX_LIST_KEYS,
  isTypingTarget,
  isViewKey,
  KEYMAP,
  LEGACY_KEYS,
  LIST_KEYS,
  type KeyPress,
  viewCommandForKeyPress,
} from '../keymap';

const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...more,
});
const field = { tagName: 'INPUT', type: 'text' };

describe('bare letters', () => {
  it('are view keys only: no window-wide command has one', () => {
    for (const [id, binding] of Object.entries(KEYMAP)) {
      if (binding && /^[A-Z0-9]$/i.test(binding))
        expect(isViewKey(id as keyof typeof KEYMAP), id).toBe(true);
    }
  });

  it('act on a list’s row, never while a field has focus', () => {
    expect(viewCommandForKeyPress(press('s'), 'macos', LIST_KEYS, KEYMAP)).toBe(
      'issues.changeStatus',
    );
    expect(
      viewCommandForKeyPress(
        press('s', { target: field }),
        'macos',
        LIST_KEYS,
        KEYMAP,
      ),
    ).toBeUndefined();
    expect(
      viewCommandForKeyPress(press('e'), 'macos', INBOX_LIST_KEYS, KEYMAP),
    ).toBe('inbox.doneSelected');
  });

  it('keep the ⌥ keys they replaced for one release, and Link’s ⌥L', () => {
    expect(
      viewCommandForKeyPress(
        press('s', { altKey: true, code: 'KeyS' }),
        'macos',
        LIST_KEYS,
        KEYMAP,
      ),
    ).toBe('issues.changeStatus');
    expect(LEGACY_KEYS['issues.addRelation']).toBe('Alt+L');
    // Never one a default already has.
    for (const [id, binding] of Object.entries(LEGACY_KEYS))
      expect(KEYMAP[id as keyof typeof KEYMAP], id).not.toBe(binding);
  });

  it('C makes a new issue from a list, not while typing', () => {
    expect(focusCommandForKeyPress(press('c'), 'macos')).toBe('issues.create');
    expect(
      focusCommandForKeyPress(press('c', { target: field }), 'macos'),
    ).toBeUndefined();
  });

  it('a user may give a list key a letter, not a window-wide one', () => {
    const keymap = effectiveKeymap({
      'issues.changeEpic': 'E',
      'view.focusSearch': 'K',
    });
    expect(keymap['issues.changeEpic']).toBe('E');
    expect(keymap['view.focusSearch']).toBe('Mod+K');
  });
});

describe('G then a letter, and /', () => {
  it('go to five pages, each by its own letter', () => {
    const letters = Object.values(GO_KEYS);
    expect(new Set(letters).size).toBe(letters.length);
    expect(GO_KEYS).toMatchObject({
      'nav.inbox': 'I',
      'nav.myWork': 'M',
      'nav.timesheet': 'T',
      'nav.activity': 'A',
      'nav.releases': 'R',
    });
    expect(BARE_WINDOW_KEYS['search.open']).toBe('/');
  });
});

describe('isTypingTarget', () => {
  it('is a text field or editable text, not a button or a checkbox', () => {
    expect(isTypingTarget(field)).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTypingTarget({ isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: 'INPUT', type: 'checkbox' })).toBe(false);
    expect(isTypingTarget({ tagName: 'DIV' })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('one meaning per key', () => {
  it('⇧⌫ is nobody’s: clearing Inbox and discarding drafts have their own', () => {
    expect(KEYMAP['inbox.clearRead']).toBe('Mod+Alt+Backspace');
    expect(KEYMAP['timesheet.discardAllDrafts']).toBe(
      'Mod+Alt+Shift+Backspace',
    );
    expect(Object.values(KEYMAP)).not.toContain('Shift+Backspace');
    expect(KEYMAP['page.findPrevious']).toBe('Mod+Shift+G');
  });
});
