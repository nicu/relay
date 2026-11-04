import { describe, expect, it } from 'vitest';
import { keywordsOf } from './index';

const texts = (text: string, subject?: string) =>
  keywordsOf(text, { subject }).map((k) => k.text);

describe('keywordsOf', () => {
  it('keeps an acronym that starts with a digit, not a time or a number', () => {
    const got = texts(
      'Amex cards must go through 3DS before 3PM. The 3DS challenge waits 20 seconds.',
      'Amex through 3DS',
    );
    expect(got).toContain('3DS');
    expect(got.join(' ')).not.toMatch(/3PM|20/);
  });

  it('leaves issue keys and links out', () => {
    const got = texts(
      'The refund report is in PAY-12, see https://acme.atlassian.net/browse/PAY-12 for the refund window.',
    ).join(' ');
    expect(got).not.toMatch(/PAY|acme|atlassian|browse/i);
    expect(got).toContain('refund');
  });

  it('reads the subject alone', () => {
    expect(texts('', 'Send the travel protection policy email')).toContain(
      'travel protection policy',
    );
  });

  it('gives nothing for no words', () => {
    expect(keywordsOf('')).toEqual([]);
  });
});
