import { Entry } from '@napi-rs/keyring';
import { APP_NAME } from './app-name';

// Secrets live in the OS credential store: macOS Keychain, Windows Credential
// Manager, Linux Secret Service. Only main reads or writes them.
const SERVICE = APP_NAME;

// All of them are one entry (`vault`, a JSON object by name), read once and
// kept in memory: macOS asks for each entry an app opens, so one entry is
// one question ("Always Allow" answers it for good). Entries from before
// the vault move into it when first read.
const VAULT = 'vault';

// Windows Credential Manager keeps at most 2560 bytes per entry, stored as
// UTF-16: an OAuth refresh token is longer. There a longer value goes into
// parts (`name#1`, `name#2`, …) under the same service, and the entry itself
// holds only how many. Elsewhere one entry holds any length.
const PART_CHARS = process.platform === 'win32' ? 1000 : Infinity;
const PARTS = 'relay-parts:';

/**
 * Jira credentials, one per account (docs/plans/multi-account.md ›
 * Credentials), and one token per MCP client (docs/mcp-server.md).
 */
export type SecretName =
  /** An account's Atlassian API token: `apiTokenSecret(owner)`. */
  | `jira.apiToken@${string}`
  /**
   * An OAuth grant's current refresh token (rotated on every refresh),
   * shared by every account on it: `refreshTokenSecret(grant)`.
   */
  | `jira.refreshToken@${string}`
  /** Before accounts had their own: the one stored, moved on first read. */
  | 'jira.apiToken'
  | 'jira.refreshToken'
  | `mcp.client.${string}`
  /** The Assistant's OpenAI-compatible endpoint key, when it needs one. */
  | 'assistant.apiKey'
  /** The Assistant's Claude (Anthropic) API key. */
  | 'assistant.apiKey.anthropic'
  /** The Assistant's OpenAI API key. */
  | 'assistant.apiKey.openai'
  /** The calendar feed's private URL: whoever has it reads the calendar. */
  | 'calendar.feedUrl'
  /** One of those, an account's own (`accountSecrets`). */
  | `${AccountSecret}@${string}`;

/**
 * Secrets each account has its own of (docs/plans/multi-account.md ›
 * Preferences): the Assistant's keys (a company may require its own) and
 * the calendar feed (whose days off are that job's).
 */
const ACCOUNT_SECRETS = [
  'assistant.apiKey',
  'assistant.apiKey.anthropic',
  'assistant.apiKey.openai',
  'calendar.feedUrl',
] as const;
type AccountSecret = (typeof ACCOUNT_SECRETS)[number];
const isAccountSecret = (name: SecretName): name is AccountSecret =>
  (ACCOUNT_SECRETS as readonly string[]).includes(name);

/**
 * The secrets as an account sees them: its own Assistant keys and calendar
 * feed under `<name>@<account>`, the rest (Jira credentials, already named
 * per account; MCP clients, app-wide) as they are. `account` is read on each
 * use: an account signed in for the first time is named only then.
 */
export function accountSecrets(
  secrets: Secrets,
  account: () => string,
): Secrets {
  const named = (name: SecretName): SecretName =>
    isAccountSecret(name) ? `${name}@${account()}` : name;
  return {
    get: (name) => secrets.get(named(name)),
    set: (name, value) => secrets.set(named(name), value),
    delete: (name) => secrets.delete(named(name)),
  };
}

/**
 * Before each account had its own, one Assistant key and feed served every
 * account: each account known then gets a copy, and the shared one goes, so
 * an account added later never starts with another's key or calendar.
 */
export function moveSharedSecrets(
  secrets: Secrets,
  accounts: readonly string[],
): void {
  for (const name of ACCOUNT_SECRETS) {
    const shared = secrets.get(name);
    if (shared === null) continue;
    for (const account of accounts) {
      const own: SecretName = `${name}@${account}`;
      if (secrets.get(own) === null) secrets.set(own, shared);
    }
    secrets.delete(name);
  }
}

/** Forgets an account's own secrets (Remove all data). */
export function deleteAccountSecrets(secrets: Secrets): void {
  for (const name of ACCOUNT_SECRETS) secrets.delete(name);
}

