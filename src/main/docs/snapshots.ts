// A fetched doc into the knowledge log (docs/plans/doc-sources.md ›
// Engine): redacted, then appended as a `doc:<url>` item only when its text
// changed (by content hash), so each version is kept once; every fetch's
// outcome is recorded for the rail and `docs_for`.

import { docItemId } from '../../shared/docs/model';
import { stableHash } from '../../shared/knowledge/hash';
import { redactSecrets } from '../../shared/knowledge/redact';
import type { ItemOf } from '../../shared/knowledge/types';
import type { DocRepository } from '../db/docs';
import type { KnowledgeRepository } from '../db/knowledge';
import type { DocFetchOutcome } from './fetch';

/** The log item of a doc's snapshot. */
export function docSnapshotItem(
  url: string,
  title: string,
  markdown: string,
  fetchedAt: number,
): ItemOf<'doc.page'> {
  const text = redactSecrets(markdown);
  return {
    id: docItemId(url),
    source: 'web',
    kind: 'doc.page',
    occurredAt: fetchedAt,
    author: null,
    content: { url, title, text, contentHash: stableHash(text) },
  };
}

/**
 * Keeps a fetch's outcome; a snapshot only when it's new. True when the log
 * got a new version (the index needs a run).
 */
export function storeSnapshot(
  { log, docs }: { log: KnowledgeRepository; docs: DocRepository },
  url: string,
  outcome: DocFetchOutcome,
  now: number,
): boolean {
  docs.recordFetch({
    url,
    status: outcome.status,
    triedAt: now,
    error: outcome.status === 'ok' ? null : outcome.error,
  });
  if (outcome.status !== 'ok') return false;
  const item = docSnapshotItem(url, outcome.title, outcome.markdown, now);
  const latest = log.itemVersions(item.id).at(-1)?.item;
  if (
    latest?.kind === 'doc.page' &&
    latest.content.contentHash === item.content.contentHash &&
    latest.content.title === item.content.title
  ) {
    return false;
  }
  return log.appendItems([item], now) > 0;
}
