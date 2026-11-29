import type { DatabaseSync } from 'node:sqlite';

/**
 * Counted by user_version, it may not have run: a build from another
 * branch had a different step at its place. It did if the column is there.
 */
export const present = (db: DatabaseSync) =>
  (
    db.prepare('PRAGMA table_info(conversation_messages)').all() as {
      name: string;
    }[]
  ).some((column) => column.name === 'handoff');
