import { stat } from 'node:fs/promises';
import path from 'node:path';
import { BrowserWindow, dialog, type OpenDialogOptions } from 'electron';
import { endpointUrl, type RepoStatus } from '../../shared/assistant';
import { isProjectKey } from '../../shared/settings';
import type { AppContext } from '../core/context';

/** How long Test connection waits for the endpoint. */
const TEST_TIMEOUT_MS = 8000;

async function repoStatus(folder: string): Promise<RepoStatus> {
  const found = await stat(folder).catch(() => null);
  if (!found?.isDirectory()) return 'missing';
  // A worktree or submodule has a `.git` file instead of a folder.
  const git = await stat(path.join(folder, '.git')).catch(() => null);
  return git ? 'ok' : 'not-git';
}

/** The endpoint's model ids, from an OpenAI-style `{ data: [{ id }] }`. */
function modelIds(body: unknown): string[] | null {
  const data = (body as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return null;
  return data
    .map((model) => (model as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === 'string' && id !== '')
    .sort((a, b) => a.localeCompare(b));
}

/**
 * The Assistant's settings commands: `assistant.pickRepo`,
 * `assistant.removeRepo`, `assistant.repoStatus`, `assistant.testConnection`,
 * `assistant.setApiKey`. Preferences `assistant` and `repos` live in
 * shared/settings.ts and change through `settings.set`.
 */
export function registerAssistantSettings(context: AppContext) {
  const { commands, stores, secrets } = context;
  const prefs = () => stores.get('app.preferences');
  const saveRepos = (repos: Record<string, string>) =>
    commands.run('settings.set', { key: 'repos', value: repos });

  commands.handle('assistant.pickRepo', async ({ project }) => {
    const key = String(project ?? '')
      .trim()
      .toUpperCase();
    if (!isProjectKey(key))
      throw new Error(`“${project}” isn’t a project key.`);
    const current = prefs().repos[key];
    const options: OpenDialogOptions = {
      title: `Repository for ${key}`,
      buttonLabel: 'Link',
      defaultPath: current,
      properties: ['openDirectory'],
    };
    const window = BrowserWindow.getFocusedWindow() ?? undefined;
    const { canceled, filePaths } = window
      ? await dialog.showOpenDialog(window, options)
      : await dialog.showOpenDialog(options);
    if (canceled || !filePaths[0]) return;
    await saveRepos({ ...prefs().repos, [key]: filePaths[0] });
  });

  commands.handle('assistant.removeRepo', async ({ project }) => {
    const repos = { ...prefs().repos };
    if (!Object.hasOwn(repos, project)) return;
    delete repos[project];
    await saveRepos(repos);
  });

  commands.handle('assistant.repoStatus', async () => {
    const entries = Object.entries(prefs().repos);
    const statuses = await Promise.all(
      entries.map(async ([project, folder]) => {
        const status = await repoStatus(folder);
        return [project, status] as const;
      }),
    );
    return Object.fromEntries(statuses);
  });

  commands.handle('assistant.testConnection', async () => {
    const { baseUrl } = prefs().assistant;
    const apiKey = secrets.get('assistant.apiKey');
    // Whether a key is stored, never the key itself.
    const hasKey = apiKey !== null;
    const fail = (error: string) => {
      const result = { ok: false, error, hasKey };
      return result;
    };

    const endpoint = endpointUrl(baseUrl, '/models', hasKey);
    if ('error' in endpoint) return fail(endpoint.error);
    const { url } = endpoint;

    let response: Response;
    try {
      response = await fetch(url, {
        headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
      });
    } catch {
      return fail(`Can’t reach ${baseUrl}. Is the server running?`);
    }
    if (response.status === 401 || response.status === 403) {
      return fail(
        hasKey
          ? 'The endpoint refused the API key.'
          : 'The endpoint needs an API key.',
      );
    }
    if (response.status === 404) {
      return fail(
        `${baseUrl} has no model list. OpenAI-compatible endpoints usually end in /v1.`,
      );
    }
    if (!response.ok) {
      return fail(`The endpoint answered ${response.status}.`);
    }
    const models = modelIds(await response.json().catch(() => null));
    if (!models) {
      return fail(
        `${baseUrl} doesn’t answer like an OpenAI-compatible endpoint.`,
      );
    }
    const result = { ok: true, models, hasKey };
    return result;
  });

  commands.handle('assistant.setApiKey', ({ key }) => {
    const value = typeof key === 'string' ? key.trim() : '';
    if (value) secrets.set('assistant.apiKey', value);
    else secrets.delete('assistant.apiKey');
  });
}
