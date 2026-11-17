import { describe, expect, it } from 'vitest';
import { MockInboxIssue, MockInboxItem } from '../../test/mocks/inbox.mock';
import { MockIssue, MockIssueRef } from '../../test/mocks/models.mock';
import {
  activityViewOf,
  currentPage,
  listViewOf,
  hasSwitchedPanel,
  pageScope,
  pageView,
  panelEmpty,
  panelKind,
  panelVariant,
  panelWidthKind,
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
    expect(page('week').issuesPage).toBe(false);
  });
});

describe('the right panel', () => {
  it('shows a page with a panel of its own edge to edge', () => {
    for (const id of ['needs-me', 'my-work', 'week', 'rules', 'issue:ONE-1']) {
      expect(panelVariant(page(id))).toBe('detail');
    }
  });

  it('keeps the inset frame for a page without one', () => {
    expect(panelVariant(page('somewhere-else'))).toBe('panel');
  });

  it('gives an issue page a narrower rail than an epic page', () => {
    expect(panelWidthKind(page('issue:ONE-1', 'Story'))).toBe('issue');
    expect(panelWidthKind(page('issue:ONE-5', 'Epic'))).toBe('detail');
  });

  it('gives the Assistant page its own width', () => {
    expect(panelWidthKind(page('assistant'))).toBe('assistant');
  });

  it('switches to the Assistant only where a selection can scope it', () => {
    expect(hasSwitchedPanel(page('needs-me'))).toBe(true);
    expect(hasSwitchedPanel(page('rules'))).toBe(true);
    expect(hasSwitchedPanel(page('week'))).toBe(false);
  });
});

describe('currentPage', () => {
  it('moves pages that are gone to what replaced them', () => {
    expect(currentPage('notifications')).toBe('needs-me');
    expect(currentPage('flow')).toBe('rules');
    expect(currentPage('recipes')).toBe('skills');
    expect(currentPage('handover')).toBe('my-work');
  });

  it('opens Inbox for a page no window draws any more', () => {
    expect(currentPage('product:concept:concept:avatar')).toBe('needs-me');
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
    expect(triageEmpty([]).title).toBe('No projects followed');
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
    expect(pageScope(page('needs-me'), { ...none, inboxItem })).toEqual({
      kind: 'inboxItem',
      key: 'ONE-2',
      itemId: 'item',
    });
  });

  it('is nothing on an Inbox item without an issue', () => {
    const inboxItem = MockInboxItem();
    expect(pageScope(page('needs-me'), { ...none, inboxItem })).toBeNull();
  });

  it('is a list’s open issue, on lists only', () => {
    const selection = { ...none, listIssue: 'ONE-3' };
    expect(pageScope(page('my-work'), selection)).toEqual({
      kind: 'issue',
      key: 'ONE-3',
    });
    expect(pageScope(page('week'), selection)).toBeNull();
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

describe('panelKind', () => {
  it('names the pages whose right panel can hide', () => {
    expect(panelKind(page('my-work'))).toBe('my-work');
    expect(panelKind(page('triage'))).toBe('triage');
    expect(panelKind(page('week'))).toBe('week');
    expect(panelKind(page('activity'))).toBe('activity');
    // Every search's preview is one kind, kept like the others.
    expect(panelKind(page('search:diagram'))).toBe('search');
    expect(panelKind(page('search'))).toBe('search');
    expect(panelKind(page('project:PAY'))).toBe('project');
    expect(panelKind(page('issue:ONE-12', 'Story'))).toBe('issue');
    expect(panelKind(page('issue:ONE-5', 'Epic'))).toBe('epic');
    expect(panelKind(page('epic:ONE-5'))).toBe('epic');
  });

  it('leaves out pages whose panel is what they are about', () => {
    for (const id of ['needs-me', 'rules', 'skills', 'errors', 'assistant']) {
      expect(panelKind(page(id))).toBeNull();
    }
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

describe('panelEmpty', () => {
  const none = {
    listIssue: null,
    inboxShows: false,
    searchResult: false,
  };

  it('is empty on a list, Inbox or Search with nothing open', () => {
    for (const id of ['my-work', 'triage', 'standup', 'needs-me'])
      expect(panelEmpty(page(id), none)).toBe(true);
    expect(panelEmpty(page('search:pay'), none)).toBe(true);
  });

  it('opens with a selection', () => {
    expect(panelEmpty(page('my-work'), { ...none, listIssue: 'ONE-1' })).toBe(
      false,
    );
    expect(panelEmpty(page('needs-me'), { ...none, inboxShows: true })).toBe(
      false,
    );
    expect(
      panelEmpty(page('search:pay'), { ...none, searchResult: true }),
    ).toBe(false);
  });

  it('never is where the panel has content of its own', () => {
    for (const id of [
      'epic:ONE-5',
      'project:PAY',
      'issue:ONE-12',
      'week',
      'rules',
    ])
      expect(panelEmpty(page(id), none)).toBe(false);
  });
});
