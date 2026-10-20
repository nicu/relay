// Messages between main (runner.ts) and the Assistant's utility process
// (worker.ts). Main sends one `start`; the worker answers with steps, then
// one `done` or `failed`. Main then sends `stop`, and the worker exits.

import type { AssistantJob } from '../../shared/assistant';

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
  /** Markdown, trimmed; empty when there is none (or it isn't read yet). */
  description: string;
  /** The latest few, oldest first. */
  comments: ContextComment[];
}

/** The model endpoint to call. */
export interface ModelEndpoint {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

export type ToWorker =
  | {
      type: 'start';
      job: AssistantJob;
      issue: IssueContext;
      /** The linked repository: an absolute folder. */
      repo: string;
      endpoint: ModelEndpoint;
    }
  /** Kill every git and ripgrep still running, then exit. */
  | { type: 'stop' };

export type StartWorker = Extract<ToWorker, { type: 'start' }>;

export type FromWorker =
  /** What it's doing now, in words for the user. */
  | { type: 'step'; text: string }
  | {
      type: 'done';
      /** The draft: Markdown. */
      text: string;
      branch?: string;
      /** Files read, repo-relative, in the order first read. */
      files: string[];
    }
  /** `error` is already in words for the user. */
  | { type: 'failed'; error: string };
