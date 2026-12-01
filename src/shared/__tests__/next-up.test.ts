import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import {
  MockHandoverIssue,
  MockHandoverReason,
} from '../../test/mocks/src/shared/handover.mock';
import { MockUpcomingRelease } from '../../test/mocks/src/shared/release-readiness.mock';
import type { StatusCategory } from '../data/models';
import { nextSections } from '../next-up';
import { releaseKey } from '../release-readiness';

const issue = (key: string, category: StatusCategory, fixVersions?: string[]) =>
  MockIssue({
    key,
    status: MockIssueStatus({ category }),
    fixVersions,
  });

const release = (name: string, date: string | null, leftBehind?: true) =>
  MockUpcomingRelease({
    key: releaseKey(name),
    name,
    date,
    ...(leftBehind ? { leftBehind } : {}),
  });

describe('nextSections', () => {
  const releases = [
    release('4.2', '2026-12-10'),
    release('4.3', '2027-01-20'),
    release('4.1', null, true),
  ];

  it('puts each issue in the first section that fits', () => {
    const issues = [
      issue('PAY-1', 'indeterminate'),
      issue('PAY-2', 'new', ['4.2']),
      issue('PAY-3', 'new', ['4.3']),
      issue('PAY-8', 'new', ['3.9']),
      issue('PAY-4', 'new'),
      issue('PAY-5', 'done', ['4.2']),
      issue('PAY-6', 'new', ['4.1']),
      issue('PAY-7', 'indeterminate'),
    ];
    const waiting = [
      MockHandoverIssue({ key: 'PAY-7', reasons: [MockHandoverReason()] }),
    ];
    const sections = nextSections(issues, {
      waiting,
      releases,
    });
    expect(Object.fromEntries(sections)).toEqual({
      'PAY-1': 'progress',
      // Every release not shipped yet, however far off.
      'PAY-2': 'next',
      'PAY-3': 'next',
      // Not an upcoming release (shipped, or unknown): later.
      'PAY-8': 'later',
      'PAY-4': 'later',
      'PAY-5': 'later',
      // Its day went by and nobody released it.
      'PAY-6': 'next',
      'PAY-7': 'waiting',
    });
  });

  it('counts only someone else waiting', () => {
    const sections = nextSections([issue('PAY-1', 'new')], {
      waiting: [MockHandoverIssue({ key: 'PAY-1', reasons: [] })],
      releases,
    });
    expect(sections.get('PAY-1')).toBe('later');
  });

  it('leaves a done issue in Later even when someone waited', () => {
    const sections = nextSections([issue('PAY-1', 'done')], {
      waiting: [
        MockHandoverIssue({ key: 'PAY-1', reasons: [MockHandoverReason()] }),
      ],
      releases,
    });
    expect(sections.get('PAY-1')).toBe('later');
  });
});
