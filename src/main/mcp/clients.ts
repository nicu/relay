import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  MCP_CLIENT_KINDS,
  type McpClient,
  type McpClientAccess,
  type McpClientKind,
} from '../../shared/mcp';
import { rowsOf, type Database } from '../db/database';
import type { SecretName, Secrets } from '../secrets';

/** `lastUsedAt` reaches SQLite at most this often per client. */
const USED_WRITE_MS = 60 * 1000;

/**
 * MCP clients (docs/mcp-server.md › Accounts): rows in app.db's
 * `mcp_clients`, one token each in the OS credential store. Each belongs to
 * one Jira account, the one shown when it was added, and reaches it only.
 * Tokens are cached in memory as digests, so a request never waits on the
 * keychain.
 */
export interface McpClients {
  /** The account shown's clients, oldest first. */
  list(): McpClient[];
  /** Any client, whichever account it belongs to. */
  get(id: string): McpClient | undefined;
  /** Creates a client of the account shown, and its token. */
  add(kind: McpClientKind, label: string): { client: McpClient; token: string };
  rename(id: string, label: string): void;
  /** What the client may do, within the server's mode. */
  setAccess(id: string, access: McpClientAccess): void;
  /** The client's token, for an explicit user action only. */
  token(id: string): string | null;
  /** A new token; the old one stops working at once. */
  regenerate(id: string): string;
  remove(id: string): void;
  /** An account's clients and their tokens (its data removed). */
  removeAccount(account: string): void;
  /**
   * Clients an account's own database held, from before clients were the
   * app's: each keeps its id, token and access, and belongs to that account.
   * Returns how many it took.
   */
  adopt(legacy: LegacyMcpClient[], account: string): number;
  /** The client this bearer token belongs to, compared in constant time. */
  authenticate(token: string): McpClient | null;
  /** What the client reported in `initialize`. Returns whether it changed. */
  reported(id: string, name: string | null, version: string | null): boolean;
  /** Marks a request; returns whether SQLite was written (throttled). */
  used(id: string, at: number): boolean;
}

interface Row {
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
export type LegacyMcpClient = Omit<Row, 'account'>;

const KINDS = MCP_CLIENT_KINDS.map((entry) => entry.kind);
const kindOf = (kind: string): McpClientKind =>
  KINDS.includes(kind as McpClientKind) ? (kind as McpClientKind) : 'other';

const toClient = (row: Row): McpClient => ({
  id: row.id,
  account: row.account,
  kind: kindOf(row.kind),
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

export function createMcpClients(
  db: Database,
  secrets: Secrets,
  /** The account shown (its key); null while none is signed in. */
  shown: () => string | null,
): McpClients {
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

  const rows = () => rowsOf<Row>(selectAll.all()).map(toClient);
  const shownRows = () => {
    const account = shown();
    return account ? rowsOf<Row>(selectOf.all(account)).map(toClient) : [];
  };
  const loadDigest = (id: string) => {
    const token = secrets.get(secretName(id));
    if (token) digests.set(id, digest(token));
  };

  // Token digests by client id; a client whose secret can't be read (locked
  // keychain) has none and can't authenticate.
  const digests = new Map<string, Buffer>();
  for (const client of rows()) loadDigest(client.id);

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
    const row = selectOne.get(id) as Row | undefined;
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
    list: () => shownRows().map(withUsed),
    get,

    add(kind, label) {
      const account = shown();
      if (!account) throw new Error('Sign in to a Jira account first.');
      const id = randomUUID();
      const token = storeToken(id);
      insert.run(
        id,
        account,
        kind,
        label,
        'read',
        Date.now(),
        null,
        null,
        null,
      );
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

    removeAccount(account) {
      for (const client of rows())
        if (client.account === account) remove(client.id);
    },

    adopt(legacy, account) {
      let taken = 0;
      for (const old of legacy) {
        // Already the app's (the same database adopted before): kept.
        if (selectOne.get(old.id)) continue;
        insert.run(
          old.id,
          account,
          kindOf(old.kind),
          old.label,
          old.access === 'read-write' ? 'read-write' : 'read',
          old.created_at,
          old.last_used_at,
          old.reported_name,
          old.reported_version,
        );
        loadDigest(old.id);
        taken++;
      }
      return taken;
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
