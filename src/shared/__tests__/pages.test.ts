import { describe, expect, it } from 'vitest';
import { MockInboxIssue, MockInboxItem } from '../../test/mocks/inbox.mock';
import { KEYMAP } from '../keymap';
import { MockIssue, MockIssueRef } from '../../test/mocks/models.mock';
import {
  activityViewOf,
  currentPage,
  listViewOf,
  pageLayout,
  pageScope,
  pageView,
  panelWidthKind,
  peekListView,
  railKind,
  WORK_PAGES,
  pageTitle,
  releasePage,
  settingsNavOf,
  settingsSectionOf,
  PROJECT_EMPTY,
  projectOfShown,
  triageEmpty,
  TRIAGE_EMPTY,
  untaken,
} from '../pages';

const page = (id: string, type?: string) => pageView(id, () => type);

describe('pageView', () => {
  it('reads an issue tab', () => {
    expect(page('issue:ONE-12', 'Story')).toMatchObject({
      activeIssue: 'ONE-12',
      pageIssue: 'ONE-12',
      epicPage: false,
    });
  });

  it('tells a tab holding an epic by its stored type', () => {
    expect(page('issue:ONE-5', 'Epic').epicPage).toBe(true);
  });

  it('shows an epic in place without a tab', () => {
    expect(page('epic:ONE-5')).toMatchObject({
      activeIssue: null,
      epicKey: 'ONE-5',
      pageIssue: 'ONE-5',
      epicPage: true,
    });
  });

  it('counts My work, Triage and a project as lists with a panel', () => {
    expect(page('my-work').issuesPage).toBe(true);
    expect(page('triage').issuesPage).toBe(true);
    expect(page('project:PAY')).toMatchObject({
      issuesPage: true,
      projectKey: 'PAY',
    });
    expect(page('timesheet').issuesPage).toBe(false);
  });
});

describe('the right side', () => {
  it('lays out each page one of three ways', () => {
    for (const id of [
      'inbox',
      'triage',
      'errors',
      'captures',
      'rules',
      'skills',
      'playbooks',
    ])
      expect(pageLayout(page(id)), id).toBe('split');
    for (const view of [
      page('issue:ONE-12', 'Story'),
      page('activity'),
      page('timesheet'),
      page('releases'),
    ])
      expect(pageLayout(view), view.id).toBe('page');
    // Their details are in the page: the right side is the peek's.
    for (const view of [
      page('my-work'),
      // The Assistant: the chat alone, full page.
      page('assistant'),
      page('search:diagram'),
      page('search'),
      page('gone-page'),
      page('issue:ONE-5', 'Epic'),
      page('epic:ONE-5'),
      page('project:PAY'),
      page('release:#4.2'),
      page('standup'),
    ])
      expect(pageLayout(view), view.id).toBe('list');
  });

  it('gives a rail to a page layout that has one, each kind its own', () => {
    expect(railKind(page('issue:ONE-12', 'Story'))).toBe('issue');
    expect(railKind(page('activity'))).toBe('activity');
    expect(railKind(page('assistant'))).toBeNull();
    // The Timesheet's time: hidden and shown as a rail is, a peek over it.
    expect(railKind(page('timesheet'))).toBe('timesheet');
    // Releases' by role: a peek over it.
    expect(railKind(page('releases'))).toBe('releases');
    // Split and list pages have no rail: an epic's, a project's and a
    // release's details are in the page; Standup only peeks.
    for (const id of [
      'inbox',
      'my-work',
      'search',
      'epic:ONE-5',
      'project:PAY',
      'release:#4.2',
      'standup',
    ])
      expect(railKind(page(id)), id).toBeNull();
  });

  it('peeks from the list a page’s rows set, never on a split page', () => {
    expect(peekListView(page('my-work'))).toBe('my-work');
    expect(peekListView(page('epic:ONE-5'))).toBe('epic:ONE-5');
    expect(peekListView(page('issue:ONE-5', 'Epic'))).toBe('epic:ONE-5');
    expect(peekListView(page('release:#4.2'))).toBe('release:#4.2');
    expect(peekListView(page('releases'))).toBe('releases');
    // Its calendar draws releases only: nothing to peek at (its rail stays).
    expect(peekListView(page('releases'), 'calendar')).toBeNull();
    expect(peekListView(page('standup'))).toBe('activity');
    // The Timesheet's side is its month's time: the peek is its entry's issue.
    expect(peekListView(page('timesheet'))).toBe('week');
    for (const view of [
      page('triage'),
      page('inbox'),
      page('issue:ONE-12', 'Story'),
      page('search:diagram'),
    ])
      expect(peekListView(view), view.id).toBeNull();
  });

  it('keeps a width per kind: an issue’s rail, a detail panel', () => {
    expect(panelWidthKind(page('issue:ONE-1', 'Story'))).toBe('issue');
    expect(panelWidthKind(page('issue:ONE-5', 'Epic'))).toBe('detail');
    expect(panelWidthKind(page('inbox'))).toBe('detail');
  });
});

