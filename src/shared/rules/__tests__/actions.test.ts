import { describe, expect, it } from 'vitest';
import { ruleFieldValue } from '../actions';
import { normalizeRule, RETIRED_CONDITION } from '../normalize';
import { JIRA_ACTIONS } from '../model';
import { askText } from '../text';

const issue = {
  labels: ['urgent'],
  priorityChoices: [{ id: '1', name: 'High' }],
};

describe('ruleFieldValue', () => {
  it('reads a field however the rule names it', () => {
    expect(ruleFieldValue('Summary', 'New', issue)).toEqual({
      field: 'summary',
      value: 'New',
    });
    expect(ruleFieldValue('due date', '2026-11-14', issue)).toEqual({
      field: 'duedate',
      value: '2026-11-14',
    });
  });

  it('adds a label to those there, once', () => {
    expect(ruleFieldValue('labels', 'urgent', issue).value).toEqual(['urgent']);
    expect(ruleFieldValue('labels', 'new', issue).value).toEqual([
      'urgent',
      'new',
    ]);
  });

  it('sets a priority by its name, as its id', () => {
    expect(ruleFieldValue('priority', 'high', issue)).toEqual({
      field: 'priority',
      value: '1',
    });
  });

  it('says so rather than writing what it cannot', () => {
    expect(() => ruleFieldValue('priority', 'Nope', issue)).toThrow(
      /No priority/,
    );
    expect(() => ruleFieldValue('Team', 'x', issue)).toThrow(/can’t set Team/);
  });
});

describe('a rule saved while skills were recipes', () => {
  it('keeps the skill its Ask the Assistant runs', () => {
    const rule = normalizeRule({
      id: 'r1',
      when: { kind: 'change' },
      then: [{ do: 'assistant', recipeId: 'summary', recipeName: 'Summary' }],
    });
    expect(rule?.then[0]).toMatchObject({
      do: 'assistant',
      skillId: 'summary',
      skillName: 'Summary',
    });
  });
});

describe('a rule that asked for the Standup notes skill', () => {
  const asked = (kind: 'summary' | 'day') =>
    normalizeRule({
      id: 'r1',
      when:
        kind === 'summary'
          ? { kind, days: [1, 2, 3, 4, 5], at: '09:00' }
          : { kind },
      if: { match: 'all', conditions: [] },
      then: [
        {
          do: 'assistant',
          skillId: 'standup-notes',
          skillName: 'Standup notes',
        },
        { do: 'standup' },
        { do: 'assistant', skillId: 'weekly-summary', skillName: 'Weekly' },
      ],
    })?.then;

  it('on a summary, puts the built-in standup in Inbox instead, once', () => {
    expect(asked('summary')).toEqual([
      { do: 'standup' },
      { do: 'assistant', skillId: 'weekly-summary', skillName: 'Weekly' },
    ]);
  });

  it('elsewhere keeps the skill, and drops the standup it can’t have', () => {
    expect(asked('day')?.map((a) => a.do)).toEqual(['assistant', 'assistant']);
  });
});

describe('a rule using a condition the app no longer has', () => {
  it('comes back turned off, with why, rather than matching more', () => {
    const rule = normalizeRule({
      id: 'mine',
      name: 'Bounced and mine',
      enabled: true,
      when: { kind: 'state' },
      if: {
        match: 'all',
        conditions: [
          { field: 'bounceBack', op: 'is', value: true },
          { field: 'statusCategory', op: 'isNot', value: ['done'] },
        ],
      },
      then: [{ do: 'needs_me' }],
    })!;
    expect(rule.enabled).toBe(false);
    expect(rule.problem).toBe(RETIRED_CONDITION);
    expect(rule.if.conditions).toHaveLength(1);
  });
});

describe('a rule that runs a playbook', () => {
  it('keeps the playbook, asking first, and reads as running it', () => {
    const rule = normalizeRule({
      id: 'r1',
      when: { kind: 'change' },
      then: [{ do: 'playbook', playbookId: 'pb1', playbookName: 'Ship' }],
    });
    expect(rule?.then).toEqual([
      { do: 'playbook', playbookId: 'pb1', playbookName: 'Ship' },
    ]);
    expect(JIRA_ACTIONS).toContain('playbook');
    expect(
      askText({ do: 'playbook', playbookId: 'pb1', playbookName: 'Ship' }),
    ).toBe('Run “Ship”');
  });
});
