import { useMemo } from 'react';
import { issueKeysIn } from '../../shared/issue-key';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueRefs } from '../hooks/useMentionedIssueRefs';
import { LinkedTextPresenter } from '../presenters/LinkedTextPresenter';

/**
 * A sentence that names issues (a review's title, an MCP request's summary)
 * with each key drawn as keys are: its type's icon, then the key, a quiet
 * link previewing its issue (`LinkedTextPresenter`'s `issueRef`).
 */
export function KeyedTextContainer({ text }: { text: string }) {
  const keys = useMemo(() => issueKeysIn(text), [text]);
  const linkFor = useIssueLinks();
  const issueRef = useIssueRefs(keys);
  return (
    <LinkedTextPresenter
      text={text}
      linkFor={linkFor}
      variant="quiet"
      issueRef={issueRef}
    />
  );
}
