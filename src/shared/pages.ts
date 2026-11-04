// What a window's page id says: which kind of page it is, what its right
// panel is like, and where a new window opens. Page ids are `needs-me`,
// `my-work`, `issue:ONE-12`, `epic:ONE-5`, `project:PAY`…

import type { InboxItem } from './data/inbox';
import type { Issue } from './data/models';
import { issueKeyProject } from './issue-key';
import { isNewIssueKey } from './new-issue';
import { issueOfPage } from './tabs';
import { issueTypeKind } from './workflow';

/** A sidebar Epics row: that epic's page, in place, without a tab. */
export const EPIC_PAGE = 'epic:';
export const epicPage = (key: string) => EPIC_PAGE + key;

/** A project's page (docs/plans/projects.md). */
export const PROJECT_PAGE = 'project:';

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
  /** A list whose right panel shows the open issue. */
  issuesPage: boolean;
  /** `pageIssue` is an epic. */
  epicPage: boolean;
}

/** `typeOf`: a tab's stored issue type, which tells its epic pages. */
export function pageView(
  id: string,
  typeOf: (key: string) => string | undefined,
): PageView {
  const activeIssue = issueOfPage(id);
  const epicKey = keyAfter(EPIC_PAGE, id);
  const projectKey = keyAfter(PROJECT_PAGE, id);
  return {
    id,
    activeIssue,
    epicKey,
    pageIssue: activeIssue ?? epicKey,
    projectKey,
    issuesPage: id === 'my-work' || id === 'triage' || projectKey !== null,
    epicPage:
      epicKey !== null ||
      (activeIssue !== null && issueTypeKind(typeOf(activeIssue)) === 'epic'),
  };
}

/**
 * The Product page (docs/plans/product-knowledge.md §8): Ask, the concepts
 * (one concept's page in them), the Glossary, Conflicts and one release.
 * Ids: `product`, `product:concepts`, `product:concept:concept:3ds`,
 * `product:glossary`, `product:conflicts`, `product:release:PAY:2.3.0`.
 */
export const PRODUCT_PAGE = 'product';

export type ProductSection = 'ask' | 'concepts' | 'glossary' | 'conflicts';

export interface ProductView {
  section: ProductSection;
  /** The concept shown under Concepts. */
  conceptId?: string;
  /** The release shown, across concepts (under Concepts). */
  release?: { project: string; name: string };
}

export const productPage = (section: ProductSection = 'ask') =>
  section === 'ask' ? PRODUCT_PAGE : `${PRODUCT_PAGE}:${section}`;
export const conceptPage = (id: string) => `${PRODUCT_PAGE}:concept:${id}`;
export const releasePage = (project: string, name: string) =>
  `${PRODUCT_PAGE}:release:${project}:${name}`;

/** What a Product page id shows; null for any other page. */
export function productView(id: string): ProductView | null {
  if (id === PRODUCT_PAGE) return { section: 'ask' };
  if (!id.startsWith(`${PRODUCT_PAGE}:`)) return null;
  const rest = id.slice(PRODUCT_PAGE.length + 1);
  const concept = keyAfter('concept:', rest);
  if (concept) return { section: 'concepts', conceptId: concept };
  const release = keyAfter('release:', rest);
  if (release) {
    const at = release.indexOf(':');
    return at > 0
      ? {
          section: 'concepts',
          release: {
            project: release.slice(0, at),
            name: release.slice(at + 1),
          },
        }
      : null;
  }
  return rest === 'concepts' || rest === 'glossary' || rest === 'conflicts'
    ? { section: rest }
    : null;
}

/** The sidebar row a page belongs to: every Product page is Product's. */
export const navRowOf = (id: string) => (productView(id) ? PRODUCT_PAGE : id);

/** Pages whose panel shows edge to edge; only placeholders sit in the inset frame. */
const DETAIL_PAGES = new Set([
  'needs-me',
  'week',
  'activity',
  'rules',
  'assistant',
  'recipes',
]);

/**
 * The right panel's frame. Every page with a panel of its own (an item, the
 * Timesheet's issue, the Rules page's rule editor) shows it as My work's.
 */
export function panelVariant(page: PageView): 'detail' | 'panel' {
  return DETAIL_PAGES.has(page.id) ||
    page.issuesPage ||
    page.pageIssue ||
    productView(page.id)
    ? 'detail'
    : 'panel';
}

/**
 * Which remembered width the right panel uses: an issue page's rail is
 * narrower than a detail panel, an epic's page shows its selected issue as
 * My work's does, and the Assistant page's context column has its own.
 */
export function panelWidthKind(page: PageView) {
  if (page.pageIssue && !page.epicPage) return 'issue';
  return page.id === 'assistant' ? 'assistant' : panelVariant(page);
}

/** The right panel can show the Assistant here (`SidePanelSwitchContainer`). */
export const hasSwitchedPanel = (page: PageView) =>
  !!page.pageIssue ||
  page.id === 'needs-me' ||
  page.issuesPage ||
  page.id === 'rules';

/** The Assistant's own pages: they close when the model goes. */
export const isAssistantPage = (id: string) =>
  id === 'assistant' || id === 'recipes';

// The Notifications page is gone: a window left there opens Inbox. Flow is
// now Rules.
export const currentPage = (page: string) =>
  page.replace(/^notifications$/, 'needs-me').replace(/^flow$/, 'rules');

/** Triage keeps an issue until someone has it or an epic holds it. */
export const untaken = (issue: Issue) =>
  !issue.assigneeId && !issue.epic && !issue.parent;

/** New issue goes in the shown issue's project; a new one's key names none. */
export const projectOfShown = (shown: string | null | undefined) =>
  shown && !isNewIssueKey(shown) ? issueKeyProject(shown) : undefined;

export const TRIAGE_EMPTY = {
  title: 'Nothing to pick up',
  detail:
    'Open issues in the projects you follow that nobody has and no epic holds show up here.',
};

/** Triage with nothing in it: there's nothing to pick up, or nothing followed. */
export const triageEmpty = (followed: readonly string[]) =>
  followed.length > 0
    ? TRIAGE_EMPTY
    : {
        title: 'No projects followed',
        detail:
          'Choose the projects whose new work you want to see with ⌘K › Run Setup….',
      };

/** A project's page with nothing in it. */
/** A project's page with nothing in it. */
export const PROJECT_EMPTY = {
  title: 'No issues in this project',
  detail: 'Issues created in it in Jira show up here.',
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
