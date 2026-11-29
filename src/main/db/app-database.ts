import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  normalizePreferences,
  ONCE_APP_WIDE,
  preferencesIn,
} from '../../shared/settings';
import { makePrivate, migrate, type Database } from './database';
import { migrationsFrom, type MigrationCode } from './migration-list';
import { recordTables } from './tables';
import { createSettings, type Settings } from './settings';

/** The app's own database, beside `accounts.json` in userData. */
export const APP_DB_FILE = 'app.db';

/** app.db's migrations: its own folder, numbered apart from an account's. */
export const APP_MIGRATIONS = migrationsFrom(
  import.meta.glob<string>('./app-migrations/*.sql', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
  import.meta.glob<MigrationCode>('./app-migrations/*.ts', { eager: true }),
);

/**
 * userData/app.db: what is the app's whichever account is shown
 * (docs/plans/multi-account.md › Preferences). Only main opens it.
 */
export function openAppDatabase(userData: string): {
  db: Database;
  settings: Settings;
} {
  const file = path.join(userData, APP_DB_FILE);
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  makePrivate(file);
  migrate(db, APP_MIGRATIONS);
  // Its writes are announced by table too (tables.ts): `settings` is the
  // app-wide part of what queries read as the account's `settings`.
  recordTables(db);
  return { db, settings: createSettings(db) };
}

/**
 * Fills app.db from the account open when it was first made, which held
 * everything before accounts kept their own: the theme, the app-wide part
 * of its preferences, the last update announced. Anything app.db already
 * has stays.
 */
export function adoptAppSettings(app: Settings, account: Settings) {
  const theme = account.get('app.theme');
  if (app.get('app.theme') === undefined && theme !== undefined)
    app.set('app.theme', theme);
  const legacy = account.get('app.preferences');
  if (app.get('app.preferences') === undefined && legacy !== undefined) {
    // And what was app-wide then and is each account's now (the look,
    // repositories, the Assistant): kept here as stored, where every
    // account without its own starts (mergePreferences).
    // Read as normalized: an old `surfaces` (warm, tinted) becomes the
    // backgrounds that look like it. Only what was stored, or so derived.
    const stored = (legacy ?? {}) as Record<string, unknown>;
    const normalized = normalizePreferences(legacy);
    const kept = new Set<string>(Object.keys(stored));
    if (Object.hasOwn(stored, 'surfaces')) {
      kept.add('darkBackground');
      kept.add('lightBackground');
    }
    const once = Object.fromEntries(
      ONCE_APP_WIDE.filter((key) => kept.has(key)).map((key) => [
        key,
        normalized[key],
      ]),
    );
    app.set('app.preferences', {
      ...once,
      ...preferencesIn('app', normalized),
    });
  }
  const announced = account.get('updates.announced');
  if (app.get('updates.announced') === undefined && announced !== undefined)
    app.set('updates.announced', announced);
}
