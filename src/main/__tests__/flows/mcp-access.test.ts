// @vitest-environment node
// What an MCP client reaches at its level, with no window: a read client
// reads and is served no write; a read-write one's comment waits for the
// user (Ask before changes, on by default), and approved, reaches Jira.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { API } from '../../../../e2e/fake-jira/routes';
import { thread } from '../../../../e2e/fake-jira/jira';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const allSent = (app: TestApp) =>
  expect
    .poll(() => app.store('outbox').entries, { timeout: 10_000 })
    .toEqual([]);

describe('an MCP client', { timeout: 20_000 }, () => {
  it('at read, reads an issue and is served no write', async () => {
    app = await createTestApp();
    const read = await app.mcp('get_issue', { key: 'NW-118' }, 'read');
    expect(read).toMatchObject({
      ok: true,
      data: { issue: { key: 'NW-118' } },
    });

    const write = await app.mcp(
      'add_comment',
      { key: 'NW-118', body: 'From Claude' },
      'read',
    );
    expect(write).toEqual({ ok: false, error: 'Unknown tool: add_comment' });
    expect(await app.read('mcpRequests', {})).toEqual([]);
    expect(app.store('outbox').entries).toEqual([]);
  });

  it('at read & write, asks first; approved, its comment reaches Jira', async () => {
    app = await createTestApp({ jira: true });
    const jira = app.jira!;
    const asked = await app.mcp('add_comment', {
      key: 'NW-118',
      body: 'Checked on staging: fixed.',
    });
    expect(asked.ok).toBe(true);
    const [request] = await app.read('mcpRequests', {});
    expect(request).toMatchObject({
      tool: 'add_comment',
      summary: 'Comment on NW-118: “Checked on staging: fixed.”',
    });
    expect(app.store('outbox').entries).toEqual([]);

    await app.mutate('mcpRequestApprove', { id: request.id });
    await jira.request({
      method: 'POST',
      path: `${API}/issue/NW-118/comment`,
    });
    await allSent(app);
    expect(await app.read('mcpRequests', {})).toEqual([]);
    expect(thread(jira, 'NW-118').at(-1)).toBe('Checked on staging: fixed.');
  });
});
