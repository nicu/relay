// The code index's file (docs/plans/code-index.md › Where it lives):
// `code.db` beside the app's database, written only by the code index's
// utility process (code/worker.ts), read by it and, read-only, by the
// Assistant's worker. Rebuildable from git, so a schema it doesn't match
// is dropped and made again, not migrated.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { GraphSource } from '../../shared/code/graph';
import type {
  CodeEdge,
  CodeGraph,
  CodeNode,
  FileFacts,
} from '../../shared/code/types';
import { codeNameWords } from '../../shared/code/words';
import { CODE_FILE } from '../accounts';
import { makePrivate, type Database } from './database';
import schema from './code-index.sql?raw';

/**
 * The schema's version (`user_version`); bump it when the schema changes,
 * or what search indexes does (2: `codeNameWords`, so `And3DS` is `3ds`).
 */
const INDEX_SCHEMA = 2;
const TABLES = [
  'code_blobs',
  'code_repos',
  'code_files',
  'code_nodes',
  'code_edges',
  'code_search',
  'code_runs',
];
const BUSY_MS = 10_000;

/** The index's file, beside the app's database. */
export const codeIndexFile = (dbFile: string) =>
  path.join(path.dirname(dbFile), CODE_FILE);

/** Opens (or makes) the index to write; a stale schema starts again empty. */
export function openCodeIndex(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
  if (file !== ':memory:') makePrivate(file);
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as {
    user_version: number;
  };
  if (version !== INDEX_SCHEMA) {
    db.exec('BEGIN');
    for (const table of TABLES) db.exec(`DROP TABLE IF EXISTS ${table}`);
    db.exec(schema);
    db.exec(`PRAGMA user_version = ${INDEX_SCHEMA}`);
    db.exec('COMMIT');
  }
  return db;
}

/** The index read-only, as the Assistant's worker reads it; null before the first run made it. */
export function openCodeIndexReadOnly(file: string): Database | null {
  if (!existsSync(file)) return null;
  try {
    const db = new DatabaseSync(file, { readOnly: true });
    db.exec(`PRAGMA busy_timeout = ${BUSY_MS}`);
    const { user_version: version } = db
      .prepare('PRAGMA user_version')
      .get() as { user_version: number };
    if (version !== INDEX_SCHEMA) {
      db.close();
      return null;
    }
    return db;
  } catch {
    return null;
  }
}

export interface CodeRun {
  inputs: string;
  startedAt: number;
  finishedAt: number;
  files: number;
  parsed: number;
  symbols: number;
  edges: number;
  routes: number;
}

interface NodeRow {
  id: string;
  kind: CodeNode['kind'];
  label: string;
  repo: string | null;
  path: string | null;
  line: number | null;
  end_line: number | null;
  symbol_kind: CodeNode['symbolKind'] | null;
  signature: string | null;
  doc: string | null;
  exported: number | null;
}

interface EdgeRow {
  from_id: string;
  to_id: string;
  kind: CodeEdge['kind'];
  method: CodeEdge['method'];
  at_file: string | null;
  at_line: number | null;
}

const nodeOf = (row: NodeRow): CodeNode => ({
  id: row.id,
  kind: row.kind,
  label: row.label,
  ...(row.repo !== null ? { repo: row.repo } : {}),
  ...(row.path !== null ? { path: row.path } : {}),
  ...(row.line !== null ? { line: row.line } : {}),
  ...(row.end_line !== null ? { endLine: row.end_line } : {}),
  ...(row.symbol_kind !== null ? { symbolKind: row.symbol_kind } : {}),
  ...(row.signature !== null ? { signature: row.signature } : {}),
  ...(row.doc !== null ? { doc: row.doc } : {}),
  ...(row.exported !== null ? { exported: row.exported === 1 } : {}),
});

const edgeOf = (row: EdgeRow): CodeEdge => ({
  from: row.from_id,
  to: row.to_id,
  kind: row.kind,
  method: row.method,
  ...(row.at_file !== null && row.at_line !== null
    ? { at: { file: row.at_file, line: row.at_line } }
    : {}),
});

/** A symbol's words for search: its name split, its class, its file's name. */
export function searchWords(node: CodeNode): string {
  const file =
    node.path
      ?.split('/')
      .pop()
      ?.replace(/\.\w+$/, '') ?? '';
  return [
    ...codeNameWords(node.label),
    node.label.split('.').pop() ?? '',
    ...codeNameWords(file),
  ].join(' ');
}

