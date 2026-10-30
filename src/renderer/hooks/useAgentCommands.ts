import { AGENT_TARGETS, type AgentTarget } from '../../shared/agents';
import { issueRecipes, quickActionsFor } from '../../shared/recipes';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import { readRecipes } from '../data/useRecipes';
import { recipeMenuEntry } from './useChatRecipes';
import { runCommand, useCommandHandler } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useOpenInAgent } from './useOpenInAgent';
import { readStore, useStore } from './useStore';
import type { IconName } from '../primitives';

/** The default outside app (preference `agentDefault`): its name and glyph. */
export function useDefaultAgent(): { label: string; icon: IconName } {
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const info =
    AGENT_TARGETS.find((entry) => entry.target === prefs.agentDefault) ??
    AGENT_TARGETS[0];
  // Every target's glyph is one of the renderer's.
  return { label: info.label, icon: info.icon as IconName };
}

/**
 * The window's Open in… commands: the issue in the default outside app
 * (preference `agentDefault`) or in one by name. Mount once per window.
 */
export function useAgentCommands() {
  const open = useOpenInAgent();
  const openIssue = (key: string, target?: AgentTarget, recipeId?: string) => {
    const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
    void open({
      target: target ?? prefs.agentDefault,
      issueKey: key,
      ...(recipeId ? { recipeId } : {}),
    });
  };
  useCommandHandler('issue.openInAgent', ({ key, target, recipeId }) =>
    openIssue(key, target, recipeId),
  );
  useCommandHandler('issue.openInClaudeCode', ({ key }) =>
    openIssue(key, 'claude-code'),
  );
  useCommandHandler('issue.openInClaude', ({ key }) =>
    openIssue(key, 'claude'),
  );
  useCommandHandler('issue.openInCodex', ({ key }) => openIssue(key, 'codex'));
  useCommandHandler('issue.openInChatGPT', ({ key }) =>
    openIssue(key, 'chatgpt'),
  );
}

/**
 * "Open in ▸" for an issue's menu: each outside app, opening the issue as
 * it is or with one of its quick actions (Settings › Assistant).
 */
export async function issueAgentEntries(key: string): Promise<MenuEntry[]> {
  const recipes = await readRecipes();
  const prefs = readStore('app.preferences') ?? DEFAULT_PREFERENCES;
  const hasRepos = prefs.repositories.length > 0;
  const quick = quickActionsFor('issue', prefs.quickActions, recipes, hasRepos);
  const others = issueRecipes(recipes).filter(
    (recipe) => !quick.includes(recipe) && (hasRepos || !recipe.needsCode),
  );
  return AGENT_TARGETS.map((info) => ({
    label: info.label,
    submenu: () => [
      {
        label: `${key} as it is`,
        run: () =>
          void runCommand('issue.openInAgent', { key, target: info.target }),
      },
      ...(quick.length + others.length > 0
        ? [{ separator: true } as const]
        : []),
      ...quick.map((recipe) =>
        recipeMenuEntry(recipe, () => void openRecipe(info.target, recipe.id)),
      ),
      ...(others.length > 0
        ? [
            {
              label: quick.length > 0 ? 'More recipes' : 'Recipes',
              overflow: quick.length > 0,
              submenu: () =>
                others.map((recipe) =>
                  recipeMenuEntry(
                    recipe,
                    () => void openRecipe(info.target, recipe.id),
                  ),
                ),
              run: () => {},
            },
          ]
        : []),
    ],
    run: () => {},
  }));

  function openRecipe(target: AgentTarget, recipeId: string) {
    return runCommand('issue.openInAgent', { key, target, recipeId });
  }
}
