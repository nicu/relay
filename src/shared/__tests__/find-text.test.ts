import { describe, expect, it } from 'vitest';
import {
  findAll,
  foldCase,
  matchCountLabel,
  matchQuote,
  stepMatch,
} from '../find-text';

describe('findAll', () => {
  it('finds every match, ignoring case', () => {
    expect(findAll('Fix login, then LOGIN again', 'login')).toEqual([4, 16]);
  });

  it('never overlaps matches', () => {
    expect(findAll('aaaa', 'aa')).toEqual([0, 2]);
  });

  it('matches nothing for a blank query', () => {
    expect(findAll('anything', '')).toEqual([]);
    expect(findAll('anything', '   ')).toEqual([]);
  });

  it('keeps accents strict', () => {
    expect(findAll('café', 'cafe')).toEqual([]);
    expect(findAll('Café', 'CAFÉ')).toEqual([0]);
  });

  it('keeps offsets when a lower case is longer', () => {
    const text = 'İstanbul office';
    expect(foldCase(text)).toHaveLength(text.length);
    expect(findAll(text, 'office')).toEqual([9]);
  });
});

describe('stepMatch', () => {
  it('wraps round both ways', () => {
    expect(stepMatch(2, 3, 1)).toBe(0);
    expect(stepMatch(0, 3, -1)).toBe(2);
  });

  it('starts at an end when nothing is current', () => {
    expect(stepMatch(-1, 3, 1)).toBe(0);
    expect(stepMatch(-1, 3, -1)).toBe(2);
    expect(stepMatch(-1, 0, 1)).toBe(-1);
  });
});

describe('matchCountLabel', () => {
  it('says where you are, or that nothing matched', () => {
    expect(matchCountLabel(2, 12, 'pay')).toBe('3 of 12');
    expect(matchCountLabel(-1, 0, 'pay')).toBe('No results');
    expect(matchCountLabel(-1, 0, '')).toBe('');
  });
});

describe('matchQuote', () => {
  it('quotes the match with its line around it', () => {
    expect(matchQuote('Hide Cross ', 'Sell', ' section')).toEqual([
      { text: 'Hide Cross ', hit: false },
      { text: 'Sell', hit: true },
      { text: ' section', hit: false },
    ]);
  });

  it('cuts a long line either side, and collapses its spaces', () => {
    const quote = matchQuote('one two\n  three', 'four', ' five six', 6);
    expect(quote).toEqual([
      { text: '…three', hit: false },
      { text: 'four', hit: true },
      { text: ' five…', hit: false },
    ]);
  });

  it('leaves out an empty side', () => {
    expect(matchQuote('', 'Sell', '')).toEqual([{ text: 'Sell', hit: true }]);
  });
});
