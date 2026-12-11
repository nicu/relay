// A window's page as the frame shows it: the sidebar's pages with their
// counts, and a peek's way back. What its side panel's Assistant is
// about is `pageScope` (shared/pages.ts).

import type { Issue, WorklogDraft } from '../../shared/data/models';
import { plural } from '../../shared/format';
import { MODULES_ALL, pageOn, type ModulesOn } from '../../shared/modules';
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
 * Playbooks, Skills, Errors, Captures and Activity are in Settings' sidebar,
 * docs/settings.md › Pages in Settings): Inbox counts what's new for you (its
 * `unread`, as main counts it), My work everything open on your plate, and
 * as its badge those that block someone's open issue; the Assistant only
 * once a model is set up; a module's pages only while it's on (Triage,
 * Releases; docs/modules.md). Triage and Releases also wait for something
 * to show (docs/modules.md › Shown when there's something): Triage while
 * an issue waits, with how many, Releases while the site has a release;
 * either stays while it's the page shown. The Timesheet's count is
 * `withPageCounts`.
 */
export function sidebarPages(
  items: NavListItem[],
  {
    assistantOn,
    modules = MODULES_ALL,
    unread,
    open,
    triage,
    releases,
    current,
  }: {
    assistantOn: boolean;
    modules?: ModulesOn;
    unread: number;
    open: readonly Issue[];
    /**
     * Issues waiting in Triage; unknown until read, and hidden meanwhile, so
     * a row never shows and then goes (the sidebar would jump).
     */
    triage?: number;
    /** The site's releases (`useUpcomingReleases`); unknown: hidden. */
    releases?: number;
    /** The page shown: its row stays, empty or not. */
    current?: string;
  },
): NavListItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const waits = (id: string, count: number | undefined) =>
    id === current || (count ?? 0) > 0;
  return WORK_PAGES.flatMap((id) => {
    const item = byId.get(id);
    return item &&
      pageOn(modules, id) &&
      (assistantOn || id !== 'assistant') &&
      (id !== 'triage' || waits(id, triage)) &&
      (id !== 'releases' || waits(id, releases))
      ? [item]
      : [];
  }).map((item) => {
    if (item.id === 'triage' && triage)
      return { ...item, trailing: String(triage) };
    if (item.id === 'inbox') return { ...item, badge: unread };
    if (item.id === 'my-work') {
      // What blocks someone is My work's own notice, not a second number.
      return { ...item, trailing: String(open.length) };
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
