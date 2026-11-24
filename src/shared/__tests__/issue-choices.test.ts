import { describe, expect, it } from 'vitest';
import type { IssueDetails } from '../data/queries';
import {
  byIdOrName,
  fieldChange,
  fieldNow,
  nameOnIssue,
  quote,
  sameName,
} from '../issue-choices';

const issue = {
  issue: { key: 'NW-1', summary: 'Title', status: { id: '1', name: 'To Do' } },
  priorityChoices: [{ id: '1', name: 'High' }],
  epicChoices: [{ key: 'NW-9', summary: 'Payments' }],
  assignee: { id: 'a', name: 'Ana' },
  comments: [{ author: { id: 'b', name: 'Bo' } }],
  worklogs: [],
  labels: ['x'],
  fixVersions: [],
} as unknown as IssueDetails;

const who = (id: string) => `person ${id}`;

describe('names and ids', () => {
  it('compares names as typed', () => {
    expect(sameName(' In Review ', 'in review')).toBe(true);
    expect(sameName('In Review', 'Review')).toBe(false);
  });

  it('finds a choice by id or name, a number id too', () => {
    const sprints = [{ id: 7, name: 'Sprint 7' }];
    expect(byIdOrName(sprints, '7')).toBe(sprints[0]);
    expect(byIdOrName(sprints, 'sprint 7')).toBe(sprints[0]);
    expect(byIdOrName(sprints, '8')).toBeUndefined();
  });

  it('finds a name wherever the issue mentions them', () => {
    expect(nameOnIssue(issue, 'a')).toBe('Ana');
    expect(nameOnIssue(issue, 'b')).toBe('Bo');
    expect(nameOnIssue(issue, 'c')).toBeUndefined();
  });

  it('quotes a line, cut short', () => {
    expect(quote('a\n  b')).toBe('“a b”');
    expect(quote('x'.repeat(70))).toBe(`“${'x'.repeat(59)}…”`);
  });
});

describe('fieldChange', () => {
  it('clears on null or nothing', () => {
    expect(fieldChange(issue, 'labels', null, { who })).toBeNull();
    expect(fieldChange(issue, 'summary', '', { who })).toBeNull();
  });

  it('takes a priority by name, as its id', () => {
    expect(fieldChange(issue, 'priority', 'high', { who })).toEqual({
      value: '1',
      shown: 'High',
    });
  });

  it('takes an epic by summary, or any key', () => {
    expect(fieldChange(issue, 'epic', 'payments', { who })).toEqual({
      value: 'NW-9',
      shown: 'NW-9 Payments',
    });
    expect(fieldChange(issue, 'epic', 'nw-20', { who })).toEqual({
      value: 'NW-20',
      shown: 'NW-20',
    });
    expect(() => fieldChange(issue, 'epic', 'Nothing', { who })).toThrow(
      'No epic “Nothing” for NW-1. Its epics: NW-9 Payments; or give an epic’s key.',
    );
  });

  it('takes versions as a list or by commas, all or none', () => {
    const versions = [
      { id: 'v1', name: '1.0' },
      { id: 'v2', name: '2.0' },
    ];
    expect(
      fieldChange(issue, 'fixVersions', '1.0, v2', { who, versions }),
    ).toEqual({ value: ['v1', 'v2'], shown: '1.0, 2.0' });
    expect(() =>
      fieldChange(issue, 'fixVersions', ['3.0'], { who, versions }),
    ).toThrow('No version “3.0” for NW-1. Its versions: 1.0, 2.0.');
  });

  it('reads points as a number', () => {
    expect(fieldChange(issue, 'points', '3', { who })).toEqual({
      value: 3,
      shown: '3',
    });
    expect(fieldChange(issue, 'points', 5, { who })).toEqual({
      value: 5,
      shown: '5',
    });
    expect(() => fieldChange(issue, 'points', 'lots', { who })).toThrow(
      'Story points are a number, 0 or more.',
    );
  });

  it('words a reporter through `who`', () => {
    expect(fieldChange(issue, 'reporter', ' a ', { who })).toEqual({
      value: 'a',
      shown: 'person a',
    });
  });

  it('leaves the rest as given, a description quoted', () => {
    expect(fieldChange(issue, 'labels', ['a', 'b'], { who })).toEqual({
      value: ['a', 'b'],
      shown: 'a, b',
    });
    expect(fieldChange(issue, 'description', 'Text', { who })).toEqual({
      value: 'Text',
      shown: '“Text”',
    });
  });
});

describe('fieldNow', () => {
  it('reads what the issue shows, null when empty', () => {
    expect(fieldNow(issue, 'summary')).toBe('Title');
    expect(fieldNow(issue, 'labels')).toEqual(['x']);
    expect(fieldNow(issue, 'duedate')).toBeNull();
  });
});
