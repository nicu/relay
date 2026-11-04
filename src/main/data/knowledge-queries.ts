// Product knowledge's reads (docs/plans/product-knowledge.md §5, §8).
// STUB: the answering stream implements these over the projection.

import type { Queries } from './queries';

export type KnowledgeQueryName = Extract<keyof Queries, `knowledge${string}`>;

export function createKnowledgeQueries(): Pick<Queries, KnowledgeQueryName> {
  const empty = <T>(data: T) => ({ data, syncedAt: null });
  return {
    knowledgeConcepts: () => empty([]),
    knowledgeConcept: () => empty(null),
    knowledgeHistory: () => empty({ groups: [] }),
    knowledgeDiscussed: () => empty([]),
    knowledgeRelease: () => empty({ groups: [] }),
    knowledgeEvidence: () => empty(null),
    knowledgeAsk: ({ question }) =>
      empty({
        id: '',
        question,
        reading: { kind: 'does', concepts: [], words: [] },
        result: 'no-evidence',
        lead: [],
        groups: [],
        timeline: [],
        conflicts: [],
        searched: { projects: [], issues: 0, repos: [], passages: 0 },
        closest: [],
      }),
    knowledgeConflicts: () => empty([]),
  };
}
