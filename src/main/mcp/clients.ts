import { accessLevelOf } from '../../shared/access';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import type { AccessLevel } from '../../shared/access';
import type { McpClient, McpClientKind } from '../../shared/mcp';
import type { Database } from '../db/database';
import {
  createMcpClientRepository,
  mcpClientKind,
  type LegacyMcpClient,
} from '../db/mcp-clients';

export type { LegacyMcpClient } from '../db/mcp-clients';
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
  /** What the client may do (Settings › Access). */
  setAccess(id: string, access: AccessLevel): void;
  /**
   * Lowers every client of `account` that may write to read only: the
   * migration from a server level, so no client gets more than it had.
   * Returns how many changed.
   */
  capToRead(account: string): number;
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

const secretName = (id: string): SecretName => `mcp.client.${id}`;

const digest = (token: string) => createHash('sha256').update(token).digest();

const newToken = () => randomBytes(32).toString('base64url');

export function createMcpClients(
  db: Database,
  secrets: Secrets,
  /** The account shown (its key); null while none is signed in. */
  shown: () => string | null,
): McpClients {
  const clients = createMcpClientRepository(db);
  const rows = () => clients.all();
  const shownRows = () => {
    const account = shown();
    return account ? clients.of(account) : [];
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
    const client = clients.get(id);
    return client ? withUsed(client) : undefined;
  };

  const existing = (id: string) => {
    const client = get(id);
    if (!client) throw new Error('That MCP client no longer exists.');
    return client;
  };

  const remove = (id: string) => {
    clients.delete(id);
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
      clients.insert({
        id,
        account,
        kind,
        label,
        access: 'read',
        created_at: Date.now(),
        last_used_at: null,
        reported_name: null,
        reported_version: null,
      });
      return { client: existing(id), token };
    },

    rename(id, label) {
      existing(id);
      clients.setLabel(id, label);
    },

    setAccess(id, access) {
      existing(id);
      clients.setAccess(id, access);
    },

    capToRead(account) {
      return clients.capToRead(account);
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
        if (clients.get(old.id)) continue;
        clients.insert({
          ...old,
          account,
          kind: mcpClientKind(old.kind),
          access: accessLevelOf(old.access, 'read'),
        });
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
      clients.setReported(id, name, version);
      return true;
    },

    used(id, at) {
      usedAt.set(id, at);
      const last = written.get(id) ?? 0;
      if (at - last < USED_WRITE_MS) return false;
      written.set(id, at);
      clients.setUsed(id, at);
      return true;
    },
  };
}
