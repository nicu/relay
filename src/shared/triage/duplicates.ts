// Issues that may report the same problem as another (docs/plans/
// duplicates.md), without a model: BM25F over summary and description
// finds the neighbours, then each is scored by what it shares that the
// issue's neighbourhood doesn't (an area's words, "account" among My-account
// issues, weigh nothing), by what both state exactly (a URL, an error, a
// quoted message) and by its fields (REP: component, type, version, dates).
// A search, never a verdict: only the user links a duplicate.

import type { Evidence } from '../evidence';
import { identifierWords, STOP_WORDS, stem, tokens } from '../knowledge/words';
import { issueTypeKind } from '../workflow';
import type { TriageRecord } from './suggest';

/** The words a query reads, at most: the summary's first, then the description's. */
export const QUERY_TERMS = 24;
/** The description's words a query adds to the summary's. */
const DESCRIPTION_TERMS = 8;
/** How many neighbours BM25F returns: the area words are counted among them. */
export const NEIGHBOURS = 40;
/** The most similar issues shown. */
export const SIMILAR_MAX = 3;
/**
 * The score an issue needs to be shown (0..1), from `npm run eval:duplicates`
 * on a real workspace (82 Jira duplicate pairs, replayed): at 0.35, 30% of
 * the duplicates show, with 0.60 other issues per issue; 0.3 shows 34% with
 * 0.82.
 */
export const SHOW_AT = 0.35;
/**
 * The same with an embedding model, words and meaning either carrying it:
 * at 0.6, 32% of the duplicates show with 0.56 other issues per issue; 0.55
 * shows 33% with 0.73.
 */
export const SHOW_AT_WITH_MEANING = 0.6;
/** A word in more than this share of the neighbours is the area's, not the issue's. */
const AREA_SHARE = 0.5;
/**
 * The fewest neighbours the area's words are read from: shares over a
 * handful of issues say nothing (a project with few stored issues).
 */
const AREA_MIN = 10;
/**
 * A title word this share of the neighbours' titles holds is a series'
 * template ("Requirements v16.0", "Storefront UI – … Payment Method",
 * `[QS26Q4]`): siblings share it, duplicates share what few titles do. A
 * share, not a count: neighbours are found by these very words.
 */
const TEMPLATE_SHARE = 0.25;
/**
 * Two titles whose shared words another neighbour's title also holds are a
 * series (Add / Update / Delete … Payment Method; RCI Clubs / Points / Weeks
 * – Requirements v16.0), not one problem reported twice. One, not two: a
 * series of three has one other; measured, it shows 30% of the duplicates
 * at 0.60 others per issue where two showed 24% at 0.59.
 */
const SERIES_OTHERS = 1;
/** With an embedding model: how much meaning alone can make of the score. */
const MEANING_WEIGHT = 0.6;
/**
 * How near in meaning (0..1 above the model's floor) stands in for a word
 * both titles name: duplicates worded differently.
 */
const MEANING_GATE = 0.6;
/** Another project counts against it (REP's product), never rules it out. */
const OTHER_PROJECT = 0.05;
/** A word of the summary counts this much more than one of the description: it names the problem. */
const SUMMARY_WEIGHT = 2;
/** How much of a description is read: the start says what fails. */
const TEXT_CHARS = 4000;
const DAY = 86_400_000;

/** An issue's text as the search index holds it. */
export interface IssueText {
  summary: string;
  description: string;
}

/** A stored issue as duplicates read it: its record, type and versions too. */
export type DuplicateRecord = TriageRecord & {
  type?: string;
  versions?: string[];
};

/** A neighbour BM25F or meaning found, with its text and scores. */
export interface Neighbour {
  issue: DuplicateRecord;
  text: IssueText;
  /** BM25 as SQLite gives it: lower (more negative) is better; 0 when meaning alone found it. */
  score: number;
  /** Its summary's cosine similarity to this issue's, with an embedding model. */
  meaning?: number;
}

/** An issue that may report the same problem, with why. */
export interface SimilarIssue {
  issue: DuplicateRecord;
  /** 0..1. */
  score: number;
  /** Distinctive words both hold, as written in the other issue. */
  words: string[];
  /** How many of them its summary holds. */
  named: number;
  /** How many of those the other's summary holds too. */
  titled: number;
  /** One of a series of siblings (their titles' shared words are others' too): never shown. */
  series: boolean;
  /** How near in meaning (0..1 above the model's floor); 0 without a model. */
  meaning: number;
  /** What both state exactly: a path, an error, a quoted message. */
  symptoms: string[];
  /** Why, a sentence each, strongest first. */
  reasons: string[];
  evidence: Evidence;
}

interface Term {
  stem: string;
  /** As first written. */
  word: string;
}

