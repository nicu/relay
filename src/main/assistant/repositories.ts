// Linked repositories (preference `repositories`; docs/assistant.md ›
// Repositories): the commands that add, change and remove them, and which
// repositories a run may read (`repoCandidates`). Git never runs here:
// Auto's key search runs in the worker (tools/resolve.ts) over these
// candidates.

import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron';
import {
  folderName,
  type RepoChoice,
  type Repository,
  type RepoStatus,
} from '../../shared/assistant';
import type { RepoQuestion } from '../../shared/conversations';
import { isProjectKey } from '../../shared/settings';
import type { AppContext } from '../core/context';

/** The issue as repository choice sees it. */
export interface RepoIssue {
  key: string;
  projectKey: string;
  components: string[];
  labels: string[];
}

/**
 * What a run may read, before Auto looks for the key: the picked
 * repositories, or for `auto` the project's repositories and those its
 * components or labels map to. The worker narrows Auto with
 * `resolveRepos` (tools/resolve.ts).
 */
export interface RepoCandidates {
  choice: RepoChoice;
  /** `auto`: every repository serving the issue's project; else the picked ones. */
  repos: Repository[];
  /** `auto`: the repositories its components or labels map to (a subset or not). */
  mapped: Repository[];
  /**
   * `auto`: the project's remembered repositories (preference
   * `projectRepos`). They answer "which one?" when no code mentions the key;
   * they never narrow the search for it.
   */
  remembered?: Repository[];
}

const lower = (items: string[]) => new Set(items.map((s) => s.toLowerCase()));

const overlaps = (mine: string[], theirs: Set<string>) =>
  mine.some((item) => theirs.has(item.toLowerCase()));

/**
 * The candidates for a run. Picked ids: those repositories, in the list's
 * order. Auto: every repository serving the issue's project, plus `mapped`,
 * those its components or labels point to, and `remembered`, the project's
 * remembered ones (which only settle "which one?"). With no issue (a general
 * conversation), Auto is every repository.
 */
export function repoCandidates(
  repositories: Repository[],
  issue: RepoIssue | null,
  choice: RepoChoice,
  remembered: Record<string, string[]> = {},
): RepoCandidates {
  const rememberedIds = issue
    ? (remembered[issue.projectKey.toUpperCase()] ?? []).filter((id) =>
        repositories.some((repo) => repo.id === id),
      )
    : [];
  if (choice !== 'auto') {
    const picked = new Set(choice);
    return {
      choice,
      repos: repositories.filter((repo) => picked.has(repo.id)),
      mapped: [],
    };
  }
  if (!issue) return { choice, repos: [...repositories], mapped: [] };
  const project = issue.projectKey.toUpperCase();
  const components = lower(issue.components);
  const labels = lower(issue.labels);
  return {
    choice,
    repos: repositories.filter((repo) => repo.projects.includes(project)),
    mapped: repositories.filter(
      (repo) =>
        overlaps(repo.components, components) || overlaps(repo.labels, labels),
    ),
    remembered: repositories.filter((repo) => rememberedIds.includes(repo.id)),
  };
}

/**
 * What a repository question offers. Ambiguous: the project's repositories,
 * the first ticked. Missing: every linked repository, those whose name or
 * role holds the project's key first, each saying what it serves now.
 * NotFound: every linked repository, the project's first, none ticked (the
 * ones searched had nothing).
 */
export function questionCandidates(
  kind: RepoQuestion['kind'],
  repositories: Repository[],
  projectKey: string,
): RepoQuestion['candidates'] {
  const project = projectKey.toUpperCase();
  if (kind === 'ambiguous') {
    return repositories
      .filter((repo) => repo.projects.includes(project))
      .map((repo, index) => ({
        id: repo.id,
        name: repo.name,
        reason: `project ${project}`,
        ...(index === 0 ? { suggested: true } : {}),
      }));
  }
  const serves = (repo: Repository) =>
    repo.projects.length > 0
      ? `serves ${repo.projects.join(', ')}`
      : 'no project yet';
  if (kind === 'notFound') {
    const mine = (repo: Repository) => repo.projects.includes(project);
    return [
      ...repositories.filter(mine),
      ...repositories.filter((repo) => !mine(repo)),
    ].map((repo) => ({
      id: repo.id,
      name: repo.name,
      reason: mine(repo) ? `project ${project}` : serves(repo),
    }));
  }
  const named = (repo: Repository) =>
    `${repo.name} ${repo.role ?? ''}`
      .toLowerCase()
      .includes(project.toLowerCase());
  return [
    ...repositories.filter(named),
    ...repositories.filter((repo) => !named(repo)),
  ].map((repo) => ({
    id: repo.id,
    name: repo.name,
    reason: named(repo) ? 'name matches' : serves(repo),
  }));
}

/** A folder's state: missing, a git repository (or worktree), or not. */
export async function folderStatus(folder: string): Promise<RepoStatus> {
  const found = await stat(folder).catch(() => null);
  if (!found?.isDirectory()) return 'missing';
  // A worktree or submodule has a `.git` file instead of a folder.
  const git = await stat(path.join(folder, '.git')).catch(() => null);
  return git ? 'ok' : 'not-git';
}

