// Where a passage names a concept (plan §4.3): every name and alias in the
// glossary, matched word by word as `conceptKey` folds them (any case, any
// diacritics, `3-D Secure` as `3 D secure`), a trailing plural `s` allowed,
// the longest first and none overlapping. Offsets are in the original text.

import { byCodeUnits } from '../hash';
import type { Glossary, Mention, PassageExtractor } from '../types';

type Found = Omit<Mention, 'passageId'>;

interface Node {
  next: Map<string, Node>;
  /** The concept a term ending here means. */
  concept?: string;
}

const trie = (): Node => ({ next: new Map() });

/** Letters and digits, with the marks that go on them. */
const WORD = /[\p{L}\p{M}\p{N}]+/gu;

/** A word as `conceptKey` folds it; folded words never hold a dash. */
const fold = (word: string) =>
  word
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase();

interface Word {
  start: number;
  end: number;
  key: string;
}

export function words(text: string): Word[] {
  const out: Word[] = [];
  for (const match of text.matchAll(WORD)) {
    const key = fold(match[0]);
    if (key) {
      out.push({ start: match.index, end: match.index + match[0].length, key });
    }
  }
  return out;
}

/** The glossary's terms as a trie of folded words, built once per glossary. */
const matchers = new WeakMap<Glossary, Node>();

function matcher(glossary: Glossary): Node {
  const known = matchers.get(glossary);
  if (known) return known;
  const root = trie();
  for (const concept of glossary.concepts) {
    if (concept.state === 'rejected') continue;
    for (const term of [concept.name, ...concept.aliases]) {
      // When two concepts claim a term, the glossary says whose it is.
      const owner = glossary.byTerm(term);
      const keys = words(term).map((word) => word.key);
      if (!owner || !keys.length) continue;
      let node = root;
      for (const key of keys) {
        let next = node.next.get(key);
        if (!next) node.next.set(key, (next = trie()));
        node = next;
      }
      node.concept ??= owner.id;
    }
  }
  matchers.set(glossary, root);
  return root;
}

/** Links read as nothing: `…/must-send-3ds` names no concept and says nothing. */
const LINK = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
export const maskLinks = (text: string) =>
  text.replace(LINK, (link) => ' '.repeat(link.length));

/** Every concept a text names, in text order, links aside. */
export function findMentions(text: string, glossary: Glossary): Found[] {
  const root = matcher(glossary);
  if (!root.next.size) return [];
  const all = words(maskLinks(text));
  // The longest term starting at each word, by the words it spans.
  const candidates: { first: number; last: number; conceptId: string }[] = [];
  for (let first = 0; first < all.length; first++) {
    let node: Node | undefined = root;
    let best: (typeof candidates)[number] | undefined;
    for (let at = first; node && at < all.length; at++) {
      const { key } = all[at];
      const singular =
        key.length > 1 && key.endsWith('s')
          ? node.next.get(key.slice(0, -1))
          : undefined;
      if (singular?.concept) {
        best = { first, last: at, conceptId: singular.concept };
      }
      node = node.next.get(key);
      if (node?.concept) best = { first, last: at, conceptId: node.concept };
    }
    if (best) candidates.push(best);
  }
  // Longest first; one overlapping a longer one is dropped.
  const length = (one: (typeof candidates)[number]) =>
    all[one.last].end - all[one.first].start;
  candidates.sort(
    (a, b) =>
      length(b) - length(a) ||
      a.first - b.first ||
      byCodeUnits(a.conceptId, b.conceptId),
  );
  const used = new Uint8Array(all.length);
  const taken: Found[] = [];
  for (const one of candidates) {
    if (used.subarray(one.first, one.last + 1).some(Boolean)) continue;
    used.fill(1, one.first, one.last + 1);
    taken.push({
      conceptId: one.conceptId,
      start: all[one.first].start,
      end: all[one.last].end,
    });
  }
  return taken.sort((a, b) => a.start - b.start);
}

export const mentions: PassageExtractor = {
  id: 'knowledge.mentions',
  version: 1,
  extract(passage, glossary) {
    return { mentions: findMentions(passage.text, glossary) };
  },
};
