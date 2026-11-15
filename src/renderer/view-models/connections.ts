// An issue's Connections (docs/plans/notion-obsidian.md § 1), shaped for a
// rail tree: what Relay finds that Jira doesn't hold. Each issue tied to
// this one by its text or its code and not linked to it (Linked work has
// those), newest first, each with Link and, under it, where: a description,
// comment or field naming this issue (from `issueMentions`), a commit
// naming both; shared files are a reason on its row. Then the web links
// added here (links in the text aren't listed: out of context they say
// nothing).

import type {
  IssueWebLink,
  RelatedIssue as JiraRelated,
} from '../../shared/data/models';
import type { CommitRef, IssueCode } from '../../shared/knowledge/api';
import type { IssueMention, MentionSource } from '../../shared/mentions';
import type { TreeNode } from '../../shared/tree';
import type { IconName } from '../primitives';
import type {
  DevRowView,
  LinkView,
  MentionPlaceView,
  RelatedView,
} from '../presenters/IssueRailPresenter';
import { linkView } from './issueRail';
import { relatedView } from './issueRow';
import { commitView, issueRefView, relatedReasons } from './knowledge';

/** A row of Connections: a connected issue, or one thing tying it. */
export type ConnectionRow =
  | {
      kind: 'issue';
      key: string;
      issueKey: string;
      view: RelatedView;
    }
  | { kind: 'place'; key: string; issueKey: string; view: MentionPlaceView }
  | { kind: 'commit'; key: string; commit: CommitRef; view: DevRowView }
  | { kind: 'link'; key: string; view: LinkView };

/** A row's words, for type-to-find. */
export function connectionLabel(row: ConnectionRow): string {
  switch (row.kind) {
    case 'issue':
      return `${row.view.key} ${row.view.summary}`;
    case 'place':
      return row.view.text;
    case 'commit':
      return row.view.label;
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
 * Connections' tree: one root per issue connected and not linked, its
 * evidence under it; then the web links Jira doesn't hold. `related` is
 * the issue's Linked work (Jira's links, parent, subtasks): those are left
 * out, as is an issue a mention says is linked.
 */
export function connectionTree(
  {
    mentions,
    code,
    related,
    webLinks,
  }: {
    mentions: readonly IssueMention[];
    code: IssueCode | undefined;
    related: readonly Pick<JiraRelated, 'key'>[];
    webLinks: readonly IssueWebLink[];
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

  const linked = new Set(related.map((one) => one.key));
  const gathered = [...byKey.values()].filter(
    (found) => !found.linked && !linked.has(found.key),
  );
  gathered.sort((a, b) => b.at - a.at || a.key.localeCompare(b.key));

  const issues = gathered.map((found): TreeNode<ConnectionRow> => {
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
        view: {
          ...found.view,
          reasons,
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