/** `name` made usable as a path prefix: no separators, never empty. */
function cleanName(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/]+/g, '-')
      .replace(/^\.+/, '') || 'repository'
  );
}

/** `name`, or `name-2`, `name-3`… when another repository has it (any case). */
function uniqueName(name: string, others: Repository[]): string {
  const used = new Set(others.map((repo) => repo.name.toLowerCase()));
  let next = name;
  for (let n = 2; used.has(next.toLowerCase()); n++) next = `${name}-${n}`;
  return next;
}

const projectKeys = (projects: unknown) =>
  Array.isArray(projects)
    ? [
        ...new Set(
          projects
            .map((project) =>
              String(project ?? '')
                .trim()
                .toUpperCase(),
            )
            .filter(isProjectKey),
        ),
      ]
    : [];

const words = (items: unknown) =>
  Array.isArray(items)
    ? [
        ...new Set(
          items
            .map((item) => String(item ?? '').trim())
            .filter((item) => item !== ''),
        ),
      ]
    : [];

/** Asks for a folder; null when cancelled. */
async function askFolder(title: string, current?: string) {
  const options: OpenDialogOptions = {
    title,
    buttonLabel: 'Choose',
    defaultPath: current,
    properties: ['openDirectory'],
  };
  const window = BrowserWindow.getFocusedWindow() ?? undefined;
  const { canceled, filePaths } = window
    ? await dialog.showOpenDialog(window, options)
    : await dialog.showOpenDialog(options);
  return canceled || !filePaths[0] ? null : filePaths[0];
}

/**
 * `assistant.addRepository`, `assistant.updateRepository`,
 * `assistant.pickRepositoryFolder`, `assistant.removeRepository`,
 * `assistant.repositoryStatus`; they change preference `repositories`
 * through `settings.set`.
 */
export function registerRepositories(context: AppContext) {
  const { commands, stores } = context;
  const current = () => stores.get('app.preferences').repositories;
  const save = (repositories: Repository[]) =>
    commands.run('settings.set', { key: 'repositories', value: repositories });

  commands.handle('assistant.addRepository', async (params) => {
    const projects = projectKeys(params?.projects);
    const chosen = params?.path
      ? path.resolve(params.path)
      : await askFolder(
          projects.length
            ? `Repository for ${projects.join(', ')}`
            : 'Add a repository',
        );
    if (!chosen) return null;
    const repositories = current();
    // The same folder again: it serves these projects too.
    const same = repositories.find((repo) => repo.path === chosen);
    if (same) {
      const merged = [...new Set([...same.projects, ...projects])];
      if (merged.length !== same.projects.length) {
        await save(
          repositories.map((repo) =>
            repo === same ? { ...repo, projects: merged } : repo,
          ),
        );
      }
      return { id: same.id };
    }
    const repository: Repository = {
      id: `repo-${randomUUID().slice(0, 8)}`,
      name: uniqueName(cleanName(folderName(chosen)), repositories),
      path: chosen,
      projects,
      components: [],
      labels: [],
    };
    await save([...repositories, repository]);
    return { id: repository.id };
  });

  commands.handle('assistant.updateRepository', async ({ id, change }) => {
    const repositories = current();
    const found = repositories.find((repo) => repo.id === id);
    if (!found) throw new Error('That repository isn’t linked any more.');
    const next: Repository = { ...found };
    if (change.name !== undefined) {
      const others = repositories.filter((repo) => repo.id !== id);
      const name = cleanName(String(change.name));
      if (others.some((repo) => repo.name.toLowerCase() === name.toLowerCase()))
        throw new Error(`Another repository is already called “${name}”.`);
      next.name = name;
    }
    if (change.role !== undefined) {
      const role = String(change.role ?? '').trim();
      if (role) next.role = role;
      else delete next.role;
    }
    if (change.projects !== undefined)
      next.projects = projectKeys(change.projects);
    if (change.components !== undefined)
      next.components = words(change.components);
    if (change.labels !== undefined) next.labels = words(change.labels);
    await save(repositories.map((repo) => (repo.id === id ? next : repo)));
  });

  commands.handle('assistant.pickRepositoryFolder', async ({ id }) => {
    const found = current().find((repo) => repo.id === id);
    if (!found) throw new Error('That repository isn’t linked any more.');
    const chosen = await askFolder(`Folder for ${found.name}`, found.path);
    if (!chosen || chosen === found.path) return;
    // Re-read: the dialog may have stayed open while something changed.
    await save(
      current().map((repo) =>
        repo.id === id ? { ...repo, path: chosen } : repo,
      ),
    );
  });

  commands.handle('assistant.removeRepository', async ({ id }) => {
    const repositories = current();
    if (!repositories.some((repo) => repo.id === id)) return;
    await save(repositories.filter((repo) => repo.id !== id));
  });

  commands.handle('assistant.repositoryStatus', async () => {
    const statuses = await Promise.all(
      current().map(
        async (repo) => [repo.id, await folderStatus(repo.path)] as const,
      ),
    );
    return Object.fromEntries(statuses);
  });
}
