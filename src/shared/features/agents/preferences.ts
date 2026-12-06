// Open in… (docs/open-in-apps.md): the outside app it uses, where Claude
// Code opens, and where the composer's Send goes.

import {
  isAgentTarget,
  type AgentTarget,
  type ClaudeCodeIn,
} from '../../agents';
import { oneOf, preference } from '../../preferences';

export const AGENTS_PREFERENCES = {
  /** The outside app Open in… uses by default (its shortcut, the header button). */
  agentDefault: preference<AgentTarget>({
    default: 'claude-code',
    scope: 'account',
    read: (value, { fallback }) => (isAgentTarget(value) ? value : fallback),
  }),
  /** Claude Code opens in Claude Desktop's Code tab, in a terminal, or headless in Relay's chat. */
  claudeCodeIn: preference<ClaudeCodeIn>({
    default: 'desktop',
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, ['desktop', 'terminal', 'relay'], fallback),
  }),
  /** Where the Assistant composer's Send goes, as last picked. */
  composerSendTo: preference<AgentTarget | 'assistant'>({
    default: 'assistant',
    scope: 'account',
    read: (value, { fallback }) =>
      value === 'assistant' || isAgentTarget(value) ? value : fallback,
  }),
};
