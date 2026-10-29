// Linked repositories (preference `repositories`; docs/assistant.md ›
// Repositories): folders the Assistant reads, nothing more. The commands
// that add, rename, move and remove them, and which a run may read
// (`repoCandidates`). Git never runs here: Auto's key search runs in the
// worker (tools/resolve.ts) over these candidates.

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
import { commitEmailsOf } from '../../shared/settings';
import type { AppContext } from '../core/context';

/** The issue as repository choice sees it: the key its code would name. */
export interface RepoIssue {
  key: string;
  projectKey: string;
}

/**
 * What a run may read: the chat's pick (`all`, or ids), or for `auto` every
 * linked repository, which the worker narrows to those whose code names the
 * issue, else asks (`resolveRepos`, tools/resolve.ts). `last`: the last pick
 * for the chat's project, pre-selected when it asks.
 */
export interface RepoCandidates {
  choice: RepoChoice;
  repos: Repository[];
  last?: RepoChoice;
}

/** The candidates for a run (`last`: `projectRepos` for its project). */
export function repoCandidates(
  repositories: Repository[],
  choice: RepoChoice,
  last?: string[],
): RepoCandidates {
  if (choice === 'auto' || choice === 'all') {
    const kept = last?.includes('all')
      ? 'all'
      : last?.filter((id) => repositories.some((repo) => repo.id === id));
    return {
      choice,
      repos: [...repositories],
      ...(kept && kept.length > 0 ? { last: kept } : {}),
    };
  }
  const picked = new Set(choice);
  return {
    choice,
    repos: repositories.filter((repo) => picked.has(repo.id)),
  };
}

/**
 * What a repository question offers: every linked repository, the last
 * pick for the project ticked (all of them for `all`). NotFound: none
 * ticked (the ones searched had nothing).
 */
export function questionCandidates(
  kind: RepoQuestion['kind'],
  repositories: Repository[],
  last?: RepoChoice,
): RepoQuestion['candidates'] {
  const ticked = (repo: Repository) =>
    kind === 'ambiguous' &&
    (last === 'all' || (Array.isArray(last) && last.includes(repo.id)));
  return repositories.map((repo) => ({
    id: repo.id,
    name: repo.name,
    reason: '',
    ...(ticked(repo) ? { suggested: true } : {}),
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
 * through `settings.set`. `repos.setCommitEmails` sets `commitEmails`.
 */
export function registerRepositories(context: AppContext) {
  const { commands, stores } = context;
  const current = () => stores.get('app.preferences').repositories;
  const save = (repositories: Repository[]) =>
    commands.run('settings.set', { key: 'repositories', value: repositories });

  // The folder always comes from the dialog: a page can't link one by path.
  commands.handle('assistant.addRepository', async () => {
    const chosen = await askFolder('Add a repository');
    if (!chosen) return null;
    const repositories = current();
    // The same folder again: it's linked already.
    const same = repositories.find((repo) => repo.path === chosen);
    if (same) return { id: same.id };
    const repository: Repository = {
      id: `repo-${randomUUID().slice(0, 8)}`,
      name: uniqueName(cleanName(folderName(chosen)), repositories),
      path: chosen,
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

  commands.handle('repos.setCommitEmails', async ({ emails }) => {
    const value = commitEmailsOf({ commitEmails: emails.join(', ') }).join(
      ', ',
    );
    await commands.run('settings.set', { key: 'commitEmails', value });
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
