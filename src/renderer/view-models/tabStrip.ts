// The title bar's tabs and Recently viewed as they're drawn: each page's
// title, icon or issue type, from the tabs store and the projects known.

import type { ProjectRef } from '../../shared/projects';
import { pageTitle, PROJECT_PAGE, type PageTitle } from '../../shared/pages';
import { pageOf, type TabsView } from '../../shared/tabs';
import { shownKey } from '../../shared/new-issue';
import { issueTypeView } from './issueRow';
import type { IssueTypeKind } from '../../shared/workflow';
import type { IconName } from '../primitives';

/** A page's title, with the stored issue or the project's name it shows. */
export function titleOf(
  page: string,
  view: Pick<TabsView, 'issues'>,
  projects: readonly ProjectRef[] | null | undefined,
): PageTitle & { type?: string } {
  const key = page.slice(page.indexOf(':') + 1);
  const issue = view.issues[key];
  const project = page.startsWith(PROJECT_PAGE)
    ? projects?.find((p) => p.key === key)?.name
    : undefined;
  return { ...pageTitle(page, { issue, project }), type: issue?.type };
}

/** The strip's tabs, in order, the shown one active. */
export function stripTabs(
  view: TabsView,
  activeTab: string | null,
  projects: readonly ProjectRef[] | null | undefined,
): StripTabView[] {
  return view.tabs.map((tab) => {
    const title = titleOf(pageOf(tab), view, projects);
    const type = title.issueKey ? issueTypeView(title.type) : undefined;
    // An epic reads the same opened from its key or from the sidebar: its
    // name (its page is the epic page either way).
    const epic = title.kind === 'Epic' || type?.kind === 'epic';
    const label =
      title.issueKey && !epic
        ? `${shownKey(title.issueKey)} ${title.title === title.issueKey ? '' : title.title}`.trim()
        : title.title;
    return {
      id: tab.id,
      label,
      tooltip:
        title.kind === 'View' || title.kind === 'Search'
          ? title.title
          : `${title.kind} · ${title.title}`,
      lead: type ? { type } : { icon: title.icon as IconName },
      pinned: tab.pinned,
      active: tab.id === activeTab,
      closable: view.tabs.length > 1,
    };
  });
}

/** The pages viewed lately, newest first, as Recently viewed lists them. */
export function recentRows(
  view: TabsView,
  projects: readonly ProjectRef[] | null | undefined,
  limit = 20,
) {
  return view.recent.slice(0, limit).map((r) => {
    const title = titleOf(r.page, view, projects);
    return {
      page: r.page,
      kind:
        title.issueKey && title.kind !== 'Epic'
          ? shownKey(title.issueKey)
          : title.kind,
      title: title.title,
      icon: title.icon as IconName,
      type: title.issueKey ? issueTypeView(title.type) : undefined,
    };
  });
}

/** Which side of a tab a drag over it lands on, from the pointer's x. */
export const dropSide = (x: number, rect: { left: number; width: number }) =>
  x < rect.left + rect.width / 2 ? ('before' as const) : ('after' as const);

/** One tab as the strip draws it. */
/** The strip's tabs: the pinned ones first, then the rest. */
export const stripGroups = (tabs: readonly StripTabView[]) => ({
  pinned: tabs.filter((tab) => tab.pinned),
  tabs: tabs.filter((tab) => !tab.pinned),
});

export interface StripTabView {
  id: string;
  label: string;
  tooltip: string;
  /** An issue's page shows its type; any other page its icon. */
  lead: { icon: IconName } | { type: { kind: IssueTypeKind; name: string } };
  pinned: boolean;
  active: boolean;
  /** Its ×: never the window's only tab, which stays. */
  closable: boolean;
}
