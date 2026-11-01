import { describe, expect, it } from 'vitest';
import { MockRuleEntry } from '../../../test/mocks/rules.mock';
import { MockRule } from '../../../test/mocks/src/shared/rules/model.mock';
import {
  matchesRulesFilter,
  ruleDeleteText,
  ruleListRows,
  unknownStatusesText,
} from '../list';
import type { Rule } from '../model';

const hiding = (overrides: Partial<Rule> = {}) =>
  MockRule({
    when: { kind: 'change' },
    event: { match: 'all', conditions: [] },
    if: { match: 'all', conditions: [] },
    then: [{ do: 'hide' }],
    ...overrides,
  });

const forIssue = (id: string) =>
  hiding({
    id,
    if: {
      match: 'all',
      conditions: [{ field: 'issue', op: 'is', value: ['PAY-1'] }],
    },
  });

describe('ruleListRows', () => {
  it('puts rules for specific issues under their own heading', () => {
    const entries = [forIssue('one'), hiding({ id: 'two' })].map((rule) =>
      MockRuleEntry({ rule }),
    );
    const { shown, rows } = ruleListRows(entries, 'all');
    expect(shown.map((e) => e.rule.id)).toEqual(['two', 'one']);
    expect(rows.map((r) => r.kind)).toEqual(['rule', 'section', 'rule']);
    expect(rows[1]).toMatchObject({ title: 'For specific issues', count: 1 });
  });

  it('has no heading without such rules', () => {
    const entries = [MockRuleEntry({ rule: hiding() })];
    expect(ruleListRows(entries, 'all').rows.map((r) => r.kind)).toEqual([
      'rule',
    ]);
  });

  it('shows only what the filter matches', () => {
    const entries = [MockRuleEntry({ rule: hiding() })];
    expect(ruleListRows(entries, 'hide').shown).toHaveLength(1);
    expect(ruleListRows(entries, 'needs_me').shown).toHaveLength(0);
  });
});

describe('matchesRulesFilter', () => {
  it('lets every rule through All', () => {
    expect(matchesRulesFilter(hiding(), 'all')).toBe(true);
  });
});

describe('sentences', () => {
  it('names the rule being deleted', () => {
    expect(ruleDeleteText({ name: 'Mute bots' })).toContain('“Mute bots”');
  });

  it('warns only about statuses this site lacks', () => {
    expect(unknownStatusesText([])).toBeUndefined();
    expect(unknownStatusesText(['QA', 'UAT'])).toBe(
      'Unknown here: QA, UAT. It arrives turned off.',
    );
  });
});
