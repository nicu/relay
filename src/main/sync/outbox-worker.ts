// Pushes queued ops to Jira, each issue's in order, while online: backs off,
// waits for sign-in or out a rate limit, or asks the user (docs/data-layer.md
// › Outbox › Pushing).

import { isApiError, isRateLimitError } from 'jira.js';
import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import type { OutboxOp } from '../db/outbox';
import type { JiraClient } from '../jira/client';
import {
  isOffScreenMessage,
  isOffScreenRefusal,
  isSignInMessage,
  JiraAuthError,
  jiraMessage,
} from '../jira/errors';
import { TransitionRefused } from '../jira/transitions';
import { mapLimit } from '../jira/worklogs';
import { waitsForEpic } from './ops/epics';
import { FieldConflict } from './ops/fields';
import type { OpTable, OutboxDeps } from './ops/types';

/** Issues pushed at once. */
const CONCURRENCY = 4;
/** Backoff after a retryable failure: doubles per attempt, up to the cap. */
const BACKOFF_FIRST = 15_000;
const BACKOFF_MAX = 30 * 60_000;
/** The longest after a network failure: coming back online cuts none short. */
const BACKOFF_NETWORK_MAX = 60_000;

/** What the worker needs of the engine. */
interface WorkerEngine {
  kinds: OpTable;
  now: () => number;
  discard(id: number): void;
}