describe('the sidebar’s pages', () => {
  it('are the work pages in order', () => {
    expect(WORK_PAGES).toEqual([
      'inbox',
      'my-work',
      'triage',
      'timesheet',
      'releases',
      'assistant',
    ]);
  });

  it('open with ⌘1–9 in that order, and nothing else does', () => {
    const nav: Record<(typeof WORK_PAGES)[number], keyof typeof KEYMAP> = {
      inbox: 'nav.inbox',
      'my-work': 'nav.myWork',
      triage: 'nav.triage',
      timesheet: 'nav.timesheet',
      releases: 'nav.releases',
      assistant: 'nav.assistant',
    };
    WORK_PAGES.forEach((id, i) =>
      expect(KEYMAP[nav[id]], id).toBe(`Mod+${i + 1}`),
    );
    const numbered = Object.entries(KEYMAP).filter(([, keys]) =>
      /^Mod\+[1-9]$/.test(keys ?? ''),
    );
    expect(numbered).toHaveLength(WORK_PAGES.length);
  });
});

describe('currentPage', () => {
  it('moves pages that are gone to what replaced them', () => {
    expect(currentPage('notifications')).toBe('inbox');
    expect(currentPage('needs-me')).toBe('inbox');
    expect(currentPage('week')).toBe('timesheet');
    expect(currentPage('flow')).toBe('rules');
    expect(currentPage('recipes')).toBe('skills');
    expect(currentPage('handover')).toBe('inbox');
  });

  it('opens Inbox for a page no window draws any more', () => {
    expect(currentPage('product:concept:concept:avatar')).toBe('inbox');
  });

  it('leaves the rest', () => {
    for (const page of [
      'issue:ONE-12',
      'epic:ONE-5',
      'project:PAY',
      'my-work',
      'assistant',
    ]) {
      expect(currentPage(page)).toBe(page);
    }
  });
});

describe('untaken', () => {
  const free = MockIssue({
    assigneeId: undefined,
    epic: undefined,
    parent: undefined,
  });

  it('keeps an issue nobody has and no epic holds', () => {
    expect(untaken(free)).toBe(true);
  });

  it('lets go of one assigned or in an epic', () => {
    expect(untaken({ ...free, assigneeId: 'ana' })).toBe(false);
    expect(untaken({ ...free, epic: MockIssueRef() })).toBe(false);
  });
});

describe('projectOfShown', () => {
  it('takes the project from a Jira key', () => {
    expect(projectOfShown('PAY-12')).toBe('PAY');
  });

  it('has none without an issue', () => {
    expect(projectOfShown(null)).toBeUndefined();
  });
});

describe('empty pages', () => {
  it('says why Triage is empty', () => {
    expect(triageEmpty(['PAY'])).toBe(TRIAGE_EMPTY);
    expect(triageEmpty([]).title).toBe('No projects yet');
  });

  it('says a project has nothing in it', () => {
    expect(PROJECT_EMPTY.title).toBe('No issues in this project');
  });
});

const none = { listIssue: null, epicIssue: null };

