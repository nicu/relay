// Relay's Assistant (docs/assistant.md): its model, how long a Built-in one
// stays loaded, the repositories a chat last picked, and the quick actions.
// An API key is in the keychain, not here.

import {
  ANY_PROJECT,
  ASSISTANT_PROVIDERS,
  DEFAULT_ASSISTANT,
  type AssistantSettings,
} from '../../assistant';
import { oneOf, preference } from '../../preferences';
import type { QuickActionPref } from '../../skills';
import { isProjectKey } from '../repositories/preferences';

function assistant(value: unknown): AssistantSettings {
  const v = (value ?? {}) as Partial<Record<keyof AssistantSettings, unknown>>;
  const d = DEFAULT_ASSISTANT;
  return {
    provider: oneOf(v.provider, ASSISTANT_PROVIDERS, d.provider),
    baseUrl:
      typeof v.baseUrl === 'string' && v.baseUrl.trim()
        ? v.baseUrl.trim()
        : d.baseUrl,
    model: typeof v.model === 'string' ? v.model.trim() : d.model,
  };
}

const strings = (value: unknown) =>
  Array.isArray(value)
    ? [
        ...new Set(
          value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ]
    : [];

/**
 * The last repositories picked, by project (`*` for chats about no one
 * project): pre-selected when a chat asks which to read. Ids, or `all`.
 */
function projectRepos(value: unknown): Record<string, string[]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, string[]> = {};
  for (const [key, ids] of Object.entries(value as Record<string, unknown>)) {
    const project = key.trim().toUpperCase();
    const kept = strings(ids);
    if ((project === ANY_PROJECT || isProjectKey(project)) && kept.length > 0)
      result[project] = kept;
  }
  return result;
}

/** The quick actions checklist; null (the shipped defaults) when not a list. */
function quickActions(value: unknown): QuickActionPref[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const rows: QuickActionPref[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const v = item as Record<string, unknown>;
    // Skills were recipes: a list saved before names `recipeId`.
    const skillId = v.skillId ?? v.recipeId;
    if (typeof skillId !== 'string' || !skillId) continue;
    if (seen.has(skillId)) continue;
    seen.add(skillId);
    rows.push({ skillId, enabled: v.enabled === true });
  }
  return rows;
}

export const ASSISTANT_PREFERENCES = {
  /**
   * A Built-in model stays loaded in the Assistant's process this many
   * minutes after an answer, so the next one starts at once; 0 unloads it
   * after each answer.
   */
  builtinKeepLoadedMinutes: preference<0 | 2 | 5 | 10 | 30 | 60>({
    default: 10,
    scope: 'app',
    read: (value, { fallback }) =>
      oneOf(value, [0, 2, 5, 10, 30, 60] as const, fallback),
  }),
  /** The Assistant's model (docs/assistant.md); an API key is in the keychain, not here. */
  assistant: preference<AssistantSettings>({
    default: DEFAULT_ASSISTANT,
    scope: 'account',
    onceAppWide: true,
    read: (value) => assistant(value),
  }),
  /**
   * The last repositories picked in a chat, by Jira project key (`*` for a
   * chat about no one project): pre-selected the next time a chat asks.
   * Ids, or `['all']`.
   */
  projectRepos: preference<Record<string, string[]>>({
    default: {},
    scope: 'account',
    read: (value) => projectRepos(value),
  }),
  /**
   * The quick actions checklist in its order, ticked or not; null while the
   * shipped defaults stand (`DEFAULT_QUICK_ACTIONS`). Read with
   * `quickActionRows` (docs/assistant.md › Quick actions).
   */
  quickActions: preference<QuickActionPref[] | null>({
    default: null,
    scope: 'account',
    read: (value) => quickActions(value),
  }),
};
