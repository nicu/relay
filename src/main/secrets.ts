import { Entry } from '@napi-rs/keyring';

// Secrets live in the OS credential store: macOS Keychain, Windows Credential
// Manager, Linux Secret Service. Only main reads or writes them.
const SERVICE = 'JiraAssistant';

/** The Jira API token, and one token per MCP client (docs/mcp-server.md). */
export type SecretName =
  | 'jira.apiToken'
  /** OAuth sign-in: the current refresh token (rotated on every refresh). */
  | 'jira.refreshToken'
  | `mcp.client.${string}`;

export interface Secrets {
  get(name: SecretName): string | null;
  set(name: SecretName, value: string): void;
  delete(name: SecretName): void;
}

export function createSecrets(): Secrets {
  const entry = (name: SecretName) => new Entry(SERVICE, name);
  return {
    get(name) {
      try {
        return entry(name).getPassword();
      } catch {
        // Locked or unavailable keychain reads as "not stored".
        return null;
      }
    },
    set(name, value) {
      entry(name).setPassword(value);
    },
    delete(name) {
      try {
        entry(name).deleteCredential();
      } catch {
        // Already gone.
      }
    },
  };
}
