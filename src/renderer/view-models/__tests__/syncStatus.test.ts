import { describe, expect, it } from 'vitest';
import { syncMarkView } from '../syncStatus';

describe('syncMarkView', () => {
  it('shows why Jira refused it first', () => {
    expect(
      syncMarkView('comment', { syncError: 'No access', pending: true }),
    ).toEqual({
      state: 'failed',
      title: 'Jira refused the comment: No access',
    });
  });

  it('shows one still waiting', () => {
    expect(syncMarkView('comment', { pending: true })).toEqual({
      state: 'pending',
      title: 'Comment not in Jira yet',
    });
  });

  it('shows nothing once it’s in Jira', () => {
    expect(syncMarkView('comment', {})).toBeUndefined();
    expect(syncMarkView('comment')).toBeUndefined();
  });
});
