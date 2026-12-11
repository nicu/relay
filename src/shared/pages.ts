// What a window's page id says: which kind of page it is, what its right
// panel is like, and where a new window opens. Page ids are `inbox`,
// `my-work`, `issue:ONE-12`, `epic:ONE-5`, `project:PAY`…

import type { InboxItem } from './data/inbox';
import type { Issue } from './data/models';
import { issueKeyProject } from './issue-key';
import { releaseKey } from './release-readiness';
import { isNewIssueKey } from './new-issue';
import { searchPageLabel, searchQueryOfPage } from './search-page';
import {
  currentSectionId,
  isSettingsPageId,
  SETTINGS_ICONS,
  settingsSection,
  type SettingsNavId,
  type SettingsSectionId,
} from './settings';
import { issueOfPage } from './tabs';
import { issueTypeKind } from './workflow';

/** A sidebar Epics row: that epic's page, in place, without a tab. */
export const EPIC_PAGE = 'epic:';
export const epicPage = (key: string) => EPIC_PAGE + key;

/** A project's page (docs/plans/projects.md). */
export const PROJECT_PAGE = 'project:';

/** A release's page, by `releaseKey` (`release:#4.2`, docs/plans/releases.md). */
export const RELEASE_PAGE = 'release:';
export const releasePage = (name: string) => RELEASE_PAGE + releaseKey(name);