/** The content words of a text, each stem once, as written first. */
function termsOf(text: string, limit = Infinity): Term[] {
  const seen = new Set<string>();
  const out: Term[] = [];
  for (const token of tokens(text.slice(0, TEXT_CHARS))) {
    for (const word of identifierWords(token.text)) {
      if (word.length < 3 || STOP_WORDS.has(word) || /^\d+$/.test(word))
        continue;
      const root = stem(word);
      if (seen.has(root)) continue;
      seen.add(root);
      out.push({ stem: root, word });
      if (out.length >= limit) return out;
    }
  }
  return out;
}

/** The words a search for duplicates of this text asks for: the summary's first. */
export function queryTerms(text: IssueText): string[] {
  const summary = termsOf(text.summary);
  const seen = new Set(summary.map((term) => term.stem));
  const description = termsOf(text.description).filter(
    (term) => !seen.has(term.stem),
  );
  // The description adds little to what's found (duplicates are found by
  // their titles, or not by words at all): its first few words only.
  return [...summary, ...description.slice(0, DESCRIPTION_TERMS)]
    .slice(0, QUERY_TERMS)
    .map((term) => term.word);
}

/**
 * Words' neighbours with meaning's added: each found by meaning gets its
 * similarity, and those words didn't find join (`fetch` reads their text),
 * so a duplicate worded differently is scored too.
 */
export function withMeaning(
  neighbours: readonly Neighbour[],
  hits: readonly { key: string; similarity: number }[],
  fetch: (keys: string[]) => Neighbour[],
): Neighbour[] {
  if (hits.length === 0) return [...neighbours];
  const similarity = new Map(hits.map((hit) => [hit.key, hit.similarity]));
  const found = new Set(neighbours.map((one) => one.issue.key));
  const more = fetch(
    hits.map((hit) => hit.key).filter((key) => !found.has(key)),
  );
  return [...neighbours, ...more].map((one) =>
    similarity.has(one.issue.key)
      ? { ...one, meaning: similarity.get(one.issue.key) }
      : one,
  );
}

/** The bar Similar issues uses: words alone, or with meaning. */
export const barFor = (withMeaning: boolean) =>
  withMeaning ? SHOW_AT_WITH_MEANING : SHOW_AT;

