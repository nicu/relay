// Every extractor product knowledge runs (docs/plans/product-knowledge.md
// §7), in one place: the worker runs them, and its versions hash tells main
// whether the projection is current. Code extractors load tree-sitter
// grammars first, so the set is made once, asynchronously.

import { TEXT_EXTRACTORS } from '../../shared/knowledge/extractors';
import { PHRASE_EXTRACTOR } from '../../shared/knowledge/extractors/phrases';
import type { Extractors } from '../../shared/knowledge/types';
import { createCodeExtractors } from './code';

let loading: Promise<Extractors> | null = null;

/** The extractors, made once per process. */
export function loadExtractors(): Promise<Extractors> {
  loading ??= createCodeExtractors().then((code) => ({
    items: [...TEXT_EXTRACTORS.items, PHRASE_EXTRACTOR, ...code.items],
    passages: [...TEXT_EXTRACTORS.passages],
    code: code.code,
  }));
  return loading;
}
