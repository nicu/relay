// The handover (shared/handover.ts) as My work and its Handover view draw
// it: each issue someone waits on with who as its row's pill, and whom it
// blocks as the banner over the picked issue. What it blocks is also the
// row's own red Blocks pill (`issueRow`), as on every list, so the pill
// here names the other reasons.

import type { HandoverIssue } from '../../shared/handover';
import type { IssueRowTag } from './issueRow';

/**
 * A row's pill: its strongest reason besides blocking (the row's own red
 * Blocks pill says that), and how many more; a person's in the waiting hue.
 */
export function handoverTag(item: HandoverIssue): IssueRowTag | undefined {
  const [first, ...rest] = item.reasons.filter(
    (reason) => reason.kind !== 'blocks',
  );
  if (!first) return undefined;
  return {
    label: rest.length > 0 ? `${first.label} +${rest.length}` : first.label,
    tone: first.person ? 'rev' : 'muted',
  };
}

/** The open issues it blocks, by key: the banner's links. */
export function blockedKeys(item: HandoverIssue): string[] {
  return item.reasons.flatMap((reason) =>
    reason.kind === 'blocks' && reason.evidence.keys?.[1]
      ? [reason.evidence.keys[1]]
      : [],
  );
}

/**
 * The banner's words after `Blocks`: each issue it blocks and whose,
 * `PAY-991 (Daniel Sabau), PAY-1000 (Ana Pop)`; none when it blocks nobody.
 */
export function blockingText(item: HandoverIssue): string | undefined {
  const blocked = item.reasons.flatMap((reason) =>
    reason.kind === 'blocks' && reason.person
      ? [`${reason.evidence.keys?.[1] ?? ''} (${reason.person.name})`.trim()]
      : [],
  );
  return blocked.length > 0 ? blocked.join(', ') : undefined;
}
