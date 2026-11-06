// An issue made in the app may go in an epic made in the app too: a draft, or
// a new issue Jira hasn't created yet. Jira only knows its own keys, so the
// child's create waits for its epic's, and names the epic's key once it has
// one (docs/data-layer.md › Draft issues).

import { isLocalIssueKey } from '../../../shared/new-issue';
import type { OutboxOp, OutboxRepository } from '../../db/outbox';
import type { IssueCreatePayload } from './create';

type EpicOp = Pick<OutboxOp, 'kind' | 'target' | 'payload'>;

/** A `parent` edit's epic key; null when it clears the epic. */
const parentKey = (value: unknown): string | null =>
  value && typeof value === 'object' && 'key' in value
    ? String((value as { key: unknown }).key)
    : null;

/** The epic an op puts its issue in: a create's, or a `parent` edit's. */
export function epicOf(op: EpicOp): string | null | undefined {
  if (op.kind === 'issue.create') {
    return (op.payload as IssueCreatePayload).epic?.key ?? null;
  }
  if (op.kind === 'field' && op.target === 'parent') {
    return parentKey(op.payload);
  }
  return undefined;
}

/**
 * The epic a draft goes in once published: its newest `parent` edit's, else
 * its create's (the edits fold into the create on Publish).
 */
export function draftEpic(ops: readonly EpicOp[]): string | null {
  for (const op of [...ops].reverse()) {
    const epic = epicOf(op);
    if (epic !== undefined) return epic;
  }
  return null;
}

/** A create that names an epic Jira doesn't have yet: it waits for it. */
export const waitsForEpic = (op: EpicOp) =>
  op.kind === 'issue.create' && isLocalIssueKey(epicOf(op) ?? '');

/**
 * An epic got a new key (published, or created in Jira): waiting creates
 * and `parent` edits that name it name the new one. Returns the issues
 * whose ops changed.
 */
export function renameEpics(
  outbox: Pick<OutboxRepository, 'all' | 'setPayload'>,
  from: string,
  to: string,
): string[] {
  const touched: string[] = [];
  for (const op of outbox.all()) {
    if (epicOf(op) !== from) continue;
    if (op.kind === 'issue.create') {
      const p = op.payload as IssueCreatePayload;
      outbox.setPayload(op.id, {
        ...p,
        epic: p.epic && { ...p.epic, key: to },
      });
    } else {
      outbox.setPayload(op.id, { ...(op.payload as object), key: to });
    }
    touched.push(op.issueKey);
  }
  return touched;
}
