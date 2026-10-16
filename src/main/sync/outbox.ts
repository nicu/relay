// Changes the user made, on their way to Jira (docs/data-layer.md › Outbox).
// A mutation calls `enqueue`: the op's effect lands in the local rows and the
// op in `outbox`, in one transaction. The worker pushes each issue's ops in
// order while online; every sync write puts pending ops back over Jira's copy
// (`reapply`). Electron-free: features/outbox.ts drives it.

import { isApiError, isRateLimitError } from 'jira.js';
import type {
  OutboxEntry,
  OutboxKind,
  OutboxStatus,
  SyncMarkers,
} from '../../shared/data/outbox';
import type { Issue, IssueStatus } from '../../shared/data/models';
import type { JiraAccount } from '../../shared/jira-connection';
import { transaction, type Database } from '../db/database';
import type {
  IssueCommentRow,
  IssueDetailsRepository,
} from '../db/issue-details';
import type { IssueRepository, IssueRow } from '../db/issues';
import type { NewOutboxOp, OutboxOp, OutboxRepository } from '../db/outbox';
import type { JiraClient } from '../jira/client';
import { addComment, deleteComment, recentComments } from '../jira/comments';
import { assignIssue, transitionTo } from '../jira/transitions';
import { mapLimit } from '../jira/worklogs';

/** Issues pushed at once. */
const CONCURRENCY = 4;
/** Backoff after a retryable failure: doubles per attempt, up to the cap. */
const BACKOFF_FIRST = 15_000;
const BACKOFF_MAX = 30 * 60_000;
/** A comment found in Jira this long before its op was made can't be it. */
const CLOCK_SKEW = 5 * 60_000;

/** A `transition` op's payload and base: the status, as the row stores it. */
export type TransitionPayload = IssueStatus;

/** An `assign` op's payload and base: the assignee, or null for nobody. */
export type AssignPayload = JiraAccount | null;

/** Ops whose later change replaces the earlier one while it waits. */
const MERGED: ReadonlySet<OutboxKind> = new Set(['transition', 'assign']);

/** Two values of a merged op are the same change. */
const sameValue = (kind: OutboxKind, a: unknown, b: unknown) =>
  kind === 'transition'
    ? (a as TransitionPayload | null)?.id ===
      (b as TransitionPayload | null)?.id
    : ((a as AssignPayload)?.id ?? null) === ((b as AssignPayload)?.id ?? null);

/** Rewrites one issue's row and its raw payload's `fields`. */
function patchRow(
  issues: IssueRepository,
  key: string,
  change: (row: IssueRow, fields: Record<string, unknown>) => void,
) {
  const row = issues.row(key);
  if (!row) return;
  let raw: { fields?: Record<string, unknown> } = {};
  try {
    raw = JSON.parse(row.raw) as typeof raw;
  } catch {
    // Unreadable: the columns still change.
  }
  const fields = { ...raw.fields };
  const next = { ...row };
  change(next, fields);
  issues.putRow({ ...next, raw: JSON.stringify({ ...raw, fields }) });
}

const setStatus = (
  issues: IssueRepository,
  key: string,
  status: TransitionPayload | null,
) =>
  status &&
  patchRow(issues, key, (row, fields) => {
    row.status_id = status.id;
    row.status_name = status.name;
    row.status_category = status.category;
    fields.status = {
      ...(fields.status as object | undefined),
      id: status.id,
      name: status.name,
      statusCategory: { key: status.category },
    };
  });

const setAssignee = (
  issues: IssueRepository,
  key: string,
  person: AssignPayload,
) =>
  patchRow(issues, key, (row, fields) => {
    row.assignee_id = person?.id ?? null;
    fields.assignee = person
      ? {
          accountId: person.id,
          displayName: person.name,
          avatarUrls: person.avatarUrl ? { '48x48': person.avatarUrl } : {},
        }
      : null;
  });

/** A comment's first words, on one line, for the list of changes. */
const excerpt = (text: string, max = 48) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** A comment the app is adding: what its local row shows until Jira has it. */
export interface CommentAddPayload {
  body: string;
  author: JiraAccount | null;
}

