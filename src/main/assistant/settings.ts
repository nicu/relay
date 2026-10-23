import { assistantSetUp, endpointUrl } from '../../shared/assistant';
import type { AppContext } from '../core/context';

/** How long Test connection waits for the endpoint. */
const TEST_TIMEOUT_MS = 8000;
/** A warm-up waits this long: loading a large model takes a while. */
const WARM_TIMEOUT_MS = 120_000;
/** Warm-ups at most this often: servers keep a model loaded a few minutes. */
const WARM_EVERY_MS = 4 * 60_000;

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
 * The Assistant's model commands: `assistant.testConnection` and
 * `assistant.setApiKey`. Repositories are repositories.ts's. Preferences
 * live in shared/settings.ts and change through `settings.set`.
 */
export function registerAssistantSettings(context: AppContext) {
  const { commands, stores, secrets } = context;
  const prefs = () => stores.get('app.preferences');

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

  // One tiny request loads the model, so the first question of a while
  // doesn't wait for it to load. Never during a turn (servers often serve
  // one request at a time).
  let warmedAt = 0;
  commands.handle('assistant.warmUp', async () => {
    const { assistant } = prefs();
    if (!assistantSetUp(assistant)) return;
    if (Date.now() - warmedAt < WARM_EVERY_MS) return;
    const busy = Object.values(stores.get('assistant.turns')).some(
      (turn) => turn.state === 'running',
    );
    if (busy) return;
    const apiKey = secrets.get('assistant.apiKey');
    const endpoint = endpointUrl(
      assistant.baseUrl,
      '/chat/completions',
      apiKey !== null,
    );
    if ('error' in endpoint) return;
    warmedAt = Date.now();
    try {
      await fetch(endpoint.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: assistant.model,
          messages: [{ role: 'user', content: 'Hi' }],
          max_tokens: 1,
          stream: false,
        }),
        signal: AbortSignal.timeout(WARM_TIMEOUT_MS),
      });
    } catch {
      // Not there or slow: the question will say so when it's asked.
      warmedAt = 0;
    }
  });

  commands.handle('assistant.setApiKey', ({ key }) => {
    const value = typeof key === 'string' ? key.trim() : '';
    if (value) secrets.set('assistant.apiKey', value);
    else secrets.delete('assistant.apiKey');
  });
}
