// `relation.add` and `relation.delete`: links between two issues, each of
// which keeps a copy, so an op touches both.

import type {
  IssueLinkType,
  IssueStatus,
  LinkSide,
} from '../../../shared/data/models';
import { otherSide, relationOf } from '../../../shared/issue-relations';
import { isDraftIssueKey, isLocalIssueKey } from '../../../shared/new-issue';
import { topics } from '../../../shared/data/topics';
import { transaction } from '../../db/database';
import type { IssueRepository } from '../../db/issues';
import type { OutboxOp } from '../../db/outbox';
import {
  createIssueLink,
  deleteIssueLink,
  findIssueLink,
  type LinkRequest,
} from '../../jira/issue-links';
import { renameEpics } from './epics';
import { patchRow } from './shared';
import type { KindImpl, OpContext } from './types';

/** An issue on a link, as the link shows it until Jira's copy is read. */
export interface RelationRef {
  key: string;
  summary: string;
  status: IssueStatus;
  type: string | null;
}

/**
 * A `relation.add` op's payload, and a `relation.delete`'s (and its base):
 * the link from the op's issue, on `side`, to `other`.
 */
export interface RelationPayload {
  type: IssueLinkType;
  side: LinkSide;
  other: RelationRef;
}

/** An issue as a link to it shows it, from its stored row. */
export function relationRef(
  issues: Pick<IssueRepository, 'row'>,
  key: string,
): RelationRef {
  const row = issues.row(key);
  return {
    key,
    summary: row?.summary ?? '',
    status: {
      id: row?.status_id ?? '',
      name: row?.status_name ?? 'Unknown',
      category: row?.status_category ?? 'indeterminate',
    },
    type: row?.issue_type ?? null,
  };
}

/** The other issue a relation op links the op's issue to. */
export const relationOther = (op: Pick<OutboxOp, 'kind' | 'payload'>) =>
  op.kind === 'relation.add' || op.kind === 'relation.delete'
    ? ((op.payload as RelationPayload | null)?.other.key ?? null)
    : null;

/**
 * A new link from an issue that isn't a draft to one that is: it's kept
 * under the draft, seen from its side, so it waits for Publish with it.
 */
export function hostRelation<T extends Pick<OutboxOp, 'issueKey' | 'payload'>>(
  issues: Pick<IssueRepository, 'row'>,
  op: T,
): T {
  const p = op.payload as RelationPayload;
  if (isDraftIssueKey(op.issueKey) || !isDraftIssueKey(p.other.key)) return op;
  return {
    ...op,
    issueKey: p.other.key,
    payload: {
      type: p.type,
      side: otherSide(p.side),
      other: relationRef(issues, op.issueKey),
    } satisfies RelationPayload,
  };
}

/**
 * An issue got a new key (published, or created in Jira): links to it
 * from other issues' waiting ops name the new one, and so do the creates
 * and `parent` edits of issues waiting to go in it as their epic.
 */
export function renameRelated(
  { outbox, reapply }: Pick<OpContext, 'outbox' | 'reapply'>,
  from: string,
  to: string,
) {
  const touched = renameEpics(outbox, from, to);
  for (const op of outbox.all()) {
    if (relationOther(op) !== from) continue;
    const p = op.payload as RelationPayload;
    outbox.setPayload(op.id, {
      ...p,
      other: { ...p.other, key: to },
    });
    touched.push(op.issueKey);
  }
  if (touched.length > 0) reapply([...touched, to]);
}

const linkRequest = (op: OutboxOp): LinkRequest => {
  const p = op.payload as RelationPayload;
  return {
    key: op.issueKey,
    otherKey: p.other.key,
    type: p.type,
    side: p.side,
  };
};

