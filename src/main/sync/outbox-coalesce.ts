// A change meets what still waits on the same target (docs/data-layer.md ›
// Outbox › Coalescing): the waiting op takes it, or both go, or it's queued.

import type { OutboxKind } from '../../shared/data/outbox';
import type { NewOutboxOp, OutboxOp, OutboxRepository } from '../db/outbox';
import { sameFieldValue, type FieldValue } from '../jira/issue-edits';
import type { WorklogFields } from '../jira/worklog-writes';
import type { CommentEditPayload } from './ops/comments';
import { localMediaIds } from './ops/media';
import { relationOther } from './ops/relations';
import type { AssignPayload, TransitionPayload } from './ops/status';
import type { OpTable } from './ops/types';
import { sameFields } from './ops/worklogs';

/** What `enqueue` takes. */
export type OutboxWrite = Omit<NewOutboxOp, 'createdAt'> & {
  createdAt?: number;
};

/** What the rules need of the engine. */
export interface CoalesceContext {
  outbox: OutboxRepository;
  kinds: OpTable;
  /** Drops a waiting op, in the running transaction. */
  cancelOp(op: OutboxOp): void;
  /**
   * Its last attempt may have reached Jira. Its text is what the look for
   * it searches by, and Jira may hold it: nothing folds into it or drops it,
   * later changes go after it.
   */
  uncertain(id: number): boolean;
}

/**
 * The op that took the change in (its id), null when the change cancelled
 * what waited and nothing goes, undefined when it's queued as it is.
 */
type Outcome = number | null | undefined;

/** Ops whose later change replaces the earlier one while it waits. */
const MERGED: ReadonlySet<OutboxKind> = new Set([
  'transition',
  'assign',
  'field',
]);

/** Two values of a merged op are the same change. */
const sameValue = (kind: OutboxKind, target: string, a: unknown, b: unknown) =>
  kind === 'field'
    ? sameFieldValue(target, a as FieldValue, b as FieldValue)
    : kind === 'transition'
      ? (a as TransitionPayload | null)?.id ===
        (b as TransitionPayload | null)?.id
      : ((a as AssignPayload)?.id ?? null) ===
        ((b as AssignPayload)?.id ?? null);

/** What waits on this target, not on its way and not in conflict. */
const waitingOn = ({ outbox }: CoalesceContext, op: OutboxWrite) =>
  outbox
    .byIssues([op.issueKey])
    .filter(
      (queued) =>
        queued.target === op.target &&
        (queued.state === 'queued' || queued.state === 'failed'),
    );

/** The waiting op takes a new value, shows it, and goes (again) as queued. */
function absorb(ctx: CoalesceContext, id: number, payload: unknown) {
  ctx.outbox.setPayload(id, payload);
  ctx.outbox.setState(id, 'queued');
  const merged = ctx.outbox.get(id);
  if (merged) ctx.kinds[merged.kind].apply(merged);
}

/**
 * A text op that took a later edit (a comment not sent yet, a waiting
 * description) may now show files queued after it: it goes after them, so
 * they upload first and the text shows them. Returns its id then.
 */
function afterFiles({ outbox }: CoalesceContext, id: number): number {
  const op = outbox.get(id);
  if (!op) return id;
  const shown = localMediaIds(op.payload);
  const later = outbox
    .byIssues([op.issueKey])
    .some(
      (file) =>
        file.kind === 'attachment.add' &&
        file.id > op.id &&
        shown.has(file.target),
    );
  if (!later) return id;
  outbox.remove(op.id);
  return outbox.add({
    issueKey: op.issueKey,
    kind: op.kind,
    target: op.target,
    payload: op.payload,
    base: op.base,
    origin: op.origin,
    createdAt: op.createdAt,
  });
}

/** What a move carries beside its status: its screen's answers, or time. */
const carriesInput = (op: Pick<OutboxOp, 'kind' | 'payload'>) => {
  if (op.kind !== 'transition') return false;
  const move = op.payload as TransitionPayload;
  return !!move.fields?.length || !!move.worklog;
};

/** Removing a link or file Jira doesn't have yet just drops it. */
function dropUnsent(
  ctx: CoalesceContext,
  op: OutboxWrite,
  kind: OutboxKind,
  keys: string[],
): Outcome {
  const add = ctx.outbox
    .byIssues(keys)
    .find(
      (queued) =>
        queued.kind === kind &&
        queued.target === op.target &&
        queued.state !== 'pushing' &&
        !ctx.uncertain(queued.id),
    );
  if (!add) return undefined;
  ctx.cancelOp(add);
  return null;
}

