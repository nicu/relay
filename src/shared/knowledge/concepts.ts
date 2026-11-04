import { byCodeUnits } from './hash';
import type {
  Concept,
  ConceptCandidate,
  ConceptOrigin,
  Correction,
  Glossary,
} from './types';

/**
 * A name folded for matching: diacritics off, lower case, anything but
 * letters and digits one dash. `3-D Secure` → `3-d-secure`, `Travel
 * protection` → `travel-protection`.
 */
export function conceptKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

export const conceptId = (name: string) => `concept:${conceptKey(name)}`;

/** Origins that are named on purpose: one is enough to propose a concept. */
const NAMED: ReadonlySet<ConceptOrigin> = new Set([
  'component',
  'label',
  'epic',
  'user',
]);

/** How many items a concept lists as where it was seen. */
const SEEN_IN = 5;

interface Draft {
  id: string;
  spellings: Map<string, number>;
  name?: string;
  aliases: Set<string>;
  parents: Set<string>;
  paths: Set<string>;
  origins: Set<ConceptOrigin>;
  seenIn: Set<string>;
  state: Concept['state'];
}

const draft = (id: string): Draft => ({
  id,
  spellings: new Map(),
  aliases: new Set(),
  parents: new Set(),
  paths: new Set(),
  origins: new Set(),
  seenIn: new Set(),
  state: 'proposed',
});

/** The spelling seen most; ties go to the first in code-unit order. */
function commonest(spellings: Map<string, number>): string {
  return [...spellings].sort(
    ([a, countA], [b, countB]) => countB - countA || byCodeUnits(a, b),
  )[0][0];
}

/**
 * The glossary from what extractors saw and what the user corrected
 * (plan §4.3). A name seen with a named origin (a component, a label, an
 * epic) is proposed at once; a phrase, identifier or folder only once two
 * different origins agree on it. Corrections then apply in order: add,
 * accept, reject, rename (the old name stays an alias), aliases, parents,
 * paths, merge.
 */
export function buildGlossary(
  seen: readonly { itemId: string; candidate: ConceptCandidate }[],
  corrections: readonly Correction[],
): Glossary {
  const drafts = new Map<string, Draft>();
  for (const { itemId, candidate } of seen) {
    const key = conceptKey(candidate.name);
    if (!key) continue;
    const id = `concept:${key}`;
    const one = drafts.get(id) ?? draft(id);
    drafts.set(id, one);
    one.spellings.set(
      candidate.name,
      (one.spellings.get(candidate.name) ?? 0) + 1,
    );
    one.origins.add(candidate.origin);
    one.seenIn.add(itemId);
    if (candidate.path) one.paths.add(candidate.path);
  }
  for (const [id, one] of drafts) {
    const named = [...one.origins].some((origin) => NAMED.has(origin));
    if (!named && one.origins.size < 2) drafts.delete(id);
  }

  // A merged concept's id leads to the one it went into.
  const merged = new Map<string, string>();
  const resolve = (id: string) => {
    let at = id;
    while (merged.has(at)) at = merged.get(at)!;
    return drafts.get(at);
  };
  const ordered = [...corrections].sort(
    (a, b) => a.at - b.at || byCodeUnits(a.id, b.id),
  );
  for (const { body } of ordered) {
    switch (body.kind) {
      case 'concept.add': {
        const id = conceptId(body.name);
        const one = resolve(id) ?? draft(id);
        if (!resolve(id)) drafts.set(id, one);
        one.name ??= body.name;
        one.origins.add('user');
        one.state = 'accepted';
        break;
      }
      case 'concept.accept':
      case 'concept.reject': {
        const one = resolve(body.concept);
        if (one)
          one.state = body.kind === 'concept.accept' ? 'accepted' : 'rejected';
        break;
      }
      case 'concept.rename': {
        const one = resolve(body.concept);
        if (!one) break;
        one.aliases.add(one.name ?? commonest(one.spellings));
        one.name = body.name;
        one.aliases.delete(body.name);
        break;
      }
      case 'concept.alias': {
        const one = resolve(body.concept);
        if (one && body.remove) one.aliases.delete(body.alias);
        else if (one) one.aliases.add(body.alias);
        break;
      }
      case 'concept.parent': {
        const one = resolve(body.concept);
        const parent = resolve(body.parent);
        if (!one || !parent || parent === one) break;
        if (body.remove) one.parents.delete(parent.id);
        else one.parents.add(parent.id);
        break;
      }
      case 'concept.path': {
        const one = resolve(body.concept);
        if (one && body.remove) one.paths.delete(body.path);
        else if (one) one.paths.add(body.path);
        break;
      }
      case 'concept.merge': {
        const from = resolve(body.from);
        const into = resolve(body.into);
        if (!from || !into || from === into) break;
        into.aliases.add(from.name ?? commonest(from.spellings));
        for (const [spelling, count] of from.spellings) {
          into.aliases.add(spelling);
          into.spellings.set(
            spelling,
            (into.spellings.get(spelling) ?? 0) + count,
          );
        }
        for (const set of [
          'aliases',
          'parents',
          'paths',
          'origins',
          'seenIn',
        ] as const) {
          for (const value of from[set] as Set<string>)
            (into[set] as Set<string>).add(value);
        }
        drafts.delete(from.id);
        merged.set(from.id, into.id);
        break;
      }
      default:
        break;
    }
  }

  const sorted = (values: Iterable<string>) => [...values].sort(byCodeUnits);
  const concepts: Concept[] = [...drafts.values()]
    .map((one) => {
      const name = one.name ?? commonest(one.spellings);
      const parents = sorted(
        [...one.parents]
          .map((id) => resolve(id)?.id)
          .filter((id) => id && id !== one.id) as string[],
      );
      return {
        id: one.id,
        name,
        aliases: sorted(
          [...one.aliases, ...one.spellings.keys()].filter(
            (alias) => conceptKey(alias) !== conceptKey(name),
          ),
        ).filter((alias, index, all) => all.indexOf(alias) === index),
        parents: [...new Set(parents)],
        paths: sorted(one.paths),
        state: one.state,
        origins: sorted(one.origins) as ConceptOrigin[],
        seenIn: sorted(one.seenIn).slice(0, SEEN_IN),
      };
    })
    .sort((a, b) => byCodeUnits(a.id, b.id));

  // Every name and alias of a concept the user hasn't rejected; when two
  // claim a term, the first by id keeps it.
  const terms = new Map<string, Concept>();
  for (const concept of concepts) {
    if (concept.state === 'rejected') continue;
    for (const term of [concept.name, ...concept.aliases]) {
      const key = conceptKey(term);
      if (key && !terms.has(key)) terms.set(key, concept);
    }
  }
  return { concepts, byTerm: (term) => terms.get(conceptKey(term)) };
}
