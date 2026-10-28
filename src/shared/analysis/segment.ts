// Sentences and words from Intl.Segmenter (ICU, built into Electron), and
// lexicon phrases matched word by word over them: no regex over the text,
// so no pattern can backtrack on what a stranger wrote.

import { isClosing } from './clean';
import { GREETINGS, INTENSIFIERS, NEGATORS, type Phrase } from './lexicons/en';
import type { Span } from './types';

export interface Word {
  start: number;
  end: number;
  text: string;
  /** Lower case, `’` as `'`. */
  lower: string;
}

export interface Sentence {
  /** The text the offsets are into: the cleaned text or the subject. */
  source: string;
  inSubject: boolean;
  start: number;
  end: number;
  words: Word[];
  /** Ends with `?`. */
  question: boolean;
  /** Overlaps code, a stack trace or a log: only references read it. */
  code: boolean;
  /** A short opening (`Hi Ana,`) or closing line: never a main idea. */
  greeting: boolean;
  /** `[start, end)` of the links and mail addresses in it. */
  links: [number, number][];
}

/** Links and mail addresses: kept whole, their parts are no words. */
const LINK =
  /\b(?:https?:\/\/|www\.)[^\s<>"']{1,2000}|(?<![\w.+-])[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/gi;

let sentences: Intl.Segmenter | undefined;
let words: Intl.Segmenter | undefined;

const lowerOf = (text: string) => text.toLowerCase().replaceAll('’', "'");

/** The word-like segments of a text, with offsets. */
export function wordsOf(text: string, offset = 0): Word[] {
  words ??= new Intl.Segmenter('en', { granularity: 'word' });
  const out: Word[] = [];
  for (const s of words.segment(text)) {
    if (!s.isWordLike) continue;
    const start = offset + s.index;
    out.push({
      start,
      end: start + s.segment.length,
      text: s.segment,
      lower: lowerOf(s.segment),
    });
  }
  return out;
}

/** A phrase's words as the segmenter cuts them. */
export const tokensOf = (text: string) => wordsOf(text).map((w) => w.lower);

/**
 * The sentences of `source`, trimmed; those overlapping a `code` range
 * marked. Words come from one pass over the whole text.
 */
export function sentencesOf(
  source: string,
  code: [number, number][] = [],
  inSubject = false,
): Sentence[] {
  sentences ??= new Intl.Segmenter('en', { granularity: 'sentence' });
  const all = wordsOf(source);
  const links = [...source.matchAll(LINK)].map((m): [number, number] => [
    m.index,
    m.index + m[0].length,
  ]);
  const out: Sentence[] = [];
  let w = 0;
  let c = 0;
  let l = 0;
  let k = 0;
  let from: number | undefined;
  for (const s of sentences.segment(source)) {
    // The segmenter ends a sentence at a link's `?`; the link goes on.
    let start = from ?? s.index;
    let end = s.index + s.segment.length;
    while (l < links.length && links[l][1] <= end) l++;
    if (l < links.length && links[l][0] < end) {
      from = start;
      continue;
    }
    from = undefined;
    while (start < end && /\s/.test(source[start])) start++;
    while (end > start && /\s/.test(source[end - 1])) end--;
    if (start === end) continue;
    while (w < all.length && all[w].start < start) w++;
    const first = w;
    while (w < all.length && all[w].end <= end) w++;
    const sentenceWords = all.slice(first, w);
    const text = source.slice(start, end);
    while (c < code.length && code[c][1] <= start) c++;
    while (k < links.length && links[k][1] <= start) k++;
    const inside: [number, number][] = [];
    for (let j = k; j < links.length && links[j][0] < end; j++) {
      inside.push(links[j]);
    }
    out.push({
      source,
      inSubject,
      start,
      end,
      words: sentenceWords,
      question: text.endsWith('?'),
      code: c < code.length && code[c][0] < end,
      greeting: isGreeting(sentenceWords) || isClosing(text),
      links: inside,
    });
  }
  return out;
}

const greetings = () => (greetingTokens ??= GREETINGS.map(tokensOf));
let greetingTokens: string[][] | undefined;

function isGreeting(sentenceWords: Word[]) {
  if (sentenceWords.length === 0 || sentenceWords.length > 5) return false;
  return greetings().some((g) =>
    g.every((t, i) => sentenceWords[i]?.lower === t),
  );
}

/** A span of `sentence`'s source. */
export function spanOf(sentence: Sentence, start: number, end: number): Span {
  const span: Span = { start, end, text: sentence.source.slice(start, end) };
  if (sentence.inSubject) span.inSubject = true;
  return span;
}

/** The whole sentence as a span. */
export const sentenceSpan = (sentence: Sentence) =>
  spanOf(sentence, sentence.start, sentence.end);

// --- Phrases ----------------------------------------------------------------

export interface Compiled {
  phrase: string;
  weight: number;
  tokens: string[];
}

/** Phrases indexed by their first word, longest first. */
export type PhraseIndex = Map<string, Compiled[]>;

export function compile(phrases: Phrase[]): PhraseIndex {
  const index: PhraseIndex = new Map();
  for (const p of phrases) {
    const tokens = tokensOf(p.phrase);
    if (tokens.length === 0) continue;
    const list = index.get(tokens[0]) ?? [];
    list.push({ ...p, tokens });
    index.set(tokens[0], list);
  }
  for (const list of index.values()) {
    list.sort((a, b) => b.tokens.length - a.tokens.length);
  }
  return index;
}

/** A lazily compiled index, so a lexicon is cut into words once. */
export function lazyIndex(phrases: Phrase[]) {
  let index: PhraseIndex | undefined;
  return () => (index ??= compile(phrases));
}

export interface Hit {
  /** Index of the first word. */
  at: number;
  /** Words matched. */
  length: number;
  phrase: Compiled;
}

/** The phrases in a run of words, left to right, the longest at each place. */
export function matchPhrases(list: Word[], index: PhraseIndex): Hit[] {
  const hits: Hit[] = [];
  for (let at = 0; at < list.length;) {
    const candidates = index.get(list[at].lower);
    const phrase = candidates?.find((c) =>
      c.tokens.every((t, i) => list[at + i]?.lower === t),
    );
    if (phrase) {
      hits.push({ at, length: phrase.tokens.length, phrase });
      at += phrase.tokens.length;
    } else at++;
  }
  return hits;
}

/** Whether a negator (`not`, `don't`…) is among the three words before. */
export function negatedAt(list: Word[], at: number) {
  for (let i = Math.max(0, at - 3); i < at; i++) {
    const w = list[i].lower;
    if (NEGATORS.has(w) || w.endsWith("n't")) return true;
  }
  return false;
}

/** How much the word right before strengthens a hit (`very`: 1.5). */
export const intensityBefore = (list: Word[], at: number) =>
  (at > 0 && INTENSIFIERS.get(list[at - 1].lower)) || 1;

/** The span of hit's words in a sentence. */
export const hitSpan = (sentence: Sentence, hit: Hit) =>
  spanOf(
    sentence,
    sentence.words[hit.at].start,
    sentence.words[hit.at + hit.length - 1].end,
  );

/** Rounded for stable results: three decimals. */
export const round = (n: number) => Math.round(n * 1000) / 1000;
