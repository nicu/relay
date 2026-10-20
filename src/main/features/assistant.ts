import type { AppContext } from '../core/context';
import { registerAssistantRunner, type RunnerDeps } from '../assistant/runner';
import { registerAssistantSettings } from '../assistant/settings';

/**
 * The Assistant (docs/assistant.md): its settings (model, linked repos) and
 * its runs, which draft from an issue and its repository in a utility
 * process and publish progress and drafts in store `assistant.runs`.
 */
export function registerAssistant(context: AppContext, deps: RunnerDeps) {
  registerAssistantSettings(context);
  registerAssistantRunner(context, deps);
}
