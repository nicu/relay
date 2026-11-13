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
 * MCP clients (docs/mcp-server.md): rows in app.db's `mcp_clients`, one
 * token each in the OS credential store, the app's whichever account is
 * shown. What a client may do is each account's own
 * (docs/plans/multi-account.md › MCP): a client read here carries its
 * access in the account shown. Tokens are cached in memory as digests, so a
 * request never waits on the keychain.
 */
export interface McpClients {
  list(): McpClient[];
  get(id: string): McpClient | undefined;
  /** Creates a client and its token, read-only in the account shown. */
  add(kind: McpClientKind, label: string): { client: McpClient; token: string };
  rename(id: string, label: string): void;
  /** What the client may do in the account shown, within its mode. */
  setAccess(id: string, access: McpClientAccess): void;
  /** What the client may do in `account`: `off` where it was never allowed. */
  accessIn(id: string, account: string): McpClientAccess;
  /**
   * Clients an account's own database held, from before clients were the
   * app's: each keeps its token, with its access in that account. Returns
   * how many it took.
   */
  adopt(legacy: LegacyMcpClient[], account: string): number;
  /** No client may reach `account` any more (its data removed). */
  forgetAccount(account: string): void;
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
  /** JSON: access by account key. */
  access: string;
  created_at: number;
  last_used_at: number | null;
  reported_name: string | null;
  reported_version: string | null;
}

/** A client as an account's database kept it before clients were the app's. */
export interface LegacyMcpClient extends Omit<Row, 'access'> {
  /** `read` or `read-write`. */
  access: string;
}

const KINDS = MCP_CLIENT_KINDS.map((entry) => entry.kind);

// Anything unexpected reads as the narrower access.
const accessOf = (value: unknown): McpClientAccess =>
  value === 'read-write' ? 'read-write' : value === 'read' ? 'read' : 'off';

/** A row's access by account, keeping only what reads as access. */
function accessMap(json: string): Record<string, McpClientAccess> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== 'object') return {};
  return Object.fromEntries(
    Object.entries(parsed)
      .map(([account, access]) => [account, accessOf(access)] as const)
      .filter(([, access]) => access !== 'off'),
  );
}

const toClient = (row: Row, shown: string | null): McpClient => ({
  id: row.id,
  kind: KINDS.includes(row.kind as McpClientKind)
    ? (row.kind as McpClientKind)
    : 'other',
  label: row.label,
  access: shown ? (accessMap(row.access)[shown] ?? 'off') : 'off',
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
  const selectOne = db.prepare('SELECT * FROM mcp_clients WHERE id = ?');
  const insert = db.prepare(
    'INSERT INTO mcp_clients (id, kind, label, access, created_at, last_used_at, reported_name, reported_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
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

  const rawRows = () => rowsOf<Row>(selectAll.all());
  const rows = () => rawRows().map((row) => toClient(row, shown()));
  const rawRow = (id: string) => selectOne.get(id) as Row | undefined;
  const writeAccess = (id: string, access: Record<string, McpClientAccess>) =>
    updateAccess.run(JSON.stringify(access), id);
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
    const row = rawRow(id);
    return row ? withUsed(toClient(row, shown())) : undefined;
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
      const account = shown();
      insert.run(
        id,
        kind,
        label,
        JSON.stringify(account ? { [account]: 'read' } : {}),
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
      const account = shown();
      if (!account) throw new Error('No account is open to give access to.');
      const next = { ...accessMap(rawRow(id)?.access ?? '{}') };
      const value = accessOf(access);
      if (value === 'off') delete next[account];
      else next[account] = value;
      writeAccess(id, next);
    },

    accessIn(id, account) {
      return accessMap(rawRow(id)?.access ?? '{}')[account] ?? 'off';
    },

    adopt(legacy, account) {
      let taken = 0;
      for (const old of legacy) {
        const known = rawRow(old.id);
        const access =
          accessOf(old.access) === 'read-write' ? 'read-write' : 'read';
        if (known) {
          const map = accessMap(known.access);
          if (map[account]) continue;
          writeAccess(old.id, { ...map, [account]: access });
        } else {
          insert.run(
            old.id,
            KINDS.includes(old.kind as McpClientKind) ? old.kind : 'other',
            old.label,
            JSON.stringify({ [account]: access }),
            old.created_at,
            old.last_used_at,
            old.reported_name,
            old.reported_version,
          );
          loadDigest(old.id);
        }
        taken++;
      }
      return taken;
    },

    forgetAccount(account) {
      for (const row of rawRows()) {
        const map = accessMap(row.access);
        if (!(account in map)) continue;
        delete map[account];
        writeAccess(row.id, map);
      }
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
