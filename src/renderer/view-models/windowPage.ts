// A window's page as the frame shows it: the sidebar's pages with their
// counts, and its right panel's panes. What its side panel's Assistant is
// about is `pageScope` (shared/pages.ts).

import type { Issue } from '../../shared/data/models';
import { shownKey } from '../../shared/new-issue';
import type { NavListItem } from '../presenters/NavListPresenter';
import type { SegmentedOption } from '../primitives';

export type PagePane = 'page' | 'issue';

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
 * The pages the sidebar lists: where a day's work happens, and Captures
 * (what the browser bridge kept). Rules open from
 * Inbox, Skills from the Assistant, Errors from the status bar's warning,
 * Triage from the palette (each still has its Go To command and shortcut).
 */
const SIDEBAR_PAGES = new Set([
  'needs-me',
  'my-work',
  'week',
  'activity',
  'assistant',
  'captures',
]);

/**
 * The sidebar's pages: Inbox counts what's new for you (its `unread`, as
 * main counts it), My work everything open on your plate; the Assistant
 * only once a model is set up.
 */
export function sidebarPages(
  items: NavListItem[],
  {
    assistantOn,
    unread,
    open,
    captures = 0,
  }: {
    assistantOn: boolean;
    unread: number;
    open: readonly Issue[];
    /** How many captures are kept; the row shows only once there's one. */
    captures?: number;
  },
): NavListItem[] {
  return items
    .filter(
      (item) =>
        SIDEBAR_PAGES.has(item.id) &&
        (assistantOn || item.id !== 'assistant') &&
        (captures > 0 || item.id !== 'captures'),
    )
    .map((item) => {
      if (item.id === 'needs-me') return { ...item, badge: unread };
      if (item.id === 'my-work') {
        return { ...item, trailing: String(open.length) };
      }
      if (item.id === 'captures') {
        return { ...item, trailing: String(captures) };
      }
      return item;
    });
}
