import type { ElectronApplication } from '@playwright/test';
import { expect, test } from './app';
import { test as online } from './fake-jira';
import { show } from './helpers';

// The renderer holds no credentials (CLAUDE.md › Data): what the demo keeps
// as secrets must never reach a page, a store, storage or the console.
const SECRETS = ['demo-token', 'calendar.example.com/ical/demo'];

test('secrets never reach the renderer', async ({ page }) => {
  const logged: string[] = [];
  page.on('console', (message) => logged.push(message.text()));
  await expect(page.getByText('My work').first()).toBeVisible();

  const seen = await page.evaluate(async () => {
    const relay = (window as unknown as { relay: Record<string, never> }).relay;
    const stores = relay.stores as unknown as {
      get(id: string): unknown;
    };
    const ids = [
      'app.preferences',
      'jira.connection',
      'mcp.status',
      'calendar.feed',
      'issues.tabs',
    ];
    return JSON.stringify({
      stores: ids.map((id) => stores.get(id)),
      local: { ...localStorage },
      session: { ...sessionStorage },
      text: document.documentElement.outerHTML,
    });
  });
  for (const secret of SECRETS) {
    expect(seen).not.toContain(secret);
    expect(logged.join('\n')).not.toContain(secret);
  }
});

test('the bridge offers no way around main', async ({ page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  const surface = await page.evaluate(() => ({
    keys: Object.keys((window as unknown as { relay: object }).relay).sort(),
    node: typeof (window as unknown as { require?: unknown }).require,
    process: typeof (window as unknown as { process?: unknown }).process,
  }));
  expect(surface.keys).toEqual([
    'commands',
    'data',
    'frame',
    'stores',
    'window',
  ]);
  expect(surface.node).toBe('undefined');
  expect(surface.process).toBe('undefined');
});

test('the renderer reaches nothing outside the app', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => {
    const { protocol } = new URL(request.url());
    if (protocol === 'http:' || protocol === 'https:') {
      outside.push(request.url());
    }
  });
  await expect(page.getByText('My work').first()).toBeVisible();
  for (const number of [1, 2, 3, 4, 5, 6, 7]) {
    await page.keyboard.press(`Control+${number}`);
    await page.waitForTimeout(100);
  }
  expect(outside).toEqual([]);
});

/**
 * What main gets trying `url` every way it could: Node's fetch, Electron's
 * `net` (fetch and request), the session's fetch, and Node's https.
 */
const reachFromMain = (app: ElectronApplication, url: string) =>
  app.evaluate(async ({ net, session }, target) => {
    const how = (work: () => Promise<unknown>) =>
      work().then(
        () => 'reached',
        (error: { code?: string; cause?: { code?: string } }) =>
          error.cause?.code ?? error.code ?? String(error),
      );
    const https = process.getBuiltinModule('node:https');
    return {
      fetch: await how(() => fetch(target)),
      netFetch: await how(() => net.fetch(target)),
      netRequest: await how(async () => net.request(target)),
      session: await how(() => session.defaultSession.fetch(target)),
      https: await how(async () => https.get(target).destroy()),
    };
  }, url);

const REFUSED = {
  fetch: 'ENOTFOUND',
  netFetch: 'ENOTFOUND',
  netRequest: 'ENOTFOUND',
  session: 'ENOTFOUND',
  https: 'ENOTFOUND',
};

test('main reaches nothing outside the app', async ({ app, page }) => {
  await expect(page.getByText('My work').first()).toBeVisible();
  expect(await reachFromMain(app, 'https://api.github.com/')).toEqual(REFUSED);
  expect(
    await reachFromMain(app, 'https://northwind-demo.atlassian.net/'),
  ).toEqual(REFUSED);
});

online(
  'with a Jira to talk to, the fake is the only host anything reaches',
  async ({ app, page, jira }) => {
    const outside: string[] = [];
    page.on('request', (request) => {
      const { protocol } = new URL(request.url());
      if (protocol === 'http:' || protocol === 'https:') {
        outside.push(request.url());
      }
    });
    await expect(page.getByText('My work').first()).toBeVisible();
    // Online: it read the site from the fake.
    await jira.request({ method: 'GET', path: '/rest/api/3/project/search' });
    for (const name of [
      'inbox',
      'myWork',
      'timesheet',
      'rules',
      'activity',
      'triage',
    ] as const)
      await show(page, name);
    expect(outside).toEqual([]);

    expect(await reachFromMain(app, 'https://api.github.com/')).toEqual(
      REFUSED,
    );
    expect(
      await reachFromMain(app, 'https://northwind-demo.atlassian.net/'),
    ).toEqual(REFUSED);
    // Another port on this machine isn't the fake either.
    const port = Number(new URL(jira.origin).port);
    expect(await reachFromMain(app, `http://127.0.0.1:${port + 1}/`)).toEqual(
      REFUSED,
    );
    const fake = await reachFromMain(app, `${jira.origin}/rest/api/3/myself`);
    expect(fake.fetch).toBe('reached');
    expect(fake.netFetch).toBe('reached');
  },
);
