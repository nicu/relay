// An issue's Connections (docs/plans/notion-obsidian.md § 1), shaped for a
// rail tree: each issue tied to this one by its text or its code, then,
// under it, where: a description, comment or field naming this issue (from
// `issueMentions`), a commit naming both. Shared files are a reason on the
// issue's row.
// Linked issues lead, as the ones used again; then the ones a mention only
// suggests, each with Link. Newest first within each.

import type { RelatedIssue as JiraRelated } from '../../shared/data/models';
import type { CommitRef, IssueCode } from '../../shared/knowledge/api';
import type { IssueMention, MentionSource } from '../../shared/mentions';
import type { TreeNode } from '../../shared/tree';
import type { IconName } from '../primitives';
import type {
  DevRowView,
  MentionPlaceView,
  RelatedView,
} from '../presenters/IssueRailPresenter';
import { relatedView } from './issueRow';
import { commitView, issueRefView, relatedReasons } from './knowledge';

/** A row of Connections: a connected issue, or one thing tying it. */
export type ConnectionRow =
  | {
      kind: 'issue';
      key: string;
      issueKey: string;
      linked: boolean;
      view: RelatedView;
    }
  | { kind: 'place'; key: string; issueKey: string; view: MentionPlaceView }
  | { kind: 'commit'; key: string; commit: CommitRef; view: DevRowView };

/** What an issue's row can do while it isn't linked. */
export interface ConnectionLinkActions {
  /** Links it (Relates to). */
  link: (issueKey: string) => void;
  /** The menu of other link types. */
  linkAs: (issueKey: string) => void;
}

const PLACE_ICONS: Record<Exclude<MentionSource, 'commit'>, IconName> = {
  description: 'file',
  comment: 'comment',
  field: 'outline',
};

/** A place naming the issue: its glyph, its words, where it is. */
export function mentionPlaceView(mention: IssueMention): MentionPlaceView {
  return {
    id: `${mention.issue?.key ?? ''}:${mention.source}:${mention.sourceId}`,
    icon: mention.source === 'commit' ? 'commit' : PLACE_ICONS[mention.source],
    text: mention.excerpt.map((run) => run.text).join(''),
    runs: mention.excerpt,
    where: mention.label,
  };
}

interface Gathered {
  key: string;
  view: RelatedView;
  places: IssueMention[];
  why: Set<RelatedIssueWhy>;
  files: number;
  commits: CommitRef[];
  linked: boolean;
  /** Its newest mention or shared commit, to order by. */
  at: number;
}

type RelatedIssueWhy = IssueCode['related'][number]['why'][number];

/**
 * Connections' tree: one root per connected issue, its evidence under it.
 * `links` are the issue's own (Jira's links, parent, subtasks): an issue
 * among them is linked and says how.
 */
export function connectionTree(
  {
    mentions,
    code,
    links,
  }: {
    mentions: readonly IssueMention[];
    code: IssueCode | undefined;
    links: readonly Pick<JiraRelated, 'key' | 'relation'>[];
  },
  actions: ConnectionLinkActions,
): TreeNode<ConnectionRow>[] {
  const byKey = new Map<string, Gathered>();
  const gather = (key: string, view: () => RelatedView) => {
    let found = byKey.get(key);
    if (!found) {
      found = {
        key,
        view: view(),
        places: [],
        why: new Set(),
        files: 0,
        commits: [],
        linked: false,
        at: 0,
      };
      byKey.set(key, found);
    }
    return found;
  };

  for (const mention of mentions) {
    const issue = mention.issue;
    if (!issue) continue;
    const found = gather(issue.key, () => relatedView(issue));
    found.places.push(mention);
    found.why.add('named-by');
    found.linked ||= mention.linked;
    found.at = Math.max(found.at, mention.at ?? 0);
  }
  for (const related of code?.related ?? []) {
    const found = gather(related.issue.key, () => issueRefView(related.issue));
    for (const why of related.why) found.why.add(why);
    found.files = Math.max(found.files, related.files);
  }
  for (const commit of code?.commits ?? []) {
    for (const key of commit.keys) {
      const found = byKey.get(key);
      if (!found) continue;
      found.commits.push(commit);
      found.at = Math.max(found.at, commit.at);
    }
  }

  const relationOf = new Map(links.map((link) => [link.key, link.relation]));
  const gathered = [...byKey.values()].map((found) => ({
    ...found,
    linked: found.linked || relationOf.has(found.key),
  }));
  gathered.sort(
    (a, b) =>
      Number(b.linked) - Number(a.linked) ||
      b.at - a.at ||
      a.key.localeCompare(b.key),
  );

  return gathered.map((found) => {
    const root = `issue:${found.key}`;
    const children: TreeNode<ConnectionRow>[] = [
      ...found.places.map((mention) => {
        const view = mentionPlaceView(mention);
        const key = `${root}/${view.id}`;
        return {
          key,
          item: { kind: 'place' as const, key, issueKey: found.key, view },
        };
      }),
      ...found.commits.map((commit) => {
        const view = commitView(commit);
        const key = `${root}/commit:${view.id}`;
        return { key, item: { kind: 'commit' as const, key, commit, view } };
      }),
    ];
    const reasons = relatedReasons({
      why: [...found.why],
      files: found.files,
    });
    return {
      key: root,
      item: {
        kind: 'issue',
        key: root,
        issueKey: found.key,
        linked: found.linked,
        view: {
          ...found.view,
          reasons,
          relation: found.linked
            ? (relationOf.get(found.key) ?? 'Linked')
            : undefined,
          action: found.linked
            ? undefined
            : {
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
}