interface Deps {
  db: Database;
  outbox: OutboxRepository;
  issueDetails: IssueDetailsRepository;
  issues: IssueRepository;
  client: () => JiraClient | null | undefined;
  online: () => boolean;
  /** Resolves once the issue's refresh in flight, if any, has settled. */
  settled: (key: string) => Promise<void>;
  /** Reads the issue from Jira again, whatever its freshness. */
  refresh: (key: string) => Promise<void>;
  /** These issues' rows or ops changed (local writes, pushes, failures). */
  changed: (keys: string[]) => void;
  isOfflineError: (error: unknown) => boolean;
  /** The signed-in user's account id ("Assigned to you"). */
  me: () => string | null;
  now?: () => number;
}

/** What one kind of op does locally, and how it reaches Jira. */
interface KindImpl {
  label(op: OutboxOp): string;
  /** Writes the op's effect into the local rows; safe to run again. */
  apply(op: OutboxOp): void;
  /** Puts back what `apply` changed (discard, cancel). */
  revert(op: OutboxOp): void;
  /** Sends it; on success, settles the local rows with Jira's answer. */
  push(client: JiraClient, op: OutboxOp): Promise<void>;
  /**
   * After an uncertain attempt (the request may have reached Jira): finds the
   * op's result in Jira and settles it; false when it isn't there.
   */
  adopt?(client: JiraClient, op: OutboxOp): Promise<boolean>;
}

/** The user-facing reason Jira refused a write. */
function jiraMessage(error: unknown): string {
  if (isApiError(error)) {
    const body = error.body as
      | { errorMessages?: unknown; errors?: Record<string, unknown> }
      | undefined;
    const messages = [
      ...(Array.isArray(body?.errorMessages) ? body.errorMessages : []),
      ...Object.values(body?.errors ?? {}),
    ].filter((m): m is string => typeof m === 'string' && m.trim() !== '');
    if (messages.length) return messages.join(' ');
    if (error.status === 403) return 'Jira says you aren’t allowed to do this.';
    if (error.status === 404) return 'Jira can’t find the issue any more.';
    return `Jira refused it (${error.status}).`;
  }
  return error instanceof Error ? error.message : String(error);
}

