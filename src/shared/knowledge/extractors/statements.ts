// Statements: the sentences of a passage that say what the product does or
// should do (plan §4.4), kept verbatim, each with a small frame (modality,
// polarity, behaviour words, quantities, concepts as subject or object).
// Fixed word lists (`lexicon.ts`), no model: the same passage and glossary
// give the same statements.

import { conceptKey } from '../concepts';
import { byCodeUnits } from '../hash';
import type {
  Glossary,
  Modality,
  Passage,
  PassageExtractor,
  Quantity,
  StatementDraft,
} from '../types';
import {
  AUXILIARIES,
  BEHAVIOUR,
  CLAUSE_BREAKS,
  COUNT_WORDS,
  CURRENCY_PREFIXES,
  DECISION_HEADINGS,
  DETERMINERS,
  MODAL_PHRASES,
  MODALITY_RANK,
  MODALS,
  NEGATED_HEADINGS,
  NEGATORS,
  NOUNS_TOO,
  PHRASAL,
  REQUIREMENT_HEADINGS,
  SUBORDINATORS,
  UNITS,
} from './lexicon';
import { findMentions, maskLinks } from './mentions';

const SENTENCES = new Intl.Segmenter('en', { granularity: 'sentence' });
const WORDS = new Intl.Segmenter('en', { granularity: 'word' });

interface Span {
  start: number;
  end: number;
}

interface Token extends Span {
  /** Lower case, `’` as `'`. */
  word: string;
}

const isSpace = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);
const isDigit = (ch: string | undefined) =>
  ch !== undefined && ch >= '0' && ch <= '9';
const isLetter = (ch: string | undefined) =>
  ch !== undefined && /\p{L}/u.test(ch);

/** A span without the whitespace around it, and without a leading bullet. */
function trimmed(text: string, start: number, end: number): Span {
  while (start < end && isSpace(text[start])) start++;
  while (end > start && isSpace(text[end - 1])) end--;
  if (/^[-*•][ \t]/.test(text.slice(start, start + 2))) {
    start += 2;
    while (start < end && isSpace(text[start])) start++;
  }
  return { start, end };
}

function tokens(text: string, { start, end }: Span): Token[] {
  const out: Token[] = [];
  for (const one of WORDS.segment(text.slice(start, end))) {
    if (!one.isWordLike) continue;
    out.push({
      start: start + one.index,
      end: start + one.index + one.segment.length,
      word: one.segment.toLowerCase().replace(/’/g, "'"),
    });
  }
  return out;
}

/**
 * Passages read as one unit: a summary, a list item (`…/5.2`), a table row
 * (`…/row2`). Others are read sentence by sentence.
 */
export function isWholeUnit(passage: Pick<Passage, 'kind' | 'locator'>) {
  if (passage.kind === 'summary') return true;
  const last = passage.locator.slice(passage.locator.lastIndexOf('/') + 1);
  return /^row\d+$/.test(last) || /^\d+\.\d/.test(last);
}

function units(passage: Passage): Span[] {
  const { text } = passage;
  const spans = isWholeUnit(passage)
    ? [trimmed(text, 0, text.length)]
    : [...SENTENCES.segment(text)].map((one) =>
        trimmed(text, one.index, one.index + one.segment.length),
      );
  return spans.filter((span) => span.end > span.start);
}

/** A heading as a key, without its numbering: `2. Out of scope` → `out-of-scope`. */
const headingKey = (heading: string) =>
  conceptKey(heading).replace(/^(?:\d+-)+/, '');
const holds = (key: string, phrase: string) =>
  `-${key}-`.includes(`-${phrase}-`);