const URL_PATTERN = /\bhttps?:\/\/[^\s)>\]"']+/gi;
const PATH = /(?:^|[\s(“"'`])(\/[\w.-]+(?:\/[\w.-]+)+)/g;
const HTTP_STATUS = /\b(?:HTTP|status|error|code)\s*[:#]?\s*([45]\d\d)\b/gi;
const ERROR_NAME = /\b([A-Z][A-Za-z]*(?:Error|Exception))\b/g;
const QUOTED = /[“"']([^“”"'\n]{6,80})[”"']/g;
const IDENTIFIER = /\b([A-Za-z]+[_-]?\d+[A-Za-z\d_-]*|[a-z]+[A-Z][A-Za-z]+)\b/g;

/** Strips a URL to its path: hosts differ between environments. */
const pathOfUrl = (url: string) => {
  try {
    return new URL(url).pathname.replace(/\/+$/, '') || null;
  } catch {
    return null;
  }
};

/**
 * What a report states exactly, each in one normal form: paths (of URLs
 * too), HTTP status codes, error and exception names, quoted messages and
 * identifiers with digits or case inside (`ERR_4012`, `orderId`). Issue keys
 * aren't symptoms.
 */
export function symptomsOf(text: string): Map<string, string> {
  const found = new Map<string, string>();
  const add = (key: string, shown: string) => {
    if (!found.has(key)) found.set(key, shown);
  };
  const source = text.slice(0, TEXT_CHARS);
  for (const [url] of source.matchAll(URL_PATTERN)) {
    const path = pathOfUrl(url);
    if (path && path.length > 1) add(`path:${path.toLowerCase()}`, path);
  }
  for (const [, path] of source.matchAll(PATH))
    add(`path:${path.replace(/\/+$/, '').toLowerCase()}`, path);
  for (const [, code] of source.matchAll(HTTP_STATUS))
    add(`status:${code}`, `HTTP ${code}`);
  for (const [, name] of source.matchAll(ERROR_NAME))
    add(`error:${name}`, name);
  for (const [, quote] of source.matchAll(QUOTED)) {
    const words = quote.trim();
    if (words.split(/\s+/).length >= 2)
      add(`quote:${words.toLowerCase()}`, `“${words}”`);
  }
  for (const [, id] of source.matchAll(IDENTIFIER)) {
    if (/^[A-Z][A-Z\d]+-\d+$/.test(id)) continue; // an issue key
    if (id.length < 5) continue; // e2e, v2: too common to tell
    add(`id:${id.toLowerCase()}`, id);
  }
  return found;
}

const shared = <T>(a: readonly T[] | undefined, b: readonly T[] | undefined) =>
  (a ?? []).filter((one) => (b ?? []).includes(one));

/**
 * The issues among `neighbours` that may report what `issue` reports, best
 * first, at most `SIMILAR_MAX`, each above `SHOW_AT` and with distinctive
 * words or a symptom in common. Pure.
 */
export function similarIssues(input: {
  issue: DuplicateRecord;
  text: IssueText;
  neighbours: readonly Neighbour[];
  /** Issues already linked to it: not suggested. */
  linked?: ReadonlySet<string>;
  now: number;
  /** The bar and how many (the eval's sweep); `SHOW_AT` and `SIMILAR_MAX` else. */
  showAt?: number;
  max?: number;
  /** Every neighbour scored, none left out for want of a reason (the eval). */
  ungated?: boolean;
  /**
   * With an embedding model: its cosine floor (below it nothing is near).
   * Meaning counts only then; without one, words alone, as before.
   */
  meaningFloor?: number;
}): SimilarIssue[] {
  const { issue, text } = input;
  // An epic holds work, it doesn't report it: epics are only like epics,
  // and the rest only like the rest (an epic named "Hotels Support" is no
  // duplicate of a task "Accommodations Support").
  const isEpic = (one: DuplicateRecord) => issueTypeKind(one.type) === 'epic';
  const epic = isEpic(issue);
  const others = input.neighbours.filter(
    (one) =>
      one.issue.key !== issue.key &&
      !input.linked?.has(one.issue.key) &&
      isEpic(one.issue) === epic,
  );
  if (others.length === 0) return [];

  // Each neighbour's stems, and how many neighbours hold each query stem.
  const query = termsOf(`${text.summary}\n${text.description}`, QUERY_TERMS);
  const inSummary = new Set(termsOf(text.summary).map((term) => term.stem));
  const stemsOf = new Map(
    others.map((one) => [
      one.issue.key,
      new Map(
        termsOf(`${one.text.summary}\n${one.text.description}`).map((term) => [
          term.stem,
          term.word,
        ]),
      ),
    ]),
  );
  const titleStems = new Map(
    others.map((one) => [
      one.issue.key,
      new Set(termsOf(one.text.summary).map((term) => term.stem)),
    ]),
  );
  const ownTitle = new Set(termsOf(text.summary).map((term) => term.stem));
  const count = others.length;
  const weight = new Map<string, number>();
  for (const term of query) {
    let held = 0;
    for (const stems of stemsOf.values()) if (stems.has(term.stem)) held++;
    // The area's words (most of a real neighbourhood holds them) weigh
    // nothing; the rest by how few hold them, the summary's twice.
    const area = count >= AREA_MIN && held / count > AREA_SHARE;
    const idf = Math.max(0, Math.log((count + 1) / (held + 0.5)));
    weight.set(
      term.stem,
      area ? 0 : idf * (inSummary.has(term.stem) ? SUMMARY_WEIGHT : 1),
    );
  }
  const total = [...weight.values()].reduce((sum, w) => sum + w, 0);
  // How many neighbours' titles hold each word: a series' template words.
  const template = new Set(
    query
      .filter(
        (term) =>
          count >= AREA_MIN &&
          [...titleStems.values()].filter((title) => title.has(term.stem))
            .length >
            count * TEMPLATE_SHARE,
      )
      .map((term) => term.stem),
  );
  const best = Math.min(0, ...others.map((one) => one.score));
  const ownSymptoms = symptomsOf(`${text.summary}\n${text.description}`);

  const scored = others.map((one): SimilarIssue => {
    const stems = stemsOf.get(one.issue.key)!;
    const distinctive = query.filter(
      (term) => (weight.get(term.stem) ?? 0) > 0 && stems.has(term.stem),
    );
    const coverage =
      total > 0
        ? distinctive.reduce((sum, t) => sum + weight.get(t.stem)!, 0) / total
        : 0;
    // What it shares of the summary, which names the problem: the
    // description's words alone ("page", "time") make no duplicate.
    const named = distinctive.filter((term) => inSummary.has(term.stem));
    const summaryTotal = query
      .filter((term) => inSummary.has(term.stem))
      .reduce((sum, term) => sum + (weight.get(term.stem) ?? 0), 0);
    const summaryCoverage =
      summaryTotal > 0
        ? named.reduce((sum, t) => sum + weight.get(t.stem)!, 0) / summaryTotal
        : 0;
    // Title to title: what its summary names that the other's summary
    // names too. Duplicates name the same thing in their titles.
    const theirTitle = titleStems.get(one.issue.key)!;
    // A series: the words both titles hold are in other titles too.
    const sharedTitle = [...ownTitle].filter((stem) => theirTitle.has(stem));
    const series =
      sharedTitle.length >= 2 &&
      [...titleStems]
        .filter(([key]) => key !== one.issue.key)
        .filter(([, title]) => sharedTitle.every((stem) => title.has(stem)))
        .length >= SERIES_OTHERS;
    const titled = named.filter(
      (term) => theirTitle.has(term.stem) && !template.has(term.stem),
    );
    const titleOverlap =
      summaryTotal > 0
        ? titled.reduce((sum, t) => sum + weight.get(t.stem)!, 0) / summaryTotal
        : 0;
    const rank = best < 0 ? one.score / best : 0;
    const theirs = symptomsOf(`${one.text.summary}\n${one.text.description}`);
    const symptoms = [...ownSymptoms.keys()]
      .filter((key) => theirs.has(key))
      .map((key) => ownSymptoms.get(key)!);

    const components = shared(issue.components, one.issue.components);
    const disjoint =
      issue.components.length > 0 &&
      one.issue.components.length > 0 &&
      components.length === 0;
    const versions = shared(issue.versions, one.issue.versions);
    const close = Math.abs(issue.createdAt - one.issue.createdAt) <= 14 * DAY;
    const fields =
      (components.length > 0 ? 0.1 : 0) -
      (disjoint ? 0.15 : 0) +
      (issue.type && issue.type === one.issue.type ? 0.05 : 0) +
      (versions.length > 0 ? 0.05 : 0) +
      (close ? 0.05 : 0) -
      (one.issue.projectKey !== issue.projectKey ? OTHER_PROJECT : 0) +
      (issue.reporter && issue.reporter.id === one.issue.reporter?.id
        ? 0.03
        : 0);
    // Meaning, with a model: how far above its floor the summaries meet.
    const floor = input.meaningFloor;
    const meaning =
      floor === undefined || one.meaning === undefined
        ? 0
        : Math.max(0, Math.min(1, (one.meaning - floor) / (1 - floor)));
    const byWords = Math.max(
      0,
      Math.min(
        1,
        0.1 * rank +
          0.1 * coverage +
          0.2 * summaryCoverage +
          0.35 * titleOverlap +
          0.25 * Math.min(1, symptoms.length * 0.5) +
          fields,
      ),
    );
    // Words and meaning as two pieces of evidence (either may carry it): a
    // duplicate worded differently is found by meaning alone.
    const score =
      floor === undefined
        ? byWords
        : 1 - (1 - byWords) * (1 - MEANING_WEIGHT * meaning);

    // Its title's words first, as the other wrote them: what both name.
    const titledStems = new Set(titled.map((term) => term.stem));
    const asWritten = (term: Term) => stems.get(term.stem) ?? term.word;
    const words = [
      ...titled,
      ...distinctive.filter((term) => !titledStems.has(term.stem)),
    ].map(asWritten);
    const also = distinctive
      .filter((term) => !titledStems.has(term.stem))
      .map(asWritten);
    const reasons = [
      ...symptoms.slice(0, 2).map((one) => `Both state ${one}`),
      ...(titled.length > 0
        ? [`Both titles name ${titled.map(asWritten).join(', ')}`]
        : []),
      ...(also.length > 0
        ? [`Both mention ${also.slice(0, 3).join(', ')}`]
        : []),
      ...(meaning >= MEANING_GATE ? ['Their titles mean much the same'] : []),
      ...(components.length > 0
        ? [`Same component (${components.join(', ')})`]
        : []),
      ...(versions.length > 0 ? [`Same version (${versions.join(', ')})`] : []),
    ];
    return {
      issue: one.issue,
      score,
      named: named.length,
      series,
      meaning,
      titled: titled.length,
      words,
      symptoms,
      reasons,
      evidence: {
        text: reasons.join('. ') || 'Similar words',
        keys: [one.issue.key, issue.key],
      },
    };
  });

  return scored
    .filter(
      (one) =>
        input.ungated ||
        (one.score >=
          (input.showAt ??
            (input.meaningFloor === undefined
              ? SHOW_AT
              : SHOW_AT_WITH_MEANING)) &&
          // Not one of a series; and its title and theirs share a
          // distinctive word, or both state something exactly, or (with a
          // model) their titles mean much the same.
          !one.series &&
          (one.titled >= 1 ||
            one.symptoms.length > 0 ||
            one.meaning >= MEANING_GATE)),
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        (a.issue.key < b.issue.key ? -1 : a.issue.key > b.issue.key ? 1 : 0),
    )
    .slice(0, input.max ?? SIMILAR_MAX);
}