function coalesceComment(ctx: CoalesceContext, op: OutboxWrite): Outcome {
  const waiting = waitingOn(ctx, op);
  const add = waiting.find(
    (queued) => queued.kind === 'comment.add' && !ctx.uncertain(queued.id),
  );
  const edit = waiting.find((queued) => queued.kind === 'comment.edit');
  // Deleting a comment Jira doesn't have yet drops it, edits and all;
  // a waiting edit is moot once it's deleted.
  if (op.kind === 'comment.delete') {
    if (add) {
      for (const queued of waiting.reverse()) ctx.cancelOp(queued);
      return null;
    }
    if (edit) ctx.cancelOp(edit);
    return undefined;
  }
  const text = op.payload as CommentEditPayload;
  const body = text.body;
  // An edit of a comment not yet in Jira is its new text; a waiting
  // edit takes the newer one, and goes when back at the original. With
  // both (made while the add was out, and the add came back), the edit
  // is the last word.
  const merge = edit ?? add;
  if (!merge) return undefined;
  if (merge === edit && (edit.base as { body: string } | null)?.body === body) {
    ctx.cancelOp(edit);
    return null;
  }
  absorb(ctx, merge.id, {
    ...(merge.payload as object),
    body,
    adf: text.adf,
  });
  return afterFiles(ctx, merge.id);
}

/**
 * A status or assignee still waiting takes the new value instead; back
 * where Jira has it, the change is dropped. A move with fields or time is
 * never merged: what it carries belongs to that move (a validator wanting
 * time checks the move's own), so a later one goes after it.
 */
function coalesceValue(ctx: CoalesceContext, op: OutboxWrite): Outcome {
  const waiting = waitingOn(ctx, op)
    .filter((queued) => queued.kind === op.kind)
    .at(-1);
  if (!waiting || carriesInput(waiting) || carriesInput(op)) return undefined;
  if (sameValue(op.kind, op.target, op.payload, waiting.base)) {
    ctx.cancelOp(waiting);
    return null;
  }
  absorb(ctx, waiting.id, op.payload);
  return afterFiles(ctx, waiting.id);
}

/**
 * A worklog Jira doesn't have yet takes an edit in its own new value,
 * and a delete drops it; a waiting edit takes a later one, ahead of its add
 * (made while the add was out, it's the last word).
 */
function coalesceWorklog(ctx: CoalesceContext, op: OutboxWrite): Outcome {
  const waiting = waitingOn(ctx, op);
  const add = waiting.find(
    (queued) => queued.kind === 'worklog.add' && !ctx.uncertain(queued.id),
  );
  const edit = waiting.find((queued) => queued.kind === 'worklog.edit');
  if (add && op.kind === 'worklog.delete') {
    for (const queued of waiting.reverse()) ctx.cancelOp(queued);
    return null;
  }
  const merge = op.kind === 'worklog.edit' ? (edit ?? add) : undefined;
  if (!merge) return undefined;
  const fields = op.payload as WorklogFields;
  if (merge === edit && sameFields(fields, edit.base as WorklogFields)) {
    ctx.cancelOp(edit);
    return null;
  }
  absorb(ctx, merge.id, { ...(merge.payload as object), ...fields });
  return merge.id;
}

/** Runs the change against what waits; in `enqueue`'s transaction. */
export function coalesce(ctx: CoalesceContext, op: OutboxWrite): Outcome {
  if (op.kind === 'relation.delete') {
    const keys = [op.issueKey, relationOther(op) ?? op.issueKey];
    return dropUnsent(ctx, op, 'relation.add', keys);
  }
  if (op.kind === 'attachment.delete') {
    return dropUnsent(ctx, op, 'attachment.add', [op.issueKey]);
  }
  if (op.kind === 'comment.delete' || op.kind === 'comment.edit') {
    return coalesceComment(ctx, op);
  }
  if (MERGED.has(op.kind)) return coalesceValue(ctx, op);
  if (op.kind === 'worklog.edit' || op.kind === 'worklog.delete') {
    return coalesceWorklog(ctx, op);
  }
  return undefined;
}
