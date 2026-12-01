// A window's page as the frame shows it: the sidebar's pages with their
// counts, and a peek's way back. What its side panel's Assistant is
// about is `pageScope` (shared/pages.ts).

import type { Issue, WorklogDraft } from '../../shared/data/models';
import { plural } from '../../shared/format';
import { WORK_PAGES, type PageTitle } from '../../shared/pages';
import type { IconName } from '../primitives';

/**
 * A page's name in a peek's way back (`Release 4.2`, `Epic PAY-776`,
 * `Activity`), from its title.
 */
export function peekCrumbName(title: PageTitle): string {
  if (title.kind === 'Epic') return `Epic ${title.issueKey ?? title.title}`;
  if (title.kind === 'Project' || title.kind === 'Release')
    return `${title.kind} ${title.title}`;
  return title.title;
}

/**
 * The sidebar's pages, the work pages in their order (`WORK_PAGES`; Rules,
 * Skills and Playbooks open from ⌘K and their links, Errors is the footer's badge,
 * Captures ⌘K's and the Go menu's): Inbox counts what's new for you (its
 * `unread`, as main counts it), My work everything open on your plate, and
 * as its badge those that block someone's open issue; the Assistant only
 * once a model is set up. The Timesheet's count is `withPageCounts`.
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
  const byId = new Map(items.map((item) => [item.id, item]));
  const blocking = open.filter((issue) => (issue.blocks?.length ?? 0) > 0);
  return WORK_PAGES.flatMap((id) => {
    const item = byId.get(id);
    return item && (assistantOn || id !== 'assistant') ? [item] : [];
  }).map((item) => {
    if (item.id === 'inbox') return { ...item, badge: unread };
    if (item.id === 'my-work') {
      return {
        ...item,
        trailing: String(open.length),
        ...(blocking.length > 0 ? { badge: blocking.length } : {}),
      };
    }
    return item;
  });
}

/**
 * The other work pages' count (docs/plans/screen-rework.md › Phase 4),
 * only when it asks for something: the Timesheet's drafts this week.
 */
export function withPageCounts(
  items: readonly NavListItem[],
  {
    drafts = [],
  }: {
    /** This week's drafts and timers' entries. */
    drafts?: readonly WorklogDraft[];
  },
): NavListItem[] {
  const drafted = drafts.filter((draft) => !draft.timer).length;
  return items.map((item) =>
    item.id === 'timesheet' && drafted > 0
      ? { ...item, trailing: plural(drafted, 'draft') }
      : item,
  );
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
