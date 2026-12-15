import { describe, expect, it } from 'vitest';
import {
  bindingKeys,
  bindingLabel,
  capHeld,
  heldKeyName,
  labelKeys,
  NO_KEYS_HELD,
  type HeldKeys,
} from '../keymap';

const holding = (more: Partial<HeldKeys>): HeldKeys => ({
  ...NO_KEYS_HELD,
  ...more,
});

describe('a shortcut label as caps', () => {
  it('splits macOS glyphs into one cap each, the key last', () => {
    expect(labelKeys('⇧⌘,')).toEqual(['⇧', '⌘', ',']);
    expect(labelKeys('⌘↵')).toEqual(['⌘', '↵']);
    expect(labelKeys('⌃⌥Space')).toEqual(['⌃', '⌥', 'Space']);
    expect(labelKeys('H')).toEqual(['H']);
  });

  it('splits Windows and Linux labels at their spaces', () => {
    expect(labelKeys('Ctrl Shift ,')).toEqual(['Ctrl', 'Shift', ',']);
    expect(labelKeys('Alt Enter')).toEqual(['Alt', 'Enter']);
  });

  it('gives back the caps a binding has, on every platform', () => {
    for (const platform of ['macos', 'windows', 'linux'] as const)
      for (const binding of ['Mod+Shift+,', 'Mod+Enter', 'Alt+Space', 'E'])
        expect(labelKeys(bindingLabel(binding, platform))).toEqual(
          bindingKeys(binding, platform),
        );
  });

  it('has none for no label', () => {
    expect(labelKeys('')).toEqual([]);
  });
});

describe('a cap lit while its key is held', () => {
  it('lights ⌘ and ⇧ but not , while ⇧⌘ are held', () => {
    const held = holding({ meta: true, shift: true });
    expect(labelKeys('⇧⌘,').map((cap) => capHeld(cap, held))).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('lights Ctrl and Shift by their names', () => {
    const held = holding({ ctrl: true });
    expect(capHeld('Ctrl', held)).toBe(true);
    expect(capHeld('Shift', held)).toBe(false);
    expect(capHeld('⌃', held)).toBe(true);
    expect(capHeld('Alt', holding({ alt: true }))).toBe(true);
  });

  it('lights a key by its physical key, whatever ⇧ or ⌥ made it type', () => {
    const comma = heldKeyName({ key: '<', code: 'Comma' });
    expect(capHeld(',', holding({ shift: true, keys: [comma] }))).toBe(true);
    const c = heldKeyName({ key: 'ç', code: 'KeyC' });
    expect(capHeld('C', holding({ keys: [c] }))).toBe(true);
  });

  it('lights named keys by glyph or name', () => {
    const enter = heldKeyName({ key: 'Enter', code: 'Enter' });
    expect(capHeld('↵', holding({ keys: [enter] }))).toBe(true);
    expect(capHeld('Enter', holding({ keys: [enter] }))).toBe(true);
    const space = heldKeyName({ key: ' ', code: 'Space' });
    expect(capHeld('Space', holding({ keys: [space] }))).toBe(true);
    expect(capHeld('Esc', holding({ keys: [enter] }))).toBe(false);
  });
});
