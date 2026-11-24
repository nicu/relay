import { describe, expect, it } from 'vitest';
import { mergePlace, normalizePlace } from '../place';
import {
  changeView,
  normalizeViewStates,
  toggleFold,
  viewFilter,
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
