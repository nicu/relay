import { describe, expect, it } from 'vitest';
import { isEmptySpacePress, type RegionPress } from '../emptySpace';

function region() {
  const root = document.createElement('div');
  root.innerHTML = `
    <div role="listbox" data-testid="viewport">
      <div data-testid="spacer">
        <div data-virtual-key="NW-101" role="option"><span data-testid="title">Row</span></div>
      </div>
      <div data-virtual-sticky><span data-testid="header">Group</span></div>
    </div>
    <button data-testid="button"><span data-testid="label">Go</span></button>
    <div popover data-testid="menu"><div data-testid="menu-pad"></div></div>`;
  const at = (id: string) => root.querySelector(`[data-testid="${id}"]`)!;
  return { root, at };
}

const press = (
  target: EventTarget | null,
  over: Partial<RegionPress> = {},
) => ({
  button: 0,
  shiftKey: false,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  clientX: 0,
  clientY: 0,
  target,
  ...over,
});

describe('isEmptySpacePress', () => {
  it('is the space under the rows, the list itself or the region around it', () => {
    const { root, at } = region();
    expect(isEmptySpacePress(press(at('viewport')))).toBe(true);
    expect(isEmptySpacePress(press(at('spacer')))).toBe(true);
    expect(isEmptySpacePress(press(root))).toBe(true);
  });

  it('is never a row, a pinned header, a control or a float', () => {
    const { at } = region();
    for (const id of ['title', 'header', 'label', 'menu-pad']) {
      expect(isEmptySpacePress(press(at(id)))).toBe(false);
    }
  });

  it('keeps the selection for a secondary press or one with a modifier', () => {
    const { at } = region();
    const target = at('viewport');
    expect(isEmptySpacePress(press(target, { button: 2 }))).toBe(false);
    for (const key of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey'] as const) {
      expect(isEmptySpacePress(press(target, { [key]: true }))).toBe(false);
    }
  });

  it('is not a press on a scroll bar', () => {
    const { at } = region();
    const viewport = at('viewport') as HTMLElement;
    const size = (name: string, value: number) =>
      Object.defineProperty(viewport, name, { value, configurable: true });
    size('clientWidth', 200);
    size('clientHeight', 100);
    size('scrollHeight', 400);
    expect(isEmptySpacePress(press(viewport, { clientX: 205 }))).toBe(false);
    expect(isEmptySpacePress(press(viewport, { clientX: 150 }))).toBe(true);
  });

  it('is nothing without an element', () => {
    expect(isEmptySpacePress(press(null))).toBe(false);
  });
});
