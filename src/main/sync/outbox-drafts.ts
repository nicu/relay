// Publishing and discarding drafts, whose ops wait for the user, not for Jira
// (docs/data-layer.md › Draft issues).

import {
  isDraftIssueKey,
  isLocalIssueKey,
  newIssueKey,
} from '../../shared/new-issue';
import { isRichFieldId } from '../../shared/rich-fields';
import { topics, type Topic } from '../../shared/data/topics';
import { transaction } from '../db/database';
import type { NewOutboxOp, OutboxOp } from '../db/outbox';
import type { FieldValue } from '../jira/issue-edits';
import type { IssueCreatePayload } from './ops/create';
import { draftEpic } from './ops/epics';
import { relationOther, renameRelated } from './ops/relations';
import type { AssignPayload } from './ops/status';
import type { OpContext, OutboxDeps } from './ops/types';

/** Fields a draft's edits go to Jira with on creation; the rest as edits after. */
const foldsIntoCreate = (field: string) =>
  field !== 'description' && !isRichFieldId(field);

/** What publishing and discarding need of the engine. */
export interface DraftContext
  extends
    Pick<OpContext, 'db' | 'issues' | 'outbox' | 'reapply' | 'kick'>,
    Pick<OutboxDeps, 'changed' | 'renamed' | 'discarded'> {
  cancelOp(op: OutboxOp): void;
  topicsOf(
    ...ops: Pick<OutboxOp, 'kind' | 'target' | 'payload' | 'base'>[]
  ): Topic[];
}

/** A draft's field and assignee edits folded into its create's payload. */
function foldEdits(
  { outbox }: Pick<DraftContext, 'outbox'>,
  create: OutboxOp,
  ops: OutboxOp[],
) {
  const payload = { ...(create.payload as IssueCreatePayload) };
  const fields = { ...payload.fields };
  for (const op of ops) {
    if (op.kind === 'assign') {
      payload.assignee = op.payload as AssignPayload;
    } else if (op.kind === 'field' && foldsIntoCreate(op.target)) {
      const value = op.payload as FieldValue;
      if (op.target === 'summary') payload.summary = String(value ?? '');
      else if (op.target === 'parent') {
        payload.epic =
          value && typeof value === 'object' && 'key' in value
            ? {
                key: String(value.key),
                summary: String(
                  (value as { summary?: unknown }).summary ?? value.key,
                ),
              }
            : null;
      } else fields[op.target] = value;
    } else continue;
    outbox.remove(op.id);
  }
  outbox.setPayload(create.id, { ...payload, fields });
}

/**
 * The drafts publishing `keys` publishes: each draft, after the draft epic
 * it goes in (and that epic's, and so on), since Jira can't put an issue in
 * an epic it doesn't have. Epics first; anything not a draft left out.
 */
export function draftsToPublish(
  { outbox }: Pick<DraftContext, 'outbox'>,
  keys: readonly string[],
): string[] {
  const order: string[] = [];
  const visit = (key: string, seen: Set<string>) => {
    if (!isDraftIssueKey(key) || order.includes(key) || seen.has(key)) return;
    const ops = outbox.byIssues([key]);
    if (!ops.some((op) => op.kind === 'issue.create')) return;
    seen.add(key);
    const epic = draftEpic(ops);
    if (epic) visit(epic, seen);
    order.push(key);
  };
  for (const key of keys) visit(key, new Set());
  return order;
}

/**
 * Publishes drafts: each goes to Jira as a new issue (renamed to its
 * `NEW-` key, so tabs and pages follow it), its field and assignee edits
 * folded into the create, so Jira gets them on creation (its required
 * fields too, and one "created" for watchers instead of edits after);
 * rich text, comments, files and status moves go after, in order. A draft
 * epic they go in is published with them (`draftsToPublish`).
 * Returns each draft published with its new key.
 */
export function publishDrafts(
  ctx: DraftContext,
  keys: string[],
): [string, string][] {
  const { db, issues, outbox } = ctx;
  const published: [string, string][] = [];
  transaction(db, () => {
    for (const key of draftsToPublish(ctx, keys)) {
      const ops = outbox.byIssues([key]);
      const create = ops.find((op) => op.kind === 'issue.create');
      if (!create) continue;
      foldEdits(ctx, create, ops);
      const to = newIssueKey();
      issues.rename(key, to, to);
      outbox.renameIssue(key, to);
      renameRelated(ctx, key, to);
      issues.leaveList('drafts', to);
      ctx.reapply([to]);
      published.push([key, to]);
    }
  });
  for (const [from, to] of published) ctx.renamed?.(from, to);
  if (published.length) {
    ctx.changed(published.flatMap(([from, to]) => [from, to]));
    ctx.kick();
  }
  return published;
}

/**
 * A published draft Jira refused to create, a draft again under its old key
 * (`from`), its changes waiting for Publish once more, as they were folded.
 */
export function unpublishDraft(ctx: DraftContext, to: string, from: string) {
  const { db, issues, outbox } = ctx;
  const create = outbox.byIssues([to]).find((op) => op.kind === 'issue.create');
  if (!create || !isDraftIssueKey(from)) return;
  transaction(db, () => {
    issues.rename(to, from, from);
    outbox.renameIssue(to, from);
    renameRelated(ctx, to, from);
    outbox.setState(create.id, 'queued');
    issues.joinList('drafts', from);
    ctx.reapply([from]);
  });
  ctx.renamed?.(to, from);
  ctx.changed([to, from], [topics.list('drafts'), topics.list('assigned')]);
}

/**
 * Discards drafts, or new issues Jira hasn't taken: every change under them
 * and the issue itself. Returns the ops as they were, for `restoreDrafts`
 * (undo).
 */
export function discardDrafts(
  ctx: DraftContext,
  keys: string[],
): NewOutboxOp[] {
  const drafts = keys.filter(isLocalIssueKey);
  // Theirs, and links to them waiting under other issues.
  const ops = ctx.outbox
    .all()
    .filter(
      (op) =>
        drafts.includes(op.issueKey) ||
        drafts.includes(relationOther(op) ?? ''),
    );
  transaction(ctx.db, () => {
    for (const op of [...ops].reverse()) ctx.cancelOp(op);
    for (const key of drafts) {
      ctx.issues.leaveList('drafts', key);
      ctx.issues.forget(key);
    }
  });
  ctx.changed(
    [...new Set([...drafts, ...ops.map((op) => op.issueKey)])],
    ctx.topicsOf(...ops),
  );
  ctx.discarded?.(drafts);
  return ops.map((op) => ({
    issueKey: op.issueKey,
    kind: op.kind,
    target: op.target,
    payload: op.payload,
    base: op.base,
    origin: op.origin,
    createdAt: op.createdAt,
  }));
}

/** Puts discarded drafts back, their changes in their order. */
export function restoreDrafts(ctx: DraftContext, ops: NewOutboxOp[]) {
  const keys = [...new Set(ops.map((op) => op.issueKey))];
  transaction(ctx.db, () => {
    for (const op of ops) ctx.outbox.add(op);
    ctx.reapply(keys);
  });
  ctx.changed(keys, ctx.topicsOf(...ops));
}
