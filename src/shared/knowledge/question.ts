// Reading a question (docs/plans/product-knowledge.md §5, step 1): its
// concepts from the glossary, its words, its kind and its time, by fixed
// phrases. No model: what the glossary doesn't name is a plain word. The
// reading is shown as chips and can be edited; an edited reading replaces
// this one and is never re-read from the text.

import type { QuestionKind, QuestionReading } from './api';
import { conceptKey } from './concepts';
import { byCodeUnits } from './hash';
import { releaseName, utcDay } from './releases';
import type { Concept } from './types';

// ── Words ────────────────────────────────────────────────────────────

/** Words that say nothing about the product. */
export const STOP_WORDS: ReadonlySet<string> = new Set(
  (
    'a an and are as at be been being but by can could did do does doing done for from get gets got ' +
    'had has have having he her him his how i if in into is it its just me might my no nor not now of ' +
    'on only or our out over please same she should so some still such than that the their them then ' +
    'there these they this those to today too us very was we were what when where which while who whom ' +
    'why will with would yet you your about tell know any all also just again whether either ever'
  ).split(' '),
);

/** Irregular forms, folded to the verb's base. */
const IRREGULAR: Record<string, string> = {
  sent: 'send',
  sold: 'sell',
  paid: 'pay',
  got: 'get',
  went: 'go',
  ran: 'run',
  shown: 'show',
  made: 'make',
  told: 'tell',
  built: 'build',
};

/** A word as chips show it: lower case, a plural made singular. */
export function wordOf(word: string): string {
  const lower = word.toLowerCase();
  if (IRREGULAR[lower]) return IRREGULAR[lower];
  if (lower.length > 4 && lower.endsWith('ies'))
    return `${lower.slice(0, -3)}y`;
  if (lower.length > 3 && lower.endsWith('s') && !/(?:ss|us|is)$/.test(lower)) {
    return lower.slice(0, -1);
  }
  return lower;
}

/**
 * A word's stem for matching: suffixes off, the same on both sides, so
 * `receives`, `received` and `receive` meet. Never shown.
 */
export function stem(word: string): string {
  let w = wordOf(word);
  for (const suffix of ['ing', 'ed', 'es', 'e']) {
    if (w.length - suffix.length >= 3 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length);
      break;
    }
  }
  if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(?:ll|ss)$/.test(w)) {
    w = w.slice(0, -1);
  }
  return w;
}

export interface Token {
  text: string;
  start: number;
  end: number;
}

/** Words and version numbers in a text, with where they are. */
export function tokens(text: string): Token[] {
  const out: Token[] = [];
  const pattern = /[\p{L}\p{N}]+(?:[.'’_-][\p{L}\p{N}]+)*/gu;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    out.push({
      text: match[0],
      start: match.index,
      end: match.index + match[0].length,
    });
  }
  return out;
}

/** An identifier's words: `REFUND_WINDOW_DAYS`, `sendPaymentReceipt`, `checkout.newFlow`. */
export function identifierWords(identifier: string): string[] {
  return identifier
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
}

/** The stems of a text's content words. */
export function stemsOf(text: string): Set<string> {
  const out = new Set<string>();
  for (const token of tokens(text)) {
    for (const word of identifierWords(token.text)) {
      if (!STOP_WORDS.has(word)) out.add(stem(word));
    }
  }
  return out;
}

// ── Reading ──────────────────────────────────────────────────────────

