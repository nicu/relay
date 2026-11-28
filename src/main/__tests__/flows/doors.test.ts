// @vitest-environment node
// What a window sends is parsed at the door before any handler runs
// (docs/plans/foundations.md › Phase 2): a command or a write its feature
// defines is refused, naming what was wrong, and nothing changes.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

/** What the Errors page lists as refused at the door for `name`. */
const refusals = async (app: TestApp, name: string) =>
  (await app.read('errors', {})).items.filter(
    (item) => item.source === 'data' && item.command === name,
  );

const running = (app: TestApp) =>
  app.store('timers').entries.filter((entry) => entry.runningSince !== null);

describe('the doors', { timeout: 20_000 }, () => {
  it('refuse a command’s params its schema doesn’t take, and run the ones it does', async () => {
    app = await createTestApp();
    const before = running(app).length;

    await expect(
      app.run('timers.start', { key: 118 } as never),
    ).rejects.toThrow(/^timers\.start: .*key/s);
    expect(running(app)).toHaveLength(before);
    expect(await refusals(app, 'timers.start')).toHaveLength(1);

    await app.run('timers.start', { key: 'NW-118' });
    expect(running(app).map((entry) => entry.issueKey)).toContain('NW-118');
  });

  it('refuse a write’s params its schema doesn’t take', async () => {
    app = await createTestApp();
    const before = app.store('timers').entries;
    await expect(
      app.mutate('timerHide', { key: ['NW-118'] } as never),
    ).rejects.toThrow(/^timerHide: .*key/s);
    expect(app.store('timers').entries).toEqual(before);
    expect(await refusals(app, 'timerHide')).toMatchObject([
      { message: expect.stringContaining('key') },
    ]);
  });
});