/** Code, not prose: braces, arrows, declarations. */
const looksLikeCode = (sentence: string) =>
  /[{}]|=>/.test(sentence) ||
  /^\s*(?:const|let|var)\s+\w+\s*=/.test(sentence) ||
  /^\s*function\s+\w+\s*\(/.test(sentence);

// ── Quantities ───────────────────────────────────────────────────────

/** `1,240` → 1240, `1,5` → 1.5, `4.5` → 4.5. */
const numberOf = (raw: string) =>
  Number(raw.replace(/,(?=\d{3}(?!\d))/g, '').replace(',', '.'));

/** Numbers with their units, normalised (`14 working days` → 14 `day`). */
export function quantities(text: string): Quantity[] {
  const lower = text.toLowerCase();
  const found: (Quantity & { at: number })[] = [];
  let at = 0;
  while (at < text.length) {
    const before = text[at - 1];
    if (
      !isDigit(text[at]) ||
      isDigit(before) ||
      isLetter(before) ||
      (before !== undefined && '-_.,#/'.includes(before))
    ) {
      at++;
      continue;
    }
    let end = at;
    while (
      isDigit(text[end]) ||
      ((text[end] === ',' || text[end] === '.') && isDigit(text[end + 1]))
    ) {
      end++;
    }
    const raw = text.slice(at, end);
    // A version (`2.5.0`) or a date (`2026.11.04`) isn't a quantity.
    if (raw.split('.').length > 2) {
      at = end;
      continue;
    }
    let start = at;
    let unit = '';
    const prefixAt = text[at - 1] === ' ' ? at - 2 : at - 1;
    const prefix = CURRENCY_PREFIXES.get(text[prefixAt] ?? '');
    if (prefix) {
      unit = prefix;
      start = prefixAt;
    } else {
      const from = text[end] === ' ' ? end + 1 : end;
      for (const [written, normal] of UNITS) {
        if (!lower.startsWith(written, from)) continue;
        const after = from + written.length;
        if (
          isLetter(written.at(-1)) &&
          (isLetter(text[after]) || isDigit(text[after]))
        ) {
          continue;
        }
        unit = normal;
        end = after;
        break;
      }
    }
    // `3DS`, `2fa`: a name, not a number.
    if (!unit && isLetter(text[end])) {
      at = end;
      continue;
    }
    found.push({
      value: numberOf(raw),
      unit,
      text: text.slice(start, end),
      at: start,
    });
    at = end;
  }
  for (const match of lower.matchAll(/\b(?:twice|thrice)\b/g)) {
    found.push({
      value: COUNT_WORDS.get(match[0])!,
      unit: 'x',
      text: text.slice(match.index, match.index + match[0].length),
      at: match.index,
    });
  }
  return found
    .sort((a, b) => a.at - b.at)
    .map(({ value, unit, text: written }) => ({ value, unit, text: written }));
}

// ── Statements ───────────────────────────────────────────────────────

interface Reading {
  modality: Modality;
  modal: boolean;
  behaviour: string[];
  /** Where the main verb starts: concepts before it are subjects. */
  pivot: number;
}

/**
 * Whether a behaviour word is used as a verb. It's a noun when it's part
 * of a concept's name (`Refunds are issued`, `policy email`) unless it
 * opens the sentence in its base form (`Refund travel protection`), after
 * a determiner, number or possessive (`two emails`), or, for a word as
 * often a noun, after a concept's name that follows a determiner (`the
 * travel protection email`, where `Amex uses 3DS` is a verb).
 */
function isVerb(
  words: Token[],
  at: number,
  lemma: string,
  mentionOf: (token: Token) => Span | undefined,
): boolean {
  const { word } = words[at];
  const before = words[at - 1];
  const determines = (token: Token | undefined) =>
    token !== undefined &&
    (DETERMINERS.has(token.word) ||
      /^\d[\d.,]*$/.test(token.word) ||
      token.word.endsWith("'s"));
  if (mentionOf(words[at])) return at === 0 && word === lemma;
  if (!before) return true;
  if (determines(before)) return false;
  const named = NOUNS_TOO.has(lemma) ? mentionOf(before) : undefined;
  if (!named) return true;
  const first = words.findIndex((token) => token.start >= named.start);
  return !determines(words[first - 1]);
}

/** Modals, behaviour verbs and the main verb of a run of tokens. */
function read(words: Token[], mentions: Span[]): Reading {
  let modality: Modality = 'does';
  let modal = false;
  const behaviour = new Set<string>();
  let pivot = Infinity;
  const mentionOf = (token: Token) =>
    mentions.find((one) => token.start >= one.start && token.end <= one.end);
  for (let at = 0; at < words.length; at++) {
    const { word, start } = words[at];
    const phrase = MODAL_PHRASES.find((parts) =>
      parts.every((part, index) => words[at + index]?.word === part),
    );
    const one = phrase ? 'must' : MODALS.get(word);
    if (one) {
      modal = true;
      if (MODALITY_RANK[one] > MODALITY_RANK[modality]) modality = one;
      // `Only Amex cards …`: a restriction on the subject, not the verb.
      if (word !== 'only') pivot = Math.min(pivot, start);
      at += phrase ? phrase.length - 1 : 0;
      continue;
    }
    const phrasal = PHRASAL.get(word)?.find(
      ([second]) => words[at + 1]?.word === second,
    );
    const lemma = phrasal?.[1] ?? BEHAVIOUR.get(word);
    if (lemma && isVerb(words, at, lemma, mentionOf)) {
      behaviour.add(lemma);
      pivot = Math.min(pivot, start);
      at += phrasal ? 1 : 0;
      continue;
    }
    if (AUXILIARIES.has(word)) pivot = Math.min(pivot, start);
  }
  return {
    modality,
    modal,
    behaviour: [...behaviour].sort(byCodeUnits),
    pivot,
  };
}

/**
 * Whether a run of tokens is negated: a negator in a clause that isn't a
 * condition (`if it is not enrolled, …` sets a condition; `no separate
 * email` says no).
 */
function negated(text: string, words: Token[]): boolean {
  let subordinate = false;
  let clauseStart = true;
  for (let at = 0; at < words.length; at++) {
    const { word } = words[at];
    const between = at ? text.slice(words[at - 1].end, words[at].start) : '';
    if (/[,;:–—]/.test(between) || CLAUSE_BREAKS.has(word)) {
      clauseStart = true;
    }
    if (clauseStart) {
      subordinate = SUBORDINATORS.has(word);
      clauseStart = CLAUSE_BREAKS.has(word);
    }
    if (!subordinate && NEGATORS.has(word)) return true;
  }
  return false;
}

/** Given … When … Then: where `then` is, when the tokens hold all three in order. */
function scenarioThen(words: Token[]): Token | undefined {
  if (words[0]?.word !== 'given') return undefined;
  const when = words.findIndex((one) => one.word === 'when');
  if (when < 0) return undefined;
  return words.slice(when + 1).find((one) => one.word === 'then');
}

const CONTINUES = new Set(['when', 'then', 'and', 'but']);

export const statements: PassageExtractor = {
  id: 'knowledge.statements',
  version: 2,
  extract(passage, glossary: Glossary) {
    const { text } = passage;
    const plain = maskLinks(text);
    const mentions = findMentions(text, glossary);
    const headings = passage.headingPath.map(headingKey);
    const required = headings.some((key) =>
      REQUIREMENT_HEADINGS.some((phrase) => holds(key, phrase)),
    );
    const flipped = headings.some((key) =>
      NEGATED_HEADINGS.some((phrase) => holds(key, phrase)),
    );
    const decided = headings.some((key) => DECISION_HEADINGS.has(key));
    const whole = isWholeUnit(passage);

    const out: StatementDraft[] = [];
    const spans = units(passage);
    let next = 0;
    for (let at = 0; at < spans.length; at++) {
      // A Given … When … Then across sentences is one statement.
      let span = spans[at];
      let words = tokens(plain, span);
      let then = scenarioThen(words);
      if (words[0]?.word === 'given' && !then) {
        let last = at;
        while (
          last + 1 < spans.length &&
          CONTINUES.has(tokens(plain, spans[last + 1])[0]?.word ?? '')
        ) {
          last++;
        }
        const joined = { start: span.start, end: spans[last].end };
        const joinedWords = tokens(plain, joined);
        const joinedThen = scenarioThen(joinedWords);
        if (joinedThen) {
          span = joined;
          words = joinedWords;
          then = joinedThen;
          at = last;
        }
      }

      const sentence = text.slice(span.start, span.end);
      if (sentence.endsWith('?') || looksLikeCode(sentence)) continue;
      // Mentions are in text order, as spans are: walk them once.
      while (next < mentions.length && mentions[next].start < span.start) {
        next++;
      }
      const inside: typeof mentions = [];
      for (
        let one = next;
        one < mentions.length && mentions[one].start < span.end;
        one++
      ) {
        if (mentions[one].end <= span.end) inside.push(mentions[one]);
      }
      const reading = read(words, inside);
      const decisionLine = /^decision\s*:/i.test(sentence);
      const kind: StatementDraft['kind'] = then
        ? 'scenario'
        : decisionLine || decided
          ? 'decision'
          : 'behaviour';
      const says = reading.modal || reading.behaviour.length > 0;
      const qualifies =
        kind === 'scenario' ||
        decisionLine ||
        (kind === 'decision' && whole) ||
        (says && (inside.length > 0 || required));
      if (!qualifies) continue;

      const outcome = then
        ? words.filter((one) => one.start >= then.start)
        : words;
      const pivot = then ? then.start : reading.pivot;
      const concepts = new Map<string, StatementDraft['concepts'][number]>();
      for (const one of inside) {
        const role = one.start < pivot ? 'subject' : 'object';
        concepts.set(`${one.conceptId} ${role}`, {
          conceptId: one.conceptId,
          role,
        });
      }
      out.push({
        sentence,
        start: span.start,
        end: span.end,
        kind,
        modality: reading.modality,
        positive: negated(plain, outcome) === flipped,
        behaviour: reading.behaviour,
        quantities: quantities(plain.slice(span.start, span.end)),
        concepts: [...concepts.values()],
      });
    }
    return { statements: out };
  },
};