/** Kinds by fixed phrases, tried in this order (plan §5). */
const KINDS: [QuestionKind, RegExp][] = [
  ['why', /\bwhy\b/],
  [
    'changes',
    /\bwhat(?:'s| has| have)? changed\b|\bhow (?:did|has) .+ change\b|\bchanges? (?:since|in)\b|\bchanged (?:since|in)\b/,
  ],
  ['about', /\bwhat do (?:we|you) know about\b|\btell me about\b|^about\b/],
  ['who', /^who\b|\bwho (?:decided|knows|owns|wrote|asked)\b/],
  ['when', /^when (?:did|was|were|will|is|are|has|have|does|do)\b/],
  [
    'which',
    /^which\b|\bwhat\b.*\b(?:use|uses|support|supports|accept|accepts)\b/,
  ],
  ['should', /\bshould\b|\bmust\b|\bis it required\b|\brequire(?:d|ment)\b/],
  ['does', /\bdoes\b|\bdo we\b|\bhow does\b|\bdid\b/],
];

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const RELEASE = String.raw`(?:v|release[-/])?\d+\.\d+(?:\.\d+)*`;
const ISO = String.raw`\d{4}-\d{2}-\d{2}`;
const MONTH = String.raw`(?:${MONTHS.join('|')})`;

/** A month named alone: its first day, in the latest year not after now. */
function monthDay(name: string, now: number, last: boolean): string {
  const month = MONTHS.indexOf(name);
  const today = new Date(now);
  const year =
    month > today.getUTCMonth()
      ? today.getUTCFullYear() - 1
      : today.getUTCFullYear();
  const day = last
    ? utcDay(Date.UTC(year, month + 1, 0))
    : utcDay(Date.UTC(year, month, 1));
  return day;
}

/** A time phrase's value: a date, a release name, or a month's day. */
function timeValue(raw: string, now: number, last = false): string {
  if (new RegExp(`^${ISO}$`).test(raw)) return raw;
  if (MONTHS.includes(raw)) return monthDay(raw, now, last);
  return releaseName(raw);
}

/** Words of time phrases, never content words. */
const TIME_WORDS = new Set([...MONTHS, 'since', 'before', 'after', 'as', 'of']);

/** Words of the kind phrases, never content words. */
const KIND_WORDS = new Set([
  'changed',
  'change',
  'require',
  'required',
  'requirement',
  'must',
]);

export interface ReadContext {
  concepts: readonly Concept[];
  /** For month names: the year they fall in. */
  now: number;
}

/** Every concept a term names (names and aliases), by `conceptKey`. */
export function termIndex(
  concepts: readonly Concept[],
): Map<string, Concept[]> {
  const out = new Map<string, Concept[]>();
  for (const concept of concepts) {
    if (concept.state === 'rejected') continue;
    for (const term of [concept.name, ...concept.aliases]) {
      const key = conceptKey(term);
      if (!key) continue;
      const list = out.get(key) ?? [];
      if (!list.some((one) => one.id === concept.id)) list.push(concept);
      out.set(key, list);
    }
  }
  for (const list of out.values()) list.sort((a, b) => byCodeUnits(a.id, b.id));
  return out;
}

/**
 * How a question reads (plan §5): concepts by the longest 1–4-word run the
 * glossary names (a plural tried singular), the content words left, the
 * kind by fixed phrases, and a time. A term two concepts share is
 * `ambiguous`, never guessed.
 */
export function readQuestion(
  question: string,
  context: ReadContext,
  terms: Map<string, Concept[]> = termIndex(context.concepts),
): QuestionReading {
  const lower = question.toLowerCase().replace(/\s+/g, ' ').trim();
  const kind = KINDS.find(([, pattern]) => pattern.test(lower))?.[0] ?? 'does';

  const reading: QuestionReading = { kind, concepts: [], words: [] };
  const asOf =
    new RegExp(`\\b(?:as of|in|before) (${RELEASE}|${ISO}|${MONTH})\\b`).exec(
      lower,
    ) ?? new RegExp(`\\b(${ISO})\\b`).exec(lower);
  const since = new RegExp(
    `\\b(?:since|after) (${RELEASE}|${ISO}|${MONTH})\\b`,
  ).exec(lower);
  if (since) reading.since = timeValue(since[1], context.now);
  if (asOf && asOf[1] !== since?.[1]) {
    reading.asOf = timeValue(asOf[1], context.now, !/\bbefore\b/.test(asOf[0]));
  }

  const all = tokens(question);
  const used = new Set<number>();
  const found = new Map<string, Concept>();
  for (let size = 4; size >= 1; size--) {
    for (let i = 0; i + size <= all.length; i++) {
      if (all.slice(i, i + size).some((_, at) => used.has(i + at))) continue;
      const phrase = all.slice(i, i + size).map((token) => token.text);
      const key = conceptKey(phrase.join(' '));
      const singular = conceptKey(
        [...phrase.slice(0, -1), wordOf(phrase[size - 1])].join(' '),
      );
      const matches = terms.get(key) ?? terms.get(singular);
      if (!matches) continue;
      if (size === 1 && STOP_WORDS.has(phrase[0].toLowerCase())) continue;
      for (let at = 0; at < size; at++) used.add(i + at);
      if (matches.length > 1) {
        reading.ambiguous ??= {
          term: question.slice(all[i].start, all[i + size - 1].end),
          choices: matches.map((one) => ({ id: one.id, name: one.name })),
        };
        continue;
      }
      found.set(matches[0].id, matches[0]);
    }
  }
  reading.concepts = [...found.values()]
    .sort((a, b) => byCodeUnits(a.id, b.id))
    .map((one) => ({ id: one.id, name: one.name }));

  const releasePattern = new RegExp(`^(?:${RELEASE}|${ISO})$`, 'i');
  const words = new Set<string>();
  all.forEach((token, at) => {
    if (used.has(at)) return;
    const lowerToken = token.text.toLowerCase();
    if (releasePattern.test(lowerToken)) return;
    if (/^\d+$/.test(lowerToken)) return;
    const word = wordOf(lowerToken);
    if (STOP_WORDS.has(lowerToken) || STOP_WORDS.has(word)) return;
    if (TIME_WORDS.has(lowerToken) || KIND_WORDS.has(lowerToken)) return;
    words.add(word);
  });
  reading.words = [...words];
  return reading;
}
