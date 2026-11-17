// The Search page's reads (docs/plans/shell-redesign.md › 5): comments and
// descriptions holding the words, and fetched docs and decision records.
// Functions of what's stored alone, so the read worker answers them too
// (WORKER_QUERIES); issues are `searchIssues`, commits and code product
// knowledge's `knowledgeSearch`.

import { topics } from '../../shared/data/topics';
import { docUrlOfItem } from '../../shared/docs/model';
import {
  commentHits,
  commentQueries,
  commentScope,
  docHits,
  needleOf,
  searchWords,
  type StoredDoc,
} from '../../shared/search-page';
import type { DecisionRepository } from '../db/decisions';
import type { KnowledgeRepository } from '../db/knowledge';
import type { SearchRepository } from '../db/search';
import type { Queries } from './queries';

/** Results of each kind by default, and at most. */
const LIMIT = 50;
const MAX = 200;
/** Issues whose comments (or descriptions) are read for their lines. */
const CANDIDATES = 100;

const limitOf = (limit: number | undefined) =>
  Math.min(MAX, Math.max(1, Math.floor(limit ?? LIMIT) || LIMIT));

export type SearchPageQueryName = 'searchComments' | 'searchDocs';

export function createSearchPageQueries(deps: {
  search: Pick<SearchRepository, 'search' | 'texts'>;
  /** The knowledge log (relay.db): every doc's latest fetch. */
  log: Pick<KnowledgeRepository, 'latestItemsOfKind'>;
  decisions: Pick<DecisionRepository, 'holding'>;
}): Pick<Queries, SearchPageQueryName> {
  return {
    searchComments: ({ text: asked, limit }) => {
      // A scope pill picks where to look; its words are plain again.
      const { query: text, places } = commentScope(asked);
      const queries = commentQueries(text);
      if (!queries) return { data: [], syncedAt: null };
      // The issues whose comments hold the words (and the query's
      // operators), and those whose description does: FTS ranks them.
      const commented = places.includes('comment')
        ? deps.search.search(queries.comments, CANDIDATES)
        : [];
      const described = places.includes('description')
        ? deps.search.search(queries.descriptions, CANDIDATES)
        : [];
      const issues = new Map(
        [...commented, ...described].map((issue) => [issue.key, issue]),
      );
      const { comments } = deps.search.texts(commented.map((i) => i.key));
      const { descriptions } = deps.search.texts(described.map((i) => i.key));
      return {
        data: commentHits(
          text,
          { issues, comments, descriptions },
          limitOf(limit),
        ),
        syncedAt: null,
      };
    },
    searchDocs: ({ text, limit }) => {
      const words = searchWords(text);
      if (words.length === 0) {
        return { data: { docs: [], decisions: [] }, syncedAt: null };
      }
      const docs = deps.log
        .latestItemsOfKind(['doc.page'])
        .flatMap((item): StoredDoc[] => {
          const docId = docUrlOfItem(item.id);
          if (!docId || item.kind !== 'doc.page') return [];
          const { title, text: body } = item.content;
          return [{ docId, title, text: body, fetchedAt: item.occurredAt }];
        });
      const max = limitOf(limit);
      return {
        data: docHits(
          text,
          docs,
          deps.decisions.holding(words.map(needleOf), MAX),
          max,
        ),
        syncedAt: null,
        // A decision recorded or edited changes what it finds.
        dependsOn: [topics.decisions()],
      };
    },
  };
}
