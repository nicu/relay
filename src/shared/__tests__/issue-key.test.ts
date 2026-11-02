import { describe, expect, it } from 'vitest';
import { withoutKey } from '../issue-key';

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
