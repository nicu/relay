// Phrase candidates (docs/plans/product-knowledge.md Â§4.3, "from text"):
// an issue's summary and description, or a commit's subject, read by the
// analyzer's keyword scorer, and the noun-phrase-like keywords proposed as
// concepts. No corpus: each item is scored on its own words, so the output
// depends on the item alone. The glossary proposes a phrase only once
// another origin agrees on it, so this errs towards fewer, cleaner names.

import { adfText } from '../../adf';
import { keywordsOf } from '../../analysis';
import {
  GENERIC_NOUNS,
  IRREGULAR_VERBS,
  LOOSE_MODIFIERS,
  NOT_PAST,
  STOP_WORDS,
  VERBS,
} from '../../analysis/lexicons/en';
import { sentencesOf } from '../../analysis/segment';
import { conceptKey } from '../concepts';
import type { ConceptCandidate, ItemExtractor, ItemOf } from '../types';

/** Candidates an item proposes at most. */
const MAX_PHRASES = 5;
const MAX_WORDS = 3;

/** `PAY-7`: a key's project is never part of a phrase. */
const ISSUE_KEY = /\b([A-Z][A-Z0-9]{1,9})-\d+\b/g;

/** `feat(checkout)!: â€¦`, `fix: â€¦`. */
const CONVENTIONAL = /^([a-z]+)(?:\(([^()]{1,60})\))?!?:\s*/i;

/** Scopes that name the repository's housekeeping, not the product. */
const HOUSEKEEPING = new Set([
  'build',
  'chore',
  'ci',
  'config',
  'core',
  'deps',
  'deps-dev',
  'dev',
  'docs',
  'infra',
  'lint',
  'main',
  'misc',
  'release',
  'repo',
  'root',
  'test',
  'tests',
  'wip',
]);

/** How a ticket is laid out, not what it's about: its usual headings. */
const LAYOUT = new Set([
  'acceptance criteria',
  'actual behaviour',
  'actual behavior',
  'actual result',
  'background',
  'context',
  'definition of done',
  'description',
  'expected behaviour',
  'expected behavior',
  'expected result',
  'notes',
  'out of scope',
  'requirements',
  'steps to reproduce',
  'summary',
]);

/** Plurals that are no plural of something shorter. */
const NOT_PLURAL = new Set(['analytics', 'logistics', 'news', 'series']);

/**
 * A word's singular, for the last word of a lower-case phrase, so an
 * issue's `refunds` and a commit's `refund` name one concept.
 */