/** An FTS5 expression for words a model typed: each a prefix, any may match. */
export function codeSearchExpression(query: string): string | null {
  const words = [
    ...new Set(
      query
        .split(/\s+/)
        .flatMap((word) => [word, ...codeNameWords(word)])
        .map((word) => word.replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase())
        .filter((word) => word.length > 1),
    ),
  ];
  return words.length ? words.map((word) => `"${word}"*`).join(' OR ') : null;
}

/** The index's reads and writes. */
export function createCodeIndexRepository(db: Database) {
  const nodeById = db.prepare('SELECT * FROM code_nodes WHERE id = ?');
  const outOf = db.prepare('SELECT * FROM code_edges WHERE from_id = ?');
  const intoOf = db.prepare('SELECT * FROM code_edges WHERE to_id = ?');

  const graph: GraphSource = {
    node: (id) => {
      const row = nodeById.get(id) as NodeRow | undefined;
      return row ? nodeOf(row) : undefined;
    },
    out: (id) => (outOf.all(id) as unknown as EdgeRow[]).map(edgeOf),
    in: (id) => (intoOf.all(id) as unknown as EdgeRow[]).map(edgeOf),
  };

  return {
    graph,

    /** Facts cached for these blobs (parsed by `version`'s detectors). */
    cachedBlobs(version: string): Set<string> {
      const rows = db
        .prepare('SELECT blob, grammar FROM code_blobs WHERE version = ?')
        .all(version) as { blob: string; grammar: string }[];
      return new Set(rows.map((row) => `${row.blob}:${row.grammar}`));
    },
    saveBlob(blob: string, grammar: string, version: string, facts: FileFacts) {
      db.prepare(
        'INSERT OR REPLACE INTO code_blobs (blob, grammar, version, facts) VALUES (?, ?, ?, ?)',
      ).run(blob, grammar, version, JSON.stringify(facts));
    },
    blobFacts(blob: string, grammar: string): FileFacts | null {
      const row = db
        .prepare('SELECT facts FROM code_blobs WHERE blob = ? AND grammar = ?')
        .get(blob, grammar) as { facts: string } | undefined;
      return row ? (JSON.parse(row.facts) as FileFacts) : null;
    },

    /** Replaces the files, the graph and its search, and records the run; blobs no file holds go. */
    writeIndex(
      repos: { name: string; path: string; head: string }[],
      files: { repo: string; path: string; blob: string }[],
      built: CodeGraph,
      run: CodeRun,
    ) {
      db.exec('BEGIN');
      try {
        for (const table of [
          'code_repos',
          'code_files',
          'code_nodes',
          'code_edges',
          'code_search',
        ])
          db.exec(`DELETE FROM ${table}`);
        const repo = db.prepare(
          'INSERT INTO code_repos (name, path, head) VALUES (?, ?, ?)',
        );
        for (const one of repos) repo.run(one.name, one.path, one.head);
        const file = db.prepare(
          'INSERT INTO code_files (repo, path, blob) VALUES (?, ?, ?)',
        );
        for (const one of files) file.run(one.repo, one.path, one.blob);
        const node = db.prepare(
          `INSERT OR IGNORE INTO code_nodes
             (id, kind, label, name, repo, path, line, end_line, symbol_kind, signature, doc, exported)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        const search = db.prepare(
          'INSERT INTO code_search (node_id, words, signature, doc) VALUES (?, ?, ?, ?)',
        );
        for (const one of built.nodes) {
          const name =
            one.kind === 'symbol'
              ? (one.label.split('.').pop() ?? one.label)
              : one.label;
          node.run(
            one.id,
            one.kind,
            one.label,
            name,
            one.repo ?? null,
            one.path ?? null,
            one.line ?? null,
            one.endLine ?? null,
            one.symbolKind ?? null,
            one.signature ?? null,
            one.doc ?? null,
            one.exported === undefined ? null : one.exported ? 1 : 0,
          );
          if (one.kind === 'symbol')
            search.run(
              one.id,
              searchWords(one),
              one.signature ?? '',
              one.doc ?? '',
            );
        }
        const edge = db.prepare(
          'INSERT INTO code_edges (from_id, to_id, kind, method, at_file, at_line) VALUES (?, ?, ?, ?, ?, ?)',
        );
        for (const one of built.edges)
          edge.run(
            one.from,
            one.to,
            one.kind,
            one.method,
            one.at?.file ?? null,
            one.at?.line ?? null,
          );
        db.exec(
          `DELETE FROM code_blobs WHERE NOT EXISTS
             (SELECT 1 FROM code_files f WHERE f.blob = code_blobs.blob)`,
        );
        db.prepare(
          `INSERT INTO code_runs (inputs, started_at, finished_at, files, parsed, symbols, edges, routes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          run.inputs,
          run.startedAt,
          run.finishedAt,
          run.files,
          run.parsed,
          run.symbols,
          run.edges,
          run.routes,
        );
        db.exec(
          'DELETE FROM code_runs WHERE id NOT IN (SELECT id FROM code_runs ORDER BY id DESC LIMIT 20)',
        );
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },

    lastRun(): CodeRun | undefined {
      const row = db
        .prepare('SELECT * FROM code_runs ORDER BY id DESC LIMIT 1')
        .get() as
        | {
            inputs: string;
            started_at: number;
            finished_at: number;
            files: number;
            parsed: number;
            symbols: number;
            edges: number;
            routes: number;
          }
        | undefined;
      return row
        ? {
            inputs: row.inputs,
            startedAt: row.started_at,
            finishedAt: row.finished_at,
            files: row.files,
            parsed: row.parsed,
            symbols: row.symbols,
            edges: row.edges,
            routes: row.routes,
          }
        : undefined;
    },

    // ── Reads for queries ─────────────────────────────────────────
    search(query: string, limit: number, repo?: string): CodeNode[] {
      const match = codeSearchExpression(query);
      if (!match) return [];
      const rows = db
        .prepare(
          `SELECT n.* FROM code_search s JOIN code_nodes n ON n.id = s.node_id
           WHERE code_search MATCH ? AND (? IS NULL OR n.repo = ?)
           ORDER BY bm25(code_search, 0, 4.0, 1.0, 1.0), n.id LIMIT ?`,
        )
        .all(match, repo ?? null, repo ?? null, limit) as unknown as NodeRow[];
      return rows.map(nodeOf);
    },
    /** Symbols named `name` (the last part of their qualified name), or with that qualified name. */
    symbolsNamed(name: string, limit = 20): CodeNode[] {
      const last = name.split('.').pop() ?? name;
      const rows = db
        .prepare(
          `SELECT * FROM code_nodes WHERE kind = 'symbol' AND name = ?
           ORDER BY (label = ?) DESC, id LIMIT ?`,
        )
        .all(last, name, limit) as unknown as NodeRow[];
      return rows.map(nodeOf);
    },
    /** The innermost symbol of a file holding `line`. */
    symbolAt(
      repo: string,
      filePath: string,
      line: number,
    ): CodeNode | undefined {
      const row = db
        .prepare(
          `SELECT * FROM code_nodes WHERE kind = 'symbol' AND repo = ? AND path = ?
           AND line <= ? AND end_line >= ? ORDER BY line DESC, end_line LIMIT 1`,
        )
        .get(repo, filePath, line, line) as NodeRow | undefined;
      return row ? nodeOf(row) : undefined;
    },
    nodesOfKind(
      kind: CodeNode['kind'],
      repo?: string,
      limit = 500,
    ): CodeNode[] {
      const rows = db
        .prepare(
          'SELECT * FROM code_nodes WHERE kind = ? AND (? IS NULL OR repo = ?) ORDER BY repo, label LIMIT ?',
        )
        .all(kind, repo ?? null, repo ?? null, limit) as unknown as NodeRow[];
      return rows.map(nodeOf);
    },
    /** The whole graph: for a diagram of a small repository, or a filter over it. */
    allGraph(): CodeGraph {
      return {
        nodes: (
          db.prepare('SELECT * FROM code_nodes').all() as unknown as NodeRow[]
        ).map(nodeOf),
        edges: (
          db.prepare('SELECT * FROM code_edges').all() as unknown as EdgeRow[]
        ).map(edgeOf),
      };
    },
    /** A file's blob and its repository's folder, to read a symbol's text. */
    fileBlob(
      repo: string,
      filePath: string,
    ): { blob: string; folder: string } | null {
      const row = db
        .prepare(
          `SELECT f.blob AS blob, r.path AS folder FROM code_files f
           JOIN code_repos r ON r.name = f.repo WHERE f.repo = ? AND f.path = ?`,
        )
        .get(repo, filePath) as { blob: string; folder: string } | undefined;
      return row ?? null;
    },
    repos(): { name: string; path: string; head: string }[] {
      return db
        .prepare('SELECT name, path, head FROM code_repos ORDER BY name')
        .all() as {
        name: string;
        path: string;
        head: string;
      }[];
    },
  };
}

export type CodeIndexRepository = ReturnType<typeof createCodeIndexRepository>;
