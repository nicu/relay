// A window's page as the frame shows it: what its side panel's Assistant is
// about, the sidebar's pages with their counts, and its right panel's panes.

import type { InboxItem } from '../../shared/data/inbox';
import type { Issue } from '../../shared/data/models';
import { shownKey } from '../../shared/new-issue';
import type { PageView } from '../../shared/pages';
import type { AssistantScope } from '../hooks/useAssistantSide';
import type { NavListItem } from '../presenters/NavListPresenter';
import type { SegmentedOption } from '../primitives';

export type PagePane = 'page' | 'issue';

/** What the page has selected. */
export interface PageSelection {
  /** The issue a list's panel shows, on this page. */
  listIssue: string | null;
  /** The issue selected on an epic's page. */
  epicIssue: string | null;
  /** Inbox's open item, on Inbox. */
  inboxItem?: InboxItem;
}

/** What the side panel's Assistant is about: the page's selection. */
export function pageScope(
  page: PageView,
  { listIssue, epicIssue, inboxItem }: PageSelection,
): AssistantScope | null {
  if (page.pageIssue) {
    if (!page.epicPage) return { kind: 'issue', key: page.pageIssue };
    return epicIssue
      ? { kind: 'issue', key: epicIssue }
      : { kind: 'epic', key: page.pageIssue };
  }
  if (inboxItem?.issue) {
    return {
      kind: 'inboxItem',
      key: inboxItem.issue.key,
      itemId: inboxItem.id,
    };
  }
  return page.issuesPage && listIssue
    ? { kind: 'issue', key: listIssue }
    : null;
}

/** The panes of a page's panel: the page's, then the selected issue's. */
export function pagePanes(
  page: Pick<SegmentedOption<PagePane>, 'label' | 'lead'>,
  selected: string | null,
  selectedLead?: SegmentedOption<PagePane>['lead'],
): SegmentedOption<PagePane>[] {
  return [
    { value: 'page', label: page.label, lead: page.lead },
    ...(selected
      ? [
          {
            value: 'issue' as const,
            label: shownKey(selected),
            issueKey: true,
            lead: selectedLead,
          },
        ]
      : []),
  ];
}

/**
 * The sidebar's pages: Inbox counts what's new for you (its unread), My work
 * everything open on your plate; Recipes and the Assistant only once a model
 * is set up.
 */
export function sidebarPages(
  items: NavListItem[],
  {
    assistantOn,
    inboxItems,
    open,
  }: {
    assistantOn: boolean;
    inboxItems: readonly InboxItem[] | undefined;
    open: readonly Issue[];
  },
): NavListItem[] {
  const unread = (inboxItems ?? []).filter((item) => item.unread).length;
  return items
    .filter(
      (item) =>
        assistantOn || (item.id !== 'assistant' && item.id !== 'recipes'),
    )
    .map((item) =>
      item.id === 'needs-me'
        ? { ...item, badge: unread }
        : item.id === 'my-work'
          ? { ...item, trailing: String(open.length) }
          : item,
    );
}
