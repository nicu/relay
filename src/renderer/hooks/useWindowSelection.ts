import {
  listViewOf,
  pageScope,
  panelEmpty,
  type PageView,
} from '../../shared/pages';
import { previewable } from '../view-models/searchPage';
import { useInbox } from '../data/useInbox';
import { useInboxCursor } from './useInboxCursor';
import { useSearchCursor } from './useSearchCursor';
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
  const searchRow = useSearchCursor().row;
  const onInbox = page.id === 'needs-me';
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

  // Inbox's panel shows the open item (snoozed too), else what's snoozed
  // once nothing else waits (`InboxDetailContainer`).
  const items = inbox.data?.items ?? [];
  const snoozed = inbox.data?.snoozed ?? [];
  const inboxShows =
    [...items, ...snoozed].some((item) => item.id === inboxCursor.current) ||
    (items.length === 0 && snoozed.length > 0);

  // The issue the window shows: its page, the list's or Week's panel, or
  // Inbox's open item.
  const shownIssue = () =>
    page.pageIssue ??
    (issueCursor.view === listView ||
    (page.id === 'week' && issueCursor.view === WEEK_CURSOR_VIEW)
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
      page.id === 'week' && issueCursor.view === WEEK_CURSOR_VIEW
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
    /** The right panel would only say nothing is selected. */
    panelEmpty: panelEmpty(page, {
      listIssue,
      inboxShows,
      searchResult: previewable(searchRow),
    }),
    /** What the window's chat follows: the page's selection. */
    scope: pageScope(page, { listIssue, epicIssue, inboxItem, openRule }),
  };
}
