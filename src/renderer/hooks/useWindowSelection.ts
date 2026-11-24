import { listViewOf, pageScope, type PageView } from '../../shared/pages';
import { useInbox } from '../data/useInbox';
import { useInboxCursor } from './useInboxCursor';
import { useRulesCursor } from './useRulesCursor';
import {
  epicCursorView,
  useIssueCursor,
  WEEK_CURSOR_VIEW,
} from './useIssueCursor';

/**
 * What the window's page has selected, across its pages: the issue a list's
 * panel shows, Inbox's open item and what the window's chat follows.
 */
export function useWindowSelection(page: PageView) {
  const inbox = useInbox();
  const [inboxCursor] = useInboxCursor();
  const [issueCursor] = useIssueCursor();
  const openRule = useRulesCursor().current;
  const onInbox = page.id === 'inbox';
  const inboxItem = onInbox
    ? inbox.data?.items.find((item) => item.id === inboxCursor.current)
    : undefined;
  // The list's cursor, under the view the page's list keeps it.
  const listView = listViewOf(page.id);
  const listIssue = issueCursor.view === listView ? issueCursor.key : null;
  const epicIssue =
    page.pageIssue && issueCursor.view === epicCursorView(page.pageIssue)
      ? issueCursor.key
      : null;

  // The issue the window shows: its page, the list's or Week's panel, or
  // Inbox's open item.
  const shownIssue = () =>
    page.pageIssue ??
    (issueCursor.view === listView ||
    (page.id === 'timesheet' && issueCursor.view === WEEK_CURSOR_VIEW)
      ? issueCursor.key
      : null) ??
    inboxItem?.issue?.key;

  return {
    /**
     * What the page has selected, or the issue it shows: its other rows in
     * the sidebar are marked.
     */
    selectedItems: [
      listIssue,
      epicIssue,
      page.pageIssue,
      inboxItem?.issue?.key,
      page.id === 'timesheet' && issueCursor.view === WEEK_CURSOR_VIEW
        ? issueCursor.key
        : null,
    ],
    inboxItems: inbox.data?.items,
    /** Inbox's count of what's new, as main counts it. */
    inboxUnread: inbox.data?.unread ?? 0,
    inboxItem,
    // The inbox's bulk bar shows while rows are ticked.
    inboxPicking: onInbox && inboxCursor.picked.size > 0,
    listIssue,
    shownIssue,
    /** What the window's chat follows: the page's selection. */
    scope: pageScope(page, { listIssue, epicIssue, inboxItem, openRule }),
  };
}
