// What a coding agent's driver is given and answers (docs/assistant.md ›
// Coding agents). One shape for every agent Relay drives over stdin and
// stdout (Codex's app-server, Claude Code's stream-json), so another (an
// ACP agent) is one more driver: start or go on with a session, stream its
// words and its tool calls, ask the user what it asks, stop.

import type { ApprovalAnswer } from '../../../shared/assistant';
import type { ApprovalAsk } from '../protocol';
import type { ServedCall, ToolServer } from './tools';

/** One of the agent's own tool calls (a command, an edit, a search). */
export interface AgentCall {
  id: string;
  name: string;
  /** In words: "Running git log -1". */
  label: string;
  input: unknown;
}

export interface AgentRun {
  /** The agent's program. */
  path: string;
  /** Where it works: a linked repository, or the chat's own folder. */
  cwd: string;
  /** `default`: the agent's own choice. */
  model: string;
  /** Relay's part of its instructions, after its own. */
  instructions: string;
  /** What is asked now (the conversation so far, when it isn't resumed). */
  prompt: string;
  /** Its session to go on. */
  resume?: string;
  /** Relay's tools, served for the turn; null: none. */
  relay: ToolServer | null;
  /** Relay's tools by name, and those allowed without asking. */
  relayTools: string[];
  quietTools: string[];
  /** Model calls it may make. */
  maxTurns: number;
  signal: AbortSignal;
  /** A model call starts (1 for the first). */
  onCall(count: number): void;
  onText(delta: string): void;
  /** Its own tools' calls (Relay's are told by the tool server). */
  onToolStart(call: AgentCall): void;
  onToolEnd(call: ServedCall): void;
  /** Asks the user, in the chat; resolves with their answer. */
  approve(ask: ApprovalAsk): Promise<ApprovalAnswer>;
}

export interface AgentAnswer {
  text: string;
  /** Its session id, to go on with next turn. */
  session?: string;
  modelCalls: number;
}

/** Runs one turn; null when it was stopped. Throws `CliError` in words for the user. */
export type AgentDriver = (run: AgentRun) => Promise<AgentAnswer | null>;

/** A failure already in words for the user. */
export class CliError extends Error {}

/** A value as short text for the chat: a command, a path, some JSON. */
export function brief(value: unknown, max = 600): string {
  const text =
    typeof value === 'string' ? value : (JSON.stringify(value, null, 2) ?? '');
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** The program a command runs ("git" of "git log -1"), what "Allow for this chat" remembers. */
export function program(command: string) {
  const words = command
    .trim()
    // A shell wrapper (bash -lc "…"): the command inside.
    .replace(/^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+["']?/, '')
    .split(/\s+/);
  const first = words.find((word) => !/^\w+=/.test(word)) ?? '';
  return first.split('/').pop() || 'command';
}
