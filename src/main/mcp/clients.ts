import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type {
  McpClient,
  McpClientAccess,
  McpClientKind,
} from '../../shared/mcp';
import type { Database } from '../db/database';
import type { SecretName, Secrets } from '../secrets';

/** `lastUsedAt` reaches SQLite at most this often per client. */
const USED_WRITE_MS = 60 * 1000;

/**
 * MCP clients (docs/mcp-server.md): rows in `mcp_clients`, one token each in
 * the OS credential store. Tokens are cached in memory as digests, so a
 * request never waits on the keychain.
 */
export interface McpClients {
  list(): McpClient[];
  get(id: string): McpClient | undefined;
  /** Creates a client and its token. */
  add(kind: McpClientKind, label: string): { client: McpClient; token: string };
  rename(id: string, label: string): void;
  /** What the client may do, within the server's mode. */
  setAccess(id: string, access: McpClientAccess): void;
  /** The client's token, for an explicit user action only. */
  token(id: string): string | null;
  /** A new token; the old one stops working at once. */
  regenerate(id: string): string;
  remove(id: string): void;
  /** Every client and its secret (remove all data). */
  removeAll(): void;
  /** The client this bearer token belongs to, compared in constant time. */
  authenticate(token: string): McpClient | null;
  /** What the client reported in `initialize`. Returns whether it changed. */
  reported(id: string, name: string | null, version: string | null): boolean;
  /** Marks a request; returns whether SQLite was written (throttled). */
  used(id: string, at: number): boolean;
}

interface Row {
  id: string;
  kind: string;
  label: string;
  access: string;
  created_at: number;
  last_used_at: number | null;
  reported_name: string | null;
  reported_version: string | null;
}

const KINDS: McpClientKind[] = [
  'claude-code',
  'claude-desktop',
  'cursor',
  'other',
];

const toClient = (row: Row): McpClient => ({
  id: row.id,
  kind: KINDS.includes(row.kind as McpClientKind)
    ? (row.kind as McpClientKind)
    : 'other',
  label: row.label,
  // Anything unexpected reads as the narrower access.
  access: row.access === 'read-write' ? 'read-write' : 'read',
  createdAt: row.created_at,
  lastUsedAt: row.last_used_at,
  reportedName: row.reported_name,
  reportedVersion: row.reported_version,
});

const secretName = (id: string): SecretName => `mcp.client.${id}`;

const digest = (token: string) => createHash('sha256').update(token).digest();

const newToken = () => randomBytes(32).toString('base64url');

export function createMcpClients(db: Database, secrets: Secrets): McpClients {
  const selectAll = db.prepare('SELECT * FROM mcp_clients ORDER BY created_at');
  const selectOne = db.prepare('SELECT * FROM mcp_clients WHERE id = ?');
  const insert = db.prepare(
    'INSERT INTO mcp_clients (id, kind, label, created_at) VALUES (?, ?, ?, ?)',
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

  const rows = () => (selectAll.all() as unknown as Row[]).map(toClient);

  // Token digests by client id; a client whose secret can't be read (locked
  // keychain) has none and can't authenticate.
  const digests = new Map<string, Buffer>();
  for (const client of rows()) {
    const token = secrets.get(secretName(client.id));
    if (token) digests.set(client.id, digest(token));
  }

  // The last `lastUsedAt` written per client, and the newer one in memory.
  const written = new Map<string, number>();
  const usedAt = new Map<string, number>();

  const withUsed = (client: McpClient): McpClient => {
    const at = usedAt.get(client.id);
    return at && at > (client.lastUsedAt ?? 0)
      ? { ...client, lastUsedAt: at }
      : client;
  };

  const get = (id: string) => {
    const row = selectOne.get(id) as unknown as Row | undefined;
    return row ? withUsed(toClient(row)) : undefined;
  };

  const existing = (id: string) => {
    const client = get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    return client;
  };

  const remove = (id: string) => {
    deleteOne.run(id);
    secrets.delete(secretName(id));
    digests.delete(id);
    written.delete(id);
    usedAt.delete(id);
  };

  const storeToken = (id: string) => {
    const token = newToken();
    secrets.set(secretName(id), token);
    digests.set(id, digest(token));
    return token;
  };

  return {
    list: () => rows().map(withUsed),
    get,

    add(kind, label) {
      const id = randomUUID();
      const token = storeToken(id);
      insert.run(id, kind, label, Date.now());
      return { client: existing(id), token };
    },

    rename(id, label) {
      existing(id);
      updateLabel.run(label, id);
    },

    setAccess(id, access) {
      existing(id);
      updateAccess.run(access === 'read-write' ? 'read-write' : 'read', id);
    },

    token(id) {
      existing(id);
      return secrets.get(secretName(id));
    },

    regenerate(id) {
      existing(id);
      return storeToken(id);
    },

    remove,

    removeAll() {
      for (const client of rows()) remove(client.id);
    },

    authenticate(token) {
      const candidate = digest(token);
      let found: string | null = null;
      // Every digest is compared, so timing doesn't reveal which matched.
      for (const [id, known] of digests) {
        if (timingSafeEqual(candidate, known) && found === null) found = id;
      }
      return found === null ? null : (get(found) ?? null);
    },

    reported(id, name, version) {
      const client = get(id);
      if (!client) return false;
      if (client.reportedName === name && client.reportedVersion === version) {
        return false;
      }
      updateReported.run(name, version, id);
      return true;
    },

    used(id, at) {
      usedAt.set(id, at);
      const last = written.get(id) ?? 0;
      if (at - last < USED_WRITE_MS) return false;
      written.set(id, at);
      updateUsed.run(at, id);
      return true;
    },
  };
}
