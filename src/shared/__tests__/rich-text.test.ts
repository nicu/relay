import { describe, expect, it } from 'vitest';
import { adfMarkdown } from '../adf';
import {
  adfToEditor,
  editorToAdf,
  ISSUE_TAG,
  issueTagNodes,
  tagIssue,
  type RichNode,
} from '../rich-text';

const tagsIn = (doc: RichNode): string[] => [
  ...(doc.type === ISSUE_TAG ? [String(doc.attrs?.key)] : []),
  ...(doc.content ?? []).flatMap(tagsIn),
];

const written = (text: string): RichNode => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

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

  it('goes first in an empty box, keeping what is written', () => {
    expect(tagsIn(tagIssue(adfToEditor(null), 'PAY-12', null))).toEqual([
      'PAY-12',
    ]);
    const kept = tagIssue(written('why?'), 'PAY-12', null);
    expect(adfMarkdown(editorToAdf(kept))).toBe('#PAY-12 why?');
  });

  it('replaces the tag named, and is put once', () => {
    const first = tagIssue(written('why?'), 'PAY-12', null);
    const swapped = tagIssue(first, 'PAY-14', 'PAY-12');
    expect(tagsIn(swapped)).toEqual(['PAY-14']);
    expect(tagIssue(swapped, 'PAY-14', null)).toBe(swapped);
    // The tag replaced is gone: the new one goes first.
    expect(tagsIn(tagIssue(written('x'), 'PAY-1', 'PAY-9'))).toEqual(['PAY-1']);
  });
});
