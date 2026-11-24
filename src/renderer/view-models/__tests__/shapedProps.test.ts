import { describe, expect, it } from 'vitest';
import {
  columnMarker,
  DEFAULT_COLUMNS,
  EPIC_COLUMNS,
} from '../../../shared/workflow';
import { viewModeOptions } from '../issuesView';
import { monthDayLabel, monthWeekdays } from '../monthCalendar';
import { importChecklistView } from '../skillsPage';
import { stripGroups, type StripTabView } from '../tabStrip';

// What presenters used to decide, decided here.

describe('viewModeOptions', () => {
  it('offers Timeline and Calendar only where the view has them', () => {
    const values = (offers: { timeline?: boolean; calendar?: boolean }) =>
      viewModeOptions(offers).map((option) => option.value);
    expect(values({})).toEqual(['list', 'board']);
    expect(values({ timeline: true, calendar: true })).toEqual([
      'list',
      'board',
      'timeline',
      'calendar',
    ]);
  });
});

describe('importChecklistView', () => {
  it('counts what it imports and never ticks what is already here', () => {
    const view = importChecklistView(
      [
        { id: 'a', name: 'A', state: 'new', checked: true },
        { id: 'b', name: 'B', state: 'unchanged', checked: true },
      ],
      ['rule', 'rules'],
    );
    expect(view.applyLabel).toBe('Import 1 rule');
    expect(view.canApply).toBe(true);
    expect(view.rows.map((row) => [row.ticked, row.stateLabel])).toEqual([
      [true, 'new'],
      [false, 'already here'],
    ]);
    expect(view.rows[1]?.disabledTitle).toBe('The same rule is already here.');
  });

  it('can’t import nothing', () => {
    const view = importChecklistView([], ['skill', 'skills']);
    expect(view.canApply).toBe(false);
    expect(view.emptyText).toBe('This file has no skills.');
  });
});

describe('stripGroups', () => {
  it('puts the pinned tabs first, apart', () => {
    const tab = (id: string, pinned: boolean) =>
      ({ id, pinned }) as unknown as StripTabView;
    const groups = stripGroups([tab('a', false), tab('b', true)]);
    expect(groups.pinned.map((one) => one.id)).toEqual(['b']);
    expect(groups.tabs.map((one) => one.id)).toEqual(['a']);
  });
});

describe('columnMarker', () => {
  it('marks a status group with its status icon, Blocked with its dot', () => {
    expect(columnMarker(DEFAULT_COLUMNS[0]!)).toEqual({
      kind: 'status',
      status: 'todo',
    });
    const blocked = EPIC_COLUMNS.find((column) => column.id === 'blocked')!;
    expect(columnMarker(blocked)).toEqual({ kind: 'dot', tone: 'bad' });
  });
});

describe('the month grid', () => {
  it('names seven weekdays from its first day, and the 1st with its month', () => {
    expect(monthWeekdays('2026-11-02')).toHaveLength(7);
    expect(monthDayLabel(new Date(2026, 10, 13))).toBe('13');
    expect(monthDayLabel(new Date(2026, 11, 1))).not.toBe('1');
  });
});
