// Messages between main (conversations.ts) and the Assistant's utility
// process (worker.ts). Main sends one `turn`; the worker answers with steps,
// asks main to run Relay's data tools (`tool` → `toolResult`), then sends
// one `done`, `failed`, `unsure` or `notFound`. Main then sends `stop`, and the worker
// exits.

import type { RepoResolution } from '../../shared/assistant';
import type { RepoCandidates } from './repositories';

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
  baseUrl: string;
  model: string;
  apiKey?: string;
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
}

export type ToWorker =
  | {
      type: 'turn';
      endpoint: ModelEndpoint;
      /** The system prompt: the Assistant's role and the context (issue or scope). */
      instructions: string;
      /** The conversation so far, oldest first. */
      history: HistoryMessage[];
      /** What is asked now: the user's words, or the recipe's prompt. */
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
       * A plain question (no recipe), with `askWhenUnsure`: answer without
       * code first, giving the model `ask_for_repository`; only when it calls
       * it is `unsure` answered (so asking for a rule never asks which
       * repository).
       */
      askOnlyIfNeeded: boolean;
      /**
       * A recipe that reads code, on an issue: when no branch or commit in
       * the repositories mentions the key, answer `notFound` instead of
       * asking the model (it would only guess).
       */
      requireChange: boolean;
      /** Relay's data tools the model may call (general conversations). */
      dataTools: DataToolSpec[];
    }
  /** The answer to a `tool` request. */
  | { type: 'toolResult'; callId: string; text: string }
  /** Kill every git and ripgrep still running, then exit. */
  | { type: 'stop' };

export type StartTurn = Extract<ToWorker, { type: 'turn' }>;

/** A tool call the turn made, kept as a `tool` message for later turns. */
export interface TurnToolCall {
  name: string;
  input: unknown;
  /** What the tool returned, trimmed. */
  output: string;
}

export type FromWorker =
  /** What it's doing now, in words for the user. */
  | { type: 'step'; text: string }
  /** Run one of Relay's data tools; main answers with `toolResult`. */
  | { type: 'tool'; callId: string; name: string; input: unknown }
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
