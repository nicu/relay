import { describe, expect, it } from 'vitest';
import { placeholderHint } from '../text';

describe('placeholderHint', () => {
  it('wraps each name the When fills in braces', () => {
    expect(placeholderHint('summary')).toBe('{count} {keys}');
  });
});
