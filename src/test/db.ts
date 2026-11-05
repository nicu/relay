import { openDatabase, type Database } from '../main/db/database';
import { openKnowledgeIndex } from '../main/db/knowledge-index';

/**
 * The real schema, every migration, in memory: tests of main run on SQLite
 * as the app does, with no Electron. Mark the test file
 * `// @vitest-environment node`.
 */
export function testDatabase(): Database {
  return openDatabase(':memory:');
}

/** Product knowledge's index (its own file in the app), in memory. */
export function testKnowledgeIndex(): Database {
  return openKnowledgeIndex(':memory:');
}
