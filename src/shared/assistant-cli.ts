// The Assistant's coding agents (docs/assistant.md › Coding agents): Claude
// Code or Codex, already installed and signed in on this computer, driven
// over its stdin and stdout. Pure: which agent a provider is, its models,
// and its failures in words. The worker drives it (main/assistant/cli/).

import type { AssistantProvider } from './assistant';

/** A coding CLI the Assistant can run as its model. */
export type CliTool = 'claude' | 'codex';

const PROVIDER_CLI: Partial<Record<AssistantProvider, CliTool>> = {
  'claude-cli': 'claude',
  'codex-cli': 'codex',
};

/** The CLI a provider runs; null for the providers that call an API. */
export const cliOf = (provider: AssistantProvider): CliTool | null =>
  PROVIDER_CLI[provider] ?? null;

/** The CLI by the name its maker gives it. */
export const CLI_LABEL: Record<CliTool, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

/** The model name that leaves the choice to the CLI's own settings. */
export const CLI_DEFAULT_MODEL = 'default';

/**
 * The models offered for each (Settings › Model): the CLI's own default,
 * then the names it takes with its model flag. Any other can be typed.
 */
export const CLI_MODELS: Record<CliTool, string[]> = {
  claude: [CLI_DEFAULT_MODEL, 'opus', 'sonnet', 'haiku'],
  codex: [CLI_DEFAULT_MODEL],
};

/** The model as the chat names it: `Claude Code`, `Claude Code · opus`. */
export const cliModelName = (tool: CliTool, model: string) =>
  model && model !== CLI_DEFAULT_MODEL
    ? `${CLI_LABEL[tool]} · ${model}`
    : CLI_LABEL[tool];

/** The name Relay's tools are served under to the CLI (`mcp__relay__…`). */
export const CLI_MCP_SERVER = 'relay';

/** A turn's failure, for the user: what the CLI said, or what to do first. */
export function cliFailure(tool: CliTool, error: string): string {
  const label = CLI_LABEL[tool];
  if (/authenticat|log ?in|logged out|sign ?in|api key|401/i.test(error))
    return `${label} isn’t signed in. Run \`${tool}\` in a terminal and sign in, then ask again.`;
  if (/usage limit|rate limit|quota|429/i.test(error))
    return `${label} is over its usage limit: ${error}`;
  return `${label} couldn’t answer: ${error}`;
}

/** What to say when the CLI isn't on this computer. */
export const cliMissing = (tool: CliTool) =>
  `${CLI_LABEL[tool]} isn’t installed here (no \`${tool}\` command found). Install it, or choose another provider in Settings › Model.`;
