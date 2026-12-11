// Main (turn-runner.ts) and the Assistant's utility process (worker.ts), on
// the channel every utility process uses (core/channel.ts). Main asks one
// `turn`, with its time limit; the worker tells its `progress` as it goes,
// asks main to run Relay's data tools (`tool`), and answers how it ended
// (done, failed, unsure or notFound). Stop cancels the request. Main then
// tells `stop`, and the worker exits.

import type {
  ApprovalAnswer,
  RepoResolution,
  TurnApproval,
} from '../../shared/assistant';
import type { CliTool } from '../../shared/assistant-cli';
import { defineChannel } from '../core/channel';
import type { RepoCandidates } from './repo-candidates';

/** A comment on the issue, as the prompt shows it. */
export interface ContextComment {
  author: string;
  /** Epoch milliseconds. */
  at: number;
  /** Markdown, trimmed. */
  body: string;
}

/** What the prompt says about the issue, gathered in main from local data. */
export interface IssueContext {
  key: string;
  summary: string;
  type: string;
  status: string;
  /** The epic or parent, as "PAY-12 Summary". */
  parent?: string;
  labels: string[];
  components: string[];
  /** Markdown, trimmed; empty when there is none (or it isn't read yet). */
  description: string;
  /** The latest few, oldest first; empty when the context leaves them out. */
  comments: ContextComment[];
  /** Rich-text fields with a value (Testing instructions…), when asked for. */
  fields: { name: string; text: string }[];
  /** The epic (or parent) in a few lines, when asked for and held. */
  epic?: { key: string; summary: string; description: string };
}

/** The model endpoint to call. */
export interface ModelEndpoint {
  /**
   * `anthropic`: Claude's API; `openai-compatible`: OpenAI's or any
   * compatible one; `cli`: a coding CLI on this computer, run headless
   * (`cli`).
   */
  api: 'anthropic' | 'openai-compatible' | 'cli';
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** The CLI to run as the model (assistant/cli.ts). */
  cli?: { tool: CliTool };
}

/**
 * What an agent asks before it acts, as the worker asks main to show it.
 * `key`: what "Allow for this chat" remembers (the tool, the command's
 * program, or the whole command when it chains or configures), so the same ask in the chat is allowed without showing it.
 */
export interface ApprovalAsk extends Omit<TurnApproval, 'id'> {
  key: string;
}

/**
 * A coding agent's turn (Claude Code, Codex): where it works, which of
 * Relay's tools it may call without asking, and the session it goes on.
 */
export interface AgentTurn {
  /** Relay's tools that only read (and drafts): allowed without asking. */
  quietTools: string[];
  /**
   * The chat's own folder name, where the agent works when no repository
   * is read: the same each turn, so its session can go on there.
   */
  home: string;
  /** The agent's session to go on (the chat's last answer was its); none: a new one. */
  resume?: AgentSession;
}

/** A coding agent's session: its id, and the folder it ran in (it goes on only there). */
export interface AgentSession {
  id: string;
  cwd: string;
}

/** A picture in a data tool's answer, as base64. */
export interface ToolImage {
  data: string;
  mimeType: string;
}

/**
 * A data tool's answer with pictures, as the worker's tool returns it to
 * Claude's loop (`askClaude` sends the pictures beside the text).
 */
export interface PicturedOutput {
  kind: 'pictured';
  text: string;
  images: ToolImage[];
}

/** An earlier message of the conversation, as the model sees it again. */
export type HistoryMessage =
  | { role: 'user' | 'assistant'; text: string }
  /** A tool the model called in an earlier turn, and what it got. */
  | { role: 'tool'; name: string; input: unknown; output: string };

/** One of Relay's read-only data tools (the MCP server's), run by main. */
export interface DataToolSpec {
  name: string;
  description: string;
  /** JSON Schema of its input. */
  inputSchema: Record<string, unknown>;
  /** Its own toolset, when it's in none of the app's (a plugin's command). */
  toolset?: { id: string; title: string; line: string; about: string };
  /** It changes something (not a read or a draft): the user is asked first. */
  asks?: true;
}

