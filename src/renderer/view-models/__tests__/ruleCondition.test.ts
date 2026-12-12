import { describe, expect, it, vi } from 'vitest';
import type { ConditionRow } from '../../../shared/rules/model';
import {
  conditionPicker,
  conditionValueView,
  conditionWarnings,
  valueMarks,
} from '../ruleCondition';

const context = (onValue = vi.fn()) => ({
  workdayHours: 7.5,
  open: false,
  autoFocus: false,
  onOpen: vi.fn(),
  onIssues: vi.fn(),
  onValue,
});

const picker = {
  choices: [],
  loading: false,
  rules: [],
  platform: 'macos' as const,
};

const qa = {
  id: '1',
  name: 'QA',
  category: 'indeterminate' as const,
  ids: ['1'],
  projects: ['PAY'],
};

describe('conditionValueView', () => {
  const logged: ConditionRow = {
    field: 'loggedTime',
    op: 'moreThan',
    value: 8,
  };

  it('shows no value for an operator that needs none', () => {
    const row: ConditionRow = { field: 'assignee', op: 'isEmpty', value: null };
    expect(conditionValueView(row, context())).toEqual({ mode: 'none' });
  });

  it('opens Testing instructions’ field and template in its picker', () => {
    const row: ConditionRow = {
      field: 'testInstructions',
      op: 'isEmpty',
      value: null,
    };
    expect(conditionValueView(row, context())).toMatchObject({
      mode: 'picker',
      text: 'Field and template…',
      open: false,
    });
  });

  it('opens the # menu for Issue is, never a popover', () => {
    const row: ConditionRow = { field: 'issue', op: 'is', value: ['PAY-1'] };
    const handlers = context();
    expect(conditionValueView(row, handlers)).toMatchObject({
      mode: 'picker',
      open: false,
      onOpen: handlers.onIssues,
    });
  });

  it('clears a number that stopped being one, while typing', () => {
    const onValue = vi.fn();
    const view = conditionValueView(logged, context(onValue));
    if (view.mode !== 'number') throw new Error(view.mode);
    expect(view).toMatchObject({ text: '8', suffix: 'h' });
    view.onChange('12');
    expect(onValue).toHaveBeenLastCalledWith(12, true);
    view.onChange('  ');
    expect(onValue).toHaveBeenLastCalledWith(null, true);
  });

  it('turns a working day into its hours on click', () => {
    const onValue = vi.fn();
    const view = conditionValueView(
      { ...logged, value: 'workday' },
      context(onValue),
    );
    if (view.mode !== 'toggle') throw new Error(view.mode);
    view.onToggle();
    expect(onValue).toHaveBeenCalledWith(7.5);
  });
});

describe('conditionWarnings', () => {
  const row = (name: string, id = '1'): ConditionRow => ({
    field: 'status',
    op: 'is',
    value: [{ id, name }],
  });
  const known = {
    current: new Map([['1', 'In QA']]),
    names: new Set(['in qa']),
    settled: true,
  };

  it('offers to update a renamed status', () => {
    const onValue = vi.fn();
    const [warning] = conditionWarnings(row('QA'), known, onValue);
    expect(warning.text).toBe('“QA” is now called “In QA”.');
    warning.onAction?.();
    expect(onValue).toHaveBeenCalledWith([{ id: '1', name: 'In QA' }]);
  });

  it('says so when the site lacks a status', () => {
    expect(conditionWarnings(row('Gone', '9'), known, vi.fn())).toEqual([
      { text: '“Gone” isn’t a status on this site.' },
    ]);
  });

  it('stays quiet until the statuses are read', () => {
    expect(
      conditionWarnings(
        row('Gone', '9'),
        { ...known, settled: false },
        vi.fn(),
      ),
    ).toEqual([]);
  });

  it('only looks at status rows', () => {
    const assignee: ConditionRow = { field: 'assignee', op: 'is', value: [] };
    expect(conditionWarnings(assignee, known, vi.fn())).toEqual([]);
  });
});

describe('conditionPicker', () => {
  it('adds and removes a status', () => {
    const row: ConditionRow = { field: 'status', op: 'is', value: [] };
    const view = conditionPicker(row, { ...picker, choices: [qa] });
    expect(view.statuses).toBe(true);
    expect(view.toggle('qa')).toEqual([{ id: '1', name: 'QA' }]);
    const picked = conditionPicker(
      { ...row, value: [{ id: '1', name: 'QA' }] },
      { ...picker, choices: [qa] },
    );
    expect(picked.toggle('qa')).toEqual([]);
  });

  it('says when statuses are still loading', () => {
    const row: ConditionRow = { field: 'status', op: 'is', value: [] };
    expect(conditionPicker(row, { ...picker, loading: true }).empty).toBe(
      'Loading statuses…',
    );
  });

  it('adds a typed account once, keeping blank text in the field', () => {
    const row: ConditionRow = {
      field: 'assignee',
      op: 'is',
      value: [{ id: 'ana', name: 'Ana' }],
    };
    const { add } = conditionPicker(row, picker);
    expect(add?.('  ')).toEqual({ clear: false });
    expect(add?.('ana')).toEqual({ clear: true });
    expect(add?.(' bob ')).toEqual({
      clear: true,
      value: [
        { id: 'ana', name: 'Ana' },
        { id: 'bob', name: 'bob' },
      ],
    });
  });

  it('keeps Any change alone among change kinds', () => {
    const row: ConditionRow = { field: 'change', op: 'is', value: ['comment'] };
    expect(conditionPicker(row, picker).toggle('any')).toEqual(['any']);
  });

  it('shows typed link types as chips, Jira’s as options', () => {
    const row: ConditionRow = {
      field: 'linkRelation',
      op: 'is',
      value: ['blocks', 'my own'],
    };
    const view = conditionPicker(row, picker);
    expect(view.chips).toEqual([{ id: 'my own', label: 'my own' }]);
    expect(view.removeChip?.('my own')).toEqual(['blocks']);
    expect(view.groups[0].options.length).toBeGreaterThan(0);
  });

  it('empties free text even when the value is already there', () => {
    const row: ConditionRow = { field: 'project', op: 'is', value: ['PAY'] };
    const { add } = conditionPicker(row, picker);
    expect(add?.('PAY')).toEqual({ clear: true });
    expect(add?.('')).toEqual({ clear: true });
    expect(add?.('APP')).toEqual({ clear: true, value: ['PAY', 'APP'] });
  });
});

describe('valueMarks', () => {
  it('leads statuses with their icons and people with their faces', () => {
    const status: ConditionRow = {
      field: 'status',
      op: 'is',
      value: [
        { id: '1', name: 'QA' },
        { id: '9', name: 'Gone' },
      ],
    };
    // A status the site no longer has goes without.
    expect(
      valueMarks(status, (name) => (name === 'QA' ? 'inQA' : undefined)),
    ).toEqual([{ kind: 'status', status: 'inQA' }]);
    expect(
      valueMarks({
        field: 'statusCategory',
        op: 'isNot',
        value: ['done'],
      }),
    ).toEqual([{ kind: 'status', status: 'ready' }]);
    expect(
      valueMarks({
        field: 'assignee',
        op: 'is',
        value: [{ id: 'a', name: 'Priya Nair' }],
      }),
    ).toEqual([{ kind: 'person', name: 'Priya Nair' }]);
  });

  it('has none for words or numbers', () => {
    expect(
      valueMarks({ field: 'loggedTime', op: 'moreThan', value: 8 }),
    ).toEqual([]);
    expect(valueMarks({ field: 'label', op: 'is', value: ['ux'] })).toEqual([]);
  });
});
