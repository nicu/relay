// An issue's Connections (docs/plans/notion-obsidian.md § 1), shaped for a
// rail tree: what Relay finds that Jira doesn't hold. Each issue whose text
// names this one and isn't linked to it (Linked work has those), newest
// first, each with Link and, under it, where: a description, comment or
// field naming this issue (from `issueMentions`). Then the web links added
// here (links in the text aren't listed: out of context they say nothing).

import type {
  IssueWebLink,
  RelatedIssue as JiraRelated,
} from '../../shared/data/models';
import type { IssueMention, MentionSource } from '../../shared/mentions';
import type { TreeNode } from '../../shared/tree';
import type { IconName, RailReason } from '../primitives';
import type {
  LinkView,
  MentionPlaceView,
  RelatedView,
} from '../presenters/IssueRailPresenter';
import { linkView } from './issueRail';
import { relatedView } from './issueRow';

/** A row of Connections: a connected issue, or one thing tying it. */
export type ConnectionRow =
  | {
      kind: 'issue';
      key: string;
      issueKey: string;
      view: RelatedView;
    }
  | { kind: 'place'; key: string; issueKey: string; view: MentionPlaceView }
  | { kind: 'link'; key: string; view: LinkView };

/** A row's words, for type-to-find. */
export function connectionLabel(row: ConnectionRow): string {
  switch (row.kind) {
    case 'issue':
      return `${row.view.key} ${row.view.summary}`;
    case 'place':
      return row.view.text;
    case 'link':
      return row.view.title;
  }
}

/** What an issue's row can do: it isn't linked yet. */
export interface ConnectionLinkActions {
  /** Links it (Relates to). */
  link: (issueKey: string) => void;
  /** The menu of other link types. */
  linkAs: (issueKey: string) => void;
}

const PLACE_ICONS: Record<MentionSource, IconName> = {
  description: 'file',
  comment: 'comment',
  field: 'outline',
};

/** A place naming the issue: its glyph, its words, where it is. */
export function mentionPlaceView(mention: IssueMention): MentionPlaceView {
  return {
    id: `${mention.issue?.key ?? ''}:${mention.source}:${mention.sourceId}`,
    icon: PLACE_ICONS[mention.source],
    text: mention.excerpt.map((run) => run.text).join(''),
    runs: mention.excerpt,
    where: mention.label,
  };
}

interface Gathered {
  key: string;
  view: RelatedView;
  places: IssueMention[];
  linked: boolean;
  /** Its newest mention, to order by. */
  at: number;
}

/** Why a connected issue is listed: its text names this one. */
const MENTIONS_THIS: RailReason = {
  id: 'named-by',
  icon: 'arrow-down-left',
  label: 'Mentions this',
};

/**
 * Connections' tree: one root per issue connected and not linked, its
 * places under it; then the web links Jira doesn't hold. `related` is the
 * issue's Linked work (Jira's links, parent, subtasks): those are left out,
 * as is an issue a mention says is linked.
 */
export function connectionTree(
  {
    mentions,
    related,
    webLinks,
  }: {
    mentions: readonly IssueMention[];
    related: readonly Pick<JiraRelated, 'key'>[];
    webLinks: readonly IssueWebLink[];
  },
  actions: ConnectionLinkActions,
): TreeNode<ConnectionRow>[] {
  const byKey = new Map<string, Gathered>();
  for (const mention of mentions) {
    const issue = mention.issue;
    if (!issue) continue;
    let found = byKey.get(issue.key);
    if (!found) {
      found = {
        key: issue.key,
        view: relatedView(issue),
        places: [],
        linked: false,
        at: 0,
      };
      byKey.set(issue.key, found);
    }
    found.places.push(mention);
    found.linked ||= mention.linked;
    found.at = Math.max(found.at, mention.at ?? 0);
  }

  const linked = new Set(related.map((one) => one.key));
  const gathered = [...byKey.values()].filter(
    (found) => !found.linked && !linked.has(found.key),
  );
  gathered.sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));

  const issues = gathered.map((found): TreeNode<ConnectionRow> => {
    const root = `issue:${found.key}`;
    const children: TreeNode<ConnectionRow>[] = found.places.map((mention) => {
      const view = mentionPlaceView(mention);
      const key = `${root}/${view.id}`;
      return {
        key,
        item: { kind: 'place' as const, key, issueKey: found.key, view },
      };
    });
    return {
      key: root,
      item: {
        kind: 'issue',
        key: root,
        issueKey: found.key,
        view: {
          ...found.view,
          reasons: [MENTIONS_THIS],
          action: {
            label: 'Link',
            title: `Link ${found.key} to this issue: Relates to`,
            onClick: () => actions.link(found.key),
            onMenu: () => actions.linkAs(found.key),
            menuLabel: 'Link as',
          },
        },
      },
      children,
    };
  });
  const links = webLinks
    .filter((link) => link.source !== 'jira')
    .map((link): TreeNode<ConnectionRow> => {
      const view = linkView(link);
      const key = `link:${view.id}`;
      return { key, item: { kind: 'link', key, view } };
    });
  return [...issues, ...links];
}
