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
  fileAuthors,
  lastCommits,
  relatedOfMany,
  issueCode,
  topicPage,
  topics,
  type LinkIndex,
} from '../../shared/knowledge/links';
import { tokens } from '../../shared/knowledge/words';
import {
  issueEvidence,
  possibleRegressions,
  type RegressionFacts,
} from '../../shared/knowledge/evidence';
import { hybridRanking } from '../../shared/knowledge/hybrid';
import { SEARCH_HITS, searchResult } from '../../shared/knowledge/search';
import type { DocSearchHit, SearchResult } from '../../shared/knowledge/api';
import { headingSlug } from '../../shared/knowledge/extractors/docs';
import type { ItemKind } from '../../shared/knowledge/types';
import { docItemId, docTitleOf, docUrlOfItem } from '../../shared/docs/model';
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
  'knowledgeDocSearch',
  'knowledgeIssueEvidence',
  'knowledgeRegressions',
  'knowledgeFileAuthors',
  'knowledgeRelated',
  'knowledgeLastCommits',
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
        (query === 'knowledgeSearch' || query === 'knowledgeDocSearch') &&
        !(params as QueryParams<'knowledgeSearch'>).text.trim()
          ? Promise.resolve({
              data: query === 'knowledgeSearch' ? { hits: [], files: [] } : [],
              syncedAt: null,
            })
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
  /**
   * What evidence reads beside the log (relay.db's issues and dismissals):
   * none, and no issue has a creation date, so none is a possible
   * regression.
   */
  evidence?: EvidenceFactsSource;
}

/** What evidence reads beside the log. */
export interface EvidenceFactsSource {
  /** When each of these stored issues was created. */
  createdAt(keys: string[]): Map<string, number>;
  /** The possible regressions marked Not related on an issue. */
  dismissed(key: string): Set<string>;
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

  /** Doc titles by item id, as the last index run left the log. */
  let titles: { run: number; byItem: Map<string, string> } | null = null;
  const docTitles = () => {
    const id = deps.repository.lastRun()?.id ?? 0;
    if (titles?.run === id) return titles.byItem;
    const byItem = new Map<string, string>();
    for (const item of deps.repository.latestItemsOfKind(['doc.page'])) {
      if (item.kind === 'doc.page') byItem.set(item.id, item.content.title);
    }
    titles = { run: id, byItem };
    return byItem;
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
    knowledgeFileAuthors: ({ groups }) =>
      snapshot((index) =>
        (Array.isArray(groups) ? groups : []).map((keys) =>
          fileAuthors(index, Array.isArray(keys) ? keys : []),
        ),
      ),
    knowledgeRelated: ({ keys }) =>
      snapshot((index) =>
        relatedOfMany(index, Array.isArray(keys) ? keys : []),
      ),
    knowledgeLastCommits: () => snapshot((index) => lastCommits(index)),
    knowledgeTopic: ({ id }) => snapshot((index) => topicPage(index, id)),
    knowledgeDocSearch: ({ text, docIds, k }) => {
      const match = searchExpression(tokens(text).map((one) => one.text));
      const limit = Math.min(Math.max(k ?? 10, 1), SEARCH_HITS);
      const ids = match
        ? deps.repository.searchPassages(
            match,
            limit,
            ['doc'],
            docIds?.map(docItemId),
          )
        : [];
      const byItem = docTitles();
      const data = deps.repository
        .passagesByIds(ids)
        .flatMap((passage): DocSearchHit[] => {
          const url = docUrlOfItem(passage.itemId);
          if (!url) return [];
          const heading = passage.headingPath.at(-1);
          return [
            {
              docId: url,
              title: byItem.get(passage.itemId) || docTitleOf(url),
              headingPath: passage.headingPath,
              section: heading ? headingSlug(heading) : null,
              quote: passage.text,
              fetchedAt: passage.writtenAt,
            },
          ];
        });
      return { data, syncedAt: deps.repository.lastRun()?.finishedAt ?? null };
    },
    knowledgeSearch: (params) => search(params, null),
    hybridSearch: search,
    knowledgeIssueEvidence: ({ key }) =>
      snapshot((index) => issueEvidence(index, key, factsOf([key]).get(key)!)),
    knowledgeRegressions: ({ keys }) =>
      snapshot((index) => {
        const facts = factsOf(keys);
        const out: Record<string, string[]> = {};
        for (const key of keys) {
          const causes = possibleRegressions(index, key, facts.get(key)!);
          if (causes.length) out[key] = causes.map((one) => one.cause.key);
        }
        return out;
      }),
  };

  /** The facts each issue's evidence reads beside the log. */
  function factsOf(keys: string[]): Map<string, RegressionFacts> {
    const created = deps.evidence?.createdAt(keys) ?? new Map();
    return new Map(
      keys.map((key) => [
        key,
        {
          createdAt: created.get(key) ?? null,
          exclude: deps.evidence?.dismissed(key) ?? new Set(),
        },
      ]),
    );
  }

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
