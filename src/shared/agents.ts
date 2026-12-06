// Outside AI apps a conversation can start in, with its subject prefilled
// (docs/open-in-apps.md): each one's link and how much prompt it takes.
// Pure: main builds the prompt and opens the link (features/agents.ts).

import type { CliTool } from './assistant-cli';
import type { ConversationScope } from './conversations';
import type { McpClientKind, McpStatus } from './mcp';

/** Where a conversation can start besides Relay's own Assistant. */
export type AgentTarget = 'claude-code' | 'claude' | 'codex' | 'chatgpt';

/** What a conversation in an outside app is about: the chat's tags, its scope, or nothing. */
export interface AgentSubject {
  tags?: string[];
  scope?: ConversationScope;
}

/**
 * Where Claude Code opens: Claude Desktop's Code tab, a terminal, or
 * nowhere to be seen: `relay` runs the `claude` command headless and the
 * answer comes back into Relay's chat (shared/assistant-cli.ts).
 */
export type ClaudeCodeIn = 'desktop' | 'terminal' | 'relay';

/** The CLI a target runs headless in Relay's chat, when it's set to. */
export const agentCli = (
  target: AgentTarget,
  claudeCodeIn: ClaudeCodeIn,
): CliTool | null =>
  target === 'claude-code' && claudeCodeIn === 'relay' ? 'claude' : null;

/**
 * Every outside AI app Relay knows, once: what Open in… starts a
 * conversation in (`opens`), and how it reads Relay's data, as an MCP
 * client (`mcp`, Settings › Access). Both lists are views of this one.
 */
export interface OutsideApp {
  id: AgentTarget | 'cursor' | 'other';
  label: string;
  /** A glyph name (renderer `IconName`). */
  icon: string;
  /** Open in… starts a conversation in it; `usesFolder`: in the subject's repository. */
  opens?: { usesFolder: boolean };
  /** Its MCP client kind: set up in Settings › Access, it reads Relay's data. */
  mcp?: McpClientKind;
}

export const OUTSIDE_APPS: readonly OutsideApp[] = [
  {
    id: 'claude-code',
    label: 'Claude Code',
    icon: 'repo',
    opens: { usesFolder: true },
    mcp: 'claude-code',
  },
  {
    id: 'claude',
    label: 'Claude Desktop',
    icon: 'sparkle',
    opens: { usesFolder: false },
    mcp: 'claude-desktop',
  },
  {
    id: 'codex',
    label: 'Codex / ChatGPT',
    icon: 'branch',
    opens: { usesFolder: true },
    mcp: 'codex',
  },
  // The web app can't reach a server on this computer.
  {
    id: 'chatgpt',
    label: 'ChatGPT (web)',
    icon: 'comment',
    opens: { usesFolder: false },
  },
  { id: 'cursor', label: 'Cursor', icon: 'code', mcp: 'cursor' },
  { id: 'other', label: 'Other', icon: 'plug', mcp: 'other' },
];

export interface AgentTargetInfo {
  target: AgentTarget;
  label: string;
  /** A glyph name (renderer `IconName`). */
  icon: string;
  /** It opens in a folder: the subject's repository. */
  usesFolder: boolean;
}

/** The apps Open in… starts a conversation in, in `OUTSIDE_APPS`' order. */
export const AGENT_TARGETS: AgentTargetInfo[] = OUTSIDE_APPS.flatMap((app) =>
  app.opens
    ? [
        {
          target: app.id as AgentTarget,
          label: app.label,
          icon: app.icon,
          usesFolder: app.opens.usesFolder,
        },
      ]
    : [],
);

/**
 * Why an app opened from Relay can't read Relay's data, if it can't: the
 * prompt is short and leaves the rest to Relay's MCP tools. None when its
 * MCP client is set up (on this account, not off) and the server is on.
 */
export function readsRelayNote(
  target: AgentTarget,
  status: Pick<McpStatus, 'clients'> | undefined,
  serverOn: boolean,
): string | undefined {
  const app = OUTSIDE_APPS.find((one) => one.id === target);
  if (!app) return undefined;
  if (!app.mcp)
    return `${app.label} can’t read Relay: it gets the prompt only.`;
  const set =
    serverOn &&
    (status?.clients ?? []).some(
      (client) => client.kind === app.mcp && client.access !== 'off',
    );
  return set
    ? undefined
    : `${app.label} can’t read Relay yet: add it in Settings › Access.`;
}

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
