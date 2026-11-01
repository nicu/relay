import { expect, test } from './app';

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
