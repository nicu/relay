import { afterEach, describe, expect, it } from 'vitest';
import { menuOrigin } from '../menuHost';

afterEach(() => {
  document.body.innerHTML = '';
});

/** The sidebar's search, drawn (jsdom lays nothing out: it gets a box here). */
function search() {
  document.body.insertAdjacentHTML(
    'beforeend',
    '<div data-testid="sidebar-search"></div>',
  );
  const element = document.querySelector('[data-testid="sidebar-search"]')!;
  element.getClientRects = () =>
    [new DOMRect(340, 120, 24, 24)] as unknown as DOMRectList;
  return element;
}

describe('menuOrigin', () => {
  it('opens a keyboard-run command’s menu under the sidebar’s search, a click’s at the pointer', () => {
    const shown = search();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(menuOrigin()).toBe(shown);
    window.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: 40, clientY: 70 }),
    );
    expect(menuOrigin()).toEqual({ x: 40, y: 70 });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(menuOrigin()).toBe(shown);
  });

  it('keeps a focused button first; with the sidebar folded, the top of the middle, never the corner', () => {
    search();
    document.body.insertAdjacentHTML('beforeend', '<button>Labels</button>');
    const button = document.querySelector('button') as HTMLButtonElement;
    button.focus();
    expect(menuOrigin()).toBe(button);
    button.blur();
    // Folded: the search isn't drawn.
    document.body.innerHTML = '<div data-testid="sidebar-search"></div>';
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(menuOrigin()).toEqual({
      x: window.innerWidth / 2,
      y: window.innerHeight / 5,
    });
  });
});
