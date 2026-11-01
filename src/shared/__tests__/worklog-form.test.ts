import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockWorklog, MockWorklogDraft } from '../../test/mocks/models.mock';
import { initialValues } from '../worklog-form';

const STARTED = new Date(2026, 5, 25, 9, 5).getTime();

afterEach(() => {
  vi.useRealTimers();
});

describe('initialValues', () => {
  it('opens new time at now, to the minute, with nothing typed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 9, 5, 14, 30, 45));
    expect(initialValues({ key: 'PAY-1' })).toEqual({
      duration: '',
      date: '2026-10-05',
      time: '14:30',
      comment: '',
    });
  });

  it('opens a worklog as it was logged', () => {
    const worklog = MockWorklog({
      startedAt: STARTED,
      seconds: 5400,
      comment: 'Refunds',
    });
    expect(initialValues({ worklog })).toEqual({
      duration: '1h 30m',
      date: '2026-06-25',
      time: '09:05',
      comment: 'Refunds',
    });
  });

  it('gives a worklog with no comment an empty one', () => {
    const worklog = MockWorklog({
      startedAt: STARTED,
      seconds: 3600,
      comment: undefined,
    });
    expect(initialValues({ worklog }).comment).toBe('');
  });

  it('opens a draft with its issue, which can change, and no comment', () => {
    const draft = MockWorklogDraft({
      startedAt: STARTED,
      seconds: 1800,
      issueKey: 'PAY-12',
    });
    expect(initialValues({ draft })).toEqual({
      duration: '30m',
      date: '2026-06-25',
      time: '09:05',
      comment: '',
      issue: 'PAY-12',
    });
  });
});
