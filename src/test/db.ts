import { openDatabase, type Database } from '../main/db/database';

/**
 * The real schema, every migration, in memory: tests of main run on SQLite
 * as the app does, with no Electron. Mark the test file
 * `// @vitest-environment node`.
 */
export function testDatabase(): Database {
  return openDatabase(':memory:');
}
