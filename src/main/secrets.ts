import { Entry } from '@napi-rs/keyring';
import { APP_NAME, LEGACY_APP_NAME } from './app-name';

// Secrets live in the OS credential store: macOS Keychain, Windows Credential
// Manager, Linux Secret Service. Only main reads or writes them.
const SERVICE = APP_NAME;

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
  const entry = (name: SecretName) => new Entry(SERVICE, name);
  const legacy = (name: SecretName) => new Entry(LEGACY_APP_NAME, name);
  return {
    get(name) {
      try {
        const value = entry(name).getPassword();
        if (value !== null) return value;
        // Stored under the old app name: moved to the new one once.
        const old = legacy(name).getPassword();
        if (old !== null) {
          entry(name).setPassword(old);
          legacy(name).deleteCredential();
        }
        return old;
      } catch {
        // Locked or unavailable keychain reads as "not stored".
        return null;
      }
    },
    set(name, value) {
      entry(name).setPassword(value);
    },
    delete(name) {
      for (const stored of [entry(name), legacy(name)]) {
        try {
          stored.deleteCredential();
        } catch {
          // Already gone.
        }
      }
    },
  };
}
