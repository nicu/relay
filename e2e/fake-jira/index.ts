// The real app online, against a fake Jira of its own (server.ts), started
// for each test on the test's seed. A request the fake has no route for
// fails the test, so nothing passes by not being asked.

import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test as base } from '../app';
import { palette, waiting } from '../helpers';
import { API } from './routes';
import { FakeJira, type Received } from './server';

export { API } from './routes';
export { FakeJira, type Match, type Received } from './server';

export const test = base.extend<{
  jira: FakeJira;
  /**
   * The moment Jira's clock starts at (as RELAY_DEMO_NOW), then runs on
   * from; real time when unset. The Guide's shots set it (shots.ts).
   */
  jiraNow: string | undefined;
}>({
  jiraNow: [undefined, { option: true }],
  jira: async ({ folder, jiraNow }, use) => {
    const jira = await new FakeJira(folder, { now: jiraNow }).start();
    await use(jira);
    await jira.stop();
    expect(
      jira.unknown.map((request) => `${request.method} ${request.path}`),
      'requests the fake Jira has no route for',
    ).toEqual([]);
  },
  env: async ({ jira }, use) => use({ RELAY_DEMO_JIRA: jira.origin }),
});

export { expect };

/** Whether main may reach the network, as Electron's `net.isOnline` says. */
const setOnline = (app: ElectronApplication, online: boolean) =>
  app.evaluate(({ net }, value) => {
    Object.defineProperty(net, 'isOnline', {
      value: () => value,
      configurable: true,
      writable: true,
    });
  }, online);

/** The connection goes: nothing is sent until it's back. */
export const goOffline = (app: ElectronApplication) => setOnline(app, false);

/** The connection is back, and the window hears so, as from the system. */
export async function goOnline(app: ElectronApplication, page: Page) {
  await setOnline(app, true);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
}

/** Refresh all from Jira, from the palette, with Jira's search failing once: an error recorded. */
export async function failedSync(page: Page, jira: FakeJira) {
  jira.failNext({ method: 'GET', path: `${API}/search/jql` }, 400, [
    'The search is down for maintenance.',
  ]);
  await palette(page, 'Refresh all lists');
  await page
    .getByTestId('palette-item')
    .filter({ hasText: 'Refresh all lists' })
    .first()
    .click();
  await jira.request({
    method: 'GET',
    path: `${API}/search/jql`,
    where: (request) => request.status === 400,
  });
}

/** The issue read again after `write` landed: the refresh after a push. */
export const refreshAfter = (jira: FakeJira, key: string, write: Received) =>
  jira.request({
    method: 'POST',
    path: `${API}/issue/bulkfetch`,
    where: (read) =>
      jira.requests.indexOf(read) > jira.requests.indexOf(write) &&
      (
        (read.body as { issueIdsOrKeys?: string[] }).issueIdsOrKeys ?? []
      ).includes(key),
  });

/** What Jira holds for an issue now. */
export const inJira = (jira: FakeJira, key: string) => {
  const issue = jira.state.issues.get(key);
  if (!issue) throw new Error(`Jira has no ${key}.`);
  return issue;
};

/** What the app asked Jira to change, in order: its writes, not its reads. */
export const writes = (jira: FakeJira) =>
  jira.requests.filter(
    (request) =>
      request.method !== 'GET' && request.path !== `${API}/issue/bulkfetch`,
  );

/** Jira's rich text for one plain paragraph, as the editor sends it. */
export const paragraph = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

/** The words of each comment Jira has on an issue, oldest first. */
export const thread = (jira: FakeJira, key: string) =>
  inJira(jira, key).comments.map((one) =>
    JSON.stringify(one.body)
      .match(/"text":"([^"]*)"/g)
      ?.map((t) => t.slice(8, -1))
      .join(''),
  );

/** Nothing waits for Jira any more: the title bar's count is gone. */
export const allSent = (page: Page) => expect(waiting(page)).toHaveCount(0);
