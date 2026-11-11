// An issue's Docs (docs/plans/doc-sources.md › Screens), shaped for the
// rail: Attached, Inherited and Found in text, each a group heading over
// link rows whose meta says where the doc is listed and how its snapshot
// stands.

import {
  scopeLabel,
  type DocSnapshotInfo,
  type IssueDocs,
  type ResolvedDoc,
} from '../../shared/docs/model';
import { formatDay } from '../../shared/format';
import type { LinkView } from '../presenters/IssueRailPresenter';
import { linkView } from './issueRail';

export type DocRow =
  | { kind: 'group'; title: string; count: number }
  | { kind: 'doc'; doc: ResolvedDoc; view: LinkView }
  | { kind: 'found'; url: string; view: LinkView };

export const DOC_GROUPS = {
  attached: 'Attached',
  inherited: 'Inherited',
  found: 'Found in text',
} as const;

/** How a doc's snapshot stands, in a few words. */
export function snapshotLabel(snapshot: DocSnapshotInfo | null): string {
  if (!snapshot) return 'Not fetched';
  switch (snapshot.status) {
    case 'ok':
      return snapshot.fetchedAt
        ? `Fetched ${formatDay(snapshot.fetchedAt)}`
        : 'Fetched';
    case 'failed':
      // An older snapshot still answers searches.
      return snapshot.fetchedAt
        ? `Fetched ${formatDay(snapshot.fetchedAt)}, refresh failed`
        : 'Couldn’t fetch';
    case 'unsupported':
      return 'Not readable';
    case 'recorded':
      return snapshot.fetchedAt
        ? `Fetched ${formatDay(snapshot.fetchedAt)}`
        : 'Not fetched';
  }
}

const docView = (doc: ResolvedDoc, own: string): LinkView => ({
  ...linkView({
    id: `${doc.scope.kind}:${doc.url}`,
    url: doc.url,
    title: doc.snapshot?.title || doc.title,
    host: doc.host,
    source: doc.origin === 'jira' ? 'jira' : 'local',
  }),
  meta: [scopeLabel(doc.scope, own), snapshotLabel(doc.snapshot)].join(' · '),
});

/**
 * The rail's rows: each group with its docs, groups with none left out.
 * `addFound` makes a link found in the text a doc (its row's button).
 */
export function docRows(
  docs: IssueDocs,
  addFound: (url: string) => void,
): DocRow[] {
  const group = (title: string, rows: DocRow[]): DocRow[] =>
    rows.length ? [{ kind: 'group', title, count: rows.length }, ...rows] : [];
  return [
    ...group(
      DOC_GROUPS.attached,
      docs.attached.map((doc) => ({
        kind: 'doc' as const,
        doc,
        view: docView(doc, docs.key),
      })),
    ),
    ...group(
      DOC_GROUPS.inherited,
      docs.inherited.map((doc) => ({
        kind: 'doc' as const,
        doc,
        view: docView(doc, docs.key),
      })),
    ),
    ...group(
      DOC_GROUPS.found,
      docs.found.map((one) => ({
        kind: 'found' as const,
        url: one.url,
        view: {
          ...linkView({
            id: `found:${one.url}`,
            url: one.url,
            title: one.title,
            host: one.host,
            source: 'text',
          }),
          action: {
            label: 'Add',
            title: 'Add as a doc of this issue',
            onClick: () => addFound(one.url),
          },
        },
      })),
    ),
  ];
}

/** The key a row is listed by. */
export const docRowKey = (row: DocRow) =>
  row.kind === 'group' ? `group:${row.title}` : row.view.id;

/** The docs it counts: attached and inherited. */
export const docCount = (docs: IssueDocs) =>
  docs.attached.length + docs.inherited.length;
