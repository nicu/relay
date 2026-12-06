// Settings › Access's preferences (docs/security.md › Access;
// shared/access.ts): the MCP server, what the AI assistants and plugins
// may do, asking first, Jira searches and the tools nobody gets.
//
// Read from what's stored now or from what came before it, never giving
// anything more than it had (docs/settings.md › Access):
// - The server's level (`mcpMode`) becomes the server On or Off; each
//   client keeps its own level, lowered to read only (`mcpClientsCap`,
//   applied by main to the clients' rows) unless the server was Read & write.
// - The two ask toggles become one, on if either was.
// - The Assistant's Read or Read & write stays as it was; it is every AI
//   assistant's level (the MCP clients' too) once main has lowered it to
//   the lowest any had (`assistantsShareAccess`).

import { accessLevelOf, type AccessLevel } from '../../access';
import { bool, preference } from '../../preferences';
import { renamedId } from '../../renamed';

/** The server's level before the server was On or Off, if one is stored. */
const legacyMode = (stored: Readonly<Record<string, unknown>>) =>
  (['off', 'read', 'read-write'] as const).find(
    (mode) => mode === stored.mcpMode,
  );

/** Each plugin's access by id, dropping what isn't one. */
function pluginAccessOf(value: unknown): Record<string, AccessLevel> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, AccessLevel] =>
        entry[1] === 'off' || entry[1] === 'read' || entry[1] === 'read-write',
    ),
  );
}

export const ACCESS_PREFERENCES = {
  /** The local MCP server listens (Settings › Access); each client has its own level. */
  mcpServer: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { stored, fallback }) => {
      const mode = legacyMode(stored);
      // Stored now, else what came before it, else the default.
      const serverBefore = mode === undefined ? undefined : mode !== 'off';
      return bool(value, serverBefore ?? fallback);
    },
  }),
  /**
   * Set while this account's MCP clients still have to be lowered to read
   * only (from a server level of Read or Off, before each client carried
   * its own): main does it once, then clears it. Never set from a window.
   */
  mcpClientsCap: preference<'read' | null>({
    default: null,
    scope: 'account',
    read: (value, { stored }) => {
      const mode = legacyMode(stored);
      const capBefore =
        mode === undefined || mode === 'read-write' ? null : 'read';
      return value === 'read' || value === null ? value : capBefore;
    },
  }),
  /**
   * "Ask before changes", for everything in Settings › Access (the
   * Assistant, every MCP client): changes to Jira, setup and outside
   * actions wait for the user's OK in the review dialog.
   */
  askBeforeChanges: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { stored, fallback }) => {
      const legacyAsk = [
        stored.mcpAskBeforeWrite,
        stored.assistantAskBeforeWrite,
      ].filter((ask): ask is boolean => typeof ask === 'boolean');
      const askBefore = legacyAsk.length ? legacyAsk.some(Boolean) : undefined;
      return bool(value, askBefore ?? fallback);
    },
  }),
  /**
   * What every AI app may do with the app's data through MCP (Settings ›
   * Access): `off`, `read` (the default: reads and drafts) or `read-write`
   * (also changes). Relay's own Assistant isn't held to it: it asks in its
   * chat before each change (docs/assistant.md › Approvals).
   */
  assistantAccess: preference<AccessLevel>({
    default: 'read',
    scope: 'account',
    read: (value, { fallback }) => accessLevelOf(value, fallback),
  }),
  /**
   * Set once Relay's Assistant and the MCP clients share one level
   * (`assistantAccess`, Nov 2026): main sets it, the first time, to the
   * lowest each had, so none gets more. Never set from a window.
   */
  assistantsShareAccess: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  mcpPort: preference<number>({
    default: 47824,
    scope: 'app',
    read: (value, { fallback }) =>
      Number.isInteger(value) &&
      (value as number) >= 1024 &&
      (value as number) <= 65535
        ? (value as number)
        : fallback,
  }),
  /**
   * "Allow Jira searches", for everything in Settings › Access: `search_jira`
   * and `issues.jqlSearch` reach Jira itself, beyond what the app has stored.
   * Named `mcpAllowJql` before it was every actor's (Nov 2026): a saved one
   * still counts (renamed.ts).
   */
  allowJiraSearch: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /**
   * Tools nobody gets (Settings › Access › Choose tools…), MCP clients and
   * the Assistant alike, by name: listed off, so a tool added later starts on.
   * Named `mcpDisabledTools` before (renamed.ts).
   */
  disabledTools: preference<string[]>({
    default: [],
    scope: 'account',
    read: (value, { fallback }) =>
      Array.isArray(value)
        ? [
            ...new Set(
              (value as unknown[])
                .filter(
                  (name): name is string => typeof name === 'string' && !!name,
                )
                // Old names move to their new ones (renamed.ts).
                .map((name) => renamedId('tool', name)),
            ),
          ]
        : fallback,
  }),
  /**
   * What each plugin may do, by id; one not named is off (docs/plugins.md).
   * Set through `plugins.setAccess`, which keeps it within what the plugin
   * asks for.
   */
  pluginAccess: preference<Record<string, AccessLevel>>({
    default: {},
    scope: 'account',
    read: (value) => pluginAccessOf(value),
  }),
};
