// MCP clients' rows (docs/mcp-server.md › Accounts): app.db's `mcp_clients`,
// one per client, its token in the OS credential store (mcp/clients.ts
// keeps those). An account's own database may still hold clients from
// before they were the app's: `legacyMcpClients` reads them, to be taken.

import { accessLevelOf } from '../../shared/access';
import {
  MCP_CLIENT_KINDS,
  type McpClient,
  type McpClientKind,
} from '../../shared/mcp';
import { rowsOf, type Database } from './database';

export interface McpClientRow {
  id: string;
  account: string;
  kind: string;
  label: string;
  access: string;
  created_at: number;
  last_used_at: number | null;
  reported_name: string | null;
  reported_version: string | null;
}

/** A client as an account's database kept it before clients were the app's. */
export type LegacyMcpClient = Omit<McpClientRow, 'account'>;

const KINDS = MCP_CLIENT_KINDS.map((entry) => entry.kind);
export const mcpClientKind = (kind: string): McpClientKind =>
  KINDS.includes(kind as McpClientKind) ? (kind as McpClientKind) : 'other';

const toClient = (row: McpClientRow): McpClient => ({
  id: row.id,
  account: row.account,
  kind: mcpClientKind(row.kind),
  label: row.label,
  // Anything unexpected reads as the narrower access.
  access: accessLevelOf(row.access, 'read'),
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
  reportedName: row.reported_name,
  reportedVersion: row.reported_version,
});

export interface McpClientRepository {
  /** Every client, oldest first. */
  all(): McpClient[];
  /** One account's clients, oldest first. */
  of(account: string): McpClient[];
  get(id: string): McpClient | undefined;
  insert(row: McpClientRow): void;
  setLabel(id: string, label: string): void;
  setAccess(id: string, access: McpClient['access']): void;
  /** An account's clients that may write, lowered to read; how many. */
  capToRead(account: string): number;
  setReported(id: string, name: string | null, version: string | null): void;
  setUsed(id: string, at: number): void;
  delete(id: string): void;
}

export function createMcpClientRepository(db: Database): McpClientRepository {
  const selectAll = db.prepare('SELECT * FROM mcp_clients ORDER BY created_at');
  const selectOf = db.prepare(
    'SELECT * FROM mcp_clients WHERE account = ? ORDER BY created_at',
  );
  const selectOne = db.prepare('SELECT * FROM mcp_clients WHERE id = ?');
  const insert = db.prepare(
    'INSERT INTO mcp_clients (id, account, kind, label, access, created_at, last_used_at, reported_name, reported_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const updateLabel = db.prepare(
    'UPDATE mcp_clients SET label = ? WHERE id = ?',
  );
  const updateAccess = db.prepare(
    'UPDATE mcp_clients SET access = ? WHERE id = ?',
  );
  const updateReported = db.prepare(
    'UPDATE mcp_clients SET reported_name = ?, reported_version = ? WHERE id = ?',
  );
  const updateUsed = db.prepare(
    'UPDATE mcp_clients SET last_used_at = ? WHERE id = ?',
  );
  const deleteOne = db.prepare('DELETE FROM mcp_clients WHERE id = ?');
  const capToRead = db.prepare(
    "UPDATE mcp_clients SET access = 'read' WHERE account = ? AND access = 'read-write'",
  );
  return {
    all: () => rowsOf<McpClientRow>(selectAll.all()).map(toClient),
    of: (account) => rowsOf<McpClientRow>(selectOf.all(account)).map(toClient),
    get(id) {
      const row = selectOne.get(id) as McpClientRow | undefined;
      return row ? toClient(row) : undefined;
    },
    insert(row) {
      insert.run(
        row.id,
        row.account,
        row.kind,
        row.label,
        row.access,
        row.created_at,
        row.last_used_at,
        row.reported_name,
        row.reported_version,
      );
    },
    setLabel: (id, label) => void updateLabel.run(label, id),
    setAccess: (id, access) =>
      void updateAccess.run(accessLevelOf(access, 'read'), id),
    capToRead: (account) => Number(capToRead.run(account).changes),
    setReported: (id, name, version) =>
      void updateReported.run(name, version, id),
    setUsed: (id, at) => void updateUsed.run(at, id),
    delete: (id) => void deleteOne.run(id),
  };
}

/**
 * The clients an account's own database still holds, from before clients
 * were the app's, and how to drop them once the app has taken them.
 */
export function legacyMcpClients(db: Database): {
  rows: LegacyMcpClient[];
  clear(): void;
} {
  return {
    rows: rowsOf<LegacyMcpClient>(
      db.prepare('SELECT * FROM mcp_clients').all(),
    ),
    clear: () => void db.prepare('DELETE FROM mcp_clients').run(),
  };
}
