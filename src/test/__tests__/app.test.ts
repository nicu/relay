// @vitest-environment node
// The app with no window (src/test/app.ts) is the app: the demo's data,
// main's doors, its broadcasts and its outbound, and nothing leaves.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../app';

vi.mock('electron', () => import('../electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

describe('the app with no window', { timeout: 20_000 }, () => {
  it('opens the demo account offline, its data read through the window’s door', async () => {
    app = await createTestApp();
    const assigned = await app.read('issueList', { view: 'assigned' });
    expect(assigned.map((issue) => issue.key)).toContain('NW-118');
    expect(app.jira).toBeNull();
  });

  it('broadcasts a write to the windows, as main does', async () => {
    app = await createTestApp();
    await app.mutate('issueCommentAdd', { key: 'NW-118', body: 'Noted.' });
    // Batched, as windows hear them.
    await expect.poll(() => app!.changed().flat()).toContain('issue_comments');
  });

  it('records what it hands the system instead of doing it', async () => {
    app = await createTestApp();
    await app.run('app.openExternal', {
      url: 'https://northwind-demo.atlassian.net/browse/NW-118',
    });
    expect(app.outbound()).toContainEqual(
      expect.objectContaining({
        kind: 'open',
        target: 'https://northwind-demo.atlassian.net/browse/NW-118',
      }),
    );
  });

  it('reaches nothing but its fake Jira', async () => {
    app = await createTestApp({ jira: true });
    await expect(fetch('https://example.com/')).rejects.toThrow(
      'a test app reaches nothing',
    );
    await app.run('issues.move', { key: 'NW-118', statusId: '10001' });
    await app.jira!.request({
      method: 'POST',
      path: '/rest/api/3/issue/NW-118/transitions',
    });
  });
});
