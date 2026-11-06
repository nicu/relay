import type { AppContext } from '../core/context';
import { registerBuiltinModels } from '../assistant/builtin-models';
import {
  registerConversations,
  type ConversationDeps,
} from '../assistant/conversations';
import { registerRecipes } from '../assistant/recipes';
import { registerRepositories } from '../assistant/repositories';
import { registerAssistantSettings } from '../assistant/settings';

/**
 * The Assistant (docs/assistant.md): its settings (model, Built-in models,
 * repositories),
 * recipes' files, and conversations, whose turns draft from an issue and its
 * repositories in a utility process and publish progress in store
 * `assistant.turns`.
 */
export function registerAssistant(context: AppContext, deps: ConversationDeps) {
  registerBuiltinModels(context);
  registerAssistantSettings(context);
  registerRepositories(context);
  registerRecipes(context, deps);
  registerConversations(context, deps);
}
