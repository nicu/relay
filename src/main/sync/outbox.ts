// Changes the user made, on their way to Jira (docs/data-layer.md › Outbox).
// A mutation calls `enqueue`: the op's effect lands in the local rows and the
// op in `outbox`, in one transaction. The worker pushes each issue's ops in
// order while online; every sync write puts pending ops back over Jira's copy
// (`reapply`). Electron-free: features/outbox.ts drives it. Each kind of op is
// in ops/; what meets a waiting op is outbox-coalesce.ts, pushing
// outbox-worker.ts.

import type {
  OutboxKind,
  OutboxStatus,
  SyncMarkers,
} from '../../shared/data/outbox';
import type { DraftPublishOutcome, Issue } from '../../shared/data/models';
import { isDraftIssueKey, isNewIssueKey } from '../../shared/new-issue';
import { transaction } from '../db/database';
import type { NewOutboxOp, OutboxOp } from '../db/outbox';
import { commentText } from './ops/comments';
import { opTable } from './ops';
import { hostRelation, relationOther } from './ops/relations';
import type { OpTable, OutboxDeps } from './ops/types';
import type { WorklogDeleteBase } from './ops/worklogs';
import {
  coalesce,
  type CoalesceContext,
  type OutboxWrite,
} from './outbox-coalesce';
import {
  discardDrafts,
  draftsToPublish,
  publishDrafts,
  restoreDrafts,
  unpublishDraft,
  type DraftContext,
} from './outbox-drafts';
import { entriesOf, waitingMarkers } from './outbox-status';
import { OutboxWorker } from './outbox-worker';

export type { PendingFiles } from './ops/types';
export type { WorklogAddPayload } from './ops/worklogs';

/** How long publishing waits for Jira to create the issue before it says it's on its way. */
const PUBLISH_WAIT = 60_000;

/** How long a change to several issues waits for Jira's answers before it says they're on their way. */
const PUSH_WAIT = 20_000;

/** What a change came to in Jira (`Outbox.whenPushed`). */
export type PushOutcome =
  | { key: string; state: 'done' | 'queued' }
  | { key: string; state: 'failed'; error: string };

export class Outbox {
  private readonly now: () => number;
  private readonly kinds: OpTable;
  private readonly worker: OutboxWorker;
  private readonly coalescing: CoalesceContext;
  private readonly drafts: DraftContext;
  /** Drafts published this run, by their draft key: their `NEW-` key. */
  private readonly published = new Map<string, string>();
  /** New issues Jira created this run: their key in Jira. */
  private readonly created = new Map<string, string>();
  /** Waiting publishes, told of every push, failure and rename. */
  private readonly watchers = new Set<() => void>();
  /**
   * Ops someone waits on (`whenPushed`) that Jira refused and that were undone
   * at once (a move, a field off the screen): Jira's reason, by op id, and
   * how many wait on it.
   */
  private readonly refusals = new Map<
    number,
    { message: string; waiting: number }
  >();

  constructor(private readonly deps: OutboxDeps) {
    this.now = deps.now ?? Date.now;
    const reapply = (keys?: string[]) => this.reapply(keys);
    const kick = () => this.kick();
    // Waiting publishes hear first, so a refused one is a draft again before
    // anyone is told of the refusal.
    const changed: OutboxDeps['changed'] = (keys) => {
      this.notify();
      deps.changed(keys);
    };
    this.kinds = opTable({
      ...deps,
      changed,
      renamed: (from, to) => {
        if (isNewIssueKey(from)) this.created.set(from, to);
        deps.renamed?.(from, to);
      },
      reapply,
      reapplyWorklogs: () => this.reapplyWorklogs(),
      kick,
    });
    this.worker = new OutboxWorker(
      {
        ...deps,
        changed,
        // Undone at once, so its op is gone: a waiting batch hears why.
        moveRefused: (op, message, reason) => {
          this.refusedWhileWaited(op.id, message);
          deps.moveRefused?.(op, message, reason);
        },
        offScreen: (op, refusal) => {
          this.refusedWhileWaited(op.id, refusal.message);
          deps.offScreen?.(op, refusal);
        },
      },
      {
        kinds: this.kinds,
        now: this.now,
        discard: (id) => this.discard(id),
      },
    );
    const cancelOp = (op: OutboxOp) => this.cancelOp(op);
    this.coalescing = {
      outbox: deps.outbox,
      kinds: this.kinds,
      cancelOp,
      uncertain: (id) => this.worker.isUncertain(id),
    };
    this.drafts = {
      ...deps,
      reapply,
      kick,
      cancelOp,
    };
    const { issueDetails, issues, worklogs } = deps;

    // Every write from Jira: put pending changes back over it.
    issueDetails.onSynced((keys) => this.reapply(keys));
    issues.onSynced((keys) => {
      this.reapply(keys);
      // A list replaced from Jira leaves out the issues it doesn't have
      // yet: they go back, each with its later changes over it (the create
      // alone would put back a draft's first state, its fields lost).
      const created = this.deps.outbox
        .byKinds(['issue.create'])
        .map((op) => op.issueKey);
      if (created.length > 0) this.reapply(created);
    });
    worklogs.onSynced(() => this.reapplyWorklogs());
  }

