// @vitest-environment node
// Choose projects… with no window: several projects hidden at once are one
// undo step; from automation (no window) the change isn't recorded.
// e2e/flows/projects-chooser.spec.ts keeps the checklist the window shows.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

describe('projects.setHidden', { timeout: 20_000 }, () => {
  it('hides several projects as one undo step', async () => {
    app = await createTestApp();
    await app.run('projects.pin', { key: 'NW' });
    await app.run('projects.setHidden', { keys: ['NW', 'OPS'], hidden: true });
    expect(app.store('projects.arrangement')).toEqual({
      pinned: [],
      hidden: ['NW', 'OPS'],
    });

    await app.run('app.undo');
    expect(app.store('projects.arrangement')).toEqual({
      pinned: ['NW'],
      hidden: [],
    });
  });
});
