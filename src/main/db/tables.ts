// What a connection's statements read and write, by table (docs/plans/
// foundations.md › Phase 4): SQLite's authorizer names every table a
// statement touches when it's prepared, so each statement knows its tables
// before it runs, and every repository's writes are seen with no repository
// saying so. A write's tables are announced once they're committed: at once
// outside a transaction, at its COMMIT inside one, never after a ROLLBACK.
// Reads are only recorded after `startReading` (the test that holds each query's
// `reads` to what it does).

import { constants, type DatabaseSync, type StatementSync } from 'node:sqlite';

/** The tables one statement reads and writes, triggers' writes included. */
interface Touched {
  reads: Set<string>;
  writes: Set<string>;
}

export interface TableRecorder {
  /**
   * Called after each committed write with the tables it wrote (an
   * autocommitted statement, or a transaction at its COMMIT).
   */
  onWritten(listener: (tables: string[]) => void): () => void;
  /**
   * Records the tables statements read from now until the returned call,
   * which says what they were: a query answered later (in slices) is read
   * across its awaits.
   */
  startReading(): () => Set<string>;
}

/**
 * SQLite's own tables and its table-valued functions (`json_each`, the
 * size report `dbstat`): no query names them, no write changes them.
 */
const FUNCTIONS = new Set(['json_each', 'json_tree', 'dbstat']);
const isInternal = (table: string) =>
  table.startsWith('sqlite_') ||
  table.startsWith('pragma_') ||
  FUNCTIONS.has(table);

/**
 * Where a connection keeps its recorder: on the connection itself, so a test
 * that loads main's modules afresh (src/test/app.ts) finds the one main put.
 */
const RECORDER = Symbol.for('relay.tableRecorder');
type Recorded = DatabaseSync & { [RECORDER]?: TableRecorder };

/** The recorder on `db`, put on it the first time it's asked for. */
export function recordTables(db: DatabaseSync): TableRecorder {
  const known = (db as Recorded)[RECORDER];
  if (known) return known;

  let preparing: Touched | null = null;
  db.setAuthorizer((action, table) => {
    if (!preparing || !table || isInternal(table)) return constants.SQLITE_OK;
    if (action === constants.SQLITE_READ) preparing.reads.add(table);
    else if (
      action === constants.SQLITE_INSERT ||
      action === constants.SQLITE_UPDATE ||
      action === constants.SQLITE_DELETE
    )
      preparing.writes.add(table);
    return constants.SQLITE_OK;
  });

  const touchedBy = <T>(work: () => T): [T, Touched] => {
    const outer = preparing;
    const touched: Touched = { reads: new Set(), writes: new Set() };
    preparing = touched;
    try {
      return [work(), touched];
    } finally {
      preparing = outer;
    }
  };

  const listeners = new Set<(tables: string[]) => void>();
  const pending = new Set<string>();
  let read: Set<string> | null = null;

  const flush = () => {
    if (pending.size === 0) return;
    const tables = [...pending];
    pending.clear();
    for (const listener of listeners) listener(tables);
  };

  const ran = ({ reads, writes }: Touched) => {
    if (read) for (const table of reads) read.add(table);
    if (writes.size === 0) return;
    for (const table of writes) pending.add(table);
    if (!db.isTransaction) flush();
  };

  const prepare = db.prepare.bind(db);
  db.prepare = (sql: string) => {
    const [statement, touched] = touchedBy(() => prepare(sql));
    return watched(statement, () => ran(touched));
  };

  const exec = db.exec.bind(db);
  db.exec = (sql: string) => {
    const [, touched] = touchedBy(() => exec(sql));
    ran(touched);
    if (db.isTransaction) return;
    // A ROLLBACK leaves nothing written; a COMMIT (or a write outside a
    // transaction) announces what was.
    if (/^\s*ROLLBACK\s*;?\s*$/i.test(sql)) pending.clear();
    else flush();
  };

  const recorder: TableRecorder = {
    onWritten(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    startReading() {
      const tables = new Set<string>();
      read = tables;
      return () => {
        if (read === tables) read = null;
        return tables;
      };
    },
  };
  Object.defineProperty(db, RECORDER, { value: recorder });
  return recorder;
}

/** `statement`, calling `ran` each time it runs. */
function watched(statement: StatementSync, ran: () => void): StatementSync {
  for (const method of ['run', 'all', 'get', 'iterate'] as const) {
    const original = statement[method].bind(statement) as (
      ...params: unknown[]
    ) => unknown;
    Object.defineProperty(statement, method, {
      value: (...params: unknown[]) => {
        const result = original(...params);
        ran();
        return result;
      },
    });
  }
  return statement;
}
