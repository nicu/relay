import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import type { StatusCategory } from '../data/models';
import { readinessSection } from '../release-readiness';

const issue = (category: StatusCategory, name: string, blockedBy?: string[]) =>
  MockIssue({
    status: MockIssueStatus({ category, name }),
    blockedBy,
  });

describe('readinessSection', () => {
  it('places an issue by its status', () => {
    expect(readinessSection(issue('new', 'To Do'))).toBe('notStarted');
    expect(readinessSection(issue('indeterminate', 'In Progress'))).toBe(
      'progress',
    );
    expect(readinessSection(issue('indeterminate', 'In Review'))).toBe(
      'review',
    );
    expect(readinessSection(issue('indeterminate', 'Ready to test'))).toBe(
      'review',
    );
    expect(readinessSection(issue('indeterminate', 'Failed QA'))).toBe(
      'review',
    );
    expect(readinessSection(issue('done', 'Done'))).toBe('done');
  });

  it('puts a blocked one first, by an open blocker or its status’s name', () => {
    expect(readinessSection(issue('new', 'To Do', ['PAY-40']))).toBe('blocked');
    expect(readinessSection(issue('indeterminate', 'On hold'))).toBe('blocked');
    expect(readinessSection(issue('indeterminate', 'Blocked'))).toBe('blocked');
  });

  it('leaves a done one done, whatever blocked it', () => {
    expect(readinessSection(issue('done', 'Done', ['PAY-40']))).toBe('done');
  });
});
