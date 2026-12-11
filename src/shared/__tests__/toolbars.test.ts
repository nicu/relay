import { describe, expect, it } from 'vitest';
import { MODULES_ALL, MODULES_CORE } from '../modules';
import {
  readToolbars,
  TOOLBARS_DEFAULT,
  toolbarItems,
  toolbarsOf,
  toolbarWithHidden,
} from '../toolbars';

const page = (id: string, extra = {}) => ({
  id,
  issuesPage: false,
  epicPage: false,
  activeIssue: null,
  searchQuery: null,
  ...extra,
});

describe('toolbars', () => {
  it('starts with an issue’s Attach, Copy link and Open in browser in its ⋯, as Linear’s', () => {
    expect(TOOLBARS_DEFAULT.issue).toEqual([
      'attach',
      'copyLink',
      'openInBrowser',
    ]);
    expect(TOOLBARS_DEFAULT.issues).toEqual([]);
  });

  it('keeps a stored choice to known controls, and the default where none', () => {
    expect(
      readToolbars({ issue: ['pin', 'gone'], inbox: 'oops' }, TOOLBARS_DEFAULT),
    ).toEqual({ ...TOOLBARS_DEFAULT, issue: ['pin'] });
  });

  it('hides and shows controls without repeating one', () => {
    expect(toolbarWithHidden(['attach'], ['attach', 'pin'], true)).toEqual([
      'attach',
      'pin',
    ]);
    expect(toolbarWithHidden(['attach', 'pin'], ['pin'], false)).toEqual([
      'attach',
    ]);
  });

  it('lists a feature’s control only while it’s on', () => {
    const ids = (modules = MODULES_CORE) =>
      toolbarItems('inbox', modules).map((item) => item.id);
    expect(ids()).toEqual(['display', 'filter']);
    expect(ids(MODULES_ALL)).toEqual(['rules', 'display', 'filter']);
  });

  it('gives each page its own toolbar first, then the issue it shows', () => {
    expect(toolbarsOf(page('inbox'))).toEqual(['inbox', 'issue']);
    expect(toolbarsOf(page('my-work', { issuesPage: true }))).toEqual([
      'issues',
      'issue',
    ]);
    expect(
      toolbarsOf(page('epic:NW-1', { epicPage: true, activeIssue: null })),
    ).toEqual(['issue', 'issues']);
    expect(toolbarsOf(page('issue:NW-2', { activeIssue: 'NW-2' }))).toEqual([
      'issue',
    ]);
    expect(toolbarsOf(page('settings:general'))).toEqual([]);
  });
});
