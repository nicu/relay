import { useCallback, useMemo } from 'react';
import {
  type ConversationMessage,
  mentionedKeys,
} from '../../shared/conversations';
import { useIssuesDetails } from '../data/useAssistantContext';
import type { IssueRefView } from '../presenters/IssueKeyPresenter';
import { issueTypeView } from '../view-models/issueRow';

/**
 * Every key a chat names, led by its type's icon once Relay holds the issue
 * (no status: a key in text shows none elsewhere). Answers only: a question
 * or a tool's output quotes whatever Jira holds.
 */
export function useMentionedIssueRefs(
  messages: ConversationMessage[] | undefined,
) {
  const keys = useMemo(() => mentionedKeys(messages ?? []), [messages]);
  return useIssueRefs(keys);
}

/**
 * Keys in text drawn as an answer draws them (`LinkedTextPresenter`
 * `issueRef`): led by the type's icon once Relay holds the issue. The same
 * wherever a sentence names an issue (an answer, a reason banner).
 */
export function useIssueRefs(keys: string[]) {
  const held = useIssuesDetails(keys);
  return useCallback(
    (key: string): IssueRefView | undefined => {
      const issue = held.get(key)?.issue;
      return issue ? { type: issueTypeView(issue.type) } : undefined;
    },
    [held],
  );
}
