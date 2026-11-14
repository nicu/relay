// Evidence on an issue's code as the rail draws it (docs/plans/
// product-knowledge.md › 10): the possible regression it shows (the
// strongest not linked yet), and the closed work its commits may affect,
// newest first. Each row is an issue row (`issueRefView`), as Connections'.

import type { IssueLinkType } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import {
  regressionLink,
  type IssueEvidence,
} from '../../shared/knowledge/evidence';
import type { RelatedView } from '../presenters/IssueRailPresenter';
import { issueRefView } from './knowledge';

export interface RegressionView {
  /** The issue it may be a regression of. */
  causeKey: string;
  row: RelatedView;
  /** Why: the evidence, as one sentence. */
  text: string;
  /** What linking makes it: `Link: caused by`, else `Link: relates to`. */
  linkLabel: string;
}

export interface ClosedWorkRow {
  key: string;
  view: RelatedView;
}

export interface ClosedWorkView {
  /** Its commits, as the heading names them: `commit 4c9a1e0`, `3 commits`. */
  commits: string;
  rows: ClosedWorkRow[];
}

export interface EvidenceView {
  regression: RegressionView | null;
  closedWork: ClosedWorkView | null;
}

/**
 * What the rail shows of an issue's evidence. A regression already linked
 * isn't suggested; closed work shows only with an issue in it.
 */
export function evidenceView(
  evidence: IssueEvidence | null | undefined,
  options: {
    /** Issues already linked to it (Linked work). */
    linked: ReadonlySet<string>;
    linkTypes: readonly IssueLinkType[];
    now: number;
  },
): EvidenceView {
  const found = evidence?.regressions.find(
    (one) => !options.linked.has(one.cause.key),
  );
  const link = regressionLink(options.linkTypes);
  const work = evidence?.closedWork;
  return {
    regression: found
      ? {
          causeKey: found.cause.key,
          row: issueRefView(found.cause),
          text: found.evidence.text,
          linkLabel: `Link: ${link.label.toLowerCase()}`,
        }
      : null,
    closedWork:
      work && work.issues.length > 0
        ? {
            commits:
              work.commits.length === 1
                ? `commit ${work.commits[0]}`
                : `${work.commits.length} commits`,
            rows: work.issues.map((one) => ({
              key: one.issue.key,
              view: {
                ...issueRefView(one.issue),
                relation: formatAge(one.at, options.now),
              },
            })),
          }
        : null,
  };
}

/** An evidence command's params name this issue, or none (the shown one's). */
export const isForIssue = (
  issueKey: string,
  params: { key: string } | undefined,
) => !params || params.key === issueKey;
