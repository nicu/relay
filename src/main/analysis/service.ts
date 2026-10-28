// The analyzer in main (docs/plans/text-analysis.md › Caching): analyses a
// source or reads it from `text_analyses` when nothing it was made from
// changed. A new content hash or ANALYZER_VERSION redoes it; a new
// vocabulary hash redoes only the references. Tier 3 (similar issues) is
// found here, after `analyze`, as it reads the search index.

import { createHash } from 'node:crypto';
import {
  ANALYZER_VERSION,
  analyze,
  clean,
  referencesOf,
  similarityTerms,
  type Analysis,
  type AnalysisInput,
  type Reference,
  type Vocabulary,
} from '../../shared/analysis';
import type { AnalysisRepository, AnalysisSource } from '../db/analyses';
import type { SearchRepository } from '../db/search';
import { buildVocabulary } from './vocabulary';

/** Similar issues kept at most. */
const SIMILAR = 3;
/**
 * BM25 (negated) a similar issue needs at least, and half the best one's.
 * Measured on real mail: below 20, even three shared words were chance
 * (`release, started, improve`).
 */
const SIMILAR_FLOOR = 20;
/** Distinct keywords a similar issue must share with the text. */
const SIMILAR_SHARED = 3;

/** One form for a word and its plural: `apps` and `app` count once. */
const singular = (word: string) =>
  word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
    ? word.slice(0, -1)
    : word;
/** A vocabulary marked stale is rebuilt at most this often. */
const REBUILD_AFTER = 60_000;

export interface AnalysisServiceDeps {
  analyses: AnalysisRepository;
  search: SearchRepository;
  /** The site's project keys and host, as known now. */
  site: () => { projectKeys: string[]; host?: string };
  now?: () => number;
}

export interface AnalyseOptions {
  /** Add tier 3, the stored issues like it (mail). */
  similar?: boolean;
}

export type AnalysisService = ReturnType<typeof createAnalysisService>;

/** What a cached analysis was made from, but the vocabulary. */
function contentHash(input: AnalysisInput) {
  const { text, ...rest } = input;
  return createHash('sha256')
    .update(JSON.stringify([clean(text).text, rest]))
    .digest('hex')
    .slice(0, 32);
}

/**
 * Tier 3: the stored issues the search index finds for the analysis's
 * keywords, at most 3, each sharing at least 3 distinct keywords with the
 * text and scoring above a floor; those of a project a tier 1 or 2 hit
 * names first. Issues it already references don't come back. Its evidence
 * is the words it shares (no place in the text: `start` = `end` = 0).
 */
export function findSimilar(
  analysis: Analysis,
  search: SearchRepository,
): Reference[] {
  const terms = [
    ...new Map(similarityTerms(analysis).map((t) => [singular(t), t])).values(),
  ];
  if (terms.length < SIMILAR_SHARED) return [];
  const known = new Set(
    analysis.references
      .filter((r) => r.kind === 'issue' || r.kind === 'epic')
      .map((r) => r.id),
  );
  const projects = new Set(
    analysis.references
      .filter((r) => r.kind === 'issue' || r.kind === 'epic')
      .map((r) => r.id.slice(0, r.id.lastIndexOf('-'))),
  );
  const found = search.similar(terms, SIMILAR * 4);
  const best = found[0]?.score ?? 0;
  const floor = Math.max(SIMILAR_FLOOR, best / 2);
  return found
    .filter(
      (hit) =>
        hit.score >= floor &&
        new Set(hit.shared.map(singular)).size >= SIMILAR_SHARED &&
        !known.has(hit.key),
    )
    .sort(
      (a, b) =>
        Number(!projects.has(a.projectKey)) -
          Number(!projects.has(b.projectKey)) || b.score - a.score,
    )
    .slice(0, SIMILAR)
    .map((hit) => ({
      kind: 'issue',
      id: hit.key,
      tier: 3,
      // 0.3 to 0.6: never as sure as a name found in the text.
      score:
        Math.round((0.3 + 0.3 * Math.min(1, hit.score / (best || 1))) * 1000) /
        1000,
      evidence: { start: 0, end: 0, text: hit.shared.join(', ') },
    }));
}

export function createAnalysisService(deps: AnalysisServiceDeps) {
  const now = deps.now ?? Date.now;
  let vocabulary: Vocabulary | null = null;
  let builtAt = 0;
  let stale = false;

  /** The vocabulary, rebuilt when issues changed (at most once a minute). */
  const current = (): Vocabulary => {
    if (!vocabulary || (stale && now() - builtAt >= REBUILD_AFTER)) {
      vocabulary = buildVocabulary(deps.analyses.corpus(), deps.site());
      builtAt = now();
      stale = false;
    }
    return vocabulary;
  };

  const withSimilar = (analysis: Analysis, options: AnalyseOptions) =>
    options.similar
      ? {
          ...analysis,
          references: [
            ...analysis.references.filter((r) => r.tier < 3),
            ...findSimilar(
              {
                ...analysis,
                references: analysis.references.filter((r) => r.tier < 3),
              },
              deps.search,
            ),
          ],
        }
      : analysis;

  return {
    vocabulary: current,
    /** Issues changed: the next analysis builds the vocabulary again. */
    invalidate() {
      stale = true;
    },
    /** The vocabulary is built again now (`mail.reanalyse`). */
    rebuild() {
      vocabulary = null;
    },
    /**
     * The source's analysis: the stored one while its content, the analyzer
     * and the vocabulary are as it was made with; its references redone
     * when only the vocabulary changed; else analysed again. Stored either way.
     */
    analyse(
      kind: AnalysisSource,
      id: string,
      input: AnalysisInput,
      options: AnalyseOptions = {},
    ): Analysis {
      const words = current();
      const hash = contentHash(input);
      const stored = deps.analyses.get(kind, id);
      if (
        stored &&
        stored.contentHash === hash &&
        stored.version === ANALYZER_VERSION
      ) {
        if (stored.vocabularyHash === words.hash) return stored.analysis;
        const analysis = withSimilar(
          { ...stored.analysis, references: referencesOf(input, words) },
          options,
        );
        deps.analyses.put(kind, id, {
          ...stored,
          vocabularyHash: words.hash,
          analysis,
        });
        return analysis;
      }
      const analysis = withSimilar(analyze(input, words), options);
      deps.analyses.put(kind, id, {
        contentHash: hash,
        version: ANALYZER_VERSION,
        vocabularyHash: words.hash,
        analysis,
      });
      return analysis;
    },
    /** A text read now and kept nowhere (Develop › Analyzer). */
    preview(input: AnalysisInput, options: AnalyseOptions = {}): Analysis {
      return withSimilar(analyze(input, current()), options);
    },
    get: (kind: AnalysisSource, id: string) =>
      deps.analyses.get(kind, id)?.analysis ?? null,
    many: (kind: AnalysisSource, ids: readonly string[]) =>
      deps.analyses.many(kind, ids),
    drop: (kind: AnalysisSource, ids: readonly string[]) =>
      deps.analyses.delete(kind, ids),
    clear: (kind: AnalysisSource) => deps.analyses.clear(kind),
    keep: (kind: AnalysisSource, ids: readonly string[]) =>
      deps.analyses.keep(kind, ids),
  };
}
