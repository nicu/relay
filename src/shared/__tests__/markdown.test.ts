import { describe, expect, it } from 'vitest';
import { plainMarkdown } from '../markdown';

describe('plainMarkdown', () => {
  it('reads Markdown as one plain run of text', () => {
    expect(
      plainMarkdown(
        '# Steps\n\n1. Open **the** [cart](https://x.test)\n2. Pay\n\n- `one`\n\n```\ncode\n```\n\nDone.',
      ),
    ).toBe('Steps 1. Open the cart 2. Pay one Done.');
  });

  it('is empty for nothing', () => {
    expect(plainMarkdown('')).toBe('');
  });
});
