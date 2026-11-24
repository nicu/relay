import { useCallback, useRef } from 'react';
import type { InboxItem } from '../../shared/data/inbox';
import { issueKeysOf } from '../../shared/inbox-selection';
import { openIssues } from './openIssues';
import { runCommand } from './useCommands';
import { useInboxCursor } from './useInboxCursor';
import { useIssueLinks } from './useIssueLinks';

/** Issue links on Inbox's rows, and what a row opens and copies. */
export function useInboxRowActions(
  all: readonly InboxItem[],
  keepUnderUnread: (id: string) => void,
) {
  const [, setCursor] = useInboxCursor();
  // Peek (Space, or Peek in a key's menu): show it here without moving on.
  const allRef = useRef(all);
  allRef.current = all;
  const peek = useCallback(
    (key: string) => {
      const item = allRef.current.find((i) => i.issue?.key === key);
      if (!item) {
        void runCommand('issues.open', { key });
        return;
      }
      // Shown under Unread too, as an item read on this visit is.
      keepUnderUnread(item.id);
      setCursor({ current: item.id, snoozeMenu: false });
      void runCommand('view.showSidePanel', undefined);
    },
    [setCursor, keepUnderUnread],
  );
  const linkFor = useIssueLinks({ peek });

  return {
    linkFor,
    openInApp: (id: string) => {
      setCursor({ current: id });
      void runCommand('view.showSidePanel', undefined);
    },
    openInBrowser: (ids: string[]) =>
      openIssues(issueKeysOf(all, ids), 'browser'),
    copy: (ids: string[], what: 'key' | 'link') => {
      const keys = issueKeysOf(all, ids);
      if (keys.length === 0) return;
      const text = keys
        .map((key) => (what === 'key' ? key : linkFor(key).href))
        .join('\n');
      void runCommand('app.copyText', { text });
    },
  };
}

export type InboxRowActions = ReturnType<typeof useInboxRowActions>;
