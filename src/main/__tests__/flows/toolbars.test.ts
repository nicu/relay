// @vitest-environment node
/**
 * Customize toolbar (docs/toolbars.md): `toolbars.setHidden` keeps a
 * header's controls in its ⋯ or shows them, an undo step from a window.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

describe('toolbars', { timeout: 20_000 }, () => {
  it('shows Copy link on the issue header, and undo puts it back in the ⋯', async () => {
    app = await createTestApp();
    const hidden = () => app!.store('app.preferences').toolbars.issue;
    expect(hidden()).toContain('copyLink');

    await app.run('toolbars.setHidden', {
      toolbar: 'issue',
      items: ['copyLink', 'nonsense'],
      hidden: false,
    });
    expect(hidden()).not.toContain('copyLink');
    expect(app.store('app.undo').undoLabel).toBe('Show Copy link');

    await app.run('app.undo');
    expect(hidden()).toContain('copyLink');
  });
});
