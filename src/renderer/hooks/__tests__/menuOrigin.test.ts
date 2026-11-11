import { afterEach, describe, expect, it } from 'vitest';
import { menuOrigin } from '../menuHost';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('menuOrigin', () => {
  it('opens a keyboard-run command’s menu under the title bar’s search, a click’s at the pointer', () => {
    document.body.innerHTML = '<div data-testid="command-search"></div>';
    const search = document.querySelector('[data-testid="command-search"]');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(menuOrigin()).toBe(search);
    window.dispatchEvent(
      new MouseEvent('pointerdown', { clientX: 40, clientY: 70 }),
    );
    expect(menuOrigin()).toEqual({ x: 40, y: 70 });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(menuOrigin()).toBe(search);
  });

  it('keeps a focused button first, and the pointer where there’s no search', () => {
    document.body.innerHTML =
      '<div data-testid="command-search"></div><button>Labels</button>';
    const button = document.querySelector('button') as HTMLButtonElement;
    button.focus();
    expect(menuOrigin()).toBe(button);
    button.blur();
    document.body.innerHTML = '';
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(menuOrigin()).toEqual(expect.objectContaining({ x: 40, y: 70 }));
  });
});
