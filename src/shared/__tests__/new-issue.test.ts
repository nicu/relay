import { describe, expect, it } from 'vitest';
import { defaultIssueType } from '../new-issue';

const bug = { id: '1', name: 'Bug' };
const task = { id: '2', name: 'Task' };

describe('defaultIssueType', () => {
  it('picks a Task when the project has one', () => {
    expect(defaultIssueType([bug, task])).toBe(task);
  });

  it('else the first type, and nothing without types', () => {
    expect(defaultIssueType([bug])).toBe(bug);
    expect(defaultIssueType([])).toBeNull();
  });
});
