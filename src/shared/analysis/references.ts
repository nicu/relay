// What a text is about, in tiers (docs/plans/text-analysis.md › References):
// 1 exact, keys of the site's own projects and links on its host; 2 named,
// epic, component, label and version names found as phrases. Tier 3 (the
// issues search finds for the keywords) reads SQLite, so main runs it after
// `analyze`, with `similarityTerms`.

import { documentsWith } from './corpus';
import { spanOf, tokensOf, type Sentence } from './segment';
import type {
  Analysis,
  Named,
  Reference,
  ReferenceKind,
  Span,
  Vocabulary,
} from './types';
import { issueKeyProject } from '../issue-key';

/** A key as people write it: `PAY-404`, `pay-404`, `PAY 404`. */
const KEY = /(?<![\w-])([A-Za-z][A-Za-z0-9_]{1,30})([- ])([1-9]\d{0,7})(?!\w)/g;
const URL = /https?:\/\/[^\s<>"'()[\]]{1,2000}/gi;
const LINKED_KEY =
  /(?:\/browse\/|[?&]selectedIssue=)([A-Z][A-Z0-9_]{1,30}-[1-9]\d{0,7})(?!\w)/g;

/** A name more common than this in the corpus needs its exact form. */
const COMMON = 0.05;

const hostOf = (url: string) => {
  const rest = url.slice(url.indexOf('//') + 2);
  const end = rest.search(/[/?#:]/);
  return (end < 0 ? rest : rest.slice(0, end)).toLowerCase();
};

function exact(
  source: string,
  inSubject: boolean,
  keys: Set<string>,
  host: string | undefined,
): { id: string; evidence: Span }[] {
  const found: { id: string; evidence: Span }[] = [];
  const span = (start: number, end: number): Span => {
    const s: Span = { start, end, text: source.slice(start, end) };
    if (inSubject) s.inSubject = true;
    return s;
  };
  for (const m of source.matchAll(KEY)) {
    const [, project, separator, number] = m;
    const key = project.toUpperCase();
    if (!keys.has(key)) continue;
    // `pay 404` reads as words; with a space only the written key counts.
    if (separator === ' ' && project !== key) continue;
    found.push({
      id: `${key}-${number}`,
      evidence: span(m.index, m.index + m[0].length),
    });
  }
  if (host) {
    for (const m of source.matchAll(URL)) {
      if (hostOf(m[0]) !== host) continue;
      for (const k of m[0].matchAll(LINKED_KEY)) {
        if (!keys.has(issueKeyProject(k[1]))) continue;
        found.push({
          id: k[1],
          evidence: span(m.index, m.index + m[0].length),
        });
      }
    }
  }
  return found;
}

interface Name {
  kind: ReferenceKind;
  named: Named;
  tokens: string[];
  /** Short or common in the corpus: only as written counts. */
  exactOnly: boolean;
}

const indexes = new WeakMap<Vocabulary, Map<string, Name[]>>();

/** The vocabulary's names by first word, worked out once per vocabulary. */
function namesOf(vocabulary: Vocabulary) {
  let index = indexes.get(vocabulary);
  if (index) return index;
  index = new Map();
  const n = vocabulary.documentCount;
  const kinds: [ReferenceKind, Named[]][] = [
    ['epic', vocabulary.epics],
    ['component', vocabulary.components],
    ['label', vocabulary.labels],
    ['version', vocabulary.versions],
  ];
  for (const [kind, list] of kinds) {
    for (const named of list) {
      const tokens = tokensOf(named.name);
      if (tokens.length === 0) continue;
      const letters = named.name.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
      const rarest = Math.min(
        ...tokens.map((t) => documentsWith(vocabulary, t)),
      );
      const exactOnly = letters < 4 || (n > 0 && rarest / n > COMMON);
      const entry = { kind, named, tokens, exactOnly };
      const list = index.get(tokens[0]) ?? [];
      list.push(entry);
      index.set(tokens[0], list);
    }
  }
  indexes.set(vocabulary, index);
  return index;
}

function named(sentences: Sentence[], vocabulary: Vocabulary) {
  const index = namesOf(vocabulary);
  const found: { name: Name; evidence: Span; asWritten: boolean }[] = [];
  if (index.size === 0) return found;
  for (const sentence of sentences) {
    const { words } = sentence;
    words.forEach((w, at) => {
      for (const name of index.get(w.lower) ?? []) {
        if (!name.tokens.every((t, i) => words[at + i]?.lower === t)) continue;
        const end = words[at + name.tokens.length - 1].end;
        const evidence = spanOf(sentence, w.start, end);
        const asWritten = evidence.text === name.named.name;
        if (name.exactOnly && !asWritten) continue;
        found.push({ name, evidence, asWritten });
      }
    });
  }
  return found;
}

/** Tier 1 and 2 references, each once (its first evidence), best first. */
export function findReferences(
  text: string,
  subject: string | undefined,
  sentences: Sentence[],
  vocabulary: Vocabulary,
): Reference[] {
  const keys = new Set(vocabulary.projectKeys.map((k) => k.toUpperCase()));
  const host = vocabulary.host
    ?.replace(/^https?:\/\//i, '')
    .split('/')[0]
    .toLowerCase();
  const byId = new Map<string, Reference>();
  const add = (ref: Reference) => {
    const id = `${ref.kind}:${ref.id}`;
    const known = byId.get(id);
    if (!known || ref.tier < known.tier) byId.set(id, ref);
    else if (ref.tier === known.tier)
      known.score = Math.max(known.score, ref.score);
  };
  if (keys.size > 0) {
    const hits = [
      ...(subject ? exact(subject, true, keys, host) : []),
      ...exact(text, false, keys, host),
    ];
    for (const { id, evidence } of hits) {
      add({ kind: 'issue', id, tier: 1, score: 1, evidence });
    }
  }
  for (const { name, evidence, asWritten } of named(sentences, vocabulary)) {
    add({
      kind: name.kind,
      id: name.named.id,
      tier: 2,
      score: Math.min(
        0.9,
        0.5 + 0.1 * Math.min(3, name.tokens.length) + (asWritten ? 0.1 : 0),
      ),
      evidence,
    });
  }
  return [...byId.values()].sort(
    (a, b) => a.tier - b.tier || b.score - a.score,
  );
}

/**
 * The words main searches the stored issue index with for tier 3: the
 * keywords' words, best first, once each.
 */
export function similarityTerms(analysis: Analysis): string[] {
  const terms = new Set<string>();
  for (const k of analysis.keywords) {
    for (const t of tokensOf(k.text)) terms.add(t);
  }
  return [...terms].slice(0, 8);
}
