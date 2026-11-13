import { _electron as electron } from '@playwright/test';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, mainWindow, test } from '../app';
import { ready } from '../helpers';

// A folder as a build before multi-account left it (accounts.json version
// 1, no app.db, the theme and every preference in the account's database):
// the next launch is still signed in, on the same look and preferences
// (docs/plans/multi-account.md › The registry and migrating).
test('an earlier version’s folder opens signed in, its theme and preferences kept', async ({
  app,
  page,
  folder,
  env,
}) => {
  await ready(page);
  await app.close();

  const registry = JSON.parse(
    readFileSync(path.join(folder, 'accounts.json'), 'utf8'),
  ) as { lastShown: string; accounts: { key: string; dir: string }[] };
  writeFileSync(
    path.join(folder, 'accounts.json'),
    JSON.stringify({
      current: registry.lastShown,
      dirs: Object.fromEntries(
        registry.accounts.map((entry) => [entry.key, entry.dir]),
      ),
    }),
  );
  for (const name of ['app.db', 'app.db-wal', 'app.db-shm'])
    rmSync(path.join(folder, name), { force: true });
  const db = new DatabaseSync(path.join(folder, 'relay.db'));
  const set = db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
  );
  set.run('app.theme', JSON.stringify('dark'));
  set.run('app.preferences', JSON.stringify({ fontSize: 14, sound: 'off' }));
  db.prepare("DELETE FROM settings WHERE key = 'account.preferences'").run();
  db.close();

  const again = await electron.launch({
    args: ['.vite/build/main.cjs'],
    env: { ...process.env, RELAY_DEMO_JIRA: '', RELAY_DEMO: folder, ...env },
  });
  try {
    const next = await mainWindow(again);
    next.setDefaultTimeout(10_000);
    await ready(next);
    await expect(next.getByTestId('account-switcher')).toContainText(
      'northwind-demo',
    );
    await expect(next.locator('html')).toHaveAttribute('data-theme', 'dark');
    const prefs = await next.evaluate(() =>
      window.relay.stores.get('app.preferences'),
    );
    expect(prefs).toMatchObject({ fontSize: 14, sound: 'off' });
    const upgraded = JSON.parse(
      readFileSync(path.join(folder, 'accounts.json'), 'utf8'),
    );
    expect(upgraded).toMatchObject({
      version: 2,
      lastShown: registry.lastShown,
    });
  } finally {
    await again.close();
  }
});
