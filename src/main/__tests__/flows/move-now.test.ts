// @vitest-environment node
// A move sent to Jira at once (`issues.moveNow`, docs/plans/status-walk-
// plugin.md): it answers once Jira took it, with the status the issue is in;
// what a screen asks before anything is sent; and Jira's reason when it
// refuses. With no window, as a plugin runs it.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { API } from '../../../../e2e/fake-jira/routes';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

describe('a move sent now', { timeout: 20_000 }, () => {
  it('answers once Jira has it, with the status reached', async () => {
    app = await createTestApp({ jira: true });
    const moved = await app.runInMain('issues.moveNow', {
      key: 'NW-121',
      statusId: '3',
    });
    expect(moved).toMatchObject({
      state: 'moved',
      status: { id: '3', name: 'In Progress' },
    });
    // In Jira already: nothing waits in the outbox.
    expect(app.store('outbox').entries).toEqual([]);
    expect(
      app.jira!.received({
        method: 'POST',
        path: `${API}/issue/NW-121/transitions`,
      }),
    ).toHaveLength(1);
  });

  it('says what a screen asks, sending nothing', async () => {
    app = await createTestApp({ jira: true });
    app.jira!.screen('3', {
      worklog: {
        required: true,
        name: 'Log Work',
        schema: { type: 'array', items: 'worklog', system: 'worklog' },
      },
    });
    expect(
      await app.runInMain('issues.moveNow', { key: 'NW-121', statusId: '3' }),
    ).toMatchObject({ state: 'asks', missing: ['a worklog'] });
    expect(
      app.jira!.received({
        method: 'POST',
        path: `${API}/issue/NW-121/transitions`,
      }),
    ).toEqual([]);
  });

  it('answers Jira’s reason when it refuses', async () => {
    app = await createTestApp({ jira: true });
    // The known transition, then the one looked up again: both turned down.
    const path = `${API}/issue/NW-121/transitions`;
    for (const _ of [1, 2])
      app.jira!.failNext({ method: 'POST', path }, 400, [
        'The release is frozen.',
      ]);
    expect(
      await app.runInMain('issues.moveNow', { key: 'NW-121', statusId: '3' }),
    ).toMatchObject({
      state: 'refused',
      error: expect.stringContaining('The release is frozen.'),
    });
  });
});
