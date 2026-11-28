// @vitest-environment node
// Moving an issue, with no window: a plain move reaches Jira; one whose
// screen wants a field and time answers with what it asks and sends
// nothing until given them, then sends all of it in one request; undo moves
// it back. e2e/flows/jira-issues.spec.ts keeps the Move dialog.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { API } from '../../../../e2e/fake-jira/routes';
import { inJira, refreshAfter } from '../../../../e2e/fake-jira/jira';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const allSent = (app: TestApp) =>
  expect
    .poll(() => app.store('outbox').entries, { timeout: 10_000 })
    .toEqual([]);

describe('a move', { timeout: 20_000 }, () => {
  it('through a screen that wants a field and time, asks first, then sends one request; undo moves it back', async () => {
    app = await createTestApp({ jira: true });
    const jira = app.jira!;
    const path = `${API}/issue/NW-118/transitions`;

    expect(
      await app.run('issues.move', { key: 'NW-118', statusId: '10001' }),
    ).toMatchObject({ state: 'moved' });
    const moved = await jira.request({ method: 'POST', path });
    expect(moved.body).toEqual({ transition: { id: 'to-10001' } });
    await refreshAfter(jira, 'NW-118', moved);
    await allSent(app);

    // Done's screen asks for a root cause, and time.
    jira.screen('10002', {
      customfield_10060: {
        required: true,
        name: 'Root cause',
        schema: {
          type: 'string',
          custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield',
        },
      },
      worklog: {
        required: true,
        name: 'Log Work',
        schema: { type: 'array', items: 'worklog', system: 'worklog' },
      },
    });
    const asked = await app.run('issues.move', {
      key: 'NW-118',
      statusId: '10002',
    });
    expect(asked).toMatchObject({
      state: 'asks',
      missing: ['Root cause', 'a worklog'],
    });
    expect(jira.received({ method: 'POST', path })).toHaveLength(1);

    const given = await app.run('issues.move', {
      key: 'NW-118',
      statusId: '10002',
      fields: [
        {
          id: 'customfield_10060',
          kind: 'text',
          value: 'Copy was out of date',
        },
      ],
      worklog: { startedAt: Date.now(), seconds: 5400 },
    } as never);
    expect(given).toMatchObject({ state: 'moved' });
    const done = await jira.request({ method: 'POST', path }, 2);
    expect(done.body).toEqual({
      transition: { id: 'to-10002' },
      fields: { customfield_10060: 'Copy was out of date' },
      update: {
        worklog: [{ add: { started: expect.any(String), timeSpent: '90m' } }],
      },
    });
    await refreshAfter(jira, 'NW-118', done);
    await allSent(app);
    const issue = inJira(jira, 'NW-118');
    expect(issue.fields.status).toMatchObject({ id: '10002' });
    expect(issue.worklogs.at(-1)).toMatchObject({ timeSpentSeconds: 5400 });

    await app.run('app.undo');
    const back = await jira.request({ method: 'POST', path }, 3);
    expect(back.body).toEqual({ transition: { id: 'to-10001' } });
    await refreshAfter(jira, 'NW-118', back);
    await allSent(app);
    expect(inJira(jira, 'NW-118').fields.status).toMatchObject({ id: '10001' });
  });
});