/** A turn to run: what main tells the worker. */
export interface StartTurn {
  endpoint: ModelEndpoint;
  /** The system prompt: the Assistant's role and the context (issue or scope). */
  instructions: string;
  /** The conversation so far, oldest first. */
  history: HistoryMessage[];
  /** What is asked now: the user's words, or the skill's prompt. */
  request: string;
  /** The conversation's issue; Auto looks for it in branches and commits. */
  issueKey: string | null;
  /** Repositories the code tools may read (Auto narrows them); null: no code. */
  code: RepoCandidates | null;
  /**
   * When Auto can't tell which of several repositories to read (none
   * names the key, no mapping), answer `unsure` instead of reading
   * them all: main asks the user.
   */
  askWhenUnsure: boolean;
  /**
   * A plain question (no skill), with `askWhenUnsure`: answer without
   * code first, giving the model `ask_for_repository`; only when it calls
   * it is `unsure` answered (so asking for a rule never asks which
   * repository).
   */
  askOnlyIfNeeded: boolean;
  /**
   * A skill that reads code, on an issue: when no branch or commit in
   * the repositories mentions the key, answer `notFound` instead of
   * asking the model (it would only guess).
   */
  requireChange: boolean;
  /** Relay's data tools the model may call (general conversations). */
  dataTools: DataToolSpec[];
  /**
   * The toolsets the model starts with (shared/toolsets): it is offered
   * their tools, and loads another's with `load_toolset`.
   */
  startToolsets: string[];
  /**
   * Model calls the turn may make, the last one without tools: more for
   * a skill's code work than for a question (`stepLimit`).
   */
  maxSteps: number;
  /** A coding agent answers (`endpoint.cli`): how it runs. */
  agent?: AgentTurn;
}

/** A data tool's answer: text for the model, and pictures it sees with it (a screenshot, `seesPictures`). */
export interface ToolAnswer {
  text: string;
  images?: ToolImage[];
}

/** A tool call the turn made, kept as a `tool` message for later turns. */
export interface TurnToolCall {
  /** The model's call id. */
  id: string;
  name: string;
  input: unknown;
  /** What the tool returned, trimmed. */
  output: string;
  /** How long it ran. */
  ms?: number;
}

/** What a turn is doing, told as it goes. */
export type TurnProgress =
  /** What it's doing now, in words for the user. */
  | { type: 'step'; text: string }
  /**
   * The answer's words as they come, a few at a time; `reset`: a new step
   * began (the last one ended in tool calls), so start over.
   */
  | { type: 'delta'; text: string; reset?: boolean }
  /** A tool call began. */
  | { type: 'call'; id: string; name: string; label: string; input: unknown }
  /** That tool call ended: its output (cut for showing), how long it ran. */
  | {
      type: 'callEnd';
      id: string;
      output: string;
      ms: number;
      failed?: boolean;
    };

/** How a turn ended: the `turn` request's answer. */
export type TurnEnding =
  | {
      type: 'done';
      /** The answer: Markdown. */
      text: string;
      /** Files read, `name/path`, in the order first read. */
      files: string[];
      /** The repositories read, with the branch found in each. */
      repos: { name: string; branch?: string }[];
      /** Commits found for the issue's key, short hashes, newest first. */
      commits: string[];
      /** Files the issue's change touches, `name/path` with several repositories. */
      changed: string[];
      resolution?: RepoResolution;
      note?: string;
      toolCalls: TurnToolCall[];
      /** From asking the model to its first words or tool call. */
      firstMs?: number;
      /** Spent running tools. */
      toolMs: number;
      /** How many times the model was called. */
      modelCalls: number;
      /** A coding agent's session, for the chat's next turn to go on. */
      session?: AgentSession;
    }
  /** `error` is already in words for the user. */
  | { type: 'failed'; error: string }
  /** Auto couldn't tell which repository to read (`askWhenUnsure`); nothing was asked of the model. */
  | { type: 'unsure' }
  /**
   * `requireChange`, and no branch or commit in `searched` (repository
   * names) mentions the issue's key; nothing was asked of the model.
   */
  | { type: 'notFound'; searched: string[] };

export const ASSISTANT_CHANNEL = defineChannel<
  {
    requests: {
      /** Runs one of Relay's data tools (the MCP server's) for the turn. */
      tool(input: { name: string; input: unknown }): ToolAnswer;
      /** Shows what the agent asks in the chat; the user's answer. */
      approve(input: ApprovalAsk): ApprovalAnswer;
    };
    events: {
      /** Kill every git and ripgrep still running, then exit. */
      stop: null;
    };
  },
  {
    requests: {
      /** Runs a turn, one at a time: how it ended. Cancelled, it stops. */
      turn(input: StartTurn): TurnEnding;
    };
    events: {
      progress: TurnProgress;
    };
  }
>('assistant');
