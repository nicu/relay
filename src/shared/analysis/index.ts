// The analyzer (docs/plans/text-analysis.md): one pure function from a text
// and what the site knows to its signals, each with its evidence. No clock,
// no storage, no settings: the same input always gives the same answer.
//
// Only `keywordsOf` has a caller on main today (change-sets/skill.ts). The
// rest stays for Email (docs/plans/email.md), which reads urgency, tone, due
// dates and references from it.

import { actionRequired } from './action';
import { clean } from './clean';
import { findDates } from './dates';
import { keywords } from './keywords';
import { mainIdeas } from './main-ideas';
import { findReferences } from './references';
import { sentencesOf, tokensOf, type Sentence } from './segment';
import { tone } from './tone';
import {
  ANALYZER_VERSION,
  EMPTY_VOCABULARY,
  type Analysis,
  type AnalysisInput,
  type Reference,
  type Vocabulary,
} from './types';
import { urgency } from './urgency';

export { clean, type Cleaned } from './clean';
export { toFacts } from './facts';
export { similarityTerms } from './references';
export { saysSettled } from './settled';
export { workingDaysUntil } from './dates';
export * from './types';

/** A subject longer than this is cut; past it is not a subject. */
const MAX_SUBJECT = 1000;

/** Words of the prose (not code, greetings or closings): `unknown` below 3. */
const wordsIn = (sentences: Sentence[]) =>
  sentences.reduce((n, s) => n + (s.greeting ? 0 : s.words.length), 0);

function read(input: Pick<AnalysisInput, 'text' | 'subject'>) {
  const cleaned = clean(input.text);
  const subjectText = input.subject?.slice(0, MAX_SUBJECT);
  const subject = subjectText?.trim() ? sentencesOf(subjectText, [], true) : [];
  const body = sentencesOf(cleaned.text, cleaned.code);
  return { cleaned, subjectText, subject, body };
}

/**
 * Only the tier 1 and 2 references, for when only the vocabulary changed
 * (its hash) and the rest of a cached analysis still holds.
 */
export function referencesOf(
  input: AnalysisInput,
  vocabulary: Vocabulary,
): Reference[] {
  const { cleaned, subjectText, subject, body } = read(input);
  return findReferences(
    cleaned.text,
    subjectText,
    [...subject, ...body],
    vocabulary,
  );
}

/**
 * Only the keywords of a text and its subject, cleaned and scored as
 * `analyze` does, with no user and no dates: for indexing text that isn't
 * addressed to anyone (a change set's skill words). Without a vocabulary
 * every word is equally rare, so the result depends on the text alone.
 */
export function keywordsOf(
  text: string,
  options: {
    subject?: string;
    vocabulary?: Vocabulary;
    /** Lower-case words never part of a keyword (project keys). */
    exclude?: readonly string[];
  } = {},
): Analysis['keywords'] {
  const { subject, body } = read({ text, subject: options.subject });
  const prose = [...subject, ...body.filter((s) => !s.code && !s.greeting)];
  return keywords(
    prose,
    options.vocabulary ?? EMPTY_VOCABULARY,
    new Set(options.exclude),
  );
}

export function analyze(
  input: AnalysisInput,
  vocabulary: Vocabulary = EMPTY_VOCABULARY,
): Analysis {
  const { cleaned, subjectText, subject, body } = read(input);
  const prose = [...subject, ...body.filter((s) => !s.code)];
  const wordCount = wordsIn(prose);

  const names = input.me.names.map(tokensOf);
  const exclude = new Set([
    ...names.flat(),
    ...vocabulary.projectKeys.map((k) => k.toLowerCase()),
  ]);
  const { dates, due } = findDates(prose, input);
  const analysis: Analysis = {
    version: ANALYZER_VERSION,
    actionRequired: actionRequired(prose, input, names, due, wordCount),
    urgency: urgency(prose, input, due, wordCount),
    tone: tone(prose, wordCount),
    dates,
    keywords:
      wordCount < 3
        ? []
        : keywords(
            prose.filter((s) => !s.greeting),
            vocabulary,
            exclude,
          ),
    mainIdeas: mainIdeas(body, subject, vocabulary),
    references: findReferences(
      cleaned.text,
      subjectText,
      [...subject, ...body],
      vocabulary,
    ),
    cleaned: {
      length: cleaned.text.length,
      cut: cleaned.cut,
      quotedDropped: cleaned.quotedDropped,
    },
  };
  if (due) analysis.due = due;
  return analysis;
}
