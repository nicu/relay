// The Assistant's coding agents (docs/assistant.md › Coding agents): one
// turn answered by Claude Code or Codex, installed and signed in on this
// computer, driven over its stdin and stdout (codex.ts, claude-code.ts).
// It works with its own tools in the repository the turn reads (or the
// chat's own folder), reaches Relay's data through the turn's tool server
// (tools.ts), and asks before it acts: each ask is shown in the chat and
// answered there. Runs in the worker, which turns what this reports into
// steps, deltas and `done`, as for any model.

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ToolSet } from 'ai';
import type { ApprovalAnswer } from '../../../shared/assistant';
import {
  CLI_LABEL,
  CLI_MCP_SERVER,
  cliFailure,
  cliMissing,
  type CliTool,
} from '../../../shared/assistant-cli';
import { errorMessage } from '../../../shared/errors';
import type { AgentSession, ApprovalAsk, HistoryMessage } from '../protocol';
import { CliError, type AgentCall, type AgentDriver } from './agent';
import { createClaudeDriver } from './claude-code';
import { runCodex } from './codex';
import { findCli } from './find';
import { serveTools, type ServedCall, type ToolServer } from './tools';

export { CliError } from './agent';

/** An earlier tool result is quoted this far in the prompt. */
const HISTORY_OUTPUT = 1500;

export interface CliTurn {
  tool: CliTool;
  model: string;
  instructions: string;
  history: HistoryMessage[];
  request: string;
  /** Relay's tools for the turn, served to it. */
  tools: ToolSet;
  /** Those of them it calls without asking (reads, drafts). */
  quietTools: string[];
  /** The repository it works in; none: the chat's own folder (`home`). */
  cwd?: string;
  home: string;
  /** Its session to go on, when it ran in the same folder. */
  resume?: AgentSession;
  maxSteps: number;
  signal: AbortSignal;
  /** A model call starts (1 for the first). */
  onCall(count: number): void;
  onText(delta: string): void;
  onToolStart(call: AgentCall): void;
  onToolEnd(call: ServedCall): void;
  /** Shows what it asks in the chat; the user's answer. */
  approve(ask: ApprovalAsk): Promise<ApprovalAnswer>;
  /** Where the CLI is, for a test's stand-in. */
  find?: (tool: CliTool) => string | null;
}

/** How Relay's tools reach it, after its instructions. */
const toolsNote = (names: string[]) =>
  names.length > 0
    ? `Relay's tools for Jira and Relay's data are on the \`${CLI_MCP_SERVER}\` server (\`mcp__${CLI_MCP_SERVER}__<name>\` where tools are named in full): ${names.join(', ')}. Where these instructions name a tool, it is one of them. Use your own tools for the code.`
    : 'Relay has no tools for you in this conversation: use your own for the code, and answer from what you are given.';

/** The conversation so far and what is asked now, as the one prompt a new session takes. */
export function cliPrompt(history: HistoryMessage[], request: string) {
  if (history.length === 0) return request;
  const earlier = history.map((message) => {
    if (message.role === 'tool') {
      const output =
        message.output.length > HISTORY_OUTPUT
          ? `${message.output.slice(0, HISTORY_OUTPUT)}\n… (cut)`
          : message.output;
      return `[Tool ${message.name} ${JSON.stringify(message.input)}]\n${output}`;
    }
    return `${message.role === 'user' ? 'User' : 'Assistant'}: ${message.text}`;
  });
  return [
    '<conversation-so-far>',
    earlier.join('\n\n'),
    '</conversation-so-far>',
    '',
    'Answer this, the user’s latest message:',
    '',
    request,
  ].join('\n');
}

/** The chat's own folder, where an agent works with no repository to read. */
async function homeFolder(home: string) {
  const folder = join(tmpdir(), 'relay-agents', home.replace(/[^\w-]/g, '_'));
  await mkdir(folder, { recursive: true, mode: 0o700 });
  return folder;
}

/**
 * Asks the agent. Resolves with the answer, Relay's tool calls it made and
 * its session; null when the turn was stopped. Throws a `CliError` in
 * words for the user.
 */
export async function askCli(turn: CliTurn) {
  const { tool } = turn;
  // The demo reaches nothing off this computer (demo/network.ts); an agent
  // is a program of its own, which that guard can't hold.
  if (process.env.RELAY_DEMO && !turn.find)
    throw new CliError(
      `The demo keeps to this computer, so it can’t ask ${CLI_LABEL[tool]}.`,
    );
  const path = (turn.find ?? findCli)(tool);
  if (!path) throw new CliError(cliMissing(tool));

  const calls: ServedCall[] = [];
  const names = Object.keys(turn.tools);
  // Files it's given (Claude Code's instructions), gone when the turn ends.
  const scratch = await mkdtemp(join(tmpdir(), 'relay-cli-'));
  let server: ToolServer | null = null;
  try {
    const cwd = turn.cwd ?? (await homeFolder(turn.home));
    // Its session goes on only where it ran: an agent keeps sessions by folder.
    const resume = turn.resume?.cwd === cwd ? turn.resume.id : undefined;
    if (names.length > 0) {
      server = await serveTools(turn.tools, {
        signal: turn.signal,
        onStart: (call) => turn.onToolStart({ ...call, label: '' }),
        onEnd: (call) => {
          calls.push(call);
          turn.onToolEnd(call);
        },
      });
    }
    const drive: AgentDriver =
      tool === 'codex' ? runCodex : createClaudeDriver(scratch);
    let answer;
    try {
      answer = await drive({
        path,
        cwd,
        model: turn.model,
        instructions: `${turn.instructions}\n\n${toolsNote(names)}`,
        // A session that goes on has the conversation already.
        prompt: resume ? turn.request : cliPrompt(turn.history, turn.request),
        ...(resume ? { resume } : {}),
        relay: server,
        relayTools: names,
        quietTools: turn.quietTools.filter((name) => names.includes(name)),
        // A tool call and the model's next call are a turn each for it.
        maxTurns: turn.maxSteps * 2,
        signal: turn.signal,
        onCall: turn.onCall,
        onText: turn.onText,
        onToolStart: turn.onToolStart,
        onToolEnd: turn.onToolEnd,
        approve: turn.approve,
      });
    } catch (error) {
      if (turn.signal.aborted) return null;
      throw error instanceof CliError
        ? error
        : new CliError(cliFailure(tool, errorMessage(error)));
    }
    if (!answer) return null;
    return {
      text: answer.text,
      calls,
      modelCalls: Math.max(answer.modelCalls, 1),
      ...(answer.session ? { session: { id: answer.session, cwd } } : {}),
    };
  } finally {
    await server?.close();
    await rm(scratch, { recursive: true, force: true }).catch(() => {});
  }
}
