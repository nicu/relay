import { describe, expect, it } from 'vitest';
import { ISSUE_GROUPINGS, normalizeDisplay } from '../issue-display';

describe('issue groupings', () => {
  it('has no Parent grouping; a view stored with one reads as Status', () => {
    expect(ISSUE_GROUPINGS.map((g) => g.value)).not.toContain('parent');
    expect(normalizeDisplay({ grouping: 'parent' }).grouping).toBe('status');
    expect(normalizeDisplay({ grouping: 'epic' }).grouping).toBe('epic');
  });
});