export class Outbox {
  private readonly now: () => number;
  private readonly kinds: Record<OutboxKind, KindImpl>;
  /** Ops whose last attempt may have reached Jira: look before sending again. */
  private readonly uncertain = new Set<number>();
  private paused = false;
  private draining: Promise<void> | null = null;
  private again = false;
  private urgent = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: Deps) {
    this.now = deps.now ?? Date.now;
    // The app quit mid-request: those may be in Jira already.
    for (const id of deps.outbox.resetPushing()) this.uncertain.add(id);
    const { issueDetails, issues, outbox } = deps;

    // The comment the app shows until Jira has it.
    const localComment = (op: OutboxOp): IssueCommentRow => {
      const payload = op.payload as CommentAddPayload;
      return {
        id: op.target,
        issue_key: op.issueKey,
        author_id: payload.author?.id ?? null,
        author_name: payload.author?.name ?? null,
        author_avatar: payload.author?.avatarUrl ?? null,
        body_md: payload.body,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      };
    };
    // Jira has it: its row replaces the local one, and later ops follow it.
    const settleComment = (op: OutboxOp, row: IssueCommentRow) =>
      transaction(deps.db, () => {
        issueDetails.removeComment(op.target);
        issueDetails.putComment(row);
        outbox.mapId(op.target, row.id);
        outbox.remove(op.id);
        outbox.retarget(op.issueKey, op.target, row.id);
        this.reapply([op.issueKey]);
      });

    this.kinds = {
      'comment.add': {
        label: (op) =>
          `Comment: “${excerpt((op.payload as CommentAddPayload).body)}”`,
        apply: (op) => issueDetails.putComment(localComment(op)),
        revert: (op) => issueDetails.removeComment(op.target),
        push: async (client, op) => {
          const { body } = op.payload as CommentAddPayload;
          settleComment(op, await addComment(client, op.issueKey, body));
        },
        adopt: async (client, op) => {
          const { body, author } = op.payload as CommentAddPayload;
          const found = (await recentComments(client, op.issueKey)).find(
            (row) =>
              row.body_md === body &&
              (!author || row.author_id === author.id) &&
              row.created_at >= op.createdAt - CLOCK_SKEW,
          );
          if (found) settleComment(op, found);
          return !!found;
        },
      },
      transition: {
        label: (op) => {
          const from = (op.base as TransitionPayload | null)?.name;
          const to = (op.payload as TransitionPayload).name;
          return from ? `${from} → ${to}` : `Moved to ${to}`;
        },
        apply: (op) =>
          setStatus(issues, op.issueKey, op.payload as TransitionPayload),
        revert: (op) =>
          setStatus(issues, op.issueKey, op.base as TransitionPayload | null),
        push: async (client, op) => {
          await transitionTo(
            client,
            op.issueKey,
            op.payload as TransitionPayload,
          );
          outbox.remove(op.id);
        },
      },
      assign: {
        label: (op) => {
          const person = op.payload as AssignPayload;
          if (!person) return 'Unassigned';
          return person.id === deps.me()
            ? 'Assigned to you'
            : `Assigned to ${person.name}`;
        },
        apply: (op) =>
          setAssignee(issues, op.issueKey, op.payload as AssignPayload),
        revert: (op) =>
          setAssignee(issues, op.issueKey, op.base as AssignPayload),
        push: async (client, op) => {
          const person = op.payload as AssignPayload;
          await assignIssue(client, op.issueKey, person?.id ?? null);
          outbox.remove(op.id);
        },
      },
      'comment.delete': {
        label: () => 'Comment deleted',
        apply: (op) => issueDetails.removeComment(op.target),
        revert: (op) => {
          const row = op.base as IssueCommentRow | null;
          if (row) issueDetails.putComment({ ...row, id: op.target });
        },
        push: async (client, op) => {
          try {
            await deleteComment(client, op.issueKey, op.target);
          } catch (error) {
            // Already gone is what we wanted.
            if (!(isApiError(error) && error.status === 404)) throw error;
          }
          outbox.remove(op.id);
        },
      },
    };

    // Every write from Jira: put pending changes back over it.
    issueDetails.onSynced((keys) => this.reapply(keys));
    issues.onSynced((keys) => this.reapply(keys));
  }

  /**
   * Applies a change locally and queues it for Jira, in one transaction.
   * Returns the op's id, or null when it cancelled a queued op instead
   * (deleting a comment Jira never saw).
   */
  enqueue(op: Omit<NewOutboxOp, 'createdAt'> & { createdAt?: number }) {
    const id = transaction(this.deps.db, () => {
      if (op.kind === 'comment.delete') {
        const add = this.deps.outbox
          .byIssues([op.issueKey])
          .find(
            (queued) =>
              queued.kind === 'comment.add' &&
              queued.target === op.target &&
              queued.state !== 'pushing',
          );
        if (add) {
          this.cancelOp(add);
          return null;
        }
      }
      // A status or assignee still waiting takes the new value instead; back
      // where Jira has it, the change is dropped.
      if (MERGED.has(op.kind)) {
        const waiting = this.deps.outbox
          .byIssues([op.issueKey])
          .find(
            (queued) =>
              queued.kind === op.kind &&
              (queued.state === 'queued' || queued.state === 'failed'),
          );
        if (waiting) {
          if (sameValue(op.kind, op.payload, waiting.base)) {
            this.cancelOp(waiting);
            return null;
          }
          this.deps.outbox.setPayload(waiting.id, op.payload);
          this.deps.outbox.setState(waiting.id, 'queued');
          const merged = this.deps.outbox.get(waiting.id);
          if (merged) this.kinds[merged.kind].apply(merged);
          return waiting.id;
        }
      }
      // A deleted comment's row, for discard to put back.
      const base =
        op.kind === 'comment.delete' && op.base === null
          ? this.deps.issueDetails.commentRow(op.target)
          : op.base;
      const full = { ...op, base, createdAt: op.createdAt ?? this.now() };
      const id = this.deps.outbox.add(full);
      const stored = this.deps.outbox.get(id);
      if (stored) this.kinds[stored.kind].apply(stored);
      return id;
    });
    this.deps.changed([op.issueKey]);
    this.kick();
    return id;
  }

  /**
   * Drops an op Jira hasn't taken (queued or failed) and puts back what it
   * changed locally; false once it is being pushed or gone.
   */
  cancel(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing') return false;
    transaction(this.deps.db, () => this.cancelOp(op));
    this.deps.changed([op.issueKey]);
    return true;
  }

  private cancelOp(op: OutboxOp) {
    this.deps.outbox.remove(op.id);
    this.kinds[op.kind].revert(op);
    this.uncertain.delete(op.id);
    this.reapply([op.issueKey]);
  }

  /** Jira's id for a row the app made, once pushed. */
  jiraId(localId: string) {
    return this.deps.outbox.jiraId(localId);
  }

  /** The op that made or last changed a target, if it is still waiting. */
  pendingFor(issueKey: string, target: string) {
    return this.deps.outbox
      .byIssues([issueKey])
      .filter((op) => op.target === target)
      .at(-1);
  }

  /**
   * Puts pending ops back over the local rows of these issues (all when none
   * given), in push order. Runs inside the sync write's transaction.
   */
  reapply(keys?: string[]) {
    const ops = keys ? this.deps.outbox.byIssues(keys) : this.deps.outbox.all();
    for (const op of ops) this.kinds[op.kind].apply(op);
  }

  /** Discards a change: Jira never gets it, and the issue is read again. */
  discard(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op) return;
    if (op.state === 'pushing') {
      throw new Error('It’s being sent to Jira right now; try again shortly.');
    }
    // Later ops on what this one made (an edit of a comment never added)
    // can't be pushed without it.
    const dependent = this.deps.outbox
      .byIssues([op.issueKey])
      .filter(
        (later) =>
          later.id > op.id &&
          later.target === op.target &&
          op.kind.endsWith('.add'),
      );
    transaction(this.deps.db, () => {
      for (const later of dependent.reverse()) this.cancelOp(later);
      this.cancelOp(op);
    });
    this.deps.changed([op.issueKey]);
    if (this.deps.online()) void this.deps.refresh(op.issueKey).catch(() => {});
  }

  /** Tries a failed change again now. */
  retry(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing') return;
    this.deps.outbox.setState(id, 'queued');
    this.deps.changed([op.issueKey]);
    this.kick();
  }

  /** Tries every waiting or failed change again now. */
  retryAll() {
    const keys = new Set<string>();
    for (const op of this.deps.outbox.all()) {
      if (op.state === 'pushing') continue;
      this.deps.outbox.setState(op.id, 'queued');
      keys.add(op.issueKey);
    }
    this.paused = false;
    if (keys.size) this.deps.changed([...keys]);
    this.kick();
  }

  /** Stops pushing until `resume` (Jira refused the credentials). */
  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    this.kick();
  }

  /** What every window shows: each waiting change and whether pushing waits. */
  status(): OutboxStatus {
    const entries: OutboxEntry[] = this.deps.outbox.all().map((op) => ({
      id: op.id,
      issueKey: op.issueKey,
      kind: op.kind,
      label: this.kinds[op.kind].label(op),
      state: op.state,
      error: op.error ?? undefined,
      createdAt: op.createdAt,
    }));
    return { entries, paused: this.paused };
  }

  /** Markers for the rows of one issue the waiting changes touch, by target id. */
  markers(issueKey: string): Map<string, SyncMarkers> {
    const markers = new Map<string, SyncMarkers>();
    for (const op of this.deps.outbox.byIssues([issueKey])) {
      const failed = op.state === 'failed' || op.state === 'conflict';
      const marker = markers.get(op.target) ?? {};
      if (failed) marker.syncError ??= op.error ?? 'Jira refused this change.';
      else marker.pending = true;
      markers.set(op.target, marker);
    }
    return markers;
  }

  /** Status and assignee markers of every issue with such a change waiting. */
  issuePending(): Map<string, NonNullable<Issue['pending']>> {
    const pending = new Map<string, NonNullable<Issue['pending']>>();
    for (const op of this.deps.outbox.all()) {
      if (op.kind !== 'transition' && op.kind !== 'assign') continue;
      const field = op.kind === 'transition' ? 'status' : 'assignee';
      const failed = op.state === 'failed' || op.state === 'conflict';
      const entry = pending.get(op.issueKey) ?? {};
      entry[field] = failed
        ? { syncError: op.error ?? 'Jira refused this change.' }
        : { pending: true };
      pending.set(op.issueKey, entry);
    }
    return pending;
  }

  /** Issues with waiting changes: kept stored whatever the lists let go. */
  issueKeys() {
    return this.deps.outbox.issueKeys();
  }

  /**
   * Pushes due ops soon (after a change, on reconnect, on focus). `now`:
   * also those backing off, since the connection may be back (focus, online).
   */
  kick({ now = false }: { now?: boolean } = {}) {
    if (now) this.urgent = true;
    if (this.draining) {
      this.again = true;
      return;
    }
    const urgent = this.urgent;
    this.urgent = false;
    this.draining = this.drain(urgent)
      .then((ran) => {
        // Offline, signed out or paused: online, focus or sign-in kick it.
        if (ran) this.schedule();
      })
      .finally(() => {
        this.draining = null;
        if (this.again) {
          this.again = false;
          this.kick();
        }
      });
  }

  /** Wakes again when the next backed-off op is due. */
  private schedule() {
    clearTimeout(this.timer);
    const now = this.now();
    const next = this.deps.outbox
      .all()
      .filter((op) => op.state === 'queued' && op.nextAt > now)
      .reduce((soonest, op) => Math.min(soonest, op.nextAt), Infinity);
    if (!Number.isFinite(next)) return;
    this.timer = setTimeout(
      () => this.kick(),
      Math.max(1_000, next - this.now()),
    );
  }

  /** Pushes what is due; false when it couldn't try (offline, signed out, paused). */
  private async drain(urgent: boolean) {
    const client = this.deps.client();
    if (!client || this.paused || !this.deps.online()) return false;
    const now = this.now();
    const byIssue = new Map<string, OutboxOp[]>();
    for (const op of this.deps.outbox.all()) {
      byIssue.set(op.issueKey, [...(byIssue.get(op.issueKey) ?? []), op]);
    }
    // An issue's ops go in order: one that failed holds the rest back.
    const due = [...byIssue].filter(([, ops]) => {
      const first = ops[0];
      return first.state === 'queued' && (urgent || first.nextAt <= now);
    });
    await mapLimit(due, CONCURRENCY, ([key]) =>
      this.pushIssue(client, key, urgent),
    );
    return true;
  }

  private async pushIssue(client: JiraClient, key: string, urgent: boolean) {
    let pushed = false;
    for (;;) {
      if (this.paused || this.deps.client() !== client) break;
      // Read each time: undo may have cancelled one, or added one.
      const op = this.deps.outbox.byIssues([key])[0];
      if (!op || op.state !== 'queued') break;
      if (!urgent && op.nextAt > this.now()) break;
      this.deps.outbox.setState(op.id, 'pushing', { attempt: true });
      this.deps.changed([key]);
      const kind = this.kinds[op.kind];
      try {
        const adopted =
          this.uncertain.has(op.id) && kind.adopt
            ? await kind.adopt(client, op)
            : false;
        if (!adopted) await kind.push(client, op);
        this.uncertain.delete(op.id);
        pushed = true;
        this.deps.changed([key]);
      } catch (error) {
        this.failed(op, error);
        this.deps.changed([key]);
        break;
      }
    }
    if (!pushed || !this.deps.online()) return;
    // Jira derives more than it answered (`updated`, the thread's order):
    // read the issue again, after any read that began before the push.
    await this.deps.settled(key);
    await this.deps.refresh(key).catch(() => undefined);
  }

  /** Sorts a failed attempt: try later, wait for sign-in, or ask the user. */
  private failed(op: OutboxOp, error: unknown) {
    const later = (uncertain: boolean, wait?: number) => {
      if (uncertain) this.uncertain.add(op.id);
      const backoff = Math.min(
        BACKOFF_MAX,
        BACKOFF_FIRST * 2 ** Math.max(0, op.attempts),
      );
      this.deps.outbox.setState(op.id, 'queued', {
        nextAt: this.now() + Math.max(wait ?? 0, backoff),
        error: jiraMessage(error),
      });
    };
    // The request may have reached Jira before the connection dropped.
    if (this.deps.isOfflineError(error)) return later(true);
    if (isRateLimitError(error)) return later(false, error.retryAfterMs);
    if (isApiError(error)) {
      if (error.status === 401) {
        this.paused = true;
        this.deps.outbox.setState(op.id, 'queued');
        return;
      }
      if (error.status >= 500) return later(true);
    }
    this.deps.outbox.setState(op.id, 'failed', { error: jiraMessage(error) });
  }
}
