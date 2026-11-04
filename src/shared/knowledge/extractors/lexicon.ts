// The fixed word lists statements are read with (plan §4.4): modals,
// behaviour verbs and their inflections, negators, the headings that make
// a list a list of requirements, and units. Changing a list changes what
// `knowledge.statements` finds: bump its version.

import type { Modality } from '../types';

/**
 * Behaviour verbs by lemma, with every inflection written out: a table, not
 * a stemmer, so `refund` never reads `refunding` differently from one run
 * to the next. Phrasal verbs are words joined by a space.
 */
const VERBS: Record<string, string[]> = {
  accept: ['accepts', 'accepted', 'accepting'],
  add: ['adds', 'added', 'adding'],
  allow: ['allows', 'allowed', 'allowing'],
  approve: ['approves', 'approved', 'approving'],
  decline: ['declines', 'declined', 'declining'],
  delete: ['deletes', 'deleted', 'deleting'],
  expire: ['expires', 'expired', 'expiring'],
  export: ['exports', 'exported', 'exporting'],
  hide: ['hides', 'hid', 'hidden', 'hiding'],
  import: ['imports', 'imported', 'importing'],
  keep: ['keeps', 'kept', 'keeping'],
  list: ['lists', 'listed', 'listing'],
  reject: ['rejects', 'rejected', 'rejecting'],
  remind: ['reminds', 'reminded', 'reminding'],
  skip: ['skips', 'skipped', 'skipping'],
  stop: ['stops', 'stopped', 'stopping'],
  upload: ['uploads', 'uploaded', 'uploading'],
  warn: ['warns', 'warned', 'warning'],
  apply: ['applies', 'applied', 'applying'],
  block: ['blocks', 'blocked', 'blocking'],
  calculate: ['calculates', 'calculated', 'calculating'],
  cancel: ['cancels', 'cancelled', 'canceled', 'cancelling', 'canceling'],
  charge: ['charges', 'charged', 'charging'],
  create: ['creates', 'created', 'creating'],
  deny: ['denies', 'denied', 'denying'],
  disable: ['disables', 'disabled', 'disabling'],
  display: ['displays', 'displayed', 'displaying'],
  email: ['emails', 'emailed', 'emailing'],
  enable: ['enables', 'enabled', 'enabling'],
  generate: ['generates', 'generated', 'generating'],
  include: ['includes', 'included', 'including'],
  issue: ['issues', 'issued', 'issuing'],
  notify: ['notifies', 'notified', 'notifying'],
  offer: ['offers', 'offered', 'offering'],
  receive: ['receives', 'received', 'receiving'],
  redirect: ['redirects', 'redirected', 'redirecting'],
  refund: ['refunds', 'refunded', 'refunding'],
  require: ['requires', 'required', 'requiring'],
  retry: ['retries', 'retried', 'retrying'],
  'roll out': ['rolls out', 'rolled out', 'rolling out'],
  sell: ['sells', 'sold', 'selling'],
  send: ['sends', 'sent', 'sending'],
  show: ['shows', 'showed', 'shown', 'showing'],
  store: ['stores', 'stored', 'storing'],
  support: ['supports', 'supported', 'supporting'],
  use: ['uses', 'used', 'using'],
  validate: ['validates', 'validated', 'validating'],
};

/** A one-word inflection → its lemma. */
export const BEHAVIOUR = new Map<string, string>();
/** The first word of a phrasal verb's inflection → [second word, lemma]. */
export const PHRASAL = new Map<string, [string, string][]>();
for (const [lemma, forms] of Object.entries(VERBS)) {
  for (const form of [lemma, ...forms]) {
    const [first, second] = form.split(' ');
    if (second === undefined) BEHAVIOUR.set(first, lemma);
    else PHRASAL.set(first, [...(PHRASAL.get(first) ?? []), [second, lemma]]);
  }
}

/**
 * Words after which a behaviour word is a noun: `a refund`, `two emails`,
 * `the insurer's email`. Numbers and possessives count too.
 */
export const DETERMINERS = new Set([
  'a',
  'an',
  'the',
  'no',
  'any',
  'every',
  'each',
  'this',
  'that',
  'these',
  'those',
  'our',
  'your',
  'their',
  'its',
  'his',
  'her',
  'my',
  'separate',
  'some',
  'many',
  'several',
  'both',
  'one',
  'two',
  'three',
  'four',
  'five',
]);

/**
 * Behaviour lemmas that are nouns as often as verbs: after a concept's
 * name (`the travel protection email`) they're the noun.
 */