/** A release's name from its key, while its issues haven't said (`#4.2` → `4.2`). */
export const releaseKeyName = (key: string) => key.replace(/^#/, '');

/**
 * A Settings section's page (`settings:jira`, docs/settings.md): Settings
 * is a page in a tab, the sidebar its sections while it shows.
 */
export const SETTINGS_PAGE = 'settings:';
export const settingsPage = (section: SettingsSectionId) =>
  SETTINGS_PAGE + section;

/** The section a Settings page shows (a renamed one where it went); null for another page. */
export function settingsSectionOf(page: string): SettingsSectionId | null {
  if (!page.startsWith(SETTINGS_PAGE)) return null;
  return currentSectionId(page.slice(SETTINGS_PAGE.length)) ?? 'general';
}

/**
 * The settings sidebar's row a page lights (Licenses, off the nav: none), or null
 * when the page isn't in Settings: a section's page, or a page that lives
 * there (Rules, Errors…, `SETTINGS_PAGE_IDS`).
 */
export function settingsNavOf(page: string): SettingsNavId | null {
  const section = settingsSectionOf(page);
  if (section) return section;
  return isSettingsPageId(page) ? page : null;
}

/** Whether a page shows the settings sidebar. */
export const inSettings = (page: string) => settingsNavOf(page) !== null;

const keyAfter = (prefix: string, page: string) =>
  page.startsWith(prefix) ? page.slice(prefix.length) : null;

/** What the shown page is, as the window's parts branch on it. */
export interface PageView {
  /** The page's id. */
  id: string;
  /** The issue whose tab shows. */
  activeIssue: string | null;
  /** The epic a sidebar row shows in place. */
  epicKey: string | null;
  /** The issue the page is about: its tab, or an epic in place. */
  pageIssue: string | null;
  projectKey: string | null;
  /** The release a release page shows, by `releaseKey` (`#4.2`). */
  releaseKey: string | null;
  /** A list whose right panel shows the open issue. */
  issuesPage: boolean;
  /** `pageIssue` is an epic. */
  epicPage: boolean;
  /** The Search page's query (`search:diagram`): '' empty, null another page. */
  searchQuery: string | null;
  /** The Settings section shown (`settings:jira`); null for another page. */
  settingsSection: SettingsSectionId | null;
  /** The settings sidebar's row lit (`settingsNavOf`); null outside Settings. */
  settingsNav: SettingsNavId | null;
}

/** `typeOf`: a tab's stored issue type, which tells its epic pages. */
export function pageView(
  id: string,
  typeOf: (key: string) => string | undefined,
): PageView {
  const activeIssue = issueOfPage(id);
  const epicKey = keyAfter(EPIC_PAGE, id);
  const projectKey = keyAfter(PROJECT_PAGE, id);
  const release = keyAfter(RELEASE_PAGE, id) || null;
  return {
    id,
    activeIssue,
    epicKey,
    pageIssue: activeIssue ?? epicKey,
    projectKey,
    releaseKey: release,
    issuesPage:
      id === 'my-work' ||
      id === 'triage' ||
      id === 'releases' ||
      projectKey !== null ||
      release !== null,
    epicPage:
      epicKey !== null ||
      (activeIssue !== null && issueTypeKind(typeOf(activeIssue)) === 'epic'),
    searchQuery: searchQueryOfPage(id),
    settingsSection: settingsSectionOf(id),
    settingsNav: settingsNavOf(id),
  };
}

/**
 * How a page shares the window with its right side (docs/ui-structure.md ›
 * Page layouts). The right side has one rule: a peek while one is open,
 * else what the layout gives it, else closed. Never a switch.
 * - `split`: the selected item is the right side; nothing selected draws
 *   the empty panel. Its toggle (⌘I) hides it, kept per page.
 * - `page`: the page's own details rail, toggled (⌘I); a peek covers it
 *   (the Timesheet's time: Space peeks at its entry's issue, `peekListView`).
 * - `list`: nothing, until a peek.
 */
export type PageLayout = 'split' | 'page' | 'list';

/** Each fixed page's layout; a page by key (an issue, epic, project, release) is `page`. */
const PAGE_LAYOUTS: Readonly<Record<string, PageLayout>> = {
  inbox: 'split',
  triage: 'split',
  timesheet: 'page',
  errors: 'split',
  captures: 'split',
  rules: 'split',
  skills: 'split',
  playbooks: 'split',
  releases: 'page',
  activity: 'page',
  // The Activity page on its Standup view: its cards, and a peek.
  standup: 'list',
  // The chat alone, full page: nothing beside it.
  assistant: 'list',
  'my-work': 'list',
};

/** The Timesheet's issue cursor: its selected worklog's or draft's issue. */
export const WEEK_CURSOR_VIEW = 'week';

export function pageLayout(page: PageView): PageLayout {
  // An issue's page keeps its Details beside it; an epic's, a project's and
  // a release's are lists (their filter bar's pinned pills and tools): the
  // right side is for the issue picked from them.
  if (page.pageIssue && !page.epicPage) return 'page';
  if (page.pageIssue || page.projectKey || page.releaseKey) return 'list';
  // Search, and a page that's gone: nothing beside it.
  return PAGE_LAYOUTS[page.id] ?? 'list';
}

/**
 * A page layout's rail, by kind: each kind keeps whether it is open. A peek
 * covers Activity's (the picked dot's signals, drilled into), the
 * Timesheet's (its time, under the selected entry's issue) and the Releases
 * page's (its releases by role, under the row's issue).
 */
export type RailKind = 'issue' | 'activity' | 'timesheet' | 'releases';

export function railKind(page: PageView): RailKind | null {
  if (pageLayout(page) !== 'page') return null;
  if (page.pageIssue) return 'issue';
  return page.id as RailKind;
}

/**
 * The list a peek follows on this page: the issue cursor's view its rows
 * set. Null: no list of issues to peek from here (a split page's item is
 * already shown; Search peeks its own cursor; the Releases page's calendar
 * draws releases only). `viewLayout`: the page's view's layout (store
 * `views`), list, board, timeline or calendar.
 */
export function peekListView(
  page: PageView,
  viewLayout?: string,
): string | null {
  // The Timesheet's side is its month: Space peeks at the selected entry's issue.
  if (page.id === 'timesheet') return WEEK_CURSOR_VIEW;
  if (pageLayout(page) === 'split' || page.searchQuery !== null) return null;
  if (page.id === 'releases' && viewLayout === 'calendar') return null;
  if (page.pageIssue) return page.epicPage ? epicPage(page.pageIssue) : null;
  return page.issuesPage || activityViewOf(page.id)
    ? listViewOf(page.id)
    : null;
}

/**
 * Which remembered width the right panel uses: an issue page's rail is
 * narrower than a detail panel.
 */
export function panelWidthKind(page: PageView) {
  return page.pageIssue && !page.epicPage ? 'issue' : 'detail';
}

/** The Assistant's own pages: they close when the model goes. */
export const isAssistantPage = (id: string) =>
  id === 'assistant' || id === 'skills';

/** The pages a window draws by their id alone. */
const FIXED_PAGES = new Set([
  'inbox',
  'my-work',
  'timesheet',
  'activity',
  // The Activity page on its Standup view: a page of its own, so a tab keeps it.
  'standup',
  'rules',
  'skills',
  'playbooks',
  'assistant',
  'triage',
  'releases',
  'errors',
  'captures',
]);

// Pages that moved: Notifications is Inbox, Flow is Rules, Recipes are
// Skills. Any other page no window draws opens Inbox too.
export function currentPage(page: string): string {
  const moved = page
    .replace(/^(notifications|needs-me)$/, 'inbox')
    .replace(/^week$/, 'timesheet')
    .replace(/^flow$/, 'rules')
    .replace(/^recipes$/, 'skills');
  // A section that moved opens where it went.
  const section = settingsSectionOf(moved);
  if (section) return settingsPage(section);
  const drawn =
    FIXED_PAGES.has(moved) ||
    issueOfPage(moved) !== null ||
    keyAfter(EPIC_PAGE, moved) !== null ||
    keyAfter(PROJECT_PAGE, moved) !== null ||
    !!keyAfter(RELEASE_PAGE, moved) ||
    searchQueryOfPage(moved) !== null;
  return drawn ? moved : 'inbox';
}

/** Triage keeps an issue until someone has it or an epic holds it. */
export const untaken = (issue: Issue) =>
  !issue.assigneeId && !issue.epic && !issue.parent;

/** New issue goes in the shown issue's project; a new one's key names none. */
export const projectOfShown = (shown: string | null | undefined) =>
  shown && !isNewIssueKey(shown) ? issueKeyProject(shown) : undefined;

export const TRIAGE_EMPTY = {
  title: 'Nothing to pick up',
  detail: 'Open issues nobody has and no epic holds show up here.',
};

/** Triage with nothing in it: there's nothing to pick up, or no projects read yet. */
export const triageEmpty = (projects: readonly string[]) =>
  projects.length > 0
    ? TRIAGE_EMPTY
    : {
        title: 'No projects yet',
        detail: 'Relay lists the projects you can browse once Jira answers.',
      };

/** A project's page with nothing in it. */
export const PROJECT_EMPTY = {
  title: 'No issues in this project',
  detail:
    'New issue in the header adds one; issues added in Jira show up here too.',
};

/** The Releases page with nothing in it. */
export const RELEASES_EMPTY = {
  title: 'No releases yet',
  detail:
    'Each release line’s shipped, current and next version show up here, with their issues.',
};

/** A release's page with nothing in it. */
export const RELEASE_EMPTY = {
  title: 'No issues in this release',
  detail:
    'Issues whose fix version is this release, in any project, show up here.',
};

/** An epic's page with no issues in it. */
export const EPIC_EMPTY = {
  title: 'No issues in this epic',
  detail:
    'New issue in the header adds one; issues added in Jira show up here too.',
};

/**
 * What the Assistant's chat is about: what the page has selected. An
 * issue (its page, My work's row, an epic's selected issue), an epic (its
 * page with nothing selected), a project (its page with nothing selected;
 * `key` is `projectScope`'s), an Inbox item (its issue) or a rule (the
 * Rules page's open rule; `key` is `ruleScope`'s, never an issue key).
 * A following chat switches with the selection; a pinned one asks.
 */
export type AssistantScope =
  | { kind: 'issue'; key: string }
  | { kind: 'epic'; key: string }
  | { kind: 'project'; key: string; projectKey: string }
  | { kind: 'inboxItem'; key: string; itemId: string }
  | { kind: 'rule'; key: string; ruleId: string };

/** A project as a chat's scope. */
export const projectScope = (projectKey: string): AssistantScope => ({
  kind: 'project',
  key: `project:${projectKey}`,
  projectKey,
});

/** The Rules page's open rule as a chat's scope. */
export const ruleScope = (ruleId: string): AssistantScope => ({
  kind: 'rule',
  key: `rule:${ruleId}`,
  ruleId,
});

/** The scope a scope key names (`PAY-12`, `project:PAY`, `rule:id`). */
export function scopeOfKey(key: string, epic = false): AssistantScope {
  if (key.startsWith('project:')) return projectScope(key.slice(8));
  if (key.startsWith('rule:')) return ruleScope(key.slice(5));
  return { kind: epic ? 'epic' : 'issue', key };
}

/** The issue a scope is about; none for a project or a rule. */
export const scopeIssueOf = (scope: AssistantScope | null) =>
  scope && scope.kind !== 'rule' && scope.kind !== 'project'
    ? scope.key
    : undefined;

/** What the page has selected. */
export interface PageSelection {
  /** The issue a list's panel shows, on this page. */
  listIssue: string | null;
  /** The issue selected on an epic's page. */
  epicIssue: string | null;
  /** Inbox's open item, on Inbox. */
  inboxItem?: InboxItem;
  /** The Rules page's open rule. */
  openRule?: string | null;
}

/** What the side panel's Assistant is about: the page's selection. */
export function pageScope(
  page: PageView,
  { listIssue, epicIssue, inboxItem, openRule }: PageSelection,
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
  if (page.id === 'rules' && openRule) return ruleScope(openRule);
  if (page.issuesPage && listIssue) return { kind: 'issue', key: listIssue };
  return page.projectKey ? projectScope(page.projectKey) : null;
}

/**
 * The work pages, in the sidebar's order (⌘1–⌘9 are the tabs', not
 * theirs: `tabs.showAt`; G then a letter opens some, `GO_KEYS`). The Assistant shows once a model is set up. Activity,
 * a debug view, is in none: ⌘K and the Go menu open it (`nav.activity`).
 */
export const WORK_PAGES = [
  'inbox',
  'my-work',
  'triage',
  'timesheet',
  'releases',
  'assistant',
] as const;

/** The fixed pages' names and icons, as the sidebar and the tabs show them. */
export const PAGE_NAMES: Record<string, { title: string; icon: string }> = {
  inbox: { title: 'Inbox', icon: 'inbox' },
  'my-work': { title: 'My work', icon: 'my-work' },
  timesheet: { title: 'Timesheet', icon: 'calendar' },
  activity: { title: 'Activity', icon: 'history' },
  standup: { title: 'Standup', icon: 'my-work' },
  assistant: { title: 'Assistant', icon: 'sparkle' },
  rules: { title: 'Rules', icon: 'flow' },
  skills: { title: 'Skills', icon: 'skill' },
  playbooks: { title: 'Playbooks', icon: 'play' },
  triage: { title: 'Triage', icon: 'triage' },
  releases: { title: 'Releases', icon: 'release' },
  errors: { title: 'Errors', icon: 'warning' },
  captures: { title: 'Captures', icon: 'lucide:camera' },
};

/** What a page is called in a tab and in Recently viewed. */
export interface PageTitle {
  /** `Epic`, `Project`, `Release`, `Search`, an issue's key, `View` for a fixed page. */
  kind: string;
  title: string;
  /** The icon of a page that isn't an issue's (an issue shows its type). */
  icon: string;
  /** The issue the page shows, if any. */
  issueKey?: string;
}

/**
 * A page's title from its id, and the issue or project it shows when known
 * (`issue`: the stored row; `project`: the project's name).
 */
export function pageTitle(
  page: string,
  known: {
    issue?: Pick<Issue, 'summary'>;
    project?: string;
    release?: string;
  } = {},
): PageTitle {
  const fixed = PAGE_NAMES[page];
  // A page that lives in Settings: `Settings › Rules`, with its own icon.
  if (fixed && isSettingsPageId(page))
    return { kind: 'Settings', ...fixed, title: `Settings › ${fixed.title}` };
  if (fixed) return { kind: 'View', ...fixed };
  // `Settings › Jira`, with the section's icon, as Linear's tabs show it.
  const section = settingsSectionOf(page);
  if (section) {
    return {
      kind: 'Settings',
      title: `Settings › ${settingsSection(section).title}`,
      icon: SETTINGS_ICONS[section],
    };
  }
  // A search's tab is `Search: diagram`; Recently viewed keeps each query.
  const query = searchQueryOfPage(page);
  if (query !== null)
    return { kind: 'Search', title: searchPageLabel(query), icon: 'search' };
  const key = issueOfPage(page);
  if (key) {
    return {
      kind: key,
      title: known.issue?.summary || key,
      icon: 'type-task',
      issueKey: key,
    };
  }
  const epic = keyAfter(EPIC_PAGE, page);
  if (epic) {
    return {
      kind: 'Epic',
      title: known.issue?.summary || epic,
      icon: 'type-epic',
      issueKey: epic,
    };
  }
  const project = keyAfter(PROJECT_PAGE, page);
  if (project)
    return { kind: 'Project', title: known.project || project, icon: 'board' };
  const release = keyAfter(RELEASE_PAGE, page);
  if (release) {
    return {
      kind: 'Release',
      title: known.release || releaseKeyName(release),
      icon: 'release',
    };
  }
  return { kind: 'View', title: page, icon: 'list' };
}

/** The Activity page's view a page shows: Standup's or Activity's; null for another page. */
export const activityViewOf = (page: string): 'activity' | 'standup' | null =>
  page === 'activity' || page === 'standup' ? page : null;

/**
 * The list view a page's issue cursor is kept under: its id, but the
 * Standup page's list is the Activity page's (`activity`: its filters and
 * display are kept under that too).
 */
export const listViewOf = (page: string) =>
  page === 'standup' ? 'activity' : page;
