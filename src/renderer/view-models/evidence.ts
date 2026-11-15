// Evidence on an issue's code (docs/plans/product-knowledge.md › 10): the
// Overlapping work tab's rows and pills, whose list is every issue list's.

import type { Issue } from '../../shared/data/models';
import type { SameFiles } from '../../shared/knowledge/evidence';
import type { IssueRowTag } from './issueRow';

/**
 * The Overlapping work tab's pills: on each issue's row, the file it
 * shares (`refunds/round.ts`) or how many (`3 files`), every path and the
 * evidence as its tooltip.
 */
export function overlapTags(
  work: SameFiles | null | undefined,
): Map<string, IssueRowTag> {
  return new Map(
    (work?.issues ?? []).map((one) => {
      const [first, ...rest] = one.files;
      const name = first.split('/').pop() ?? first;
      return [
        one.issue.key,
        {
          // The most specific file shared, and how many more.
          label: rest.length > 0 ? `${name} +${rest.length}` : name,
          tone: 'muted' as const,
          title: one.evidence.text,
          // Expanded, one file per row, the rarest first.
          reasons: one.files.map((path, i) =>
            fileReason(path, one.fileIssues[i]),
          ),
        },
      ];
    }),
  );
}

/** A shared file as a reason: the rarer, the more it says. */
export function fileReason(path: string, issues = 2): string {
  return issues <= 2
    ? `Both changed ${path} · no other issue did`
    : `Both changed ${path} · ${issues} issues did`;
}

/**
 * The Overlapping work list's issues: each stored one as its list reads it,
 * and one that isn't (closed work no list keeps, known to product knowledge
 * only) as knowledge names it, so it's a row like the rest.
 */
export function overlapIssues(
  work: SameFiles | null | undefined,
  stored: readonly Issue[] | undefined,
): Issue[] {
  const byKey = new Map((stored ?? []).map((issue) => [issue.key, issue]));
  return (work?.issues ?? []).map(
    ({ issue, at }) =>
      byKey.get(issue.key) ?? {
        id: issue.key,
        key: issue.key,
        summary: issue.summary,
        type: issue.type,
        status: { id: '', name: issue.status, category: issue.category },
        projectKey: issue.key.split('-')[0],
        createdAt: at,
        updatedAt: at,
      },
  );
}
