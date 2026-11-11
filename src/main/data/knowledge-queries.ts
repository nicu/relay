// Product knowledge's reads (docs/plans/product-knowledge.md): what Jira
// and git prove about issues, commits, files and releases (links.ts), from
// the log, indexed once per index run; and search over the passages the
// index holds. They run in product knowledge's utility process
// (knowledge/worker.ts); main's registry forwards to it
// (`workerKnowledgeQueries`).

import type { Snapshot } from '../../shared/data/models';
import type {
  QueryName,
  QueryParams,
  QueryResult,
} from '../../shared/data/queries';
import {
  buildLinkIndex,
  codeIssues,
  issueCode,
  topicPage,
  topics,
  type LinkIndex,
} from '../../shared/knowledge/links';
import { tokens } from '../../shared/knowledge/words';
import { hybridRanking } from '../../shared/knowledge/hybrid';
import { SEARCH_HITS, searchResult } from '../../shared/knowledge/search';
import type { SearchResult } from '../../shared/knowledge/api';
import type { ItemKind } from '../../shared/knowledge/types';
import { searchExpression, type KnowledgeRepository } from '../db/knowledge';
import type { Queries } from './queries';

export type KnowledgeQueryName = Extract<QueryName, `knowledge${string}`>;

/** Knowledge's queries as they run where the index is: answered now. */
export type KnowledgeQueries = {
  [Q in KnowledgeQueryName]: (
    params: QueryParams<Q>,
  ) => Snapshot<QueryResult<Q>>;
};

/** Every knowledge query, by name. */
export const KNOWLEDGE_QUERIES = [
  'knowledgeIssueCode',
  'knowledgeCodeIssues',
  'knowledgeTopics',
  'knowledgeTopic',
  'knowledgeSearch',
] as const satisfies readonly KnowledgeQueryName[];

/**
 * Main's knowledge queries: each one asked of the utility process that
 * holds the index (`ask`), so reading a large log never holds main's
 * thread.
 */
export function workerKnowledgeQueries(
  ask: (query: KnowledgeQueryName, params: unknown) => Promise<unknown>,
): Pick<Queries, KnowledgeQueryName> {
  return Object.fromEntries(
    KNOWLEDGE_QUERIES.map((query) => [
      query,
      (params: unknown) =>
        // Nothing to search (⌘K as it opens): no trip to the process.
        query === 'knowledgeSearch' &&
        !(params as QueryParams<'knowledgeSearch'>).text.trim()
          ? Promise.resolve({ data: { hits: [], files: [] }, syncedAt: null })
          : ask(query, params),
    ]),
  ) as unknown as Pick<Queries, KnowledgeQueryName>;
}

/** The log's items links read: issues, comments, changelogs, versions, tags, commits, trees. */
const LINK_KINDS: readonly ItemKind[] = [
  'jira.issue',
  'jira.comment',
  'jira.changelog',
  'jira.version',
  'git.tag',
  'git.commit',
  'git.tree',
];

export interface KnowledgeQueryDeps {
  repository: KnowledgeRepository;
}

/** Knowledge's queries, and search fused with the nearest passages by meaning. */
export type KnowledgeQueriesWithMeaning = KnowledgeQueries & {
  /**
   * `knowledgeSearch` fused with `nearest`, the passages nearest the text
   * in meaning (best first, already in its kinds), as the worker found
   * them with its embedding model (docs/plans/hybrid-search.md).
   */
  hybridSearch(
    params: QueryParams<'knowledgeSearch'>,
    nearest: readonly string[],
  ): Snapshot<SearchResult>;
};

export function createKnowledgeQueries(
  deps: KnowledgeQueryDeps,
): KnowledgeQueriesWithMeaning {
  let cached: {
    run: number;
    index: LinkIndex;
    syncedAt: number | null;
  } | null = null;

  /** The link index as the last index run left the log. */
  const current = () => {
    const run = deps.repository.lastRun();
    const id = run?.id ?? 0;
    if (cached?.run === id) return cached;
    cached = {
      run: id,
      index: buildLinkIndex(deps.repository.latestItemsOfKind(LINK_KINDS)),
      syncedAt: run?.finishedAt ?? null,
    };
    return cached;
  };

  const snapshot = <T>(read: (index: LinkIndex) => T) => {
    const { index, syncedAt } = current();
    return { data: read(index), syncedAt };
  };

  return {
    knowledgeIssueCode: ({ key }) => snapshot((index) => issueCode(index, key)),
    knowledgeCodeIssues: ({ repo, path }) =>
      snapshot((index) => codeIssues(index, repo ?? null, path)),
    knowledgeTopics: ({ filter }) => snapshot((index) => topics(index, filter)),
    knowledgeTopic: ({ id }) => snapshot((index) => topicPage(index, id)),
    knowledgeSearch: (params) => search(params, null),
    hybridSearch: search,
  };

  /** Full-text search's passages, fused with `nearest` when there are vectors. */
  function search(
    { text, kinds }: QueryParams<'knowledgeSearch'>,
    nearest: readonly string[] | null,
  ) {
    return snapshot((index) => {
      const match = searchExpression(tokens(text).map((one) => one.text));
      const lexical = match
        ? deps.repository.searchPassages(match, SEARCH_HITS, kinds)
        : [];
      const ranking = hybridRanking({
        lexical,
        semantic: nearest,
        limit: SEARCH_HITS,
      });
      return searchResult(
        text,
        deps.repository.passagesByIds(ranking.ids),
        index,
        nearest ? ranking.match : undefined,
      );
    });
  }
}
