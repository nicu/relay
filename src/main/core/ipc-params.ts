import type { CommandId } from '../../shared/commands';
import { DEFAULT_PREFERENCES } from '../../shared/settings';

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
 * chat picked: its repository question's answer; the mail account:
 * `mail.signIn`, `mail.setFolders`, `mail.setBackfillDays` and
 * `mail.setClient`), so a page can never point the Assistant's code tools
 * at a folder of its choosing, nor mail's sign-in at another OAuth client
 * without the user's say.
 */
const MAIN_ONLY_PREFERENCES = new Set<string>([
  'repositories',
  'projectRepos',
  'mail',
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