describe('pageScope', () => {
  it('is an issue page’s issue', () => {
    expect(pageScope(page('issue:ONE-1', 'Story'), none)).toEqual({
      kind: 'issue',
      key: 'ONE-1',
    });
  });

  it('is the epic until an issue is selected on its page', () => {
    const epic = page('epic:ONE-5');
    expect(pageScope(epic, none)).toEqual({ kind: 'epic', key: 'ONE-5' });
    expect(pageScope(epic, { ...none, epicIssue: 'ONE-6' })).toEqual({
      kind: 'issue',
      key: 'ONE-6',
    });
  });

  it('is Inbox’s open item, by its issue', () => {
    const inboxItem = MockInboxItem({
      id: 'item',
      issue: MockInboxIssue({ key: 'ONE-2' }),
    });
    expect(pageScope(page('inbox'), { ...none, inboxItem })).toEqual({
      kind: 'inboxItem',
      key: 'ONE-2',
      itemId: 'item',
    });
  });

  it('is nothing on an Inbox item without an issue', () => {
    const inboxItem = MockInboxItem();
    expect(pageScope(page('inbox'), { ...none, inboxItem })).toBeNull();
  });

  it('is a list’s open issue, on lists only', () => {
    const selection = { ...none, listIssue: 'ONE-3' };
    expect(pageScope(page('my-work'), selection)).toEqual({
      kind: 'issue',
      key: 'ONE-3',
    });
    expect(pageScope(page('timesheet'), selection)).toBeNull();
  });

  it('is a project with nothing selected on its page, and the open rule', () => {
    expect(pageScope(page('project:ONE'), none)).toEqual({
      kind: 'project',
      key: 'project:ONE',
      projectKey: 'ONE',
    });
    expect(pageScope(page('rules'), { ...none, openRule: 'r1' })).toEqual({
      kind: 'rule',
      key: 'rule:r1',
      ruleId: 'r1',
    });
  });
});

describe('Standup', () => {
  it('is a page drawn on its own, its list the Activity page’s', () => {
    expect(currentPage('standup')).toBe('standup');
    expect(activityViewOf('standup')).toBe('standup');
    expect(listViewOf('standup')).toBe('activity');
    expect(listViewOf('my-work')).toBe('my-work');
  });
});

describe('a release’s page', () => {
  it('is one page however the release is spelled, a list with its details in it', () => {
    expect(releasePage('v4.2.0')).toBe('release:#4.2');
    expect(releasePage('4.2')).toBe('release:#4.2');
    const view = page('release:#4.2');
    expect(view).toMatchObject({ releaseKey: '#4.2', issuesPage: true });
    expect(railKind(view)).toBeNull();
    expect(pageLayout(view)).toBe('list');
    expect(currentPage('release:#4.2')).toBe('release:#4.2');
    expect(currentPage('release:')).toBe('inbox');
  });

  it('is titled with its name, its issues’ spelling once known', () => {
    expect(pageTitle('release:#4.2')).toMatchObject({
      kind: 'Release',
      title: '4.2',
      icon: 'release',
    });
    expect(pageTitle('release:BE - 3.8.0').title).toBe('BE - 3.8.0');
  });
});

describe('a settings page', () => {
  it('is a section by id, a moved one where it went', () => {
    expect(settingsSectionOf('settings:jira')).toBe('jira');
    expect(settingsSectionOf('settings:integrations')).toBe('access');
    expect(settingsSectionOf('settings:nothing')).toBe('general');
    expect(settingsSectionOf('inbox')).toBeNull();
    expect(currentPage('settings:integrations')).toBe('settings:access');
    expect(pageView('settings:jira', () => undefined).settingsSection).toBe(
      'jira',
    );
  });

  it('is named after its section in its tab', () => {
    expect(pageTitle('settings:jira')).toEqual({
      kind: 'Settings',
      title: 'Settings › Jira',
      icon: 'sync',
    });
  });

  it('lights its sidebar row: Rules and Errors as themselves', () => {
    // Licenses is a page of its own, off the nav: nothing else lit.
    expect(settingsNavOf('settings:licenses')).toBe('licenses');
    expect(settingsNavOf('settings:model')).toBe('model');
    expect(settingsNavOf('rules')).toBe('rules');
    expect(settingsNavOf('errors')).toBe('errors');
    // Standup is My work's: the app's sidebar.
    expect(settingsNavOf('standup')).toBeNull();
    expect(settingsNavOf('inbox')).toBeNull();
    expect(pageView('captures', () => undefined).settingsNav).toBe('captures');
  });

  it('names a page that lives in Settings as one, with its own icon', () => {
    expect(pageTitle('rules')).toMatchObject({
      kind: 'Settings',
      title: 'Settings › Rules',
    });
    expect(pageTitle('inbox')).toMatchObject({ kind: 'View', title: 'Inbox' });
  });
});
