import { describe, expect, it } from 'vitest';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import { NO_WHEN } from '../normalize';
import type { StatusChoice } from '../statuses';
import {
  actionScope,
  actionScopeKinds,
  assistantActionFor,
  emptyBlockText,
  firstEmptyValue,
  freshRow,
  groupSummary,
  isClockText,
  pickedStatus,
  renamedStatus,
  replacementText,
  rowAt,
  rowWithOp,
  sameRule,
  statusReplacement,
  toggledDay,
  toggledKind,
  toggledStatus,
  toggledUser,
  toggledValue,
  usersInRules,
  whenSwitch,
  withActionsInOrder,
  withGroupMatch,
  withGroupRow,
  withRow,
  withRowGrouped,
  withSlot,
  withTypedUser,
  withTypedValue,
  withoutAction,
  withoutGroup,
} from '../edit';
import { ME, type ConditionRow, type Rule } from '../model';

const assignee: ConditionRow = {
  field: 'assignee',
  op: 'is',
  value: [{ id: 'ana', name: 'Ana' }],
};
const reporter: ConditionRow = { field: 'reporter', op: 'is', value: [] };

const rule = (overrides: Partial<Rule> = {}) =>
  MockRule({
    when: { kind: 'change' },
    event: { match: 'all', conditions: [] },
    if: { match: 'all', conditions: [assignee, reporter] },
    then: [{ do: 'hide' }, { do: 'clear' }, { do: 'mark_read' }],
    ...overrides,
  });

const grouped = () =>
  rule({
    if: {
      match: 'all',
      conditions: [{ match: 'any', conditions: [assignee, reporter] }],
    },
  });

describe('condition rows', () => {
  it('replaces and removes a top-level row', () => {
    const path = { block: 'if', index: 0 } as const;
    const next = withRow(rule(), path, reporter);
    expect(next.if.conditions).toEqual([reporter, reporter]);
    expect(withRow(rule(), path, null).if.conditions).toEqual([reporter]);
  });

  it('replaces and removes a row inside a group', () => {
    const path = { block: 'if', index: 0, row: 1 } as const;
    expect(rowAt(grouped(), path)).toEqual(reporter);
    const next = withRow(grouped(), path, null);
    expect(next.if.conditions).toEqual([
      { match: 'any', conditions: [assignee] },
    ]);
  });

  it('leaves the rule it was given alone', () => {
    const before = rule();
    withRow(before, { block: 'if', index: 0 }, null);
    expect(before.if.conditions).toHaveLength(2);
  });

  it('starts a change rule on what changed', () => {
    expect(freshRow('change', 'event').field).toBe('change');
  });

  it('empties the value only when the operator starts needing one', () => {
    const empty: ConditionRow = { ...assignee, op: 'isEmpty', value: null };
    expect(rowWithOp(empty, 'is').value).toEqual([]);
    expect(rowWithOp(assignee, 'isNot').value).toEqual(assignee.value);
  });
});

describe('groups', () => {
  it('turns a row into a group of one', () => {
    const next = withRowGrouped(rule(), 'if', 0, 'any');
    expect(next.if.conditions[0]).toEqual({
      match: 'any',
      conditions: [assignee],
    });
  });

  it('switches between Any and All', () => {
    const next = withGroupMatch(grouped(), 'if', 0, 'all');
    expect(next.if.conditions[0]).toMatchObject({ match: 'all' });
  });

  it('ungroups in place', () => {
    const next = withoutGroup(grouped(), 'if', 0);
    expect(next.if.conditions).toEqual([assignee, reporter]);
  });

  it('adds a row to the end', () => {
    const next = withGroupRow(grouped(), 'if', 0);
    expect(rowAt(next, { block: 'if', index: 0, row: 2 })).toBeDefined();
  });

  it('reads as one line', () => {
    expect(groupSummary({ match: 'any', conditions: [assignee] })).toBe(
      'Assignee is Ana',
    );
  });
});

describe('firstEmptyValue', () => {
  it('finds the value left to pick', () => {
    expect(firstEmptyValue(rule())).toEqual({ block: 'if', index: 1 });
  });

  it('skips groups and finds nothing when all are filled', () => {
    expect(firstEmptyValue(grouped())).toBeNull();
  });
});

