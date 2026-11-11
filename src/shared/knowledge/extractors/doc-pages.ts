// Doc snapshots (docs/plans/doc-sources.md) as passages: the same split as
// a repository's Markdown (`markdownPassages`, by heading, paragraph, list
// item and table row), located under the doc's address, so search finds a
// web page, an attachment or a local file as it finds a README.

import type { ItemExtractor } from '../types';
import { markdownPassages } from './docs';

export const docPages: ItemExtractor = {
  id: 'knowledge.docPages',
  version: 1,
  kinds: ['doc.page'],
  extract(item) {
    if (item.kind !== 'doc.page') return {};
    return {
      passages: markdownPassages(item.content.url, item.content.text, {
        kind: 'doc',
        author: item.author,
        writtenAt: item.occurredAt,
      }),
    };
  },
};
