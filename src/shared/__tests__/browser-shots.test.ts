import { describe, expect, it } from 'vitest';
import { shotArea, shotEncoding } from '../browser';

describe('a screenshot’s area', () => {
  it('is the viewport unless a page or an element is named', () => {
    expect(shotArea({})).toBe('viewport');
    expect(shotArea({ fullPage: true })).toBe('page');
    expect(shotArea({ selector: '#total' })).toBe('element');
    // An element wins over the whole page.
    expect(shotArea({ fullPage: true, text: 'Total' })).toBe('element');
  });
});

describe('a screenshot’s encoding', () => {
  it('is WebP at 85 for a whole page, PNG for anything else, unless asked', () => {
    expect(shotEncoding({ fullPage: true })).toEqual({
      format: 'webp',
      quality: 85,
    });
    expect(shotEncoding({})).toEqual({ format: 'png', quality: 85 });
    expect(
      shotEncoding({ selector: '#a', format: 'jpeg', quality: 140 }),
    ).toEqual({ format: 'jpeg', quality: 100 });
  });
});
