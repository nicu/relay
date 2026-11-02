// Links on an issue. A web link added in the app is local only: undo removes
// or puts back the row. A link to another issue goes to Jira through the
// outbox.

import type { LinkSide, IssueLinkType } from '../../../shared/data/models';
import type { MutationParams } from '../../../shared/data/mutations';
import {
  DEFAULT_LINK_TYPES,
  isSymmetric,
  relationOf,
} from '../../../shared/issue-relations';
import type { LocalLinkRow } from '../../db/issue-links';
import { relationRef, type RelationPayload } from '../../sync/ops/relations';
import { urlTitle, webUrl } from '../links';
import { revertOutboxWrite } from '../undo';
import type { IssueMutations, IssueWriteContext } from './context';

/** Longest title kept for a link the user added. */
const LINK_TITLE_MAX = 200;

export function linkMutations(
  deps: IssueWriteContext,
): Pick<IssueMutations, 'issueLinkAdd' | 'issueLinkRemove'> {
  // The row a new link becomes, made once so redo puts back the same id.
  const newLink = ({
    key,
    url: typed,
    title,
  }: MutationParams<'issueLinkAdd'>): LocalLinkRow => {
    const url = webUrl(typed);
    if (!url) throw new Error('A link must be an http or https address.');
    return {
      id: deps.newId(),
      issue_key: key.trim().toUpperCase(),
      url: url.href,
      title: (title?.trim() || urlTitle(url)).slice(0, LINK_TITLE_MAX),
      created_at: deps.now(),
    };
  };
  /** The stored link `id` names on `key`: `local:<uuid>` as listed, or bare. */
  const linkOf = ({ key, id }: MutationParams<'issueLinkRemove'>) => {
    const row = deps.issueLinks.get(id.replace(/^local:/, ''));
    return row && row.issue_key === key.trim().toUpperCase() ? row : null;
  };

  return {
    issueLinkAdd: {
      run: (params) => deps.issueLinks.put(newLink(params)),
      undoable: (params) => {
        const row = newLink(params);
        return {
          label: `Add link to ${row.issue_key}`,
          done: `Added link to ${row.issue_key}`,
          capture: () => () => deps.issueLinks.remove(row.id),
          apply: () => deps.issueLinks.put(row),
        };
      },
    },
    issueLinkRemove: {
      run: (params) => {
        const row = linkOf(params);
        if (row) deps.issueLinks.remove(row.id);
      },
      undoable: (params) => {
        const row = linkOf(params);
        if (!row) return null;
        return {
          label: `Remove link from ${row.issue_key}`,
          done: `Removed link from ${row.issue_key}`,
          capture: () => () => deps.issueLinks.put(row),
          apply: () => deps.issueLinks.remove(row.id),
        };
      },
    },
  };
}

export function relationMutations(
  deps: IssueWriteContext,
): Pick<IssueMutations, 'issueRelationAdd' | 'issueRelationRemove'> {
  /** An issue's links as stored (Jira's, and the app's waiting ones). */
  const storedLinks = (key: string) => {
    try {
      const raw = JSON.parse(deps.issues.row(key)?.raw ?? '{}') as {
        fields?: { issuelinks?: unknown };
      };
      const links = raw.fields?.issuelinks;
      return Array.isArray(links)
        ? (links as {
            id?: string;
            type?: Partial<IssueLinkType>;
            inwardIssue?: { key?: string };
            outwardIssue?: { key?: string };
          }[])
        : [];
    } catch {
      return [];
    }
  };
  // A link to add: its type as the site names it, the other issue as
  // stored; made once, so redo adds the same.
  const newRelation = ({
    key,
    otherKey,
    type,
    side,
  }: MutationParams<'issueRelationAdd'>) => {
    const issueKey = key.trim().toUpperCase();
    const other = otherKey.trim().toUpperCase();
    if (issueKey === other)
      throw new Error('An issue can’t be linked to itself.');
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const wanted = type.trim().toLowerCase();
    const linkType = [...deps.linkTypes(), ...DEFAULT_LINK_TYPES].find(
      (known) => known.name.toLowerCase() === wanted,
    );
    if (!linkType) throw new Error(`No link type “${type}” on this site.`);
    const there = storedLinks(issueKey).some(
      (link) =>
        link.type?.name === linkType.name &&
        (isSymmetric(linkType)
          ? link.inwardIssue?.key === other || link.outwardIssue?.key === other
          : (side === 'inward' ? link.inwardIssue : link.outwardIssue)?.key ===
            other),
    );
    if (there)
      throw new Error(
        `${issueKey} is already linked: ${relationOf(linkType, side)} ${other}.`,
      );
    const payload: RelationPayload = {
      type: linkType,
      side,
      other: relationRef(deps.issues, other),
    };
    return { issueKey, target: `local:${deps.newId()}`, payload };
  };
  const queueRelation = (link: ReturnType<typeof newRelation>) =>
    deps.outbox.enqueue({
      ...link,
      kind: 'relation.add',
      base: null,
      origin: 'app',
    });
  // A stored link to remove, as its issue lists it.
  const storedRelation = ({
    key,
    id,
  }: MutationParams<'issueRelationRemove'>) => {
    const issueKey = key.trim().toUpperCase();
    const link = storedLinks(issueKey).find((entry) => entry.id === id);
    const side: LinkSide = link?.inwardIssue ? 'inward' : 'outward';
    const other = (side === 'inward' ? link?.inwardIssue : link?.outwardIssue)
      ?.key;
    if (!link || !other) throw new Error(`No such link on ${issueKey}.`);
    const name = link.type?.name ?? 'Relates';
    const payload: RelationPayload = {
      type: {
        name,
        inward: link.type?.inward ?? name,
        outward: link.type?.outward ?? name,
      },
      side,
      other: relationRef(deps.issues, other),
    };
    return { issueKey, target: id, payload };
  };
  const queueRelationDelete = (link: ReturnType<typeof storedRelation>) =>
    deps.outbox.enqueue({
      ...link,
      kind: 'relation.delete',
      base: link.payload,
      origin: 'app',
    });

  return {
    issueRelationAdd: {
      run: (params) => {
        queueRelation(newRelation(params));
      },
      undoable: (params) => {
        const link = newRelation(params);
        const words = `${relationOf(link.payload.type, link.payload.side)} ${link.payload.other.key}`;
        let op: number | null = null;
        return {
          label: `Link ${link.issueKey}: ${words}`,
          done: `Linked ${link.issueKey}: ${words}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it (or it moved to the other issue): removed.
              queueInverse: () =>
                void queueRelationDelete({
                  ...link,
                  target: deps.outbox.jiraId(link.target) ?? link.target,
                }),
            }),
          apply: () => {
            op = queueRelation(link);
          },
        };
      },
    },
    issueRelationRemove: {
      run: (params) => {
        queueRelationDelete(storedRelation(params));
      },
      undoable: (params) => {
        const link = storedRelation(params);
        const words = `${relationOf(link.payload.type, link.payload.side)} ${link.payload.other.key}`;
        let op: number | null = null;
        return {
          label: `Remove link from ${link.issueKey}: ${words}`,
          done: `Removed link from ${link.issueKey}: ${words}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Gone from Jira (or never sent): linked again.
              queueInverse: () =>
                void queueRelation({
                  issueKey: link.issueKey,
                  target: `local:${deps.newId()}`,
                  payload: link.payload,
                }),
            }),
          apply: () => {
            op = queueRelationDelete(link);
          },
        };
      },
    },
  };
}
