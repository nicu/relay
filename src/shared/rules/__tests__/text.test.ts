import { describe, expect, it } from 'vitest';
import { fillPlaceholders, placeholderHint } from '../text';

describe('placeholderHint', () => {
  it('wraps each name the When fills in braces', () => {
    expect(placeholderHint('summary')).toBe('{count} {keys}');
  });
});

describe('fillPlaceholders', () => {
  it('drops a · an empty placeholder leaves at an end or doubled', () => {
    const fill = (text: string) =>
      fillPlaceholders(text, { release: '4.2', 'release.when': '' });
    expect(fill('Added to {release} · {release.when}')).toBe('Added to 4.2');
    expect(fill('{release.when} · {release}')).toBe('4.2');
    expect(fill('{release} · {release.when} · soon')).toBe('4.2 · soon');
    // Nothing emptied: the text stays as written.
    expect(fillPlaceholders('A · {release}', { release: '4.2' })).toBe(
      'A · 4.2',
    );
  });
});
