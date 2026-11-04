// Keywords, YAKE-style (Campos et al., 2020): candidate phrases of 1 to 3
// words that cross no punctuation or stop word, each word scored by its
// casing, position, frequency, spread across sentences and how many
// different words surround it, then weighed by how rare it is in the
// local issue corpus.

import { idfOf, isContent } from './corpus';
import { round, type Sentence, type Word } from './segment';
import type { Vocabulary } from './types';

const MAX_KEYWORDS = 10;
const MAX_WORDS = 3;

interface Term {
  tf: number;
  /** Written capitalised mid-sentence, or in capitals. */
  cased: number;
  sentences: number[];
  left: Set<string>;
  leftCount: number;
  right: Set<string>;
  rightCount: number;
}

interface Candidate {
  words: string[];
  tf: number;
  surface: Word[];
  /** What joins each word to the one before: a space or `-`. */
  joins: string[];
}

/** Words of a sentence inside a link or mail address, by index. */
function inLinks(sentence: Sentence) {
  return new Set(
    sentence.words.flatMap((w, i) =>
      sentence.links.some(([a, b]) => w.start >= a && w.end <= b) ? [i] : [],
    ),
  );
}

/**
 * Words of an @-mention, by index: the word after `@` and up to two
 * capitalised ones after it (`@Sam Rivers`). A person is no topic.
 */
function inMentions(sentence: Sentence) {
  const { words, source } = sentence;
  const out = new Set<number>();
  words.forEach((w, i) => {
    if (source[w.start - 1] !== '@') return;
    out.add(i);
    for (let n = i + 1; n <= i + 2 && n < words.length; n++) {
      const name = words[n];
      if (source.slice(words[n - 1].end, name.start) !== ' ') break;
      if (!/^\p{Lu}/u.test(name.text)) break;
      out.add(n);
    }
  });
  return out;
}

/** A digit, then capitals: `3DS`, `2FA`, an acronym (not `3PM`, a time). */
const DIGIT_ACRONYM = /^\d\p{Lu}{2,4}$/u;
const TIME_SUFFIX = /(?:AM|PM)$/;

/** `UTF` of `UTF-8`, `3pm`: part of an identifier or a number. */
const isIdentifier = (sentence: Sentence, w: Word) =>
  (/^\d/.test(w.text) &&
    !(DIGIT_ACRONYM.test(w.text) && !TIME_SUFFIX.test(w.text))) ||
  /^-\d/.test(sentence.source.slice(w.end, w.end + 2));

const isCased = (w: Word, first: boolean) =>
  (!first && /^\p{Lu}/u.test(w.text)) ||
  (w.text.length > 1 &&
    /\p{L}/u.test(w.text) &&
    w.text === w.text.toUpperCase());

/**
 * At most 10 keywords, best first, scored relative to the best (1). Words
 * in `exclude` (the user's names, project keys) are never part of one.
 */
export function keywords(
  sentences: Sentence[],
  vocabulary: Vocabulary,
  exclude: Set<string>,
): { text: string; score: number }[] {
  const terms = new Map<string, Term>();
  const candidates = new Map<string, Candidate>();
  const usable = (w: Word) => isContent(w) && !exclude.has(w.lower);
  sentences.forEach((sentence, index) => {
    const { words } = sentence;
    const skipped = new Set([...inLinks(sentence), ...inMentions(sentence)]);
    let run: Word[] = [];
    let joins: string[] = [];
    words.forEach((w, i) => {
      if (!usable(w) || skipped.has(i) || isIdentifier(sentence, w)) {
        run = [];
        joins = [];
        return;
      }
      const term = terms.get(w.lower) ?? {
        tf: 0,
        cased: 0,
        sentences: [],
        left: new Set(),
        leftCount: 0,
        right: new Set(),
        rightCount: 0,
      };
      terms.set(w.lower, term);
      term.tf++;
      if (isCased(w, i === 0)) term.cased++;
      term.sentences.push(index);
      if (i > 0) {
        term.left.add(words[i - 1].lower);
        term.leftCount++;
      }
      if (i < words.length - 1) {
        term.right.add(words[i + 1].lower);
        term.rightCount++;
      }
      // Usable words joined by spaces or a hyphen: punctuation ends a run.
      const gap = i > 0 ? sentence.source.slice(words[i - 1].end, w.start) : '';
      if (run.length > 0 && gap !== '-' && !/^[ \t]{1,4}$/.test(gap)) {
        run = [];
        joins = [];
      }
      joins.push(run.length > 0 && gap === '-' ? '-' : ' ');
      run.push(w);
      for (let n = 1; n <= Math.min(MAX_WORDS, run.length); n++) {
        const surface = run.slice(-n);
        const key = surface.map((s) => s.lower).join(' ');
        const candidate = candidates.get(key);
        if (candidate) candidate.tf++;
        else {
          candidates.set(key, {
            words: surface.map((s) => s.lower),
            tf: 1,
            surface,
            joins: joins.slice(-n),
          });
        }
      }
    });
  });
  if (terms.size === 0) return [];

  const tfs = [...terms.values()].map((t) => t.tf);
  const mean = tfs.reduce((a, b) => a + b, 0) / tfs.length;
  const std = Math.sqrt(
    tfs.reduce((a, b) => a + (b - mean) ** 2, 0) / tfs.length,
  );
  const maxTf = Math.max(...tfs);
  const weight = new Map<string, number>();
  for (const [word, t] of terms) {
    const casing = t.cased / (1 + Math.log(t.tf));
    const position = Math.log(Math.log(3 + median(t.sentences)));
    const frequency = t.tf / (mean + std);
    const relatedness =
      1 +
      ((t.leftCount ? t.left.size / t.leftCount : 0) +
        (t.rightCount ? t.right.size / t.rightCount : 0)) *
        (t.tf / maxTf);
    const spread = new Set(t.sentences).size / sentences.length;
    weight.set(
      word,
      (relatedness * position) /
        (casing + frequency / relatedness + spread / relatedness),
    );
  }

  const idf = idfOf(vocabulary);
  const scored = [...candidates.values()].map((c) => {
    const s = c.words.map((w) => weight.get(w)!);
    const product = s.reduce((a, b) => a * b, 1);
    const sum = s.reduce((a, b) => a + b, 0);
    const yake = product / (c.tf * (1 + sum));
    const rarity = c.words.reduce((a, w) => a + idf(w), 0) / c.words.length;
    return { candidate: c, relevance: rarity / yake };
  });
  scored.sort(
    (a, b) =>
      b.relevance - a.relevance ||
      a.candidate.surface[0].start - b.candidate.surface[0].start,
  );

  const picked: typeof scored = [];
  for (const s of scored) {
    if (picked.length === MAX_KEYWORDS) break;
    const words = s.candidate.words;
    if (
      picked.some(
        (p) =>
          within(words, p.candidate.words) || within(p.candidate.words, words),
      )
    ) {
      continue;
    }
    picked.push(s);
  }
  const best = picked[0]?.relevance ?? 1;
  return picked.map(({ candidate, relevance }) => ({
    text: candidate.surface
      .map((w, i) => {
        const text = terms.get(w.lower)!.cased > 0 ? w.text : w.lower;
        return i === 0 ? text : candidate.joins[i] + text;
      })
      .join(''),
    score: round(relevance / best),
  }));
}

function median(values: number[]) {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Whether `inner` is a run of words inside `outer`. */
function within(inner: string[], outer: string[]) {
  for (let at = 0; at + inner.length <= outer.length; at++) {
    if (inner.every((w, i) => outer[at + i] === w)) return true;
  }
  return false;
}
