import { useMemo } from 'react';
import { isoDate } from '../../shared/calendar';
import { useHandover } from '../data/useHandover';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueRefs } from '../hooks/useMentionedIssueRefs';
import { useNow } from '../hooks/useNow';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { blockedKeys, blockingText } from '../view-models/handover';

const NO_KEYS: string[] = [];

/**
 * Whom the issue blocks, over its details wherever it's shown (a peek,
 * Inbox's and Triage's panels, its page; docs/plans/handover.md,
 * docs/plans/screen-rework.md › Phase 1), as Inbox's reason banner:
 * `Blocks PAY-991 (Daniel Sabau)`, its keys links. Nothing when it blocks
 * nobody: the rest of who waits is the row's pill.
 */
export function HandoverReasonContainer({ issueKey }: { issueKey: string }) {
  const date = isoDate(new Date(useNow()));
  const item = useHandover(date).data?.waiting.find(
    (one) => one.key === issueKey,
  );
  const linkFor = useIssueLinks();
  const keys = useMemo(() => (item ? blockedKeys(item) : NO_KEYS), [item]);
  const issueRef = useIssueRefs(keys);
  const text = item && blockingText(item);
  if (!text) return null;
  return (
    <IssueReasonPresenter
      reason={{ lead: 'Blocks', text, linkFor, issueRef }}
    />
  );
}
