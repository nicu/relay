// What windows show of the waiting ops: the list of changes and the marks on
// rows. Pure: it reads ops and decides nothing about them.

import type { Issue } from '../../shared/data/models';
import {
  isRefused,
  type OutboxEntry,
  type SyncMarkers,
} from '../../shared/data/outbox';
import { isDraftIssueKey } from '../../shared/new-issue';
import type { OutboxOp, OutboxRepository } from '../db/outbox';
import type { OpTable } from './ops/types';

const REFUSED = 'Jira refused this change.';

/** The words a change carries that a discard would lose. */
function copyTextOf(op: OutboxOp): string | undefined {
  const payload = op.payload as { body?: unknown; comment?: unknown } | null;
  const text =
    op.kind === 'comment.add' || op.kind === 'comment.edit'
      ? payload?.body
      : op.kind === 'worklog.add' || op.kind === 'worklog.edit'
        ? payload?.comment
        : undefined;
  return typeof text === 'string' && text.trim() ? text : undefined;
}

/** Each change as the title bar's list shows it. */
export const entriesOf = (ops: OutboxOp[], kinds: OpTable): OutboxEntry[] =>
  ops.map((op) => ({
    id: op.id,
    issueKey: op.issueKey,
    kind: op.kind,
    target: op.target,
    label: kinds[op.kind].label(op),
    state: op.state,
    error: op.error ?? undefined,
    copyText: copyTextOf(op),
    createdAt: op.createdAt,
  }));

/** Markers by target id, the first refusal's reason on each. */
export function markersOf(ops: OutboxOp[]): Map<string, SyncMarkers> {
  const markers = new Map<string, SyncMarkers>();
  for (const op of ops) {
    const marker = markers.get(op.target) ?? {};
    if (isRefused(op)) marker.syncError ??= op.error ?? REFUSED;
    else marker.pending = true;
    markers.set(op.target, marker);
  }
  return markers;
}

/** Status and assignee markers of every issue with such a change waiting. */
export function issuePendingOf(ops: OutboxOp[]) {
  const pending = new Map<string, NonNullable<Issue['pendingFields']>>();
  for (const op of ops) {
    if (op.kind !== 'transition' && op.kind !== 'assign') continue;
    const field = op.kind === 'transition' ? 'status' : 'assignee';
    const entry = pending.get(op.issueKey) ?? {};
    entry[field] = isRefused(op)
      ? { syncError: op.error ?? REFUSED }
      : { pending: true };
    pending.set(op.issueKey, entry);
  }
  return pending;
}

/**
 * The markers rows carry, read from the stored ops alone: the `Outbox`'s,
 * and the read worker's (reads/registry.ts), which has no `Outbox`. A
 * draft's changes aren't waiting for Jira: they wait for Publish.
 */
export function waitingMarkers(
  outbox: Pick<OutboxRepository, 'byIssues' | 'byKinds' | 'all'>,
) {
  const waiting = (ops: OutboxOp[]) =>
    ops.filter((op) => !isDraftIssueKey(op.issueKey));
  return {
    /** Markers for the rows of one issue the waiting changes touch, by target id. */
    markers(issueKey: string): Map<string, SyncMarkers> {
      if (isDraftIssueKey(issueKey)) return new Map();
      return markersOf(outbox.byIssues([issueKey]));
    },
    /** Markers of every worklog with a change waiting, by its id. */
    worklogMarkers(): Map<string, SyncMarkers> {
      return markersOf(
        waiting(outbox.all().filter((op) => op.kind.startsWith('worklog.'))),
      );
    },
    /** Status and assignee markers of every issue with such a change waiting. */
    issuePending(): Map<string, NonNullable<Issue['pendingFields']>> {
      return issuePendingOf(waiting(outbox.byKinds(['transition', 'assign'])));
    },
  };
}