export class OutboxWorker {
  /** Ops whose last attempt may have reached Jira: look before sending again. */
  private readonly uncertain = new Set<number>();
  /** Pushing waits for sign-in. */
  paused = false;
  /** Its account closed: nothing more is pushed or scheduled. */
  private stopped = false;
  private draining: Promise<void> | null = null;
  private again = false;
  private urgent = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Jira refused the credentials (401) this many times running. */
  private refusals = 0;
  /** When a pause for a 401 lifts: an API token hears no sign-in to resume it. */
  private unpauseTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly deps: OutboxDeps,
    private readonly engine: WorkerEngine,
  ) {
    // The app quit mid-request: those may be in Jira already. So may one
    // that's been tried before: this mark doesn't outlive a run.
    for (const id of deps.outbox.resetPushing()) this.uncertain.add(id);
    for (const op of deps.outbox.all()) {
      if (op.state === 'queued' && op.attempts > 0) this.uncertain.add(op.id);
    }
  }

  /**
   * Its account is closing: nothing more is pushed or scheduled. A push
   * under way writes nothing when it ends: its op stays as being sent, and
   * the account looks in Jira for it before sending it again when it opens
   * (`resetPushing`, uncertain). Waiting for changes to reach Jira is the
   * user's choice, asked before the switch (shared/account-switch.ts).
   */
  stop() {
    this.stopped = true;
    this.paused = true;
    clearTimeout(this.timer);
    clearTimeout(this.unpauseTimer);
  }

  /** Pushing waits until `unpause` (a sign-in): no timer lifts it. */
  pause() {
    clearTimeout(this.unpauseTimer);
    this.unpauseTimer = undefined;
    this.paused = true;
  }

  /** Pushing goes again (signed in, or the user asked), its waits forgotten. */
  unpause() {
    clearTimeout(this.unpauseTimer);
    this.unpauseTimer = undefined;
    this.paused = false;
  }

  /**
   * Pauses for a 401, then tries again after a backoff that doubles while
   * Jira keeps refusing: OAuth's sign-in resumes it sooner (`unpause`), an
   * API token's account has nothing else to.
   */
  private pauseForRefusal() {
    this.paused = true;
    clearTimeout(this.unpauseTimer);
    const wait = Math.min(BACKOFF_MAX, BACKOFF_FIRST * 2 ** this.refusals);
    this.refusals += 1;
    this.unpauseTimer = setTimeout(() => {
      this.unpauseTimer = undefined;
      if (this.stopped) return;
      this.paused = false;
      this.kick();
    }, wait);
  }

  isUncertain(id: number) {
    return this.uncertain.has(id);
  }

  /** The op is gone: nothing to look for. */
  forget(id: number) {
    this.uncertain.delete(id);
  }

  /**
   * Pushes due ops soon (after a change, on reconnect, on focus). `now`:
   * also those backing off: only by hand (Try now).
   */
  kick({ now = false }: { now?: boolean } = {}) {
    if (this.stopped) return;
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
    if (this.stopped) return;
    const now = this.engine.now();
    const next = this.deps.outbox.nextDue(now);
    if (next === null) return;
    this.timer = setTimeout(
      () => this.kick(),
      Math.max(1_000, next - this.engine.now()),
    );
  }

  /** Pushes what is due; false when it couldn't try (offline, signed out, paused). */
  private async drain(urgent: boolean) {
    // Never inside what kicked it: the first kick comes while the account is
    // still opening, before the stores an undo's toast is set in.
    await Promise.resolve();
    this.undoOffScreen();
    this.requeueSignIn();
    const client = this.deps.client();
    if (!client || this.paused || !this.deps.online()) return false;
    const now = this.engine.now();
    // Jira said wait: nothing is tried, so no attempt is counted.
    const until = client.pause?.until();
    if (until) {
      clearTimeout(this.timer);
      this.timer = setTimeout(
        () => this.kick(),
        Math.max(1_000, until - now + 100),
      );
      return false;
    }
    const byIssue = new Map<string, OutboxOp[]>();
    for (const op of this.deps.outbox.all()) {
      // A draft waits for Publish.
      if (isDraftIssueKey(op.issueKey)) continue;
      byIssue.set(op.issueKey, [...(byIssue.get(op.issueKey) ?? []), op]);
    }
    // An issue's ops go in order: one that failed holds the rest back. A
    // new issue in an epic Jira doesn't have yet waits for the epic's
    // create, which names the epic's key in it and kicks again.
    const due = [...byIssue].filter(([, ops]) => {
      const first = ops[0];
      return (
        first.state === 'queued' &&
        !waitsForEpic(first) &&
        (urgent || first.nextAt <= now)
      );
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
      if (client.pause?.until()) break;
      // Read each time: undo may have cancelled one, or added one.
      const op = this.deps.outbox.byIssues([key])[0];
      if (!op || op.state !== 'queued') break;
      if (!urgent && op.nextAt > this.engine.now()) break;
      this.deps.outbox.setState(op.id, 'pushing', { attempt: true });
      this.deps.changed([key]);
      const kind = this.engine.kinds[op.kind];
      try {
        const adopted =
          this.uncertain.has(op.id) && kind.adopt
            ? await kind.adopt(client, op)
            : false;
        if (!adopted) await kind.push(client, op);
        // Its account closed meanwhile: the op stays as being sent, and
        // the account looks in Jira before sending it again (uncertain).
        if (this.stopped) return;
        this.uncertain.delete(op.id);
        this.refusals = 0;
        pushed = true;
        this.deps.finished?.(op, 'succeeded');
        this.deps.changed([key]);
      } catch (error) {
        if (this.stopped) return;
        this.failed(op, error);
        this.deps.changed([key]);
        break;
      }
    }
    // A new issue is under Jira's key now, read when it moved there; this
    // one Jira never heard of.
    if (!pushed || !this.deps.online() || isLocalIssueKey(key)) return;
    // Jira derives more than it answered (`updated`, the thread's order):
    // read the issue again, after any read that began before the push.
    await this.deps.settled(key);
    await this.deps.refresh(key);
  }

  /** A field change the issue's screen can't take: undone, and said. */
  private offScreen(op: OutboxOp, message: string) {
    const label = this.engine.kinds[op.kind].label(op);
    this.engine.discard(op.id);
    this.deps.offScreen?.(op, { label, message });
  }

  /**
   * Those refused so before they were undone at once (an earlier version
   * left them failed, holding their issue's later changes): undone now.
   */
  private undoOffScreen() {
    for (const op of this.deps.outbox.all()) {
      if (
        op.state === 'failed' &&
        op.kind === 'field' &&
        op.error &&
        isOffScreenMessage(op.error)
      )
        this.offScreen(op, op.error);
    }
  }

  /**
   * Those an earlier version marked refused when only the sign-in failed
   * (no request reached Jira): waiting again, for sign-in.
   */
  private requeueSignIn() {
    for (const op of this.deps.outbox.all()) {
      if (op.state === 'failed' && op.error && isSignInMessage(op.error))
        this.deps.outbox.setState(op.id, 'queued', { error: op.error });
    }
  }

  /** Sorts a failed attempt: try later, wait for sign-in, or ask the user. */
  private failed(op: OutboxOp, error: unknown) {
    // Jira answered this try: it doesn't hold the change (an adopt looked
    // first), so it can be discarded or undone like any other.
    if (error instanceof FieldConflict) {
      this.uncertain.delete(op.id);
      this.deps.outbox.setConflict(op.id, error.theirs, error.message);
      return;
    }
    const later = (uncertain: boolean, wait?: number, max = BACKOFF_MAX) => {
      if (uncertain) this.uncertain.add(op.id);
      const backoff = Math.min(
        max,
        BACKOFF_FIRST * 2 ** Math.max(0, op.attempts),
      );
      this.deps.outbox.setState(op.id, 'queued', {
        nextAt: this.engine.now() + Math.max(wait ?? 0, backoff),
        error: jiraMessage(error),
      });
    };
    // The request may have reached Jira before the connection dropped.
    if (this.deps.isOfflineError(error))
      return later(true, 0, BACKOFF_NETWORK_MAX);
    if (isRateLimitError(error)) return later(false, error.retryAfterMs);
    // No token to send it with: Jira never saw it. Signed out, or the app's
    // client refused, it waits for sign-in (`resume`); anything else from
    // the sign-in goes again later.
    if (error instanceof JiraAuthError) {
      if (error.code === 'reauthorize' || error.code === 'invalid-client') {
        // Only a sign-in can help.
        this.pause();
        this.deps.outbox.setState(op.id, 'queued', { error: error.message });
        return;
      }
      return later(false, 0, BACKOFF_NETWORK_MAX);
    }
    if (isApiError(error)) {
      if (error.status === 401) {
        this.pauseForRefusal();
        this.deps.outbox.setState(op.id, 'queued');
        return;
      }
      if (error.status >= 500) return later(true);
    }
    this.uncertain.delete(op.id);
    this.deps.outbox.setState(op.id, 'failed', { error: jiraMessage(error) });
    // A move the workflow won't make can't succeed later: it's undone, and
    // said why, instead of waiting in Not saved for a retry that can't work.
    // The user is asked to make it again (log work, the screen's fields, or
    // another status), so it's no error to keep in the log.
    if (op.kind === 'transition' && error instanceof TransitionRefused) {
      this.engine.discard(op.id);
      this.deps.moveRefused?.(op, error.message, error.reason);
      return;
    }
    // Likewise a field the issue's screen doesn't have: no retry can set it,
    // and what it holds stays Jira's.
    if (op.kind === 'field' && isOffScreenRefusal(error)) {
      this.offScreen(op, jiraMessage(error));
      return;
    }
    this.deps.refused?.(
      { ...op, attempts: op.attempts + 1 },
      {
        label: this.engine.kinds[op.kind].label(op),
        message: jiraMessage(error),
        ...(isApiError(error) ? { status: error.status } : {}),
      },
    );
  }
}
