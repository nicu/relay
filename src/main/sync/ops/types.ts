// What one kind of op is, and what the kinds get from the engine. One file
// per kind or family here: sync/outbox.ts runs them all the same way.

import type { OutboxKind } from '../../../shared/data/outbox';
import type { Topic } from '../../../shared/data/topics';
import type { Database } from '../../db/database';
import type { IssueDetailsRepository } from '../../db/issue-details';
import type { IssueRepository } from '../../db/issues';
import type { OutboxOp, OutboxRepository } from '../../db/outbox';
import type { WorklogRepository } from '../../db/worklogs';
import type { ErrorRecorder } from '../../errors/log';
import type { JiraClient } from '../../jira/client';
import type { TransitionRefused } from '../../jira/transitions';

/** A file added in the app, kept on disk until Jira has it. */
export interface PendingFiles {
  read(localId: string): Uint8Array | null;
  /** Uploaded: an image moves into the attachment cache as Jira's id. */
  settle(localId: string, jiraId: string, image: boolean): void;
}

export interface OutboxDeps {
  db: Database;
  outbox: OutboxRepository;
  issueDetails: IssueDetailsRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  client: () => JiraClient | null | undefined;
  online: () => boolean;
  /** Resolves once the issue's refresh in flight, if any, has settled. */
  settled: (key: string) => Promise<void>;
  /**
   * Reads the issue from Jira again, whatever its freshness. Never rejects:
   * a failure is recorded (the error log) where it's made.
   */
  refresh: (key: string) => Promise<void>;
  /**
   * These issues' rows or ops changed (local writes, pushes, failures), and
   * any other topics they touch (a worklog's weeks).
   */
  changed: (keys: string[], topics?: Topic[]) => void;
  isOfflineError: (error: unknown) => boolean;
  /** The signed-in user's account id ("Assigned to you"). */
  me: () => string | null;
  /** The Jira site's address, for links to uploaded files. */
  siteUrl: () => string | null;
  /** Files added in the app, on disk until uploaded (by their local id). */
  files: PendingFiles;
  /** An issue created in the app got its Jira key (tabs, pages follow it). */
  renamed?: (from: string, to: string) => void;
  /** Drafts discarded: their tabs close. */
  discarded?: (keys: string[]) => void;
  /**
   * A status move Jira won't make: it was undone (the issue is back where it
   * was); says so, with Jira's reason.
   */
  moveRefused?: (
    op: OutboxOp,
    message: string,
    reason: TransitionRefused['reason'],
  ) => void;
  /**
   * A field change Jira won't take, its edit screen lacking the field: it
   * was undone; says so, and the field isn't offered there again.
   */
  offScreen?: (op: OutboxOp, info: { label: string; message: string }) => void;
  /**
   * Jira refused a change for good (it waits in the list of changes): the
   * error log records it (docs/data-layer.md › Error log).
   */
  refused?: (
    op: OutboxOp,
    info: { label: string; message: string; status?: number },
  ) => void;
  /** A change is done with: Jira has it, or it was dropped. */
  finished?: (op: OutboxOp, how: 'succeeded' | 'discarded') => void;
  /** What a custom field is called in the list of changes ("Points"). */
  fieldName?: (id: string) => string | null;
  /** Where what fails beside an op itself is recorded (a file's media id). */
  errors?: Pick<ErrorRecorder, 'record'>;
  now?: () => number;
}

/** What the kinds use: the stores, and the engine's way back to its work. */
export interface OpContext extends Pick<
  OutboxDeps,
  | 'db'
  | 'outbox'
  | 'issueDetails'
  | 'issues'
  | 'worklogs'
  | 'refresh'
  | 'changed'
  | 'me'
  | 'siteUrl'
  | 'files'
  | 'renamed'
  | 'fieldName'
  | 'errors'
> {
  /** Puts pending ops back over these issues' rows (all when none given). */
  reapply(keys?: string[]): void;
  /** Puts pending worklog changes back over the worklogs Jira sent. */
  reapplyWorklogs(): void;
  /** Pushes due ops soon. */
  kick(): void;
}

/** What one kind of op does locally, and how it reaches Jira. */
export interface KindImpl {
  label(op: OutboxOp): string;
  /** Writes the op's effect into the local rows; safe to run again. */
  apply(op: OutboxOp): void;
  /** Puts back what `apply` changed (discard, cancel). */
  revert(op: OutboxOp): void;
  /** Topics besides the issue's that it changes (a worklog's weeks). */
  topics?(op: Pick<OutboxOp, 'target' | 'payload' | 'base'>): Topic[];
  /** Sends it; on success, settles the local rows with Jira's answer. */
  push(client: JiraClient, op: OutboxOp): Promise<void>;
  /**
   * After an uncertain attempt (the request may have reached Jira): finds the
   * op's result in Jira and settles it; false when it isn't there.
   */
  adopt?(client: JiraClient, op: OutboxOp): Promise<boolean>;
}

export type OpTable = Record<OutboxKind, KindImpl>;
