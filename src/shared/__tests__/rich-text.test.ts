import { describe, expect, it } from 'vitest';
import { adfMarkdown } from '../adf';
import { editorToAdf, issueTagNodes, type RichNode } from '../rich-text';

describe('an issue tag', () => {
  it('reads as `#KEY` in what is asked', () => {
    const doc: RichNode = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [...issueTagNodes('PAY-12'), { type: 'text', text: 'why?' }],
        },
      ],
    };
    expect(adfMarkdown(editorToAdf(doc))).toBe('#PAY-12 why?');
  });
});
