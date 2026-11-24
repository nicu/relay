import type { CommandId } from '../../shared/commands';
import {
  grantedAccess,
  type PluginAccess,
  type PluginInfo,
} from '../../shared/plugins/manifest';
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type Preferences,
} from '../../shared/settings';

/**
 * Checks on what a renderer sends over IPC, before a command, query or
 * mutation sees it. The registries' handlers still normalise their own
 * params; this only refuses shapes no window ever sends.
 */

/** Params are always one plain object, or nothing. */
export function isParams(value: unknown): value is object | undefined {
  if (value === undefined) return true;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Preferences a window may not set through `settings.set`: they change
 * through their own commands in main (linked repositories: the folder dialog
 * of `assistant.addRepository` / `pickRepositoryFolder`; the repositories a
 * chat picked: its repository question's answer), so a page can never point the
 * Assistant's code tools at a folder of its choosing.
 */
const MAIN_ONLY_PREFERENCES = new Set<string>([
  'repositories',
  'projectRepos',
  // Through `plugins.setAccess`, which keeps it within what a plugin asks for.
  'pluginAccess',
]);

/**
 * Why a window may not run this command with these params, or null when it
 * may. Main-side triggers (menus, MCP, other commands) don't pass through here.
 */
export function refusedFromWindow(
  id: CommandId,
  params: unknown,
): string | null {
  if (!isParams(params)) return `${id}: params must be an object.`;
  if (id === 'settings.set') {
    const key = (params as { key?: unknown } | undefined)?.key;
    if (typeof key !== 'string' || !Object.hasOwn(DEFAULT_PREFERENCES, key)) {
      return `settings.set: unknown preference ${String(key)}.`;
    }
    if (MAIN_ONLY_PREFERENCES.has(key)) {
      return `settings.set: ${key} can’t be set from a window.`;
    }
  }
  return null;
}

/** A question main asks in a dialog of its own before a window's change runs. */
export interface WindowAsk {
  message: string;
  detail: string;
  /** The button that goes ahead (Cancel is the default). */
  confirm: string;
}

const MCP_MODES: Preferences['mcpMode'][] = ['off', 'read', 'read-write'];

/** What each preference that widens access asks, given its value before and after. */
const WIDENING: {
  [Key in keyof Preferences]?: (
    before: Preferences[Key],
    after: Preferences[Key],
  ) => WindowAsk | null;
} = {
  mcpMode: (before, after) =>
    MCP_MODES.indexOf(after) > MCP_MODES.indexOf(before)
      ? {
          message:
            after === 'read-write'
              ? 'Let MCP clients read and change your Jira data?'
              : 'Let MCP clients read your Jira data?',
          detail:
            'Apps on this computer holding a client token will reach your issues through Relay’s MCP server.',
          confirm: 'Turn On',
        }
      : null,
  mcpAskBeforeWrite: (before, after) =>
    before && !after
      ? {
          message: 'Let MCP clients change Jira without asking?',
          detail:
            'Their changes will go to Jira without waiting in Inbox for your OK.',
          confirm: 'Don’t Ask',
        }
      : null,
  mcpAllowJql: (before, after) =>
    !before && after
      ? {
          message: 'Let MCP clients search Jira itself?',
          detail:
            'They will reach any issue your account can see, not only what Relay has stored.',
          confirm: 'Allow',
        }
      : null,
  mcpDisabledTools: (before, after) =>
    before.some((tool) => !after.includes(tool))
      ? {
          message: 'Give MCP clients more tools?',
          detail: `Turns on ${before.filter((tool) => !after.includes(tool)).join(', ')}.`,
          confirm: 'Turn On',
        }
      : null,
  assistantAccess: (before, after) =>
    before === 'read' && after === 'read-write'
      ? {
          message: 'Let the Assistant change your Jira data?',
          detail:
            'It gets the MCP server’s write tools: timesheet drafts, Jira changes and Inbox triage.',
          confirm: 'Allow Changes',
        }
      : null,
  assistantAskBeforeWrite: (before, after) =>
    before && !after
      ? {
          message: 'Let the Assistant change Jira without asking?',
          detail:
            'Its changes will go to Jira without waiting in Inbox for your OK.',
          confirm: 'Don’t Ask',
        }
      : null,
  useCode: (before, after) =>
    !before && after
      ? {
          message: 'Let the Assistant read your linked repositories?',
          detail:
            'Answers and drafts will include code from them, sent to the model.',
          confirm: 'Allow',
        }
      : null,
  // The compatible endpoint's API key goes to this address.
  assistant: (before, after) =>
    after.baseUrl && after.baseUrl !== before.baseUrl
      ? {
          message: 'Send the Assistant’s requests and API key to this address?',
          detail: after.baseUrl,
          confirm: 'Use It',
        }
      : null,
};

const PLUGIN_ACCESS: PluginAccess[] = ['off', 'read', 'read-write'];

/** A plugin given more than it has: read, or read and change. */
function pluginWidened(
  given: Record<string, unknown>,
  prefs: Preferences,
  plugins: PluginInfo[],
): WindowAsk | null {
  const manifest = plugins.find(
    (plugin) => plugin.manifest.id === given.plugin,
  )?.manifest;
  if (!manifest || !PLUGIN_ACCESS.includes(given.access as PluginAccess))
    return null;
  const before = grantedAccess(manifest, prefs.pluginAccess[manifest.id]);
  const after = grantedAccess(manifest, given.access as PluginAccess);
  if (PLUGIN_ACCESS.indexOf(after) <= PLUGIN_ACCESS.indexOf(before))
    return null;
  return after === 'read-write'
    ? {
        message: `Let ${manifest.name} read and change your Jira data?`,
        detail:
          'Its commands will edit issues, comments and worklogs, sent to Jira through the outbox.',
        confirm: 'Allow Changes',
      }
    : {
        message: `Let ${manifest.name} read your Jira data?`,
        detail: 'Its commands will read your issues and worklogs.',
        confirm: 'Turn On',
      };
}

function widened<Key extends keyof Preferences>(
  key: Key,
  before: Preferences,
  after: Preferences,
) {
  return WIDENING[key]?.(before[key], after[key]) ?? null;
}

/**
 * What to ask before a window's command runs, or null to run it as is:
 * a change that widens what other apps or the model may reach, or points a
 * credential somewhere else. Narrowing (turning things off) asks nothing.
 * Only a window's requests pass through here: main's own callers (menus,
 * other commands, MCP with its own gating) run unasked.
 */
export function askFromWindow(
  id: CommandId,
  params: unknown,
  prefs: Preferences,
  /** The plugins the app has (store `plugins.list`): their names and asks. */
  plugins: PluginInfo[] = [],
): WindowAsk | null {
  const given = (params ?? {}) as Record<string, unknown>;
  if (id === 'plugins.setAccess') return pluginWidened(given, prefs, plugins);
  if (id === 'mcp.setClientAccess' && given.access === 'read-write') {
    return {
      message: 'Let this MCP client change your Jira data?',
      detail: 'Its writes still need the MCP server in read-write mode.',
      confirm: 'Allow Changes',
    };
  }
  if (id !== 'settings.set' || typeof given.key !== 'string') return null;
  if (!Object.hasOwn(DEFAULT_PREFERENCES, given.key)) return null;
  const key = given.key as keyof Preferences;
  const after = normalizePreferences({ ...prefs, [key]: given.value });
  return widened(key, prefs, after);
}