export const NOUNS_TOO = new Set([
  'block',
  'charge',
  'display',
  'email',
  'export',
  'import',
  'issue',
  'list',
  'offer',
  'stop',
  'upload',
  'warning',
  'refund',
  'show',
  'store',
  'support',
  'use',
]);

/** One-word modals and what they mean. */
export const MODALS = new Map<string, Modality>([
  ['must', 'must'],
  ['shall', 'must'],
  ['always', 'must'],
  ['never', 'must'],
  ['should', 'should'],
  ['will', 'will'],
  ["won't", 'will'],
  ['can', 'may'],
  ['cannot', 'may'],
  ["can't", 'may'],
  ['may', 'may'],
  ['could', 'may'],
  // A modal for finding statements, with no modality of its own.
  ['only', 'does'],
]);

/**
 * Modals of more than one word, as word sequences: `needs to`, `is
 * required to`. Each means `must`.
 */
export const MODAL_PHRASES: readonly string[][] = [
  ['has', 'to'],
  ['have', 'to'],
  ['need', 'to'],
  ['needs', 'to'],
  ['is', 'required', 'to'],
  ['are', 'required', 'to'],
];

/** The strongest modality wins when a sentence has more than one. */
export const MODALITY_RANK: Record<Modality, number> = {
  must: 4,
  should: 3,
  will: 2,
  may: 1,
  does: 0,
};

/** Words that negate the clause they're in. */
export const NEGATORS = new Set([
  'not',
  'no',
  'never',
  'without',
  'cannot',
  "can't",
  "won't",
  "doesn't",
  "don't",
  "isn't",
  "aren't",
  'none',
  'nor',
]);

/** Words that open a subordinate clause: a negator there sets a condition, not the polarity. */
export const SUBORDINATORS = new Set([
  'if',
  'when',
  'unless',
  'although',
  'though',
  'whether',
  'once',
  'after',
  'before',
  'until',
]);

/** Words that start a new clause inside a sentence. */
export const CLAUSE_BREAKS = new Set(['but', 'while', 'whereas']);

/** Auxiliaries: a sentence's main verb when no modal or behaviour verb comes first. */
export const AUXILIARIES = new Set([
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'has',
  'have',
  'had',
  'do',
  'does',
  'did',
]);

/** Headings, as `conceptKey`s, whose content is requirements. */
export const REQUIREMENT_HEADINGS = [
  'acceptance-criteria',
  'requirement',
  'requirements',
  'rule',
  'rules',
  'business-rules',
  'behaviour',
  'behavior',
  'out-of-scope',
  'non-goal',
  'non-goals',
  'decision',
  'decisions',
  'scope',
];

/** Headings, as `conceptKey`s, that flip what their content says. */
export const NEGATED_HEADINGS = ['out-of-scope', 'non-goal', 'non-goals'];

/** Headings, as whole `conceptKey`s, whose content is decisions. */
export const DECISION_HEADINGS = new Set([
  'decision',
  'decisions',
  'decision-outcome',
]);

/**
 * Units after a number, longest first, lower case → normalised. A unit must
 * end at a word boundary (`3DS` is no quantity).
 */
export const UNITS: readonly [string, string][] = [
  ['milliseconds', 'ms'],
  ['millisecond', 'ms'],
  ['business days', 'day'],
  ['business day', 'day'],
  ['working days', 'day'],
  ['working day', 'day'],
  ['percent', '%'],
  ['seconds', 's'],
  ['second', 's'],
  ['minutes', 'min'],
  ['minute', 'min'],
  ['months', 'month'],
  ['month', 'month'],
  ['weeks', 'week'],
  ['week', 'week'],
  ['hours', 'h'],
  ['hour', 'h'],
  ['times', 'x'],
  ['days', 'day'],
  ['day', 'day'],
  ['secs', 's'],
  ['sec', 's'],
  ['mins', 'min'],
  ['min', 'min'],
  ['hrs', 'h'],
  ['hr', 'h'],
  ['eur', 'EUR'],
  ['usd', 'USD'],
  ['gbp', 'GBP'],
  ['ms', 'ms'],
  ['%', '%'],
  ['€', 'EUR'],
  ['$', 'USD'],
  ['£', 'GBP'],
  ['s', 's'],
  ['h', 'h'],
  ['x', 'x'],
];

/** Currency symbols written before the number. */
export const CURRENCY_PREFIXES = new Map([
  ['€', 'EUR'],
  ['$', 'USD'],
  ['£', 'GBP'],
]);

/** Counts written as words: `twice` is 2 times. */
export const COUNT_WORDS = new Map([
  ['twice', 2],
  ['thrice', 3],
]);
