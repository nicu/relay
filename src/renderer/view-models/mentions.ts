// An issue's Mentioned in (docs/plans/notion-obsidian.md § 1), shaped for
// `IssueMentionsPresenter`: each issue whose text names it, then the places
// in that issue, in the order `issueMentions` gives them. Commits are the
// Code section's, drawn there already.

import type { IssueSummary } from '../../shared/data/models';
import type { IssueMention, MentionSource } from '../../shared/mentions';
import type { IconName } from '../primitives';
import type {
  MentionPlaceView,
  RelatedView,
} from '../presenters/IssueRailPresenter';
import { relatedView } from './issueRow';

/** A row of Mentioned in: an issue naming this one, or a place in it. */
export type MentionRow =
  | {
      kind: 'issue';
      key: string;
      issue: IssueSummary;
      linked: boolean;
      view: RelatedView;
    }
  | {
      kind: 'place';
      key: string;
      mention: IssueMention;
      view: MentionPlaceView;
    };

/** What a mentioning issue's row can do while it isn't linked. */
export interface MentionLinkActions {
  /** Links it (Relates to). */
  link: (issue: IssueSummary) => void;
  /** The menu of other link types. */
  linkAs: (issue: IssueSummary) => void;
}

const PLACE_ICONS: Record<Exclude<MentionSource, 'commit'>, IconName> = {
  description: 'file',
  comment: 'comment',
  field: 'outline',
};

/** A place's row: its glyph, its words, where it is. */
export function mentionPlaceView(mention: IssueMention): MentionPlaceView {
  return {
    id: `${mention.issue?.key ?? ''}:${mention.source}:${mention.sourceId}`,
    icon: mention.source === 'commit' ? 'commit' : PLACE_ICONS[mention.source],
    text: mention.excerpt.map((run) => run.text).join(''),
    runs: mention.excerpt,
    where: mention.label,
  };
}

/**
 * Mentioned in's rows: each issue naming this one (Not linked, with Link,
 * while it has no link to it), then its places.
 */
export function mentionRows(
  mentions: readonly IssueMention[],
  actions: MentionLinkActions,
): MentionRow[] {
  const byIssue = new Map<string, IssueMention[]>();
  for (const mention of mentions) {
    if (!mention.issue) continue;
    const places = byIssue.get(mention.issue.key);
    if (places) places.push(mention);
    else byIssue.set(mention.issue.key, [mention]);
  }
  return [...byIssue.values()].flatMap((places) => {
    const issue = places[0].issue as IssueSummary;
    const linked = places.every((place) => place.linked);
    return [
      {
        kind: 'issue' as const,
        key: `issue:${issue.key}`,
        issue,
        linked,
        view: {
          ...relatedView(issue),
          relation: linked ? 'Linked' : 'Not linked',
          action: linked
            ? undefined
            : {
                label: 'Link',
                title: `Link ${issue.key} to this issue: Relates to`,
                onClick: () => actions.link(issue),
                onMenu: () => actions.linkAs(issue),
                menuLabel: 'Link as',
              },
        },
      },
      ...places.map((mention) => {
        const view = mentionPlaceView(mention);
        return { kind: 'place' as const, key: view.id, mention, view };
      }),
    ];
  });
}

/** How many issues name it, and how many of those aren't linked. */
export function mentionCounts(rows: readonly MentionRow[]) {
  const issues = rows.filter((row) => row.kind === 'issue');
  return {
    issues: issues.length,
    unlinked: issues.filter((row) => !row.linked).length,
  };
}
