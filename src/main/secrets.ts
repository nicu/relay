import { Entry } from '@napi-rs/keyring';
import { APP_NAME, LEGACY_APP_NAME } from './app-name';

// Secrets live in the OS credential store: macOS Keychain, Windows Credential
// Manager, Linux Secret Service. Only main reads or writes them.
const SERVICE = APP_NAME;

// Windows Credential Manager keeps at most 2560 bytes per entry, stored as
// UTF-16: an OAuth refresh token is longer. A longer value goes into parts
// (`name#1`, `name#2`, …) under the same service, and the entry itself holds
// only how many; values that fit stay one entry, on every platform.
const PART_CHARS = 1000;
const PARTS = 'relay-parts:';

/** The Jira API token, and one token per MCP client (docs/mcp-server.md). */
export type SecretName =
  | 'jira.apiToken'
  /** OAuth sign-in: the current refresh token (rotated on every refresh). */
  | 'jira.refreshToken'
  | `mcp.client.${string}`
  /** The Assistant's model endpoint key, when it needs one. */
  | 'assistant.apiKey';

export interface Secrets {
  get(name: SecretName): string | null;
  set(name: SecretName, value: string): void;
  delete(name: SecretName): void;
}

export function createSecrets(): Secrets {
  const entry = (name: string) => new Entry(SERVICE, name);
  const legacy = (name: SecretName) => new Entry(LEGACY_APP_NAME, name);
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
  const read = (name: SecretName) => {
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
  const dropParts = (name: SecretName) => {
    let stored: string | null = null;
    try {
      stored = entry(name).getPassword();
    } catch {
      return;
    }
    for (let part = 1; part <= partsOf(stored); part++)
      forget(entry(`${name}#${part}`));
  };
  const write = (name: SecretName, value: string) => {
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
  return {
    get(name) {
      try {
        const value = read(name);
        if (value !== null) return value;
        // Stored under the old app name: moved to the new one once.
        const old = legacy(name).getPassword();
        if (old !== null) {
          write(name, old);
          legacy(name).deleteCredential();
        }
        return old;
      } catch {
        // Locked or unavailable keychain reads as "not stored".
        return null;
      }
    },
    set(name, value) {
      write(name, value);
    },
    delete(name) {
      dropParts(name);
      forget(entry(name));
      forget(legacy(name));
    },
  };
}