  /**
   * Applies a change locally and queues it for Jira, in one transaction.
   * Returns the op's id, or null when it cancelled a queued op instead
   * (deleting a comment Jira never saw).
   */
  enqueue(op: OutboxWrite) {
    // A link to a draft from an issue that isn't one waits with the draft.
    if (op.kind === 'relation.add') op = hostRelation(this.deps.issues, op);
    // Read first: one not in Jira yet is dropped below, row and all, and its
    // week still has to hear of it.
    if (op.kind === 'worklog.delete' && op.base === null) {
      op = {
        ...op,
        base: {
          row: this.deps.worklogs.row(op.target),
          issueRow: this.deps.issueDetails.worklogRow(op.target),
        } satisfies WorklogDeleteBase,
      };
    }
    const id = transaction(this.deps.db, () => {
      const outcome = coalesce(this.coalescing, op);
      if (outcome !== undefined) return outcome;
      const full = {
        ...op,
        base: this.baseOf(op),
        createdAt: op.createdAt ?? this.now(),
      };
      const id = this.deps.outbox.add(full);
      const stored = this.deps.outbox.get(id);
      if (stored) this.kinds[stored.kind].apply(stored);
      return id;
    });
    this.deps.changed([op.issueKey]);
    this.kick();
    return id;
  }

  /** A deleted comment's or file's row, or the text replaced, for discard to put back. */
  private baseOf(op: OutboxWrite) {
    const { issueDetails } = this.deps;
    if (op.base !== null) return op.base;
    if (op.kind === 'comment.delete') {
      return issueDetails.commentRow(op.target);
    }
    if (op.kind === 'attachment.delete') {
      return issueDetails.attachmentRow(op.target);
    }
    if (op.kind === 'comment.edit') {
      return commentText(issueDetails.commentRow(op.target));
    }
    return null;
  }

  /**
   * Drops an op Jira hasn't taken (queued or failed) and puts back what it
   * changed locally; false once it is being pushed, may be in Jira already
   * (its answer lost: undo then sends the inverse), or gone.
   */
  cancel(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing' || this.worker.isUncertain(id))
      return false;
    transaction(this.deps.db, () => this.cancelOp(op));
    this.deps.changed([op.issueKey]);
    return true;
  }

  private cancelOp(op: OutboxOp) {
    this.deps.outbox.remove(op.id);
    this.deps.finished?.(op, 'discarded');
    this.kinds[op.kind].revert(op);
    this.worker.forget(op.id);
    const other = relationOther(op);
    this.reapply(other ? [op.issueKey, other] : [op.issueKey]);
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
    if (!keys) {
      for (const op of this.deps.outbox.all()) this.kinds[op.kind].apply(op);
      return;
    }
    // And links to them waiting under other issues: each issue keeps a copy.
    const ops = this.deps.outbox
      .all()
      .filter(
        (op) =>
          keys.includes(op.issueKey) ||
          keys.includes(relationOther(op) ?? op.issueKey),
      );
    for (const op of ops) this.kinds[op.kind].apply(op);
  }

  /** Puts pending worklog changes back over the worklogs Jira sent. */
  private reapplyWorklogs() {
    for (const op of this.deps.outbox.byKinds(this.worklogKinds())) {
      this.kinds[op.kind].apply(op);
    }
  }

  /** The kinds of op that change a worklog. */
  private worklogKinds() {
    return (Object.keys(this.kinds) as OutboxKind[]).filter((kind) =>
      kind.startsWith('worklog.'),
    );
  }

  /** The key of the new issue this op would create, unless it's on its way. */
  newIssueAt(id: number) {
    const op = this.deps.outbox.get(id);
    return op?.kind === 'issue.create' && op.state !== 'pushing'
      ? op.issueKey
      : null;
  }

