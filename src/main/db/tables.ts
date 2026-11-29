// What a connection's statements read and write, by table (docs/plans/
// foundations.md › Phase 4): SQLite's authorizer names every table a
// statement touches when it's prepared, so each statement knows its tables
// before it runs, and every repository's writes are seen with no repository
// saying so. A write's tables are announced once they're committed: at once
// outside a transaction, at its COMMIT inside one, never after a ROLLBACK.
// Reads are only recorded after `startReading` (the test that holds each query's
// `reads` to what it does).

import { constants, type DatabaseSync, type StatementSync } from 'node:sqlite';
import type { Source } from '../../shared/data/tables';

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
   * A source outside the database changed (`OUTSIDE_SOURCES`: the captures,
   * the files on disk), heard as a write is, by its one owner.
   */
  mark(sources: readonly string[]): void;
  /**
   * Hears how long the listeners took per committed write, those its
   * listeners' own writes set off included (the load log).
   */
  timeListeners(report: (ms: number) => void): void;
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

  let timed: ((ms: number) => void) | null = null;
  let flushing = 0;
  const flush = () => {
    if (pending.size === 0) return;
    const tables = [...pending];
    pending.clear();
    const at = flushing === 0 ? performance.now() : 0;
    flushing++;
    try {
      for (const listener of listeners) listener(tables);
    } finally {
      flushing--;
      if (flushing === 0) timed?.(performance.now() - at);
    }
  };

  const prepare = db.prepare.bind(db);
  // Rows this connection has changed so far, triggers' included: a write
  // that changed none (an UPDATE matching nothing, an INSERT OR IGNORE that
  // was ignored) announces nothing, or a read path doing one would set off
  // every window's reads again, and again.
  const totalChanges = prepare('SELECT total_changes() AS n');
  const changesSoFar = () => Number((totalChanges.get() as { n: number }).n);

  /** Runs `work`, a statement whose tables are `touched`, keeping what it did. */
  const running = <T>({ reads, writes }: Touched, work: () => T): T => {
    if (read) for (const table of reads) read.add(table);
    if (writes.size === 0) return work();
    const before = changesSoFar();
    const result = work();
    if (changesSoFar() === before) return result;
    for (const table of writes) pending.add(table);
    if (!db.isTransaction) flush();
    return result;
  };

  db.prepare = (sql: string) => {
    const [statement, touched] = touchedBy(() => prepare(sql));
    return watched(statement, (work) => running(touched, work));
  };

  const exec = db.exec.bind(db);
  db.exec = (sql: string) => {
    // Prepared and run at once: its tables are known once it has run.
    const before = changesSoFar();
    const [, { reads, writes }] = touchedBy(() => exec(sql));
    if (read) for (const table of reads) read.add(table);
    if (writes.size > 0 && changesSoFar() !== before)
      for (const table of writes) pending.add(table);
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
    timeListeners(report) {
      timed = report;
    },
    mark(sources) {
      for (const source of sources) pending.add(source);
      if (!db.isTransaction) flush();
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

/** `statement`, each run of it going through `run`. */
function watched(
  statement: StatementSync,
  run: <T>(work: () => T) => T,
): StatementSync {
  for (const method of ['run', 'all', 'get', 'iterate'] as const) {
    const original = statement[method].bind(statement) as (
      ...params: unknown[]
    ) => unknown;
    Object.defineProperty(statement, method, {
      value: (...params: unknown[]) => run(() => original(...params)),
    });
  }
  return statement;
}

/**
 * Calls `listener` after each committed write to any of `tables` (every
 * write, with none named) on `db`, with what was written: how main's own
 * features follow the data, as windows do (docs/data-layer.md › Refresh by
 * table). Returns the call that stops it.
 */
export function onWritten(
  db: DatabaseSync,
  tables: readonly Source[] | null,
  listener: (written: string[]) => void,
): () => void {
  const wanted = tables && new Set<string>(tables);
  return recordTables(db).onWritten((written) => {
    if (!wanted || written.some((table) => wanted.has(table)))
      listener(written);
  });
}
