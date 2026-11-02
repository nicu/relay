// Changes made in the app that Jira hasn't taken yet, as main reports them to
// every window (the `outbox` store). See docs/data-layer.md › Outbox.

export type OutboxKind =
  | 'comment.add'
  | 'comment.edit'
  | 'comment.delete'
  | 'transition'
  | 'assign'
  | 'worklog.add'
  | 'worklog.edit'
  | 'worklog.delete'
  | 'field'
  | 'attachment.add'
  | 'attachment.delete'
  | 'relation.add'
  | 'relation.delete'
  | 'issue.create';

/**
 * `queued`: waiting to be pushed (offline, backing off, or next in line);
 * `pushing`: its request is in flight; `failed`: Jira refused it; `conflict`:
 * someone changed the same thing in Jira since.
 */
export type OutboxState = 'queued' | 'pushing' | 'failed' | 'conflict';

/** Who made the change. */
export type OutboxOrigin = 'app' | 'mcp' | 'rule';

/** One change as the title bar's list shows it. */
export interface OutboxEntry {
  id: number;
  issueKey: string;
  kind: OutboxKind;
  /** What it changes (a comment's or file's id, a field). */
  target: string;
  /** "Comment on ONE-12". */
  label: string;
  state: OutboxState;
  /** Why Jira refused it, worded for the user. */
  error?: string;
  /** The text it carries (a comment's, a worklog's), to copy before discarding. */
  copyText?: string;
  /** Epoch ms. */
  createdAt: number;
}

/** The `outbox` store. */
export interface OutboxStatus {
  /** Every change not in Jira yet, oldest first. */
  entries: OutboxEntry[];
  /** Pushing waits for the user to sign in to Jira again. */
  paused: boolean;
}

/** An entity's sync markers: set while one of its changes is not in Jira. */
export interface SyncMarkers {
  /** Queued or being pushed. */
  pending?: boolean;
  /** Jira refused it, or it conflicts: the reason. */
  syncError?: string;
}

/** Jira refused the change, or it conflicts: it waits on the user, not on Jira. */
export const isRefused = (change: { state: OutboxState }) =>
  change.state === 'failed' || change.state === 'conflict';
