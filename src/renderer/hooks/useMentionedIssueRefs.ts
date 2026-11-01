import { useCallback, useMemo } from 'react';
import type { ConversationMessage } from '../../shared/conversations';
import { useIssuesDetails } from '../data/useAssistantContext';
import type { IssueRefView } from '../presenters/IssueKeyPresenter';
import { mentionedKeys } from '../view/assistantPageShape';
import { issueTypeView } from '../view/issueShape';

/**
 * Every key a chat names, led by its type's icon once Relay holds the issue
 * (no status: a key in text shows none elsewhere). Answers only: a question
 * or a tool's output quotes whatever Jira holds.
 */
export function useMentionedIssueRefs(
  messages: ConversationMessage[] | undefined,
) {
  const keys = useMemo(() => mentionedKeys(messages ?? []), [messages]);
  const held = useIssuesDetails(keys);
  return useCallback(
    (key: string): IssueRefView | undefined => {
      const issue = held.get(key)?.issue;
      return issue ? { type: issueTypeView(issue.type) } : undefined;
    },
    [held],
  );
}
