// @vitest-environment node
// The outbox against Jira, with no window: offline changes wait and reach
// Jira in order once back online; a refusal is kept in Jira's words.
// e2e/flows/jira-outbox.spec.ts keeps what only a window shows.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { API } from '../../../../e2e/fake-jira/routes';
import {
  inJira,
  paragraph,
  thread,
  writes,
} from '../../../../e2e/fake-jira/jira';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const opened = async (options: Parameters<typeof createTestApp>[0]) =>
  (app = await createTestApp(options));

/** Nothing left waiting for Jira. */
const allSent = (app: TestApp) =>
  expect
    .poll(() => app.store('outbox').entries, { timeout: 10_000 })
    .toEqual([]);

describe('the outbox', { timeout: 20_000 }, () => {
  it('keeps changes made offline and sends them in order once back online', async () => {
    const app = await opened({ jira: true });
    const jira = app.jira!;
    await app.setOnline(false);
    const before = writes(jira).length;

    await app.mutate('issueSetField', {
      key: 'NW-118',
      field: 'priority',
      value: '4',
    });
    await app.mutate('issueCommentAdd', {
      key: 'NW-118',
      body: 'Picking this up after the release',
    });
    await app.run('issues.move', { key: 'NW-118', statusId: '10001' });
    await app.settle();
    expect(app.store('outbox').entries.map((entry) => entry.kind)).toEqual([
      'field',
      'comment.add',
      'transition',
    ]);
    expect(writes(jira)).toHaveLength(before);

    await app.setOnline(true);
    await allSent(app);
    expect(
      writes(jira)
        .slice(before)
        .map((write) => [write.method, write.path, write.body]),
    ).toEqual([
      ['PUT', `${API}/issue/NW-118`, { fields: { priority: { id: '4' } } }],
      [
        'POST',
        `${API}/issue/NW-118/comment`,
        { body: paragraph('Picking this up after the release') },
      ],
      [
        'POST',
        `${API}/issue/NW-118/transitions`,
        { transition: { id: 'to-10001' } },
      ],
    ]);
    const issue = inJira(jira, 'NW-118');
    expect(issue.fields.priority).toMatchObject({ name: 'Low' });
    expect(issue.fields.status).toMatchObject({ name: 'In Review' });
    expect(thread(jira, 'NW-118').at(-1)).toBe(
      'Picking this up after the release',
    );
  });

  it('keeps a change Jira refuses, in Jira’s words, and Jira as it was', async () => {
    const app = await opened({ jira: true });
    const jira = app.jira!;
    const path = `${API}/issue/NW-118`;
    jira.failNext({ method: 'PUT', path }, 400, [], {
      priority: 'Priority is locked while the release is frozen.',
    });
    await app.mutate('issueSetField', {
      key: 'NW-118',
      field: 'priority',
      value: '4',
    });

    const refused = await jira.request({ method: 'PUT', path });
    expect(refused.body).toEqual({ fields: { priority: { id: '4' } } });
    expect(refused.status).toBe(400);
    await expect
      .poll(() => app.store('outbox').entries)
      .toMatchObject([
        {
          issueKey: 'NW-118',
          state: 'failed',
          error: 'Priority is locked while the release is frozen.',
        },
      ]);
    expect(inJira(jira, 'NW-118').fields.priority).toMatchObject({
      name: 'Medium',
    });
  });
});
