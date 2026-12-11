import { describe, expect, it } from 'vitest';
import { adfMarkdown } from '../adf';
import { plainMarkdown } from '../markdown';
import { markdownAdf } from '../markdown-adf';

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

describe('mentions through Markdown', () => {
  const doc = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Ask ' },
          { type: 'mention', attrs: { id: '557058:a-b', text: '@Ana Pop' } },
          { type: 'text', text: ' first' },
        ],
      },
    ],
  };

  it('keeps who is mentioned from ADF to Markdown and back', () => {
    const markdown = adfMarkdown(doc);
    expect(markdown).toBe('Ask [@Ana Pop](mention:557058:a-b) first');
    expect(markdownAdf(markdown).content).toEqual(doc.content);
  });

  it('reads a mention as its name in plain text', () => {
    expect(plainMarkdown('Ask [@Ana Pop](mention:557058:a-b) first')).toBe(
      'Ask @Ana Pop first',
    );
  });

  it('writes a mention without an id as its name', () => {
    expect(
      adfMarkdown({
        type: 'paragraph',
        content: [{ type: 'mention', attrs: { text: '@Ana' } }],
      }),
    ).toBe('@Ana');
  });
});
