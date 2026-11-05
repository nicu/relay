import { describe, expect, it } from 'vitest';
import { mentionName } from '../mention-names';

describe('mentionName', () => {
  const known = ['Trudy Turner', 'Mihai Cotoi', 'Mary Jane Watson', 'Ana'];

  it('ends at the name of someone known, not at the next word', () => {
    expect(mentionName('Trudy Turner Hi', known)).toBe('Trudy Turner');
    expect(mentionName('Mihai Cotoi This', known)).toBe('Mihai Cotoi');
    expect(mentionName('Mary Jane Watson', known)).toBe('Mary Jane Watson');
    expect(mentionName('Ana Said', known)).toBe('Ana');
  });

  it('takes whole words only', () => {
    expect(mentionName('Anabel Pop', known)).toBe('Anabel Pop');
  });

  it('gives someone unknown their first two words', () => {
    expect(mentionName('Iulia Crisan This', known)).toBe('Iulia Crisan');
    expect(mentionName('Iulia', [])).toBe('Iulia');
  });
});
