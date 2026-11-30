// Main (turn-runner.ts) and the Assistant's utility process (worker.ts), on
// the channel every utility process uses (core/channel.ts). Main asks one
// `turn`, with its time limit; the worker tells its `progress` as it goes,
// asks main to run Relay's data tools (`tool`), and answers how it ended
// (done, failed, unsure or notFound). Stop cancels the request. Main then
// tells `stop`, and the worker exits; or, for a Built-in model, keeps it
// for its next `turn` a while.

import type { RepoResolution } from '../../shared/assistant';
import type { Prefetch } from '../../shared/builtin-models';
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
   * compatible one; `builtin`: a model the worker runs itself (`builtin`).
   */
  api: 'anthropic' | 'openai-compatible' | 'builtin';
  baseUrl: string;
  model: string;
  apiKey?: string;
  /** A Built-in model: its checked file and how the worker runs it. */
  builtin?: {
    file: string;
    label: string;
    contextSize: number;
    /** False: single-shot, no tools (the model calls them badly). */
    tools: boolean;
  };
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
}

/** A turn to run: what main tells the worker. */
export interface StartTurn {
  endpoint: ModelEndpoint;
  /** The system prompt: the Assistant's role and the context (issue or scope). */
  instructions: string;
  /** The conversation so far, oldest first. */
  history: HistoryMessage[];
  /**
   * A Built-in turn: data tools to run before asking the model, their
   * results put at the start of the request (builtinPrefetch).
   */
  prefetch?: Prefetch[];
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
  /**
   * The answer is JSON of this schema (a change set's): a Built-in
   * model is held to it by a grammar; others are asked in words.
   */
  outputSchema?: Record<string, unknown>;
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
