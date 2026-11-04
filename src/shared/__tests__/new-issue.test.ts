import { describe, expect, it } from 'vitest';
import { afterPublish, defaultIssueType } from '../new-issue';

const bug = { id: '1', name: 'Bug' };
const task = { id: '2', name: 'Task' };

describe('defaultIssueType', () => {
  it('picks a Task when the project has one', () => {
    expect(defaultIssueType([bug, task])).toBe(task);
  });

  it('picks the kind asked for (New epic), else the default', () => {
    const epic = { id: '3', name: 'Epic' };
    expect(defaultIssueType([bug, task, epic], 'epic')).toBe(epic);
    expect(defaultIssueType([bug, task], 'epic')).toBe(task);
  });

  it('else the first type, and nothing without types', () => {
    expect(defaultIssueType([bug])).toBe(bug);
    expect(defaultIssueType([])).toBeNull();
  });
});

describe('afterPublish', () => {
  const page = { onDraftPage: true };
  const elsewhere = { onDraftPage: false };

  it('from its page, opens the issue in Jira, or the one waiting for it', () => {
    expect(
      afterPublish('D-1', { state: 'published', key: 'NW-222' }, page),
    ).toEqual({ open: 'NW-222' });
    expect(
      afterPublish('D-1', { state: 'queued', key: 'NEW-0A1B2C3D' }, page),
    ).toEqual({ open: 'NEW-0A1B2C3D' });
  });

  it('refused, stays on the draft and says why', () => {
    expect(
      afterPublish(
        'D-1',
        { state: 'failed', key: 'D-1', error: 'Summary is required.' },
        page,
      ),
    ).toEqual({
      open: 'D-1',
      toast: 'Couldn’t publish D-1: Summary is required.',
    });
  });

  it('from anywhere else, stays where it is', () => {
    expect(
      afterPublish('D-1', { state: 'published', key: 'NW-222' }, elsewhere),
    ).toEqual({});
    expect(
      afterPublish(
        'D-1',
        { state: 'failed', key: 'D-1', error: 'No.' },
        elsewhere,
      ),
    ).toEqual({ toast: 'Couldn’t publish D-1: No.' });
  });
});
