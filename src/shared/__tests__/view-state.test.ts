import { describe, expect, it } from 'vitest';
import { mergePlace, normalizePlace } from '../place';
import {
  changeView,
  changeViewOrKind,
  layoutOf,
  normalizeViewStates,
  shareKindLayouts,
  toggleFold,
  viewFilter,
  viewKind,
} from '../view-state';

describe('view state', () => {
  it('keeps only what it knows, and drops views with nothing kept', () => {
    expect(
      normalizeViewStates({
        rules: { filter: 'hide', layout: 'grid', folded: ['a', 1, 'a'] },
        empty: { filter: '' },
        bad: 3,
      }),
    ).toEqual({ rules: { filter: 'hide', folded: ['a'] } });
  });

  it('changes one view, leaving the rest', () => {
    const states = changeView({ inbox: { filter: 'unread' } }, 'my-work', {
      layout: 'board',
    });
    expect(states).toEqual({
      inbox: { filter: 'unread' },
      'my-work': { layout: 'board' },
    });
  });

  it('drops a part set to undefined, and the view once it is empty', () => {
    expect(
      changeView({ inbox: { filter: 'unread' } }, 'inbox', {
        filter: undefined,
      }),
    ).toEqual({});
  });

  it('folds a group, then unfolds it again', () => {
    const folded = toggleFold({}, 'inbox', 'Done');
    expect(folded.inbox.folded).toEqual(['Done']);
    expect(toggleFold(folded, 'inbox', 'Done')).toEqual({});
  });

  it('reads a filter, else the first choice', () => {
    const choices = ['all', 'unread'] as const;
    expect(viewFilter({ inbox: { filter: 'unread' } }, 'inbox', choices)).toBe(
      'unread',
    );
    expect(viewFilter({ inbox: { filter: 'gone' } }, 'inbox', choices)).toBe(
      'all',
    );
  });
});

describe('the list pages kept for the next launch', () => {
  it('merges by page, and a null forgets one', () => {
    const place = mergePlace(
      { page: 'rules', lists: { rules: 'r1', errors: '7' } },
      { lists: { rules: 'r2', errors: null, skills: 's1' } },
    );
    expect(place.lists).toEqual({ rules: 'r2', skills: 's1' });
    expect(place.page).toBe('rules');
  });

  it('reads them back from what was stored', () => {
    expect(
      normalizePlace({ page: 'rules', lists: { rules: 'r1', bad: 3 } })?.lists,
    ).toEqual({ rules: 'r1' });
  });
});

describe('a kind of page', () => {
  it('shares its key: every epic, project and release, nothing else', () => {
    expect(viewKind('epic:ONE-5')).toBe('epic:*');
    expect(viewKind('project:PAY')).toBe('project:*');
    expect(viewKind('release:#4.2')).toBe('release:*');
    expect(viewKind('releases')).toBe('releases');
    expect(viewKind('my-work')).toBe('my-work');
  });

  it('shares a layout, and keeps folds and filters per page', () => {
    const states = changeViewOrKind({}, 'epic:ONE-5', {
      layout: 'board',
      folded: ['done'],
    });
    expect(states).toEqual({
      'epic:*': { layout: 'board' },
      'epic:ONE-5': { folded: ['done'] },
    });
    expect(layoutOf(states, 'epic:ONE-9')).toBe('board');
    expect(layoutOf(states, 'project:PAY')).toBeUndefined();
    expect(changeViewOrKind({}, 'inbox', { layout: 'list' })).toEqual({
      inbox: { layout: 'list' },
    });
  });

  it("takes its pages' last stored layout, which they no longer keep", () => {
    expect(
      shareKindLayouts({
        'epic:ONE-1': { layout: 'timeline', folded: ['a'] },
        'epic:ONE-2': { layout: 'board' },
        'project:PAY': { layout: 'list' },
        'project:*': { layout: 'board' },
        inbox: { filter: 'unread' },
      }),
    ).toEqual({
      'epic:ONE-1': { folded: ['a'] },
      'epic:*': { layout: 'board' },
      'project:*': { layout: 'board' },
      inbox: { filter: 'unread' },
    });
  });
});