/** Where an account's API token is kept. */
export const apiTokenSecret = (owner: string): SecretName =>
  `jira.apiToken@${owner}`;
/** Where an OAuth grant's refresh token is kept (`newOAuthGrant`, accounts.ts). */
export const refreshTokenSecret = (grant: string): SecretName =>
  `jira.refreshToken@${grant}`;

/**
 * A credential under its account's name. One kept under the flat name, from
 * before accounts had their own, moves there on the first read: it belongs
 * to whoever was signed in then, the account asking now.
 */
export function scopedSecret(
  secrets: Secrets,
  scoped: SecretName,
  flat: 'jira.apiToken' | 'jira.refreshToken',
): string | null {
  const value = secrets.get(scoped);
  if (value !== null) return value;
  const legacy = secrets.get(flat);
  if (legacy === null) return null;
  secrets.set(scoped, legacy);
  secrets.delete(flat);
  return legacy;
}

export interface Secrets {
  get(name: SecretName): string | null;
  set(name: SecretName, value: string): void;
  delete(name: SecretName): void;
}

export function createSecrets(): Secrets {
  const entry = (name: string) => new Entry(SERVICE, name);
  const partsOf = (stored: string | null) =>
    stored?.startsWith(PARTS) ? Number(stored.slice(PARTS.length)) || 0 : 0;
  const forget = (stored: Entry) => {
    try {
      stored.deleteCredential();
    } catch {
      // Already gone.
    }
  };
  // The value an entry holds, its parts joined; null if one is missing.
  const read = (name: string) => {
    const value = entry(name).getPassword();
    const parts = partsOf(value);
    if (!parts) return value;
    let joined = '';
    for (let part = 1; part <= parts; part++) {
      const piece = entry(`${name}#${part}`).getPassword();
      if (piece === null) return null;
      joined += piece;
    }
    return joined;
  };
  const dropParts = (name: string) => {
    let stored: string | null = null;
    try {
      stored = entry(name).getPassword();
    } catch {
      return;
    }
    for (let part = 1; part <= partsOf(stored); part++)
      forget(entry(`${name}#${part}`));
  };
  const write = (name: string, value: string) => {
    dropParts(name);
    if (value.length <= PART_CHARS) {
      entry(name).setPassword(value);
      return;
    }
    const parts = Math.ceil(value.length / PART_CHARS);
    for (let part = 1; part <= parts; part++)
      entry(`${name}#${part}`).setPassword(
        value.slice((part - 1) * PART_CHARS, part * PART_CHARS),
      );
    // Last, so a reader never finds the count before its parts.
    entry(name).setPassword(`${PARTS}${parts}`);
  };

  // The vault, once read; a keychain that can't be read throws, and is
  // tried again on the next call.
  let vault: Record<string, string> | null = null;
  // Names looked up outside the vault and not found: not asked again.
  const absent = new Set<string>();
  const load = () => {
    if (vault) return vault;
    const stored = read(VAULT);
    let parsed: unknown = null;
    try {
      parsed = stored ? JSON.parse(stored) : null;
    } catch {
      parsed = null;
    }
    const values: Record<string, string> = {};
    if (parsed && typeof parsed === 'object') {
      for (const [name, value] of Object.entries(parsed)) {
        if (typeof value === 'string') values[name] = value;
      }
    }
    vault = values;
    return vault;
  };
  const save = () => write(VAULT, JSON.stringify(load()));
  // An entry from before the vault, moved into it.
  const adopt = (name: SecretName) => {
    if (absent.has(name)) return null;
    const value = read(name);
    if (value === null) {
      absent.add(name);
      return null;
    }
    load()[name] = value;
    save();
    dropParts(name);
    forget(entry(name));
    return value;
  };

  return {
    get(name) {
      try {
        return load()[name] ?? adopt(name);
      } catch {
        // Locked or unavailable keychain reads as "not stored".
        return null;
      }
    },
    set(name, value) {
      load()[name] = value;
      absent.delete(name);
      save();
    },
    delete(name) {
      const values = load();
      if (name in values) {
        delete values[name];
        save();
      }
      absent.add(name);
      dropParts(name);
      forget(entry(name));
    },
  };
}
