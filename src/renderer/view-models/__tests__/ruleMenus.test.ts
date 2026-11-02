import { describe, expect, it, vi } from 'vitest';
import type { ConditionRow } from '../../../shared/rules/model';
import type { MenuEntry } from '../../hooks/useContextMenu';
import {
  actionEntries,
  fieldEntries,
  groupEntries,
  opEntries,
  whenEntries,
} from '../ruleMenus';

const labels = (entries: MenuEntry[]) =>
  entries.flatMap((entry) => ('label' in entry ? [entry.label] : []));

const pick = (entries: MenuEntry[], label: string) => {
  const entry = entries.find((e) => 'label' in e && e.label === label);
  if (!entry || !('run' in entry)) throw new Error(label);
  void entry.run();
};

const row: ConditionRow = { field: 'assignee', op: 'is', value: [] };

describe('fieldEntries', () => {
  it('offers grouping only for a top-level row', () => {
    const fields = ['assignee', 'reporter'] as const;
    const top = fieldEntries(fields, row, vi.fn(), vi.fn());
    expect(labels(top)).toContain('Any of…');
    expect(labels(fieldEntries(fields, row, vi.fn()))).not.toContain('Any of…');
  });

  it('does nothing when the row is already on that field', () => {
    const onField = vi.fn();
    const entries = fieldEntries(['assignee', 'reporter'], row, onField);
    pick(entries, 'Assignee');
    expect(onField).not.toHaveBeenCalled();
    pick(entries, 'Reporter');
    expect(onField).toHaveBeenCalledWith('reporter');
  });
});

describe('opEntries', () => {
  const logged: ConditionRow = {
    field: 'loggedTime',
    op: 'moreThan',
    value: 'workday',
  };

  it('adds the working day for logged time, the one in use checked', () => {
    const entries = opEntries(logged, 7.5, vi.fn(), vi.fn());
    expect(entries.some((e) => 'separator' in e)).toBe(true);
    expect(entries.filter((e) => 'checked' in e && e.checked)).toHaveLength(1);
  });

  it('leaves it out for any other field', () => {
    const entries = opEntries(row, 7.5, vi.fn(), vi.fn());
    expect(entries.some((e) => 'separator' in e)).toBe(false);
  });
});

describe('groupEntries', () => {
  it('sets All or Any, or ungroups', () => {
    const onMatch = vi.fn();
    const onUngroup = vi.fn();
    const entries = groupEntries(onMatch, onUngroup);
    pick(entries, 'All of…');
    pick(entries, 'Ungroup');
    expect(onMatch).toHaveBeenCalledWith('all');
    expect(onUngroup).toHaveBeenCalled();
  });
});

describe('whenEntries', () => {
  it('checks the kind the rule is', () => {
    const entries = whenEntries('change', vi.fn());
    expect(entries.filter((e) => 'checked' in e && e.checked)).toHaveLength(1);
  });
});

describe('actionEntries', () => {
  it('offers Ask the Assistant only once a model is set up', () => {
    expect(labels(actionEntries('change', true, vi.fn()))).toContain(
      'Ask the Assistant',
    );
    expect(labels(actionEntries('change', false, vi.fn()))).not.toContain(
      'Ask the Assistant',
    );
  });

  it('says a Jira action asks first', () => {
    const entries = labels(actionEntries('change', false, vi.fn()));
    expect(entries.some((label) => label.endsWith('· asks first'))).toBe(true);
  });

  it('runs the pick with its kind', () => {
    const onPick = vi.fn();
    pick(actionEntries('change', true, onPick), 'Ask the Assistant');
    expect(onPick).toHaveBeenCalledWith('assistant');
  });
});
