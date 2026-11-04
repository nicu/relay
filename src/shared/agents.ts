// Outside AI apps a conversation can start in, with its subject prefilled
// (docs/open-in-apps.md): each one's link and how much prompt it takes.
// Pure: main builds the prompt and opens the link (features/agents.ts).

import type { ConversationScope } from './conversations';

/** Where a conversation can start besides Relay's own Assistant. */
export type AgentTarget = 'claude-code' | 'claude' | 'codex' | 'chatgpt';

/** What a conversation in an outside app is about: the chat's tags, its scope, or nothing. */
export interface AgentSubject {
  tags?: string[];
  scope?: ConversationScope;
}

/** Where Claude Code opens: Claude Desktop's Code tab, or a terminal. */
export type ClaudeCodeIn = 'desktop' | 'terminal';

export interface AgentTargetInfo {
  target: AgentTarget;
  label: string;
  /** A glyph name (renderer `IconName`). */
  icon: string;
  /** It opens in a folder: the subject's repository. */
  usesFolder: boolean;
}

export const AGENT_TARGETS: AgentTargetInfo[] = [
  {
    target: 'claude-code',
    label: 'Claude Code',
    icon: 'repo',
    usesFolder: true,
  },
  { target: 'claude', label: 'Claude', icon: 'sparkle', usesFolder: false },
  {
    target: 'codex',
    label: 'Codex / ChatGPT',
    icon: 'branch',
    usesFolder: true,
  },
  {
    target: 'chatgpt',
    label: 'ChatGPT (web)',
    icon: 'comment',
    usesFolder: false,
  },
];

export const agentLabel = (target: AgentTarget) =>
  AGENT_TARGETS.find((info) => info.target === target)?.label ?? target;

export const isAgentTarget = (value: unknown): value is AgentTarget =>
  AGENT_TARGETS.some((info) => info.target === value);

/**
 * The most prompt a link carries, in characters: the apps' documented
 * limits (Claude Code's terminal link takes 5,000, Claude Desktop's about
 * 14,000), and ours for the rest so the link stays a reasonable size.
 */
export function promptCap(target: AgentTarget, claudeCodeIn: ClaudeCodeIn) {
  switch (target) {
    case 'claude-code':
      return claudeCodeIn === 'terminal' ? 5000 : 14_000;
    case 'claude':
      return 14_000;
    case 'codex':
      return 12_000;
    case 'chatgpt':
      return 6000;
  }
}

/**
 * The link that opens a new conversation with `prompt` written, not sent;
 * in `folder` where the app opens one. Values are percent-encoded (a space
 * is `%20`, never `+`, which some apps keep as written).
 */
export function agentLink(
  target: AgentTarget,
  input: { prompt: string; folder?: string; claudeCodeIn: ClaudeCodeIn },
): string {
  const query = (params: Record<string, string | undefined>) =>
    Object.entries(params)
      .filter((entry): entry is [string, string] => !!entry[1])
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join('&');
  const { prompt, folder } = input;
  switch (target) {
    case 'claude-code':
      return input.claudeCodeIn === 'terminal'
        ? `claude-cli://open?${query({ q: prompt, cwd: folder })}`
        : `claude://code/new?${query({ q: prompt, folder })}`;
    case 'claude':
      return `claude://claude.ai/new?${query({ q: prompt })}`;
    case 'codex':
      return `codex://new?${query({ prompt, path: folder })}`;
    case 'chatgpt':
      return `https://chatgpt.com/?${query({ q: prompt })}`;
  }
}

/** The link schemes main may hand the system (besides https). */
export const AGENT_SCHEMES = ['claude:', 'claude-cli:', 'codex:'];