function singular(word: string): string {
  if (word.length < 4 || NOT_PLURAL.has(word)) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(?:ss|x|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (/(?:ss|us|is|as|os)$/.test(word)) return word;
  return word.endsWith('s') ? word.slice(0, -1) : word;
}

/** A verb in any form the lexicon can tell: `send`, `sends`, `sent`, `sending`, `failed`. */
function isVerb(lower: string): boolean {
  if (VERBS.has(lower) || IRREGULAR_VERBS.has(lower)) return true;
  if (lower.endsWith('ed')) return lower.length >= 5 && !NOT_PAST.has(lower);
  if (lower.endsWith('ing')) {
    const stem = lower.slice(0, -3);
    return (
      VERBS.has(stem) ||
      VERBS.has(`${stem}e`) ||
      (stem.length > 2 &&
        stem.at(-1) === stem.at(-2) &&
        VERBS.has(stem.slice(0, -1)))
    );
  }
  if (lower.endsWith('es') && VERBS.has(lower.slice(0, -2))) return true;
  return lower.endsWith('s') && VERBS.has(lower.slice(0, -1));
}

/** A word no concept starts or ends with. */
const isEdge = (lower: string) =>
  STOP_WORDS.has(lower) || LOOSE_MODIFIERS.has(lower) || isVerb(lower);

/** `3DS`, `EU`, `iOS`, `newFlow`: written as the text writes it. */
const isAcronym = (word: string) =>
  (/\d/.test(word) && /\p{L}/u.test(word)) || /\p{L}\p{Lu}/u.test(word);

/**
 * How the text spells the words a phrase keeps as written, by lower case:
 * acronyms and identifiers (`3DS`, `newFlow`) as first written, and names:
 * words capitalised wherever they don't start a sentence, and seen so at
 * least once (`Amex`, `Visa`). Title-case lines (`Roll Out New Checkout`)
 * say nothing about names and are skipped for them.
 */
function spellingsOf(lines: string[]): Map<string, string> {
  const spellings = new Map<string, string>();
  const capitalised = new Map<string, string>();
  const lower = new Set<string>();
  for (const line of lines) {
    for (const sentence of sentencesOf(line)) {
      for (const w of sentence.words) {
        if (isAcronym(w.text) && !spellings.has(w.lower)) {
          spellings.set(w.lower, w.text);
        }
      }
      const words = sentence.words
        .slice(1)
        .filter((w) => /^\p{L}/u.test(w.text));
      const content = words.filter((w) => !STOP_WORDS.has(w.lower));
      const titled = content.filter((w) => /^\p{Lu}/u.test(w.text));
      if (content.length >= 2 && titled.length * 2 >= content.length + 1) {
        continue;
      }
      for (const w of words) {
        if (/^\p{Lu}\p{Ll}+$/u.test(w.text)) {
          if (!capitalised.has(w.lower)) capitalised.set(w.lower, w.text);
        } else if (w.text === w.lower) lower.add(w.lower);
      }
    }
  }
  for (const [word, spelling] of capitalised) {
    if (!lower.has(word) && !spellings.has(word)) {
      spellings.set(word, spelling);
    }
  }
  return spellings;
}

/**
 * A keyword as a concept's name, or null when it isn't one: edges that are
 * verbs or loose modifiers trimmed, 1 to 3 words, no number, no generic
 * noun alone; lower case but for acronyms and names.
 */
function phraseOf(
  text: string,
  spellings: ReadonlyMap<string, string>,
): string | null {
  const words = text.split(/\s+/).filter(Boolean);
  while (words.length > 0 && isEdge(words[0].toLowerCase())) words.shift();
  while (words.length > 0 && isEdge(words.at(-1)!.toLowerCase())) words.pop();
  if (words.length === 0 || words.length > MAX_WORDS) return null;
  if (words.some((w) => !/\p{L}/u.test(w) || /[/:@.#]/.test(w))) return null;
  if (words.some((w) => /^\d+$/.test(w.replaceAll('-', '')))) return null;
  if (words.every((w) => STOP_WORDS.has(w.toLowerCase()))) return null;
  if (words.length === 1) {
    const only = words[0];
    if (GENERIC_NOUNS.has(only.toLowerCase())) return null;
    if (only.length < 3 && !isAcronym(only)) return null;
  }
  const cased = words.map((w, i) => {
    const lower = w.toLowerCase();
    const spelt = spellings.get(lower) ?? (isAcronym(w) ? w : undefined);
    if (spelt) return spelt;
    return i === words.length - 1 ? singular(lower) : lower;
  });
  const name = cased.join(' ');
  return LAYOUT.has(name.toLowerCase()) ? null : name;
}

/** The best phrases first, one per concept key, at most five. */
function pick(phrases: Iterable<string | null>): ConceptCandidate[] {
  const out: ConceptCandidate[] = [];
  const keys = new Set<string>();
  for (const name of phrases) {
    if (out.length === MAX_PHRASES) break;
    const key = name ? conceptKey(name) : '';
    if (!name || !key || keys.has(key)) continue;
    keys.add(key);
    out.push({ name, origin: 'phrase' });
  }
  return out;
}

/** Project keys of the issue keys a text holds, lower case. */
const keyProjects = (...texts: string[]) =>
  texts.flatMap((t) =>
    [...t.matchAll(ISSUE_KEY)].map((m) => m[1].toLowerCase()),
  );

function ofIssue(item: ItemOf<'jira.issue'>): ConceptCandidate[] {
  const { summary, description, project } = item.content;
  const text = description ? adfText(description) : '';
  const exclude = [project.toLowerCase(), ...keyProjects(summary, text)];
  const spellings = spellingsOf([summary, text]);
  const keywords = keywordsOf(text.replace(ISSUE_KEY, ' '), {
    subject: summary.replace(ISSUE_KEY, ' '),
    exclude,
  });
  return pick(keywords.map((k) => phraseOf(k.text, spellings)));
}

/** A conventional commit's scope as words: `checkout-flow` â†’ `checkout flow`, `3ds` â†’ `3DS`. */
function scopePhrases(scope: string): (string | null)[] {
  return scope
    .split(/[,\s]+/)
    .filter((one) => one && !HOUSEKEEPING.has(one.toLowerCase()))
    .map((one) =>
      phraseOf(
        one
          .split(/[-_./]+/)
          .map((w) => (/^\d\p{L}{1,4}$/u.test(w) ? w.toUpperCase() : w))
          .join(' '),
        new Map(),
      ),
    );
}

function ofCommit(item: ItemOf<'git.commit'>): ConceptCandidate[] {
  const subject = item.content.subject.trim();
  if (/^merge\b/i.test(subject)) return [];
  const conventional = CONVENTIONAL.exec(subject);
  const scope = conventional?.[2] ? scopePhrases(conventional[2]) : [];
  const rest = (conventional ? subject.slice(conventional[0].length) : subject)
    .replace(/\[[A-Z][A-Z0-9]{1,9}-\d+\]/g, ' ')
    .replace(ISSUE_KEY, ' ');
  const spellings = spellingsOf([rest]);
  const keywords = keywordsOf('', {
    subject: rest,
    exclude: keyProjects(subject),
  });
  return pick([...scope, ...keywords.map((k) => phraseOf(k.text, spellings))]);
}

/**
 * Phrases of issues and commits as concept candidates (`origin: 'phrase'`):
 * up to five per item, best first.
 */
export const PHRASE_EXTRACTOR: ItemExtractor = {
  id: 'knowledge.phrases',
  version: 1,
  kinds: ['jira.issue', 'git.commit'],
  extract(item) {
    if (item.kind === 'jira.issue') return { candidates: ofIssue(item) };
    if (item.kind === 'git.commit') return { candidates: ofCommit(item) };
    return {};
  },
};
