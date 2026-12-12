// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ASSIGNED_OR_REPORTED,
  BUILT_IN_RULES,
  MY_ISSUES,
  SHIPPED_BEFORE,
} from '../../../shared/rules/builtins';
import { isEqual } from '../../../shared/equal';
import type { ConditionRow, Rule } from '../../../shared/rules/model';
import { testDatabase } from '../../../test/db';
import { createRuleMutations } from '../../data/rule-mutations';
import type { UndoPlan } from '../../data/undo';
import { createStatusRepository } from '../../db/statuses';
import { exportFileName, importEntries } from '../rule-files';
import { upgradedList, withBuiltIns } from '../upgrades';
import {
  changeRule,
  COMMENT,
  createWorld,
  INBOX,
  IN_REVIEW,
  stateRule,
  STATUS_CHANGE,
} from './world';

const inReview: ConditionRow = {
  field: 'statusTo',
  op: 'is',
  value: [{ id: '3', name: 'In Review' }],
};

const built = (rules: Rule[]) => {
  const world = createWorld();
  world.rules.replaceAll(rules);
  const statuses = createStatusRepository(testDatabase());
  const mutations = createRuleMutations({
    rules: world.rules,
    statuses,
    service: world.service,
  });
  return { world, statuses, mutations };
};

const names = (world: ReturnType<typeof createWorld>) =>
  world.rules.list().map((r) => r.id);

/** Runs an undoable step and returns what puts it back. */
const step = (plan: UndoPlan | null | undefined) => {
  if (!plan) throw new Error('No step');
  const revert = plan.capture();
  void plan.apply();
  return revert;
};

describe('rule list changes', () => {
  const a = changeRule({ id: 'a', event: [COMMENT], then: [INBOX] });
  const b = changeRule({ id: 'b', event: [STATUS_CHANGE], then: [INBOX] });

  it('create at the top, once', () => {
    const { world, mutations } = built([a]);
    void mutations.ruleCreate.run({ rule: b });
    void mutations.ruleCreate.run({ rule: b });
    expect(names(world)).toEqual(['b', 'a']);
  });

  it('save updates, keeps the switch, and never brings a rule back', () => {
    const { world, mutations } = built([{ ...a, enabled: false }]);
    void mutations.ruleSave.run({ rule: { ...a, name: 'New' } });
    expect(world.rules.list()[0]).toMatchObject({
      name: 'New',
      enabled: false,
    });
    void mutations.ruleSave.run({ rule: b });
    expect(names(world)).toEqual(['a']);
  });

  it('delete leaves built-ins', () => {
    const [builtIn] = BUILT_IN_RULES;
    const { world, mutations } = built([a, builtIn]);
    void mutations.ruleDelete.run({ ids: ['a', builtIn.id] });
    expect(names(world)).toEqual([builtIn.id]);
  });

  it('reorder keeps what isn’t named at the end', () => {
    const c = changeRule({ id: 'c', then: [INBOX] });
    const { world, mutations } = built([a, b, c]);
    void mutations.ruleReorder.run({ ids: ['c', 'a'] });
    expect(names(world)).toEqual(['c', 'a', 'b']);
  });

  it('duplicate sits under its original, not built in', () => {
    const [builtIn] = BUILT_IN_RULES;
    const { world, mutations } = built([builtIn, a]);
    void mutations.ruleDuplicate.run({ id: builtIn.id, newId: 'copy' });
    expect(names(world)).toEqual([builtIn.id, 'copy', 'a']);
    expect(world.rules.list()[1]).toMatchObject({
      name: `${builtIn.name} (copy)`,
    });
    expect(world.rules.list()[1].builtIn).toBeUndefined();
  });

  it('toggling re-checks state rules', () => {
    const review = stateRule({
      id: 'review',
      enabled: false,
      when: [{ field: 'statusCategory', op: 'is', value: ['indeterminate'] }],
      then: [INBOX],
    });
    const { world, mutations } = built([review]);
    world.issue('PAY-1');
    void mutations.ruleToggle.run({ ids: ['review'] });
    expect(world.holding('review')).toEqual(['PAY-1']);
    expect(world.shown).toEqual([]);
  });

  it('replacing a status rewrites rules but the one excepted', () => {
    const one = changeRule({ id: 'one', event: [inReview], then: [INBOX] });
    const two = changeRule({ id: 'two', event: [inReview], then: [INBOX] });
    const { world, mutations } = built([one, two]);
    void mutations.ruleReplaceStatus.run({
      from: { id: '3', name: 'In Review' },
      to: { id: '9', name: 'Testing' },
      except: 'one',
    });
    const [saved1, saved2] = world.rules.list();
    expect(saved1.event).toEqual(one.event);
    expect(JSON.stringify(saved2.event)).toContain('Testing');
  });

  it('an import resolves statuses, and turns off what it can’t', () => {
    const { world, statuses, mutations } = built([]);
    statuses.replaceProject('PAY', [IN_REVIEW]);
    const unknown = {
      ...inReview,
      value: [{ id: '77', name: 'Nowhere' }],
    };
    void mutations.rulesImport.run({
      rules: [
        changeRule({ id: 'known', event: [inReview], then: [INBOX] }),
        changeRule({ id: 'lost', event: [unknown], then: [INBOX] }),
      ],
    });
    const [known, lost] = world.rules.list();
    expect(known.problem).toBeUndefined();
    expect(lost).toMatchObject({
      enabled: false,
      problem: 'Unknown status: Nowhere',
    });
  });

  it('undo puts the list and the levels back in one step', () => {
    const { world, mutations } = built([
      changeRule({ id: 'hide', then: [{ do: 'hide' }] }),
    ]);
    world.issue('PAY-1');
    const event = world.event('PAY-1');
    world.service.backfill();

    const revert = step(
      mutations.ruleCreate.undoable?.({
        rule: changeRule({ id: 'inbox', then: [INBOX] }),
        apply: true,
      }),
    );
    expect(world.level(event.id)).toBe('needs_me');
    void revert();
    expect(names(world)).toEqual(['hide']);
    expect(world.level(event.id)).toBe('hidden');
  });

  it('Re-check Inbox undoes the levels it wrote', () => {
    const { world, mutations } = built([
      changeRule({ id: 'inbox', then: [INBOX] }),
    ]);
    world.issue('PAY-1');
    const decided = world.event('PAY-1');
    world.rules.setLevels(
      [{ eventId: decided.id, level: 'hidden', ruleIds: [] }],
      1,
    );
    const fresh = world.event('PAY-1');
    const revert = step(mutations.rulesResort.undoable?.({}));
    expect(world.level(decided.id)).toBe('needs_me');
    expect(world.level(fresh.id)).toBe('needs_me');
    void revert();
    expect(world.level(decided.id)).toBe('hidden');
    expect(world.level(fresh.id)).toBeUndefined();
  });

  it('Re-check Inbox leaves the issues it skips as they are', () => {
    const { world, mutations } = built([
      changeRule({ id: 'inbox', then: [INBOX] }),
    ]);
    world.issue('PAY-1');
    world.issue('PAY-2');
    const picked = world.event('PAY-1');
    const skipped = world.event('PAY-2');
    world.rules.setLevels(
      [picked, skipped].map((e) => ({
        eventId: e.id,
        level: 'hidden' as const,
        ruleIds: [],
      })),
      1,
    );
    step(mutations.rulesResort.undoable?.({ skip: ['PAY-2'] }));
    expect(world.level(picked.id)).toBe('needs_me');
    expect(world.level(skipped.id)).toBe('hidden');
  });

  it('nothing to do is no step', () => {
    const { mutations } = built([a]);
    expect(mutations.ruleToggle.undoable?.({ ids: ['x'] })).toBeNull();
    expect(mutations.rulesResort.undoable?.({})).toBeNull();
  });
});

