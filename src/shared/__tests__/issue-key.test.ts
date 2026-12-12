import { describe, expect, it } from 'vitest';
import { currentKey, withoutKey } from '../issue-key';

describe('withoutKey', () => {
  it('drops the key a subject opens with, however it is written', () => {
    expect(withoutKey('[PAY-995]: Retry refunds', 'PAY-995')).toBe(
      'Retry refunds',
    );
    expect(withoutKey('PAY-995 - Retry refunds', 'PAY-995')).toBe(
      'Retry refunds',
    );
    expect(withoutKey('pay-995: Retry refunds', 'PAY-995')).toBe(
      'Retry refunds',
    );
  });

  it('keeps a subject that names another key or only the key', () => {
    expect(withoutKey('PAY-9: Retry', 'PAY-995')).toBe('PAY-9: Retry');
    expect(withoutKey('PAY-995', 'PAY-995')).toBe('PAY-995');
  });
});

describe('currentKey', () => {
  const renames = [
    { from: 'NEW-1', to: 'NW-322' },
    { from: 'D-1', to: 'NEW-2' },
    { from: 'NEW-2', to: 'NW-323' },
    { from: 'D-2', to: null },
  ];

  it('follows a key to the one Jira gave it, through every rename', () => {
    expect(currentKey('NEW-1', renames)).toBe('NW-322');
    expect(currentKey('D-1', renames)).toBe('NW-323');
  });

  it('keeps a key never renamed, or renamed to nothing', () => {
    expect(currentKey('NW-118', renames)).toBe('NW-118');
    expect(currentKey('D-2', renames)).toBe('D-2');
  });
});
