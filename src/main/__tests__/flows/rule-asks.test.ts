// @vitest-environment node
// A rule's Jira change waits in the review; approved, it reaches Jira, and
// undo moves the issue back and the ask returns to the review. With no
// window: e2e/flows/jira-rule-asks.spec.ts keeps the review's clicks.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DemoSeed } from '../../../shared/demo-seed';
import { API } from '../../../../e2e/fake-jira/routes';
import { inJira, refreshAfter } from '../../../../e2e/fake-jira/jira';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

/** A rule on issues In Progress that asks for `action`, its ask on `key`. */
async function ruleAsks(
  app: TestApp,
  key: string,
  action: NonNullable<DemoSeed['ruleAsks']>[number]['action'],
) {
  const id = `test-${key}-${action.do}`;
  await app.mutate(
    'ruleCreate',
    {
      rule: {
        id,
        name: 'Wants a Jira change',
        enabled: true,
        when: { kind: 'state' },
        event: { match: 'all', conditions: [] },
        if: {
          match: 'all',
          conditions: [{ field: 'status', op: 'is', value: ['In Progress'] }],
        },
        // oxlint-disable-next-line unicorn/no-thenable -- a rule's Then, as it's stored.
        then: [action],
        options: { stopOnMatch: false },
      },
    } as never,
    { undoable: false },
  );
  await app.run('demo.seed', {
    ruleAsks: [{ id: `ask:${id}`, ruleId: id, issueKey: key, action }],
  });
  return `ask:${id}`;
}

const asks = (app: TestApp) => app.read('ruleAsks', {});
const allSent = (app: TestApp) =>
  expect
    .poll(() => app.store('outbox').entries, { timeout: 10_000 })
    .toEqual([]);

describe('a rule’s ask', { timeout: 20_000 }, () => {
  it('approved, moves the issue in Jira; undone, moves it back and asks again', async () => {
    app = await createTestApp({ jira: true });
    const jira = app.jira!;
    const id = await ruleAsks(app, 'NW-220', {
      do: 'transition',
      to: { id: '10002', name: 'Done' },
    });
    expect((await asks(app)).map((ask) => ask.id)).toEqual([id]);

    await app.run('rules.approveAsk', { id });
    const path = `${API}/issue/NW-220/transitions`;
    const moved = await jira.request({ method: 'POST', path });
    expect(moved.body).toEqual({ transition: { id: 'to-10002' } });
    await refreshAfter(jira, 'NW-220', moved);
    await allSent(app);
    expect(await asks(app)).toEqual([]);
    expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '10002' });

    await app.run('app.undo');
    const back = await jira.request({ method: 'POST', path }, 2);
    expect(back.body).toEqual({ transition: { id: 'to-3' } });
    await refreshAfter(jira, 'NW-220', back);
    await allSent(app);
    expect((await asks(app)).map((ask) => ask.id)).toEqual([id]);
    expect(inJira(jira, 'NW-220').fields.status).toMatchObject({ id: '3' });
  });
});
