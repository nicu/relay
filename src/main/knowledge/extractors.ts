// Every extractor product knowledge runs (docs/plans/product-knowledge.md
// §7), in one place: the worker runs them, and main hashes their ids and
// versions to tell whether the projection is current. Code extractors load
// tree-sitter grammars first, so the set is made once, asynchronously.

import type { Extractors } from '../../shared/knowledge/types';

let loading: Promise<Extractors> | null = null;

/** The extractors, made once per process. */
export function loadExtractors(): Promise<Extractors> {
  loading ??= Promise.resolve({ items: [], passages: [], code: [] });
  return loading;
}