  /** What waits under an issue, the op that creates it included. */
  opsOf(key: string) {
    return this.deps.outbox.byIssues([key]);
  }

  /** Discards a change: Jira never gets it, and the issue is read again. */
  discard(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op) return;
    if (op.state === 'pushing') {
      throw new Error('It’s being sent to Jira right now; try again shortly.');
    }
    // A new issue goes with everything waiting under its key: Jira will never
    // know that key, so none of it could reach Jira.
    if (op.kind === 'issue.create') {
      this.discardDrafts([op.issueKey]);
      return;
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
    if (this.deps.online()) void this.deps.refresh(op.issueKey);
  }

  /** Tries a failed change again now, a pause for the credentials lifted. */
  retry(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing') return;
    this.worker.unpause();
    this.deps.outbox.setState(id, 'queued');
    this.deps.changed([op.issueKey]);
    this.kick();
  }

  /** Pushes an op in conflict over Jira's value. */
  keepMine(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state !== 'conflict') return;
    this.deps.outbox.keepMine(id);
    this.deps.changed([op.issueKey]);
    this.kick();
  }

  /** Tries every waiting or failed change again now. */
  retryAll() {
    const keys = new Set<string>();
    for (const op of this.deps.outbox.all()) {
      // A conflict waits for the user's pick (Keep mine), not a retry.
      if (op.state === 'pushing' || op.state === 'conflict') continue;
      this.deps.outbox.setState(op.id, 'queued');
      keys.add(op.issueKey);
    }
    this.worker.unpause();
    if (keys.size) this.deps.changed([...keys]);
    this.kick();
  }

  /** Stops pushing until `resume` (Jira refused the credentials). */
  pause() {
    this.worker.pause();
  }

  resume() {
    this.worker.unpause();
    this.kick();
  }

  /** Its account is closing (outbox-worker.ts › stop). */
  stop() {
    this.worker.stop();
  }

  /** What every window shows: each waiting change and whether pushing waits. */
  status(): OutboxStatus {
    // A draft's changes aren't waiting for Jira: they wait for Publish.
    return {
      entries: entriesOf(this.waiting(), this.kinds),
      paused: this.worker.paused,
    };
  }

  /** Markers for the rows of one issue the waiting changes touch, by target id. */
  markers(issueKey: string): Map<string, SyncMarkers> {
    return waitingMarkers(this.deps.outbox).markers(issueKey);
  }

  /** Markers of every worklog with a change waiting, by its id. */
  worklogMarkers(): Map<string, SyncMarkers> {
    return waitingMarkers(this.deps.outbox).worklogMarkers();
  }

  /** Status and assignee markers of every issue with such a change waiting. */
  issuePending(): Map<string, NonNullable<Issue['pendingFields']>> {
    return waitingMarkers(this.deps.outbox).issuePending();
  }

  /** Every op waiting for Jira (of these kinds, if given): all but drafts'. */
  private waiting(kinds?: OutboxKind[]) {
    return (
      kinds ? this.deps.outbox.byKinds(kinds) : this.deps.outbox.all()
    ).filter((op) => !isDraftIssueKey(op.issueKey));
  }

  /** The drafts publishing these publishes: each, after its draft epic. */
  draftsToPublish(keys: readonly string[]): string[] {
    return draftsToPublish(this.drafts, keys);
  }

  /** Publishes drafts (outbox-drafts.ts); returns the new keys. */
  publishDrafts(keys: string[]): string[] {
    const published = publishDrafts(this.drafts, keys);
    for (const [from, to] of published) this.published.set(from, to);
    return published.map(([, to]) => to);
  }

  /**
   * What a draft just published comes to: Jira's key once Jira creates it;
   * its `NEW-` key when it can't be pushed now (offline, signed out, Jira
   * not answering, so it waits and backs off as any change does) or Jira
   * takes longer than `wait`; or, refused, the draft again with Jira's
   * reason (nothing of it is in Jira, so nothing is lost).
   */
  whenPublished(
    draftKey: string,
    wait = PUBLISH_WAIT,
  ): Promise<DraftPublishOutcome> {
    const key = this.published.get(draftKey);
    if (!key) {
      return Promise.resolve({
        state: 'failed',
        key: draftKey,
        error: 'No draft to publish.',
      });
    }
    return new Promise((resolve) => {
      const done = (outcome: DraftPublishOutcome) => {
        clearTimeout(timer);
        this.watchers.delete(check);
        this.published.delete(draftKey);
        resolve(outcome);
      };
      const check = () => {
        const jiraKey = this.created.get(key);
        if (jiraKey) return done({ state: 'published', key: jiraKey });
        const create = this.deps.outbox
          .byIssues([key])
          .find((op) => op.kind === 'issue.create');
        // Discarded from the changes list meanwhile: it went nowhere.
        if (!create) return done({ state: 'queued', key });
        if (create.state === 'failed') {
          unpublishDraft(this.drafts, key, draftKey);
          return done({
            state: 'failed',
            key: draftKey,
            error: create.error ?? 'Jira refused it.',
          });
        }
        if (create.state === 'pushing') return;
        // Queued: the worker takes it next, unless it can't push now or
        // backs off after a try (an error that may pass).
        if (create.error !== null || !this.canPush()) {
          done({ state: 'queued', key });
        }
      };
      const timer = setTimeout(() => done({ state: 'queued', key }), wait);
      this.watchers.add(check);
      check();
    });
  }

  /**
   * What changes just queued came to (the newest op of that kind under the
   * issue, and that `target` when given): `done` once Jira has it, `failed` with Jira's reason when it
   * refused it, `queued` when it can't be pushed now (offline, signed out,
   * Jira not answering) or Jira takes longer than `wait`. Nothing waiting
   * for it: done already.
   */
  whenPushed(
    changes: readonly { key: string; kind: OutboxKind; target?: string }[],
    wait = PUSH_WAIT,
  ): Promise<PushOutcome[]> {
    return Promise.all(
      changes.map(({ key, kind, target }) => {
        const id = this.deps.outbox
          .byIssues([key])
          .filter(
            (op) =>
              op.kind === kind &&
              (target === undefined || op.target === target),
          )
          .at(-1)?.id;
        if (id === undefined) {
          return Promise.resolve<PushOutcome>({ key, state: 'done' });
        }
        // A draft's change waits for Publish.
        if (isDraftIssueKey(key)) {
          return Promise.resolve<PushOutcome>({ key, state: 'queued' });
        }
        const waited = this.refusals.get(id) ?? { message: '', waiting: 0 };
        waited.waiting += 1;
        this.refusals.set(id, waited);
        return new Promise<PushOutcome>((resolve) => {
          let finished = false;
          const done = (outcome: PushOutcome) => {
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            this.watchers.delete(check);
            // Another wait on the same op still needs its reason.
            waited.waiting -= 1;
            if (waited.waiting === 0) this.refusals.delete(id);
            resolve(outcome);
          };
          const check = () => {
            const op = this.deps.outbox.get(id);
            if (!op) {
              const refused = waited.message;
              return done(
                refused
                  ? { key, state: 'failed', error: refused }
                  : { key, state: 'done' },
              );
            }
            if (op.state === 'failed' || op.state === 'conflict') {
              return done({
                key,
                state: 'failed',
                error: op.error ?? 'Jira refused it.',
              });
            }
            if (op.state === 'pushing') return;
            if (op.error !== null || !this.canPush()) {
              done({ key, state: 'queued' });
            }
          };
          const timer = setTimeout(() => done({ key, state: 'queued' }), wait);
          this.watchers.add(check);
          check();
        });
      }),
    );
  }

  /** Keeps Jira's reason for an op undone at once, if someone waits on it. */
  private refusedWhileWaited(id: number, message: string) {
    const waited = this.refusals.get(id);
    if (waited) waited.message = message;
  }

  /** Whether the worker can reach Jira now. */
  private canPush() {
    return !!this.deps.client() && !this.worker.paused && this.deps.online();
  }

  private notify() {
    for (const check of this.watchers) check();
  }

  /** Discards drafts; returns the ops as they were, for `restoreDrafts`. */
  discardDrafts(keys: string[]): NewOutboxOp[] {
    return discardDrafts(this.drafts, keys);
  }

  /** Puts discarded drafts back, their changes in their order. */
  restoreDrafts(ops: NewOutboxOp[]) {
    restoreDrafts(this.drafts, ops);
  }

  /** The local ids of every file waiting to upload, drafts' included. */
  fileTargets() {
    return this.deps.outbox.byKinds(['attachment.add']).map((op) => op.target);
  }

  /** Issues with waiting changes: kept stored whatever the lists let go. */
  issueKeys() {
    return this.deps.outbox.issueKeys();
  }

  /** Pushes due ops soon (outbox-worker.ts). */
  kick(options?: { now?: boolean }) {
    this.worker.kick(options);
  }
}