export function relationKinds(
  ctx: OpContext,
): Record<'relation.add' | 'relation.delete', KindImpl> {
  const { db, issues, outbox } = ctx;
  // One issue's copy of a link (by id) put in its raw `issuelinks`, or
  // taken out: Related reads it there, as Jira lists it.
  const putLink = (
    key: string,
    id: string,
    link: { type: IssueLinkType; side: LinkSide; to: RelationRef } | null,
  ) =>
    patchRow(issues, key, (_row, fields) => {
      const kept = (
        Array.isArray(fields.issuelinks) ? fields.issuelinks : []
      ).filter((entry) => (entry as { id?: unknown } | null)?.id !== id);
      if (link) {
        kept.push({
          id,
          type: link.type,
          [link.side === 'inward' ? 'inwardIssue' : 'outwardIssue']: {
            key: link.to.key,
            fields: {
              summary: link.to.summary,
              status: {
                id: link.to.status.id,
                name: link.to.status.name,
                statusCategory: { key: link.to.status.category },
              },
              ...(link.to.type ? { issuetype: { name: link.to.type } } : {}),
            },
          },
        });
      }
      fields.issuelinks = kept;
    });
  // A link on both its issues (`on`), or on neither.
  const setRelation = (op: OutboxOp, id: string, on: boolean) => {
    const p = op.payload as RelationPayload | null;
    if (!p) return;
    putLink(
      op.issueKey,
      id,
      on ? { type: p.type, side: p.side, to: p.other } : null,
    );
    putLink(
      p.other.key,
      id,
      on
        ? {
            type: p.type,
            side: otherSide(p.side),
            to: relationRef(issues, op.issueKey),
          }
        : null,
    );
  };
  // Jira has it: the link takes Jira's id on both issues, and so do later
  // ops on it (a removal).
  const settleRelation = (op: OutboxOp, id: string) =>
    transaction(db, () => {
      const other = (op.payload as RelationPayload).other.key;
      setRelation(op, op.target, false);
      outbox.mapId(op.target, id);
      outbox.remove(op.id);
      outbox.retarget(op.issueKey, op.target, id);
      outbox.retarget(other, op.target, id);
      setRelation(op, id, true);
      ctx.reapply([op.issueKey, other]);
    });
  // The other issue isn't in Jira yet (a draft, or a new issue still
  // waiting): the link goes with it instead, after its create, seen from
  // its side.
  const moveRelation = (op: OutboxOp) => {
    const p = op.payload as RelationPayload;
    transaction(db, () => {
      outbox.remove(op.id);
      const id = outbox.add({
        issueKey: p.other.key,
        kind: 'relation.add',
        target: op.target,
        payload: {
          type: p.type,
          side: otherSide(p.side),
          other: relationRef(issues, op.issueKey),
        } satisfies RelationPayload,
        base: null,
        origin: op.origin,
        createdAt: op.createdAt,
      });
      const moved = outbox.get(id);
      if (moved) setRelation(moved, moved.target, true);
    });
    ctx.changed([op.issueKey, p.other.key]);
    queueMicrotask(() => ctx.kick());
  };

  return {
    'relation.add': {
      label: (op) => {
        const p = op.payload as RelationPayload;
        return `${relationOf(p.type, p.side)} ${p.other.key}`;
      },
      apply: (op) => setRelation(op, op.target, true),
      revert: (op) => setRelation(op, op.target, false),
      topics: (op) => {
        const other = relationOther({ kind: 'relation.add', ...op });
        return other ? [topics.issue(other)] : [];
      },
      push: async (client, op) => {
        if (isLocalIssueKey(linkRequest(op).otherKey)) {
          moveRelation(op);
          return;
        }
        settleRelation(op, await createIssueLink(client, linkRequest(op)));
      },
      adopt: async (client, op) => {
        const id = await findIssueLink(client, linkRequest(op));
        if (id) settleRelation(op, id);
        return !!id;
      },
    },
    'relation.delete': {
      label: (op) => {
        const p = op.payload as RelationPayload;
        return `Link removed: ${relationOf(p.type, p.side)} ${p.other.key}`;
      },
      apply: (op) => setRelation(op, op.target, false),
      revert: (op) => setRelation(op, op.target, true),
      topics: (op) => {
        const other = relationOther({ kind: 'relation.delete', ...op });
        return other ? [topics.issue(other)] : [];
      },
      push: async (client, op) => {
        await deleteIssueLink(client, op.target);
        outbox.remove(op.id);
      },
    },
  };
}
