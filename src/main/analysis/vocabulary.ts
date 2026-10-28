// The analyzer's vocabulary (docs/plans/text-analysis.md › Input), built
// from what SQLite holds: the site's project keys and host, epics,
// components, labels and versions, and how many issues hold each word.

import { createHash } from 'node:crypto';
import type { Named, Vocabulary } from '../../shared/analysis';
import { tokensOf } from '../../shared/analysis/segment';
import type { Corpus } from '../db/analyses';

const byName = (list: Named[]) =>
  [...new Map(list.map((n) => [`${n.id}\u0000${n.name}`, n])).values()].sort(
    (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
  );

/**
 * The vocabulary of `corpus`, with the site's own project keys (those
 * stored issues have too) and its host. The hash covers what references
 * are found by (keys, host, names): the word counts move with every sync,
 * and a reference found with yesterday's counts still holds.
 */
export function buildVocabulary(
  corpus: Corpus,
  site: { projectKeys: string[]; host?: string },
): Vocabulary {
  const documentFrequency: Record<string, number> = Object.create(null);
  for (const text of corpus.documents) {
    for (const word of new Set(tokensOf(text))) {
      documentFrequency[word] = (documentFrequency[word] ?? 0) + 1;
    }
  }
  const projectKeys = [
    ...new Set(
      [...site.projectKeys, ...corpus.projectKeys].map((k) => k.toUpperCase()),
    ),
  ].sort();
  const vocabulary: Omit<Vocabulary, 'hash'> = {
    projectKeys,
    ...(site.host ? { host: site.host } : {}),
    epics: byName(corpus.epics),
    components: byName(corpus.components),
    labels: byName(corpus.labels),
    versions: byName(corpus.versions),
    documentFrequency,
    documentCount: corpus.documents.length,
  };
  const hash = createHash('sha256')
    .update(
      JSON.stringify([
        projectKeys,
        site.host ?? '',
        vocabulary.epics,
        vocabulary.components,
        vocabulary.labels,
        vocabulary.versions,
      ]),
    )
    .digest('hex')
    .slice(0, 16);
  return { ...vocabulary, hash };
}

/** `acme.atlassian.net` from `https://acme.atlassian.net/…`. */
export function hostOf(url: string | null | undefined) {
  if (!url) return undefined;
  try {
    return new URL(url).hostname.toLowerCase() || undefined;
  } catch {
    return undefined;
  }
}