describe('emptyBlockText', () => {
  it('says what a block with no rows means for the rule', () => {
    expect(emptyBlockText(rule(), 'if')).toBe('Any issue you’re involved in.');
    expect(emptyBlockText(rule(), 'event')).toBe(
      'Nothing yet: the rule never matches.',
    );
    expect(
      emptyBlockText(
        rule({ when: { kind: 'summary', days: [1], at: '09:00' } }),
        'if',
      ),
    ).toBe('None: it runs at the time, on no issues.');
  });
});

describe('picked values', () => {
  it('toggles a value', () => {
    expect(toggledValue(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggledValue(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('keeps Any change on its own', () => {
    expect(toggledKind(['comment'], 'any')).toEqual(['any']);
    expect(toggledKind(['any'], 'comment')).toEqual(['comment']);
    expect(toggledKind(['comment', 'status'], 'status')).toEqual(['comment']);
  });

  it('offers you, everyone in rules and whoever is chosen', () => {
    const typed = { id: 'typed', name: 'typed' };
    const users = usersInRules([grouped()], [typed]);
    expect([...users.keys()]).toEqual(['me', 'ana', 'typed']);
    expect(users.get('me')).toEqual(ME);
  });
});

describe('statusReplacement', () => {
  const qa = { id: '1', name: 'QA' };
  const review = { id: '2', name: 'Review' };
  const other = rule({
    id: 'other',
    if: {
      match: 'all',
      conditions: [{ field: 'status', op: 'is', value: [qa] }],
    },
  });

  it('offers a swap when other rules still use the old status', () => {
    expect(statusReplacement([qa], [review], [other], 'this')).toEqual({
      from: qa,
      to: review,
      count: 1,
    });
  });

  it('never counts the rule being edited', () => {
    expect(statusReplacement([qa], [review], [other], 'other')).toBeNull();
  });

  it('offers nothing unless one status went for one other', () => {
    expect(statusReplacement([qa], [qa, review], [other], 'this')).toBeNull();
  });

  it('words the count', () => {
    expect(replacementText(1)).toBe('Also change it in 1 other rule');
    expect(replacementText(3)).toBe('Also change it in 3 other rules');
  });
});

describe('whenSwitch', () => {
  it('confirms first when the new kind would drop something', () => {
    const { confirm, apply } = whenSwitch(
      rule({
        event: {
          match: 'all',
          conditions: [{ field: 'change', op: 'is', value: ['comment'] }],
        },
      }),
      'day',
    );
    expect(apply).toBeUndefined();
    expect(confirm?.length).toBeGreaterThan(0);
  });

  it('does nothing for the kind the rule already is', () => {
    expect(whenSwitch(rule(), 'change')).toEqual({});
  });

  it('settles a rule that had no When', () => {
    const { apply } = whenSwitch(rule({ problem: NO_WHEN }), 'change');
    expect(apply?.problem).toBeUndefined();
  });
});

describe('a summary slot', () => {
  it('keeps its days in order', () => {
    expect(toggledDay([1, 5], 3)).toEqual([1, 3, 5]);
    expect(toggledDay([1, 5], 5)).toEqual([1]);
  });

  it('only takes a complete time', () => {
    expect(isClockText('09:30')).toBe(true);
    expect(isClockText('9:3')).toBe(false);
  });

  it('changes only a summary rule', () => {
    const summary = rule({ when: { kind: 'summary', days: [1], at: '09:00' } });
    expect(withSlot(summary, { at: '10:00' }).when).toMatchObject({
      at: '10:00',
    });
    const change = rule();
    expect(withSlot(change, { at: '10:00' })).toBe(change);
  });
});

describe('actions', () => {
  const kinds = (next: Rule) => next.then.map((action) => action.do);

  it('puts the actions in the order a drag left them', () => {
    expect(kinds(withActionsInOrder(rule(), [2, 0, 1]))).toEqual([
      'mark_read',
      'hide',
      'clear',
    ]);
    expect(kinds(withActionsInOrder(rule(), [1, 0, 2]))).toEqual([
      'clear',
      'hide',
      'mark_read',
    ]);
  });

  it('keeps the rule when the order is unchanged', () => {
    const same = rule();
    expect(withActionsInOrder(same, [0, 1, 2])).toBe(same);
  });

  it('removes one', () => {
    expect(kinds(withoutAction(rule(), 1))).toEqual(['hide', 'mark_read']);
  });

  it('gives a general recipe a scope, one on an issue none', () => {
    const general = { id: 'r', name: 'Digest', scope: 'general' as const };
    expect(assistantActionFor(general, undefined, 'change')).toMatchObject({
      scope: { kind: 'issues', keys: [] },
    });
    expect(assistantActionFor(general, undefined, 'day')).toMatchObject({
      scope: { kind: 'myWork' },
    });
    expect(
      assistantActionFor({ ...general, scope: 'issue' }, undefined, 'change'),
    ).not.toHaveProperty('scope');
  });

  it('keeps the scope a general recipe already had', () => {
    const general = { id: 'r', name: 'Digest', scope: 'general' as const };
    expect(
      assistantActionFor(general, { kind: 'sprint' }, 'change'),
    ).toMatchObject({ scope: { kind: 'sprint' } });
  });

  it('offers matched issues except on a day rule', () => {
    expect(actionScopeKinds('change')).toContain('issues');
    expect(actionScopeKinds('day')).not.toContain('issues');
  });

  it('keeps typed JQL when the scope is picked again', () => {
    expect(actionScope('jql', { kind: 'jql', jql: 'a = 1' })).toEqual({
      kind: 'jql',
      jql: 'a = 1',
    });
    expect(actionScope('jql', { kind: 'myWork' })).toEqual({
      kind: 'jql',
      jql: '',
    });
  });
});

describe('picked statuses', () => {
  const qa: StatusChoice = {
    name: 'QA',
    category: 'indeterminate',
    ids: ['1'],
    projects: ['PAY'],
  };
  const ref = { id: '1', name: 'QA' };

  it('adds and removes a status by its key', () => {
    expect(toggledStatus([qa], [], 'qa')).toEqual([ref]);
    expect(toggledStatus([qa], [ref], 'qa')).toEqual([]);
  });

  it('removes a chosen status the site lacks', () => {
    const gone = { id: '9', name: 'Gone' };
    expect(toggledStatus([qa], [gone], 'gone')).toEqual([]);
  });

  it('picks Move to’s status, and none on picking it again', () => {
    expect(pickedStatus([qa], null, 'qa')).toEqual(ref);
    expect(pickedStatus([qa], ref, 'qa')).toBeNull();
  });

  it('updates a renamed status in place', () => {
    const other = { id: '2', name: 'Done' };
    expect(renamedStatus([ref, other], ref, 'In QA')).toEqual([
      { id: '1', name: 'In QA' },
      other,
    ]);
  });
});

describe('typed values', () => {
  const ana = { id: 'ana', name: 'Ana' };

  it('adds a typed account once', () => {
    expect(withTypedUser([ana], '  ')).toBeUndefined();
    expect(withTypedUser([ana], 'ana')).toBeUndefined();
    expect(withTypedUser([ana], ' bob ')).toEqual([
      ana,
      { id: 'bob', name: 'bob' },
    ]);
  });

  it('toggles a person by id', () => {
    expect(toggledUser([ana], { id: 'ana', name: 'Ana B' })).toEqual([]);
    expect(toggledUser([], ana)).toEqual([ana]);
  });

  it('adds typed text once', () => {
    expect(withTypedValue(['PAY'], 'PAY')).toBeUndefined();
    expect(withTypedValue(['PAY'], ' APP ')).toEqual(['PAY', 'APP']);
  });
});

describe('sameRule', () => {
  it('ignores only the switch the list owns', () => {
    const rule = MockRule({ enabled: true });
    expect(sameRule(rule, { ...rule, enabled: false })).toBe(true);
    expect(sameRule(rule, { ...rule, name: `${rule.name}!` })).toBe(false);
  });
});