describe('rule files', () => {
  const rule = changeRule({ id: 'a', name: 'My / rule!', then: [INBOX] });

  it('names an export after its one rule', () => {
    expect(exportFileName([rule])).toBe('My  rule.json');
    expect(exportFileName([rule, rule])).toBe('relay-rules.json');
    expect(exportFileName([{ ...rule, name: '!!' }])).toBe('rule.json');
  });

  it('says what an import does to each rule', () => {
    const edited = { ...rule, name: 'Edited' };
    const added = changeRule({ id: 'b', event: [inReview], then: [INBOX] });
    const entries = importEntries(
      [rule, edited, added],
      [rule],
      [{ id: '1', name: 'To Do', category: 'new' }],
    );
    expect(entries.map((e) => e.state)).toEqual([
      'unchanged',
      'replaces',
      'new',
    ]);
    expect(entries[2].unknownStatuses).toEqual(['In Review']);
    expect(importEntries([added], [], [])[0].unknownStatuses).toEqual([]);
  });
});

describe('built-in upgrades', () => {
  it('nothing missing is nothing to do', () => {
    expect(withBuiltIns(BUILT_IN_RULES)).toBeNull();
  });

  it('a built-in the app no longer ships (Bounce-back) goes', () => {
    const retired = {
      ...BUILT_IN_RULES[0],
      id: 'builtin-bounce-back',
      builtIn: 'bounceBack',
      name: 'Bounce-back',
    };
    const list = withBuiltIns([...BUILT_IN_RULES, retired]);
    expect(list?.map((one) => one.id)).toEqual(
      BUILT_IN_RULES.map((one) => one.id),
    );
  });

  it('a rule as an older version shipped it takes the new conditions', () => {
    const list = BUILT_IN_RULES.map((rule) => {
      const old = SHIPPED_BEFORE.find((r) => r.builtIn === rule.builtIn);
      return old ? { ...rule, ...old } : rule;
    });
    const applied = new Set<string>(['roles']);
    const upgraded = upgradedList(list, applied);
    expect(upgraded).toEqual(BUILT_IN_RULES);
    expect(applied).toEqual(new Set(['roles', 'workdays', 'contributor']));
  });

  it('assignee or reporter, as shipped, takes contributor too', () => {
    const list = BUILT_IN_RULES.map((rule) =>
      isEqual(rule.if, MY_ISSUES)
        ? { ...rule, if: ASSIGNED_OR_REPORTED }
        : rule,
    );
    expect(upgradedList(list, new Set(['roles', 'workdays']))).toEqual(
      BUILT_IN_RULES,
    );
  });

  it('an edited rule stays the user’s', () => {
    const edited = {
      ...BUILT_IN_RULES[0],
      if: { match: 'all' as const, conditions: [inReview] },
    };
    expect(upgradedList([edited], new Set())).toBeNull();
  });
});
