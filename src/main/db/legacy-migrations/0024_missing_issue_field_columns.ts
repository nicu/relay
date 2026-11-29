import type { DatabaseSync } from 'node:sqlite';

/**
 * The columns 0023 adds, on a database that recorded 0023 before it held
 * them (an early build ran it empty). Adds only those missing, so it does
 * nothing where 0023 ran in full.
 */
export function step(db: DatabaseSync) {
  const columns = new Set(
    (
      db.prepare('PRAGMA table_info(issue_details)').all() as { name: string }[]
    ).map((column) => column.name),
  );
  for (const column of ['rich_fields', 'field_screen']) {
    if (!columns.has(column))
      db.exec(`ALTER TABLE issue_details ADD COLUMN ${column} TEXT`);
  }
}
