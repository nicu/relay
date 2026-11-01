import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  numberJump,
  openIssueCall,
  passesTabFilter,
  typedKeyJump,
} from '../quick-open';

describe('passesTabFilter', () => {
  const tab = { key: 'APP-1', pinned: false };
  const pinned = { key: 'APP-1', pinned: true };

  it('shows everything on all', () => {
    expect(passesTabFilter('all', undefined)).toBe(true);
  });

  it('shows issues with a tab on open', () => {
    expect(passesTabFilter('open', tab)).toBe(true);
    expect(passesTabFilter('open', undefined)).toBe(false);
  });

  it('shows pinned tabs only on pinned', () => {
    expect(passesTabFilter('pinned', pinned)).toBe(true);
    expect(passesTabFilter('pinned', tab)).toBe(false);
  });
});

describe('numberJump', () => {
  it('finds the issue in your project', () => {
    const issue = MockIssue({ key: 'ONE-2318' });
    expect(numberJump('2318', 'ONE', { 'ONE-2318': issue }, [])).toEqual({
      issue,
    });
    expect(numberJump('2318', 'ONE', {}, [issue])).toEqual({ issue });
  });

  it('guesses the key while nothing has that number', () => {
    expect(numberJump('404', 'PAY', {}, [])).toEqual({ key: 'PAY-404' });
  });

  it('offers no guess when another project’s issue has the number', () => {
    const issue = MockIssue({ key: 'ONE-404' });
    expect(numberJump('404', 'PAY', {}, [issue])).toBeNull();
  });

  it('only takes a bare number, with a project to put it in', () => {
    expect(numberJump('404a', 'PAY', {}, [])).toBeNull();
    expect(numberJump('404', undefined, {}, [])).toBeNull();
  });
});

describe('typedKeyJump', () => {
  it('offers a whole key no row shows yet, upper-cased', () => {
    expect(typedKeyJump('pay-12', new Set())).toBe('PAY-12');
  });

  it('adds nothing for a key already shown, or for plain words', () => {
    expect(typedKeyJump('pay-12', new Set(['PAY-12']))).toBeNull();
    expect(typedKeyJump('login', new Set())).toBeNull();
  });
});

describe('openIssueCall', () => {
  const window = { standalone: false, groupId: 'g1' };

  it('opens the issue in its group', () => {
    expect(openIssueCall('APP-1', 'show', window)).toEqual({
      id: 'issue.open',
      params: { key: 'APP-1', groupId: 'g1' },
    });
  });

  it('opens a tab behind, or Jira, as asked', () => {
    expect(openIssueCall('APP-1', 'background', window).id).toBe('tabs.open');
    expect(openIssueCall('APP-1', 'jira', window).id).toBe(
      'issue.openInBrowser',
    );
  });

  it('shows the issue in the main window from the spotlight', () => {
    expect(openIssueCall('APP-1', 'show', { standalone: true }).id).toBe(
      'spotlight.openIssue',
    );
  });
});
