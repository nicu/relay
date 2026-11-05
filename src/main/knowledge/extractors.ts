// Every extractor product knowledge runs (docs/plans/product-knowledge.md
// §7), in one place: the worker runs them, and their versions' hash tells
// whether the index is current. They split Jira, commits and docs into the
// passages search reads; links come from the log itself (links.ts).

import { TEXT_EXTRACTORS } from '../../shared/knowledge/extractors';
import type { Extractors } from '../../shared/knowledge/types';

const EXTRACTORS: Extractors = { items: TEXT_EXTRACTORS.items };

/** The extractors. */
export function loadExtractors(): Promise<Extractors> {
  return Promise.resolve(EXTRACTORS);
}
