import { describe, expect, it } from 'vitest';
import { ruleFieldValue } from '../actions';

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
    expect(() => ruleFieldValue('Team', 'x', issue)).toThrow(/can't set Team/);
  });
});
