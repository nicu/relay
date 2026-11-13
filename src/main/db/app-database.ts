import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { normalizePreferences, preferencesIn } from '../../shared/settings';
import appSettings from './app-migrations/0001_app_settings.sql?raw';
import mcpClients from './app-migrations/0002_mcp_clients.sql?raw';
import { makePrivate, migrate, type Database } from './database';
import { createSettings, type Settings } from './settings';

/** The app's own database, beside `accounts.json` in userData. */
export const APP_DB_FILE = 'app.db';

/** app.db's migrations: its own list, numbered apart from an account's. */
export const APP_MIGRATIONS = [
  { name: '0001_app_settings', step: appSettings },
  { name: '0002_mcp_clients', step: mcpClients },
];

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
  if (app.get('app.preferences') === undefined && legacy !== undefined)
    app.set(
      'app.preferences',
      preferencesIn('app', normalizePreferences(legacy)),
    );
  const announced = account.get('updates.announced');
  if (app.get('updates.announced') === undefined && announced !== undefined)
    app.set('updates.announced', announced);
}
