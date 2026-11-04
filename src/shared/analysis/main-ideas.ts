// Main ideas: the 2 or 3 sentences that best carry the text, verbatim. Each
// is scored by its TF-IDF closeness to the whole, its overlap with the
// subject and a small lead bias, then picked with MMR so two picks don't
// say the same thing; returned in text order.

import { idfOf, isContent } from './corpus';
import { sentenceSpan, type Sentence } from './segment';
import type { Span, Vocabulary } from './types';

/** Relevance against novelty in MMR. */
const LAMBDA = 0.7;
/** Shorter sentences say too little to stand for the text. */
const MIN_WORDS = 4;

type Vector = Map<string, number>;

function norm(v: Vector) {
  let sum = 0;
  for (const x of v.values()) sum += x * x;
  return Math.sqrt(sum);
}

function cosine(a: Vector, b: Vector) {
  const na = norm(a);
  const nb = norm(b);
  if (!na || !nb) return 0;
  let dot = 0;
  for (const [term, x] of a) dot += x * (b.get(term) ?? 0);
  return dot / (na * nb);
}

export function mainIdeas(
  sentences: Sentence[],
  subject: Sentence[],
  vocabulary: Vocabulary,
): Span[] {
  const eligible = sentences.filter(
    (s) => !s.code && !s.greeting && s.words.length >= MIN_WORDS,
  );
  if (eligible.length <= 2) return eligible.map(sentenceSpan);
  const terms = eligible.map((s) =>
    s.words.filter(isContent).map((w) => w.lower),
  );
  const spread = new Map<string, number>();
  for (const list of terms) {
    for (const t of new Set(list)) spread.set(t, (spread.get(t) ?? 0) + 1);
  }
  const idf = idfOf(vocabulary);
  const n = eligible.length;
  const vectors = terms.map((list) => {
    const v: Vector = new Map();
    for (const t of list) {
      const weight = idf(t) * Math.log(1 + n / spread.get(t)!);
      v.set(t, (v.get(t) ?? 0) + weight);
    }
    return v;
  });
  const whole: Vector = new Map();
  for (const v of vectors) {
    for (const [t, x] of v) whole.set(t, (whole.get(t) ?? 0) + x);
  }
  const subjectTerms = new Set(
    subject.flatMap((s) => s.words.filter(isContent).map((w) => w.lower)),
  );
  const relevance = vectors.map((v, i) => {
    const overlap = subjectTerms.size
      ? terms[i].filter((t) => subjectTerms.has(t)).length / subjectTerms.size
      : 0;
    return (
      0.65 * cosine(v, whole) + 0.25 * Math.min(1, overlap) + 0.1 * (1 - i / n)
    );
  });

  const count = n >= 8 ? 3 : 2;
  const picked: number[] = [];
  while (picked.length < count) {
    let best = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < n; i++) {
      if (picked.includes(i)) continue;
      const similar = Math.max(
        0,
        ...picked.map((p) => cosine(vectors[i], vectors[p])),
      );
      const score = LAMBDA * relevance[i] - (1 - LAMBDA) * similar;
      if (score > bestScore) {
        best = i;
        bestScore = score;
      }
    }
    picked.push(best);
  }
  return picked.sort((a, b) => a - b).map((i) => sentenceSpan(eligible[i]));
}
