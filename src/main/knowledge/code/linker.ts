// Ties code evidence to concepts (plan §4.3): the concepts whose code paths
// hold its file, and those named by a run of one to three words of its
// symbol or detail (`TravelProtectionService.complete` → travel protection,
// `REFUND_WINDOW_DAYS` → refund window, `threeDS.brands` → 3DS).

import { byCodeUnits } from '../../../shared/knowledge/hash';
import type { CodeLinker, Glossary } from '../../../shared/knowledge/types';
import { joinNumberAcronyms, splitWords } from './words';

/** `relay-web:src/checkout/**` as a pattern: `**` crosses folders, `*` and `?` don't. */
export function globPattern(glob: string): RegExp {
  let out = '';
  for (let i = 0; i < glob.length; i++) {
    const char = glob[i];
    if (char === '*' && glob[i + 1] === '*') {
      const before = i === 0 || glob[i - 1] === '/' || glob[i - 1] === ':';
      const after = glob[i + 2];
      if (before && after === '/') {
        out += '(?:.*/)?';
        i += 2;
      } else if (out.endsWith('/') && after === undefined) {
        // `dir/**`: the folder's files at any depth.
        out = `${out.slice(0, -1)}(?:/.*)?`;
        i += 1;
      } else {
        out += '.*';
        i += 1;
      }
    } else if (char === '*') out += '[^/]*';
    else if (char === '?') out += '[^/]';
    else out += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

const patterns = new WeakMap<Glossary, { id: string; pattern: RegExp }[]>();

function pathsOf(glossary: Glossary) {
  let list = patterns.get(glossary);
  if (!list) {
    list = glossary.concepts.flatMap((concept) =>
      concept.state === 'rejected'
        ? []
        : concept.paths.map((path) => ({
            id: concept.id,
            pattern: globPattern(path),
          })),
    );
    patterns.set(glossary, list);
  }
  return list;
}

/** Terms a run of words may be: spaced, joined (PayPal), with number words as digits (3DS). */
function termsOf(run: readonly string[]): string[] {
  const glued = joinNumberAcronyms(run);
  return [run.join(' '), run.join(''), glued.join(' '), glued.join('')];
}

/** The concepts named by one to three consecutive words of `text`. */
function named(text: string, glossary: Glossary, out: Set<string>) {
  const words = splitWords(text);
  for (let start = 0; start < words.length; start++) {
    for (let size = 1; size <= 3 && start + size <= words.length; size++) {
      for (const term of termsOf(words.slice(start, start + size))) {
        const concept = glossary.byTerm(term);
        if (concept) out.add(concept.id);
      }
    }
  }
}

export const codeConcepts: CodeLinker = {
  id: 'knowledge.code-concepts',
  version: 1,
  concepts(code, glossary) {
    const out = new Set<string>();
    const where = `${code.repo}:${code.path}`;
    for (const { id, pattern } of pathsOf(glossary))
      if (pattern.test(where)) out.add(id);
    if (code.symbol) named(code.symbol, glossary, out);
    named(code.detail, glossary, out);
    return [...out].sort(byCodeUnits);
  },
};
