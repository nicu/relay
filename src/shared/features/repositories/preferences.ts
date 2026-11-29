// Linked repositories (docs/assistant.md › Repositories), the user's commit
// emails, branch names, and whether the Assistant reads their code
// (Settings › Repositories).

import {
  folderName,
  repositoriesFromRepoMap,
  type RepoMap,
  type Repository,
} from '../../assistant';
import { bool, oneOf, preference } from '../../preferences';

/** A Jira project key: `PAY`, `ONE2`. */
export const isProjectKey = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Z][A-Z0-9_]*$/.test(value);

/** `/…` or a drive (`C:\…`, `\\server\…`): shared code has no `path` module. */
const isAbsolutePath = (value: string) =>
  /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(value);

/** The stored `repos` map (a project key → its folder), read only to migrate it. */
function repos(value: unknown): RepoMap {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      ([project, folder]) =>
        isProjectKey(project) && typeof folder === 'string' && folder !== '',
    ),
  );
}

/**
 * The linked repositories; while none were ever saved (no array stored),
 * the v1 `repos` map read as repositories.
 */
function repositories(value: unknown, legacy: RepoMap): Repository[] {
  if (!Array.isArray(value)) return repositoriesFromRepoMap(legacy);
  const seen = new Set<string>();
  // Names prefix paths in the code tools: no separators, unique in any case.
  const names = new Set<string>();
  const result: Repository[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    if (typeof v.id !== 'string' || !v.id || seen.has(v.id)) continue;
    // Relative paths would resolve against the app's working directory.
    if (typeof v.path !== 'string' || !isAbsolutePath(v.path)) continue;
    seen.add(v.id);
    const wanted =
      (typeof v.name === 'string' ? v.name : '')
        .trim()
        .replace(/[\\/]+/g, '-')
        .replace(/^\.+/, '') || folderName(v.path);
    let name = wanted;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${wanted}-${n}`;
    names.add(name.toLowerCase());
    // Roles, projects, components and labels of earlier versions go.
    result.push({ id: v.id, name, path: v.path });
  }
  return result;
}

export const REPOSITORIES_PREFERENCES = {
  /** Linked repositories (docs/assistant.md › Repositories). */
  repositories: preference<Repository[]>({
    default: [],
    scope: 'account',
    onceAppWide: true,
    // Earlier versions stored `repos` (one folder per project) instead.
    read: (value, { stored }) => repositories(value, repos(stored.repos)),
  }),
  /**
   * A new branch's name, as Copy Branch Name makes it (docs/plans/
   * git-status.md): `{key}` and `{title}` (lower case, dashes, 40 at most).
   */
  branchName: preference<'{key}-{title}' | '{type}/{key}-{title}' | '{key}'>({
    default: '{key}-{title}',
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(
        value,
        ['{key}-{title}', '{type}/{key}-{title}', '{key}'] as const,
        fallback,
      ),
  }),
  /**
   * The emails the user commits with, comma-separated: Activity counts a
   * repository's commits by them as well as by its git `user.email`
   * (`commitEmailsOf`; docs/plans/activity.md). Git's config is never changed.
   */
  commitEmails: preference<string>({
    default: '',
    scope: 'account',
    onceAppWide: true,
    // As typed: read through `commitEmailsOf`.
    read: (value, { fallback }) =>
      typeof value === 'string' ? value : fallback,
  }),
  /** Answers and drafts may read the linked repositories. */
  useCode: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
};
