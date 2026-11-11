// A capture saved to knowledge (docs/plans/capture.md) as passages: its
// title, then one per paragraph (a chat's message is a paragraph), at
// `title`, `p1`, `p2`…, scoped to the issue it's linked to, so search finds
// it and quotes it under its issue.

import type { ItemExtractor, PassageDraft } from '../types';

/** Longest passage: a pasted wall of text is cut, still found by its start. */
const PASSAGE_MAX = 2_000;

export const captureText: ItemExtractor = {
  id: 'knowledge.capture',
  version: 1,
  kinds: ['capture'],
  extract(item) {
    if (item.kind !== 'capture') return {};
    const { content } = item;
    const base = {
      kind: 'capture' as const,
      headingPath: [content.title],
      author: item.author,
      writtenAt: item.occurredAt,
      ...(content.issueKey ? { issueKey: content.issueKey } : {}),
    };
    const paragraphs = content.text
      .split(/\n\s*\n/)
      .map((paragraph) => paragraph.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const passages: PassageDraft[] = [
      { ...base, locator: 'title', headingPath: [], text: content.title },
      ...paragraphs.map((text, index) => ({
        ...base,
        locator: `p${index + 1}`,
        text: text.slice(0, PASSAGE_MAX),
      })),
    ];
    return { passages };
  },
};
