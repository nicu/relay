// The Search page's reads (docs/plans/shell-redesign.md › 5): comments and
// descriptions holding the words, and decision records. Functions of what's
// stored alone, so the read worker answers them too (WORKER_QUERIES);
// issues are `searchIssues`.

import { topics } from '../../shared/data/topics';
import {
  authoredHits,
  commentAuthors,
  commentHits,
  commentQueries,
  commentScope,
  decisionHits,
  needleOf,
  searchWords,
} from '../../shared/search-page';
import type { DecisionRepository } from '../db/decisions';
import type { SearchRepository } from '../db/search';
import type { Queries } from './queries';
import { clampLimit, pageOf } from '../../shared/data/params';

/** Results of each kind by default, and at most. */
const LIMIT = 50;
const MAX = 200;
/** Issues whose comments (or descriptions) are read for their lines. */
const CANDIDATES = 100;

const limitOf = (limit: number | undefined) => clampLimit(limit, LIMIT, MAX);

export type SearchPageQueryName = 'searchComments' | 'searchDecisions';

export function createSearchPageQueries(deps: {
  search: Pick<SearchRepository, 'search' | 'texts' | 'comments'>;
  decisions: Pick<DecisionRepository, 'holding'>;
}): Pick<Queries, SearchPageQueryName> {
  return {
    searchComments: ({ text: asked, limit }) => {
      // A scope pill picks where to look; its words are plain again.
      const { query: text, places } = commentScope(asked);
      const queries = commentQueries(text);
      const size = limitOf(limit);
      // No words, only who wrote them (`by:`, `from:`): their comments, on
      // the issues the query's other operators let through.
      const authors = places.includes('comment') ? commentAuthors(text) : [];
      if (!queries && authors.length > 0) {
        const issues = new Map(
          deps.search
            .search(text, CANDIDATES)
            .map((issue) => [issue.key, issue]),
        );
        const written = authors.flatMap(
          (author) => deps.search.comments({ author, limit: MAX }).comments,
        );
        return {
          data: pageOf(authoredHits(issues, written, size + 1), size),
          syncedAt: null,
        };
      }
      if (!queries) return { data: { items: [], more: false }, syncedAt: null };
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
        data: pageOf(
          commentHits(text, { issues, comments, descriptions }, size + 1),
          size,
        ),
        syncedAt: null,
      };
    },
    searchDecisions: ({ text, limit }) => {
      const words = searchWords(text);
      if (words.length === 0) return { data: [], syncedAt: null };
      return {
        data: decisionHits(
          text,
          deps.decisions.holding(words.map(needleOf), MAX),
          limitOf(limit),
        ),
        syncedAt: null,
        // A decision recorded or edited changes what it finds.
        dependsOn: [topics.decisions()],
      };
    },
  };
}
