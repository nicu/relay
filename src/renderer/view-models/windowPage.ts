// A window's page as the frame shows it: the sidebar's pages with their
// counts, and its right panel's panes. What its side panel's Assistant is
// about is `pageScope` (shared/pages.ts).

import type { Issue } from '../../shared/data/models';
import { shownKey } from '../../shared/new-issue';
import type { SegmentedOption, IconName } from '../primitives';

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
 * The pages the sidebar lists: where a day's work happens. Rules open from
 * Inbox, Skills from the Assistant, Errors from the status bar's warning,
 * Triage and Captures from the palette and the Go menu (each still has its
 * Go To command).
 */
const SIDEBAR_PAGES = new Set([
  'needs-me',
  'my-work',
  'week',
  'activity',
  'releases',
  'assistant',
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
  }: {
    assistantOn: boolean;
    unread: number;
    open: readonly Issue[];
  },
): NavListItem[] {
  return items
    .filter(
      (item) =>
        SIDEBAR_PAGES.has(item.id) && (assistantOn || item.id !== 'assistant'),
    )
    .map((item) => {
      if (item.id === 'needs-me') return { ...item, badge: unread };
      if (item.id === 'my-work') {
        return { ...item, trailing: String(open.length) };
      }
      return item;
    });
}

export interface NavListItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
  trailing?: string;
  /** The keys that open it, drawn at the label's size. */
  shortcut?: string;
}
