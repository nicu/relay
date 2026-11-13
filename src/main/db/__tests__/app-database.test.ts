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
  withoutOnceAppWide,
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

  it('takes how the app runs from the app, and each account’s own look and notifications', () => {
    const merged = mergePreferences(
      // A stale copy of an account preference in the app's part loses.
      { timeFormat: '12h', fontSize: 14, sound: 'off' },
      { sound: 'subtle', syncEveryMinutes: 30, fontSize: 12 },
    );
    expect(merged.timeFormat).toBe('12h');
    expect(merged.fontSize).toBe(12);
    expect(merged.sound).toBe('subtle');
    expect(merged.syncEveryMinutes).toBe(30);
  });

  it('takes an old copy’s own settings but never its look, nor defaults for what it lacks', () => {
    // An account with only the whole set kept before accounts (no frame
    // opacity in it, an old colour): the look is the app's, as it is now.
    const own = withoutOnceAppWide(
      preferencesIn('account', { seed: '#111111', sound: 'off' }),
    );
    const merged = mergePreferences({ frameOpacity: 0, seed: '#d9485f' }, own);
    expect(merged.frameOpacity).toBe(0);
    expect(merged.seed).toBe('#d9485f');
    expect(merged.sound).toBe('off');
  });

  it('starts an account without its own look from the one the app kept before', () => {
    const merged = mergePreferences(
      { fontSize: 14, darkBackground: '#000000' },
      { sound: 'subtle' },
    );
    expect(merged.fontSize).toBe(14);
    expect(merged.darkBackground).toBe('#000000');
  });

  it('splits a whole set into its two parts', () => {
    const app = preferencesIn('app', DEFAULT_PREFERENCES);
    const account = preferencesIn('account', DEFAULT_PREFERENCES);
    expect(Object.keys(app)).toContain('shortcuts');
    expect(Object.keys(app)).not.toContain('quietHours');
    expect(Object.keys(account)).toContain('quietHours');
    // Each account's look and code are its own.
    expect(Object.keys(account)).toContain('darkBackground');
    expect(Object.keys(account)).toContain('repositories');
    expect({ ...app, ...account }).toEqual(DEFAULT_PREFERENCES);
  });

  it('says whose every store is', () => {
    expect(STORE_SCOPE['app.update']).toBe('app');
    expect(STORE_SCOPE.tabs).toBe('account');
  });
});

describe('app.db', () => {
  it('turns a v1 install’s warm surfaces into the backgrounds that look like it', () => {
    const app = appDatabase().settings;
    const account = createSettings(testDatabase());
    // Stored before backgrounds existed: no background colours in it.
    const {
      darkBackground: _dark,
      lightBackground: _light,
      ...before
    } = DEFAULT_PREFERENCES;
    account.set('app.preferences', {
      ...before,
      surfaces: 'warm',
    } as unknown as typeof DEFAULT_PREFERENCES);
    adoptAppSettings(app, account);
    const kept = app.get('app.preferences') ?? {};
    expect(kept.darkBackground).toBeDefined();
    expect(kept.darkBackground).not.toBe(DEFAULT_PREFERENCES.darkBackground);
  });

  it('keeps a v1 install’s look and repositories as where every account starts', () => {
    const app = appDatabase().settings;
    const account = createSettings(testDatabase());
    account.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      seed: '#d9485f',
      frameOpacity: 0,
      repositories: [{ id: 'r', name: 'relay', path: '/code/relay' }],
    });
    adoptAppSettings(app, account);
    const merged = mergePreferences(
      app.get('app.preferences'),
      withoutOnceAppWide(
        preferencesIn('account', account.get('app.preferences')),
      ),
    );
    expect(merged.seed).toBe('#d9485f');
    expect(merged.frameOpacity).toBe(0);
    expect(merged.repositories).toHaveLength(1);
  });

  it('starts from the account open when it is made, and keeps what it has after', () => {
    const app = appDatabase().settings;
    const account = createSettings(testDatabase());
    account.set('app.theme', 'dark');
    account.set('app.preferences', {
      ...DEFAULT_PREFERENCES,
      timeFormat: '12h',
      sound: 'off',
    });
    account.set('updates.announced', '1.2.0');

    adoptAppSettings(app, account);

    expect(app.get('app.theme')).toBe('dark');
    expect(app.get('app.preferences')?.timeFormat).toBe('12h');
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
