// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import {
  DEFAULT_PREFERENCES,
  mergePreferences,
  PREFERENCE_SCOPE,
  preferencesIn,
} from '../../../shared/settings';
import { STORE_SCOPE } from '../../../shared/stores';
import { adoptAppSettings, openAppDatabase } from '../app-database';
import { createSettings } from '../settings';

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const appDatabase = () => {
  const userData = mkdtempSync(path.join(tmpdir(), 'relay-app-db-'));
  made.push(userData);
  return openAppDatabase(userData);
};

describe('Preferences, app-wide and per account', () => {
  it('names a place for every preference', () => {
    expect(Object.keys(PREFERENCE_SCOPE).sort()).toEqual(
      Object.keys(DEFAULT_PREFERENCES).sort(),
    );
  });

  it('takes the app’s looks and the account’s notifications, each from its own part', () => {
    const merged = mergePreferences(
      // A stale copy of an account preference in the app's part loses.
      { fontSize: 14, sound: 'off', repositories: [] },
      { sound: 'subtle', syncEveryMinutes: 30, fontSize: 12 },
    );
    expect(merged.fontSize).toBe(14);
    expect(merged.sound).toBe('subtle');
    expect(merged.syncEveryMinutes).toBe(30);
  });

  it('splits a whole set into its two parts', () => {
    const app = preferencesIn('app', DEFAULT_PREFERENCES);
    const account = preferencesIn('account', DEFAULT_PREFERENCES);
    expect(Object.keys(app)).toContain('darkBackground');
    expect(Object.keys(app)).not.toContain('quietHours');
    expect(Object.keys(account)).toContain('quietHours');
    expect({ ...app, ...account }).toEqual(DEFAULT_PREFERENCES);
  });

  it('says whose every store is', () => {
    expect(STORE_SCOPE['app.update']).toBe('app');
    expect(STORE_SCOPE.tabs).toBe('account');
  });
});

describe('app.db', () => {
  it('starts from the account open when it is made, and keeps what it has after', () => {
    const app = appDatabase().settings;
    const account = createSettings(testDatabase());
    account.set('app.theme', 'dark');
    account.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      fontSize: 14,
      sound: 'off',
    });
    account.set('updates.announced', '1.2.0');

    adoptAppSettings(app, account);

    expect(app.get('app.theme')).toBe('dark');
    expect(app.get('app.preferences')?.fontSize).toBe(14);
    // An account's own preference stays out of the app's part.
    expect(app.get('app.preferences')).not.toHaveProperty('sound');
    expect(app.get('updates.announced')).toBe('1.2.0');

    const other = createSettings(testDatabase());
    other.set('app.theme', 'light');
    adoptAppSettings(app, other);
    expect(app.get('app.theme')).toBe('dark');
  });

  it('opens again with what was written', () => {
    const userData = mkdtempSync(path.join(tmpdir(), 'relay-app-db-'));
    made.push(userData);
    const first = openAppDatabase(userData);
    first.settings.set('app.theme', 'light');
    first.db.close();
    expect(openAppDatabase(userData).settings.get('app.theme')).toBe('light');
  });
});
